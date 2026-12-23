/**
 * Curățenia și copia depozitului de fișiere (docs/plan-r2.md, Faza 4):
 *
 *   npm run fisiere-r2 -- --orfani             obiectele fără rând (și rândurile fără obiect); nu șterge
 *   npm run fisiere-r2 -- --sterge-orfani      le șterge pe cele fără rând, mai vechi de o zi
 *   npm run fisiere-r2 -- --copie <dosar>      tot depozitul pe disc; ce e deja acolo nu se mai aduce
 *   npm run fisiere-r2 -- --restaureaza <dosar>   pune înapoi ce lipsește din depozit
 *
 * Un obiect fără rând apare când tranzacția a picat după ce obiectul a fost pus,
 * sau când ștergerea de după commit n-a ajuns la depozit (`fisiere.ts`). Cel
 * mai nou de o zi poate fi al unei tranzacții care încă rulează: nu se atinge.
 *
 * Obiectele nu se rescriu niciodată (cheia are `<scriere>` nou la fiecare
 * punere), deci copia nu compară conținutul: un fișier cu aceeași cheie și
 * aceeași mărime e deja copiat.
 *
 * Ca proprietar, ca mutarea: fiecare interogare cere `tenant_id`, pentru că
 * local proprietarul e superuser și ocolește RLS.
 */
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { sql } from "drizzle-orm";
import { caTenant, type Baza } from "../db/client.js";
import { tenant } from "../db/schema.js";
import type { DepozitFisiere, ObiectDepozit } from "./depozit-fisiere.js";

const ZI = 24 * 60 * 60 * 1000;

/** Cheile pe care le cere baza, pe toate cele patru tabele, pe fiecare firmă (sau doar pe `doar`). */
export async function cheileDinBaza(db: Baza, doar?: string): Promise<Map<string, string>> {
  const chei = new Map<string, string>();
  const firme = doar ? [{ id: doar }] : await db.select({ id: tenant.id }).from(tenant);
  for (const t of firme) {
    const randuri = await caTenant(db, t.id, (tx) => tx.execute(sql`
      select cheie from cerere where tenant_id = ${t.id} and cheie is not null
      union all select cheie from fisier where tenant_id = ${t.id} and cheie is not null
      union all select cheie from document_furnizor where tenant_id = ${t.id} and cheie is not null
      union all select cheie from masuratoare where tenant_id = ${t.id} and cheie is not null`)) as unknown as { cheie: string }[];
    for (const r of randuri) chei.set(r.cheie, t.id);
  }
  return chei;
}

export interface Potrivire {
  /** Câte obiecte are depozitul și câte chei cere baza. */
  obiecte: number;
  chei: number;
  /** În depozit, fără rând, mai vechi de o zi: de șters. */
  orfani: ObiectDepozit[];
  /** În depozit, fără rând, dar mai noi: poate fi o tranzacție care încă rulează. */
  preaNoi: number;
  /** Rânduri al căror obiect nu e în depozit: un fișier pierdut, sau depozitul greșit. */
  lipsa: string[];
}

export interface OptiuniPotrivire {
  acum?: Date;
  /** Doar o firmă: cheile ei din bază și obiectele de sub `<firmă>/`. Fără, toată baza și tot depozitul. */
  doar?: string;
}

export async function potrivire(db: Baza, fisiere: DepozitFisiere, o: OptiuniPotrivire = {}): Promise<Potrivire> {
  const acum = o.acum ?? new Date();
  const chei = await cheileDinBaza(db, o.doar);
  const obiecte = await fisiere.lista(o.doar ? `${o.doar}/` : "");
  const are = new Set(obiecte.map((o) => o.cheie));
  const fara = obiecte.filter((o) => !chei.has(o.cheie));
  const vechi = fara.filter((o) => acum.getTime() - o.modificat.getTime() > ZI);
  return {
    obiecte: obiecte.length, chei: chei.size, orfani: vechi, preaNoi: fara.length - vechi.length,
    lipsa: [...chei.keys()].filter((c) => !are.has(c)).sort(),
  };
}

/**
 * Șterge orfanii, dar doar când baza și depozitul se potrivesc. O cheie din bază
 * care lipsește din depozit, sau o bază fără nicio cheie lângă un depozit plin,
 * spun că s-a ales perechea greșită (baza de pe Render cu depozitul de dev):
 * atunci orice obiect ar părea orfan, iar ștergerea ar goli depozitul.
 */
