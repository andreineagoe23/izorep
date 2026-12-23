/**
 * Depozitul de fișiere (docs/plan-r2.md, Faza 1): Excelul clientului, fișierele
 * din dosare, avizele și facturile, pozele din carnet. Până la migrarea 0025
 * stăteau în Postgres (`bytea`); pe Render spațiul bazei costă 0,30 $/GB pe
 * lună și nu mai scade, pe R2 0,015 $/GB, primii 10 GB gratuit.
 *
 * Trei implementări, aceeași interfață:
 *   - S3, pe Render spre Cloudflare R2 (depozit privat, jurisdicția UE), local
 *     și în CI spre SeaweedFS (`docker-compose.yml`): același cod, alt `endpoint`;
 *   - în memorie, pentru teste: nu ating rețeaua, iar `cazut` simulează un
 *     depozit care nu răspunde.
 *
 * Fișierele trec mereu prin server, nu prin linkuri directe: depozitul e
 * privat, iar sesiunea, firma (RLS) și antetele de descărcare rămân ale
 * serverului. Cheia e pe rând, nu pe conținut (`cheieFisier`): ștergerea unei
 * lucrări șterge exact cheile ei, fără numărat referințe.
 *
 * Nimic de aici nu ajunge pe ecran: erorile sunt ale serverului, care le
 * spune omului în cuvintele lui (`fisiere.ts`).
 */
