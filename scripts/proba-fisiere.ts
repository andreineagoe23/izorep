/**
 * Proba fișierelor pe un server pornit (docs/plan-r2.md, Faza 5): câte un fișier
 * în fiecare din cele patru locuri (cererea, dosarul lucrării, factura de pe
 * șantier, poza din carnet), descărcat înapoi și comparat octet cu octet, apoi
 * lucrarea ștearsă de tot: descărcările dau 404, iar, cu depozitul în mediu
 * (`R2_*`, sau SeaweedFS local cu `--local`), obiectele nu mai sunt acolo.
 *
 *   npx tsx scripts/proba-fisiere.ts <adresa> [--firma isorad] [--local] [--lasa] [--beneficiar-nou]
 *
 * Contul: `IZOREP_PROBA_EMAIL` și `IZOREP_PROBA_PAROLA` din mediu. Lucrarea se
 * numește „PROBA FISIERE”, la un beneficiar care există deja (nu face unul nou).
 * `--lasa` nu o șterge (de șters din aplicație). `--beneficiar-nou`, pe o bază de probă fără beneficiari.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { depozitS3, optiuniDinMediu, S3_LOCAL, type DepozitFisiere } from "../src/server/depozit-fisiere.js";

const [adresa] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const firma = arg("--firma") ?? "isorad";
const LASA = process.argv.includes("--lasa");
const NOU = process.argv.includes("--beneficiar-nou");
const email = process.env["IZOREP_PROBA_EMAIL"];
const parola = process.env["IZOREP_PROBA_PAROLA"];
if (!adresa || !email || !parola) {
  console.error("Folosire: IZOREP_PROBA_EMAIL=… IZOREP_PROBA_PAROLA=… npx tsx scripts/proba-fisiere.ts <adresa> [--firma isorad] [--local] [--lasa] [--beneficiar-nou]");
  process.exit(2);
}
const DENUMIRI: Record<string, string> = { radoia: "RADOIA ISOLIRUNG SRL", isorad: "R&F ISORAD SYSTEM SRL" };
const RADACINA = new URL("..", import.meta.url).pathname;
const SURSE = {
  cerere: `${RADACINA}exemple-AI/exemplu-2-cladire-rezidential/1-cerere-de-oferta-ansamblu-demo-bloc-c2.xlsx`,
  oferta: `${RADACINA}exemple-AI/exemplu-2-cladire-rezidential/2-oferta-902-ansamblu-demo-bloc-c2.xlsx`,
  alOmului: `${RADACINA}exemple-AI/exemplu-2-cladire-rezidential/4-aviz-elastomer-si-saltele-DM-2611015.pdf`,
  factura: `${RADACINA}exemple-AI/exemplu-2-cladire-rezidential/5-factura-elastomer-si-saltele-DM-26110512.pdf`,
  poza: `${RADACINA}../attachments/santier/santier1.jpeg`,
};

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const T0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
let picate = 0;
const verifica = (cond: boolean, ce: string) => { if (!cond) picate++; log(cond ? "✓" : "✗ PICAT:", ce); };

let cookie = "";
async function cere(cale: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  const r = await fetch(adresa + cale, {
    method: init.method ?? "GET",
    headers: { "X-Izorep": "1", ...(cookie ? { Cookie: cookie } : {}), ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : null,
  });
  const pus = r.headers.get("set-cookie");
  if (pus) cookie = pus.split(";")[0]!;
  return r;
}
async function json<T = Record<string, unknown>>(cale: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await cere(cale, init);
  const text = await r.text();
  if (!r.ok) throw new Error(`${init.method ?? "GET"} ${cale}: ${r.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}
const octeti = async (cale: string) => { const r = await cere(cale); return { status: r.status, b: Buffer.from(await r.arrayBuffer()) }; };

const f = Object.fromEntries(await Promise.all(Object.entries(SURSE).map(async ([k, p]) => [k, await readFile(p)]))) as Record<keyof typeof SURSE, Buffer>;
// Fișierul omului, unic pe rulare: altfel, la beneficiar, se unește cu cel al unei probe vechi (aceeași amprentă).
f.alOmului = Buffer.concat([f.alOmului, Buffer.from(`\n% proba ${Date.now()}\n`)]);
const depozit: DepozitFisiere | null = process.argv.includes("--local") ? depozitS3(S3_LOCAL)
  : process.env["R2_ENDPOINT"] ? depozitS3(optiuniDinMediu()) : null;

await json("/api/intrare", { method: "POST", body: { email, parola } });
log("intrat", adresa);

const id = `proba-fisiere-${Date.now()}`;
const santierId = `${id}-santier`;
const ziua = new Date().toISOString();
let sters = false;
try {
  // Beneficiarul: unul care există deja pe firmă, ca proba să nu lase unul gol după ștergere.
  const dosare0 = await json<{ beneficiari: { id: string; firma: string; denumire: string }[] }>("/api/dosare");
  const gasit = dosare0.beneficiari.find((b) => b.firma === firma);
  if (!gasit && !NOU) throw new Error(`Firma ${firma} n-are niciun beneficiar: proba ar face unul nou (pe o bază de probă: --beneficiar-nou).`);
  const numeBen = gasit?.denumire ?? "PROBA BENEFICIAR";
  log("beneficiarul:", numeBen, gasit ? "" : "(nou)");

  // 1. Cererea, cu fișierul clientului.
  await json(`/api/cereri/${id}`, { method: "PUT", body: {
    id, nume: "PROBA FISIERE.xlsx", marime: f.cerere.length, cand: ziua, model: null, pozitii: 0, tarifate: 0, valoare: 0,
    extrase: [], editari: [], fisier: f.cerere.toString("base64"), antet: { firma },
  } });
  // 2. Oferta: face dosarul lucrării la beneficiar.
  const urm = await json<{ numar: string }>(`/api/oferte/urmatorul?firma=${firma}`);
  await json(`/api/cereri/${id}/oferte`, { method: "POST", body: { firma, continut: {
    linii: [], provenienta: {},
    antet: { serie: firma === "isorad" ? "ISO" : "RAD", numar: urm.numar, data: ziua.slice(0, 10), client: numeBen, obiectiv: "PROBA FISIERE" },
  } } });
  const dosare = await json<{ dosare: { id: string; cerere: string | null; beneficiar: string }[] }>("/api/dosare");
  const dosar = dosare.dosare.find((d) => d.cerere === id);
  const ben = { id: dosar?.beneficiar ?? "" };
  verifica(!!dosar, "dosarul lucrării, la beneficiarul existent");
  // 3. Oferta descărcată intră în dosar; 4. un fișier pus de om în același dosar.
  await json("/api/dosare/pastreaza", { method: "POST", body: { cerere: id, fel: "oferta", nume: "PROBA oferta.xlsx", fisier: f.oferta.toString("base64") } });
  const idOm = randomUUID();
  await json("/api/fisiere", { method: "POST", body: { id: idOm, beneficiar: ben.id, dosar: dosar!.id, nume: "PROBA al omului.pdf", fisier: f.alOmului.toString("base64") } });
  // 5. Șantierul și factura lui, cu PDF-ul atașat.
  await json(`/api/santiere/${santierId}`, { method: "PUT", body: {
    id: santierId, creat: ziua, denumire: "PROBA FISIERE", fisier: "PROBA FISIERE.xlsx", firma: DENUMIRI[firma], cerere: id, pozitii: [], situatii: [],
  } });
  const idDoc = randomUUID();
  await json("/api/facturi", { method: "POST", body: {
    id: `${id}-factura`, creat: ziua, santier: santierId, spre: santierId, firma: DENUMIRI[firma], furnizor: "PROBA furnizor",
    document: { tip: "factura", serie: "PROBA", numar: String(Date.now()), data: ziua }, curs: 5,
    linii: [{ id: `${id}-l1`, articol: { sistem: "accesoriu", denumire: "Bandă PROBA", um: "buc", grosime_mm: null, rand: null }, cantitate: 1, pret: { valoare: 1, moneda: "RON" } }],
    ids: [`${id}-m1`], atasat: { id: idDoc, nume: "PROBA factura.pdf", fisier: `data:application/pdf;base64,${f.factura.toString("base64")}` },
  } });
  // 6. Poza din carnet, pentru situația șantierului.
  await json("/api/masuratori", { method: "POST", body: { scop: "situatie", santierId, poza: `data:image/jpeg;base64,${f.poza.toString("base64")}`, randuri: [] } });

  // Id-urile, din ce ține serverul.
  const d = await json<Record<string, any>>("/api/date");
  const fis = (await json<{ fisiere: { id: string; dosar: string; fel: string; nume: string }[] }>("/api/dosare")).fisiere.filter((x) => x.dosar === dosar!.id);
  const ofertaInDosar = fis.find((x) => x.fel === "oferta");
  const doc = (d["depozit"]?.documente ?? []).find((x: { id: string }) => x.id === idDoc);
  const poze = (await json<{ poze: { id: string; santier: string }[] }>("/api/dosare")).poze;
  verifica(!!ofertaInDosar && fis.some((x) => x.id === idOm), "oferta și fișierul omului în dosar");
  verifica(!!doc, "factura atașată comenzii șantierului");

  const descarcari: [string, string, Buffer][] = [
    ["cererea", `/api/cereri/${id}/fisier`, f.cerere],
    ["oferta din dosar", `/api/fisiere/${ofertaInDosar?.id}`, f.oferta],
    ["fișierul omului", `/api/fisiere/${idOm}`, f.alOmului],
    ["factura", `/api/documente/${idDoc}`, f.factura],
  ];
  const poza = poze.find((p) => p.santier === santierId);
  verifica(!!poza, "poza din carnet, pe șantier");
  if (poza) descarcari.push(["poza din carnet", `/api/poze/${poza.id}`, f.poza]);
  for (const [ce, cale, asteptat] of descarcari) {
    const r = await octeti(cale);
    verifica(r.status === 200 && sha(r.b) === sha(asteptat), `${ce}: ${r.b.length} octeți, aceiași (sha256 ${sha(r.b).slice(0, 12)})`);
  }
  const cererea = await json<{ fisier: string }>(`/api/cereri/${id}`);
  verifica(sha(Buffer.from(cererea.fisier, "base64")) === sha(f.cerere), "cererea redeschisă: același fișier");

  if (LASA) { log("lăsată (--lasa):", id); process.exit(picate ? 1 : 0); }

  // Ștergerea de tot: totul pleacă, și din depozit.
  const s = await json<Record<string, unknown>>("/api/stergere", { method: "POST", body: { cerere: id } });
  sters = true;
  log("ștearsă:", JSON.stringify(s).slice(0, 200));
  // Fișierul pus de om nu e al lucrării: trece la beneficiar (`stergeDinDosare`), întreg. Îl șterge proba, ca omul.
  for (const [ce, cale, asteptat] of descarcari) {
    const r = await octeti(cale);
    if (cale.endsWith(idOm)) verifica(r.status === 200 && sha(r.b) === sha(asteptat), `${ce}: rămas la beneficiar, aceiași octeți`);
    else verifica(r.status === 404, `${ce}: 404 după ștergere`);
  }
  await json(`/api/fisiere/${idOm}`, { method: "DELETE" });
  verifica((await cere(`/api/fisiere/${idOm}`)).status === 404, "fișierul omului, șters de la beneficiar: 404");
  if (depozit) {
    // Obiectele pleacă după commit, fără ca ruta să aștepte: un pic de răbdare.
    const aleProbei = async () => (await depozit.lista()).filter((o) => ale.some((x) => o.cheie.split("/")[2] === x));
    const ale = [id, ofertaInDosar?.id, idOm, idDoc, poza?.id].filter((x): x is string => !!x);
    let dupa = await aleProbei();
    for (let i = 0; i < 10 && dupa.length; i++) { await new Promise((r) => setTimeout(r, 500)); dupa = await aleProbei(); }
    verifica(dupa.length === 0, `depozitul: niciun obiect al probei rămas (${dupa.length})`);
  } else log("depozitul nu e în mediu: obiectele rămase se văd cu `npm run fisiere-r2 -- --orfani`");
} catch (e) {
  picate++;
  console.error("EROARE:", e instanceof Error ? e.message : e);
  if (!sters && !LASA) {
    const r = await cere("/api/stergere", { method: "POST", body: { cerere: id } }).catch(() => null);
    log("curățat după eroare:", r?.status);
  }
}
log(picate ? `${picate} PICATE` : "totul a trecut");
process.exit(picate ? 1 : 0);