export async function stergeOrfanii(db: Baza, fisiere: DepozitFisiere, o: OptiuniPotrivire = {}): Promise<Potrivire & { sterse: number }> {
  const p = await potrivire(db, fisiere, o);
  if (p.lipsa.length) {
    throw new Error(`${p.lipsa.length} rânduri din bază n-au obiectul în depozit (ex. ${p.lipsa[0]}): baza și depozitul nu par să fie perechea bună. N-am șters nimic.`);
  }
  if (p.chei === 0 && p.obiecte > 0) {
    throw new Error(`Baza nu cere niciun obiect, iar depozitul are ${p.obiecte}: baza și depozitul nu par să fie perechea bună. N-am șters nimic.`);
  }
  await fisiere.sterge(p.orfani.map((o) => o.cheie));
  return { ...p, sterse: p.orfani.length };
}

/** O cheie ca drum pe disc, fără să iasă din dosar. Cheile noastre sunt sigure; un obiect pus de altcineva poate să nu fie. */
function drum(dosar: string, cheie: string): string {
  const parti = cheie.split("/");
  if (!cheie || parti.some((x) => x === "" || x === "." || x === ".." || x.includes("\\"))) throw new Error(`Cheia „${cheie}” nu se poate scrie pe disc.`);
  return join(dosar, ...parti);
}

/** Tot depozitul pe disc, sub `dosar`, cu cheia ca drum. Ce e deja acolo, cu aceeași mărime, nu se mai aduce. */
export async function copiazaDepozitul(
  fisiere: DepozitFisiere, dosar: string, laObiect: (o: ObiectDepozit, adus: boolean) => void = () => undefined,
): Promise<{ aduse: number; erau: number; octeti: number }> {
  const r = { aduse: 0, erau: 0, octeti: 0 };
  for (const o of await fisiere.lista()) {
    const unde = drum(dosar, o.cheie);
    const pe = await stat(unde).catch(() => null);
    if (pe?.isFile() && pe.size === o.marime) { r.erau++; laObiect(o, false); continue; }
    const octeti = await fisiere.ia(o.cheie);
    await mkdir(join(unde, ".."), { recursive: true });
    await writeFile(unde, octeti);
    r.aduse++; r.octeti += octeti.length; laObiect(o, true);
  }
  return r;
}

/**
 * Tot depozitul în alt depozit (copia săptămânală de pe Render, `docs/productie.md`): ce lipsește din țintă, sau e
 * acolo cu altă mărime, se aduce; **din țintă nu se șterge niciodată nimic**. Fiindcă obiectele nu se rescriu, ținta
 * strânge tot ce a trecut vreodată prin depozit, și ce s-a șters între timp din aplicație. Tipul nu contează, ca la
 * restaurare: serverul trimite tipul ținut pe rând.
 */
export async function copiazaInDepozit(
  sursa: DepozitFisiere, tinta: DepozitFisiere, laObiect: (o: ObiectDepozit, adus: boolean) => void = () => undefined,
): Promise<{ aduse: number; erau: number; octeti: number }> {
  if (sursa.unde === tinta.unde) throw new Error(`Copia s-ar face în același depozit (${sursa.unde}).`);
  const are = new Map((await tinta.lista()).map((o) => [o.cheie, o.marime]));
  const r = { aduse: 0, erau: 0, octeti: 0 };
  for (const o of await sursa.lista()) {
    if (o.cheie.startsWith("_proba/")) continue;
    if (are.get(o.cheie) === o.marime) { r.erau++; laObiect(o, false); continue; }
    const octeti = await sursa.ia(o.cheie);
    await tinta.pune(o.cheie, octeti, "application/octet-stream");
    r.aduse++; r.octeti += octeti.length; laObiect(o, true);
  }
  return r;
}

async function* fisiereDin(dosar: string): AsyncGenerator<string> {
  for (const e of await readdir(dosar, { withFileTypes: true })) {
    const p = join(dosar, e.name);
    if (e.isDirectory()) yield* fisiereDin(p);
    else if (e.isFile()) yield p;
  }
}

/**
 * Pune înapoi, din copie, ce lipsește din depozit; ce e acolo nu se atinge. Tipul
 * nu contează: serverul trimite fișierul cu tipul ținut pe rând, nu cu al obiectului.
 */
export async function restaureazaDepozitul(fisiere: DepozitFisiere, dosar: string): Promise<{ puse: number; erau: number }> {
  const are = new Set((await fisiere.lista()).map((o) => o.cheie));
  const r = { puse: 0, erau: 0 };
  for await (const p of fisiereDin(dosar)) {
    const cheie = relative(dosar, p).split(sep).join("/");
    if (are.has(cheie)) { r.erau++; continue; }
    await fisiere.pune(cheie, await readFile(p), "application/octet-stream");
    r.puse++;
  }
  return r;
}