import { createHash, randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";

/** Depozitul n-a răspuns sau a refuzat: rețea, credențiale, depozit lipsă. */
export class DepozitIndisponibil extends Error {
  constructor(mesaj: string, public stare?: number) { super(mesaj); }
}

/** Obiectul nu e în depozit, deși rândul îl cere. Nu se întâmplă, decât dacă s-a pierdut ceva. */
export class FisierLipsa extends Error {}

export interface DepozitFisiere {
  /** Unde scrie, pentru log: adresa și depozitul, fără chei. */
  readonly unde: string;
  /** Pune obiectul. O cheie pusă din nou se rescrie (un rând retrimis cu același id). */
  pune(cheie: string, octeti: Uint8Array, tip: string): Promise<void>;
  /** Octeții obiectului; `FisierLipsa` dacă nu e. */
  ia(cheie: string): Promise<Buffer>;
  /** Șterge cheile. O cheie care nu mai e nu e o eroare. */
  sterge(chei: readonly string[]): Promise<void>;
  /** Toate obiectele de sub `prefix` (tot depozitul, fără el), pentru curățenie și copie (Faza 4). */
  lista(prefix?: string): Promise<ObiectDepozit[]>;
}

export interface ObiectDepozit { cheie: string; marime: number; modificat: Date }

/** Tabelele care țin fișiere: al doilea segment al cheii. */
export type TabelFisier = "cerere" | "fisier" | "document_furnizor" | "masuratoare";

/**
 * `<tenant>/<tabel>/<id>/<scriere>`. Id-urile vin din browser (text, cel mult
 * 200 de caractere): cele cu alte caractere decât litere, cifre, `.`, `_`, `-`
 * intră prin amprenta lor, ca adresa obiectului să nu aibă nimic de codat.
 *
 * `<scriere>` e nou la fiecare obiect pus: un rând șters și făcut din nou cu
 * același id (o cerere reîncărcată) primește alt obiect, deci ștergerea celui
 * vechi, care vine după commit, nu-l poate atinge pe cel nou.
 */
export function cheieFisier(tenantId: string, tabel: TabelFisier, id: string, scriere: string = randomUUID()): string {
  const sigur = /^[A-Za-z0-9._-]{1,200}$/.test(id) && !/^\.+$/.test(id);
  return `${tenantId}/${tabel}/${sigur ? id : `h-${createHash("sha256").update(id).digest("hex")}`}/${scriere}`;
}

/* ------------------------------------------------------------ în memorie */

export interface DepozitInMemorie extends DepozitFisiere {
  readonly obiecte: Map<string, { octeti: Buffer; tip: string; cand: Date }>;
  /** Cât e `true`, orice operație aruncă `DepozitIndisponibil`, ca un R2 căzut. */
  cazut: boolean;
}

export function depozitInMemorie(unde = "în memorie"): DepozitInMemorie {
  const obiecte = new Map<string, { octeti: Buffer; tip: string; cand: Date }>();
  const d: DepozitInMemorie = {
    unde,
    obiecte,
    cazut: false,
    async pune(cheie, octeti, tip) {
      if (d.cazut) throw new DepozitIndisponibil("depozitul din memorie e oprit");
      obiecte.set(cheie, { octeti: Buffer.from(octeti), tip, cand: new Date() });
    },
    async ia(cheie) {
      if (d.cazut) throw new DepozitIndisponibil("depozitul din memorie e oprit");
      const o = obiecte.get(cheie);
      if (!o) throw new FisierLipsa(cheie);
      return Buffer.from(o.octeti);
    },
    async sterge(chei) {
      if (d.cazut) throw new DepozitIndisponibil("depozitul din memorie e oprit");
      for (const c of chei) obiecte.delete(c);
    },
    async lista(prefix = "") {
      if (d.cazut) throw new DepozitIndisponibil("depozitul din memorie e oprit");
      return [...obiecte].filter(([c]) => c.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([cheie, o]) => ({ cheie, marime: o.octeti.length, modificat: o.cand }));
    },
  };
  return d;
}

/* -------------------------------------------------------------------- S3 */

export interface OptiuniS3 {
  /** `https://<cont>.eu.r2.cloudflarestorage.com` pe R2 în UE, `http://127.0.0.1:9010` pe SeaweedFS. */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** `auto` pe R2; SeaweedFS acceptă orice, implicit `us-east-1`. */
  regiune?: string;
  /** Cât așteaptă o operație, cu tot cu reîncercări. */
  timeoutMs?: number;
}

export interface DepozitS3 extends DepozitFisiere {
  /** Face depozitul (bucket-ul) dacă lipsește. Doar local și în teste: pe R2 îl face omul, în UE. */
  asiguraLocul(): Promise<void>;
}

/**
 * S3 semnat cu `aws4fetch` (câțiva kB, fără dependențe), nu SDK-ul AWS: avem
 * nevoie de trei operații. Adresele sunt pe cale (`endpoint/bucket/cheie`),
 * cum le vor și R2, și SeaweedFS.
 */
export function depozitS3(o: OptiuniS3): DepozitS3 {
  const baza = o.endpoint.replace(/\/+$/, "");
  const client = new AwsClient({
    accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey,
    service: "s3", region: o.regiune ?? "auto",
    // Implicit 10 reîncercări: un R2 căzut ar ține cererea omului minute întregi.
    retries: 2, initRetryMs: 200,
  });
  const timeout = o.timeoutMs ?? 60_000;
  const adresa = (cheie?: string): string => `${baza}/${o.bucket}${cheie === undefined ? "" : `/${cheie}`}`;

  async function cere(metoda: string, url: string, init: { body?: Uint8Array; headers?: Record<string, string> } = {}): Promise<Response> {
    try {
      return await client.fetch(url, {
        method: metoda, ...(init.headers ? { headers: init.headers } : {}),
        // `Uint8Array<ArrayBufferLike>` față de `BodyInit`: aceiași octeți, doar tipurile DOM diferă.
        ...(init.body ? { body: init.body as unknown as BodyInit } : {}), signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      throw new DepozitIndisponibil(`${metoda} ${url}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const refuzat = async (r: Response, ce: string): Promise<never> => {
    const corp = (await r.text().catch(() => "")).slice(0, 300);
    throw new DepozitIndisponibil(`${ce}: ${r.status} ${corp}`, r.status);
  };

  return {
    unde: adresa(),
    async pune(cheie, octeti, tip) {
      const r = await cere("PUT", adresa(cheie), { body: octeti, headers: { "content-type": tip } });
      if (!r.ok) await refuzat(r, `pune ${cheie}`);
      await r.arrayBuffer();
    },
    async ia(cheie) {
      const r = await cere("GET", adresa(cheie));
      if (r.status === 404) { await r.arrayBuffer(); throw new FisierLipsa(cheie); }
      if (!r.ok) await refuzat(r, `ia ${cheie}`);
      return Buffer.from(await r.arrayBuffer());
    },
    async sterge(chei) {
      // Câteva chei pe lucrare: câte o cerere, câte zece deodată.
      for (let i = 0; i < chei.length; i += 10) {
        await Promise.all(chei.slice(i, i + 10).map(async (cheie) => {
          const r = await cere("DELETE", adresa(cheie));
          if (!r.ok && r.status !== 404) await refuzat(r, `sterge ${cheie}`);
          await r.arrayBuffer();
        }));
      }
    },
    async lista(prefix = "") {
      // ListObjectsV2, câte 1000 pe pagină. Cheile noastre n-au nimic de codat (`cheieFisier`), dar un obiect pus de
      // altcineva poate avea: XML-ul le dă cu entități.
      const tot: ObiectDepozit[] = [];
      let dupa: string | undefined;
      do {
        const q = new URLSearchParams({ "list-type": "2", "max-keys": "1000", ...(prefix ? { prefix } : {}), ...(dupa ? { "continuation-token": dupa } : {}) });
        const r = await cere("GET", `${adresa()}?${q}`);
        if (!r.ok) await refuzat(r, `lista ${prefix}`);
        const xml = await r.text();
        for (const [, bloc] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const camp = (n: string): string => bloc!.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`))?.[1] ?? "";
          tot.push({ cheie: faraEntitati(camp("Key")), marime: Number(camp("Size")), modificat: new Date(camp("LastModified")) });
        }
        dupa = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? faraEntitati(xml.match(/<NextContinuationToken>([^<]*)</)?.[1] ?? "") || undefined : undefined;
      } while (dupa);
      return tot;
    },
    async asiguraLocul() {
      const r = await cere("HEAD", adresa());
      if (r.ok) return;
      if (r.status !== 404) await refuzat(r, "depozitul");
      const facut = await cere("PUT", adresa());
      if (!facut.ok && facut.status !== 409) await refuzat(facut, "facerea depozitului");
      await facut.arrayBuffer();
    },
  };
}

const ENTITATI: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const faraEntitati = (t: string): string => t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITATI[e.toLowerCase()]!);

/* ------------------------------------------------------------- din mediu */

/** SeaweedFS din `docker-compose.yml` (cheia din `config/seaweedfs-s3.json`). E doar a calculatorului nostru, ca parola Postgres. */
export const S3_LOCAL = {
  endpoint: "http://127.0.0.1:9010", bucket: "izorep-fisiere", accessKeyId: "izorep", secretAccessKey: "izorep-local", regiune: "us-east-1",
} as const satisfies OptiuniS3;

const VARIABILE = ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"] as const;

/** Pe Render (`RENDER` îl pune Render pe orice serviciu) sau cu `NODE_ENV=production`. */
export const inProductie = (env: NodeJS.ProcessEnv = process.env): boolean =>
  Boolean(env["RENDER"]) || env["NODE_ENV"] === "production";

/**
 * Depozitul din variabile: R2 când sunt puse toate patru, SeaweedFS local când nu e
 * pusă niciuna. În producție, fără ele, refuză: altfel serverul ar porni și n-ar
 * avea unde pune fișierele. Câteva puse și altele nu e o greșeală de scris.
 */
export function optiuniDinMediu(env: NodeJS.ProcessEnv = process.env): OptiuniS3 & { local: boolean } {
  const puse = VARIABILE.filter((v) => env[v]?.trim());
  if (puse.length === VARIABILE.length) {
    return {
      endpoint: env["R2_ENDPOINT"]!.trim(), bucket: env["R2_BUCKET"]!.trim(),
      accessKeyId: env["R2_ACCESS_KEY_ID"]!.trim(), secretAccessKey: env["R2_SECRET_ACCESS_KEY"]!.trim(),
      regiune: env["R2_REGIUNE"]?.trim() || "auto", local: false,
    };
  }
  if (puse.length > 0) {
    throw new Error(`Depozitul de fișiere: lipsesc ${VARIABILE.filter((v) => !puse.includes(v)).join(", ")} (sunt puse ${puse.join(", ")}).`);
  }
  if (inProductie(env)) {
    throw new Error(`Depozitul de fișiere: în producție trebuie puse ${VARIABILE.join(", ")} (Cloudflare R2). Fără ele serverul nu pornește.`);
  }
  return { ...S3_LOCAL, local: true };
}

/**
 * Depozitul serverului (și al scripturilor care scriu ca el): din mediu, cu
 * locul făcut pe SeaweedFS local, apoi o probă (pune, ia, șterge un obiect mic),
 * ca o cheie greșită să se vadă la pornire, nu la primul fișier al omului.
 *
 * Refuzul depozitului (credențiale, depozit lipsă: 4xx) oprește pornirea. Rețeaua
 * căzută doar se spune: serverul pornește, iar fișierele dau 503 până revine.
 */
export async function deschideDepozitul(env: NodeJS.ProcessEnv = process.env): Promise<{ depozit: DepozitS3; avertisment?: string }> {
  const o = optiuniDinMediu(env);
  const depozit = depozitS3(o);
  try {
    if (o.local) await depozit.asiguraLocul();
    const cheie = `_proba/${randomUUID()}`;
    await depozit.pune(cheie, Buffer.from("izorep"), "text/plain");
    if ((await depozit.ia(cheie)).toString() !== "izorep") throw new DepozitIndisponibil("proba a întors alt conținut");
    await depozit.sterge([cheie]);
    return { depozit };
  } catch (e) {
    const stare = e instanceof DepozitIndisponibil ? e.stare : undefined;
    if (stare !== undefined && stare >= 400 && stare < 500) {
      throw new Error(`Depozitul de fișiere ${depozit.unde} refuză (${stare}): ${e instanceof Error ? e.message : String(e)}`);
    }
    const unde = o.local ? " (local: npm run db:up pornește și depozitul SeaweedFS)" : "";
    return { depozit, avertisment: `Depozitul de fișiere ${depozit.unde} nu răspunde${unde}: ${e instanceof Error ? e.message : String(e)}` };
  }
}
