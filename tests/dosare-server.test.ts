/**
 * Beneficiarii și dosarele (plan v2, Faza 4, migrarea 0021), pe Postgres real:
 * același beneficiar la două lucrări, câte unul la fiecare firmă, documentul
 * octet cu octet și o singură dată, unirea, ștergerea lucrării care nu pierde
 * fișierele omului, și izolarea (RLS) pe toate cele trei tabele.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { bazaDisponibila } from "./conditii.js";
import { serverCuCont } from "./cu-cont.js";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR } from "../src/db/client.js";
import { beneficiar, dosar, firma, fisier, tenant } from "../src/db/schema.js";
import { ANTET_CSRF } from "../src/server/app.js";
import { dosareleLucrarilor } from "../src/server/dosare.js";
import type { DateComune } from "../src/server/contract.js";
import type { StareDosare } from "../src/lucrari/dosare.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele dosarelor pe server");
const daca = () => (disponibila ? it : it.skip);

const tenanti: string[] = [];
let server: ReturnType<typeof serverCuCont>;
let strain: ReturnType<typeof serverCuCont>;
let tenantId = "";
let tenantStrain = "";

async function cere(cale: string, init: { method?: string; body?: unknown; la?: ReturnType<typeof serverCuCont> } = {}) {
  const r = await (init.la ?? server).request(cale, {
    method: init.method ?? "GET", headers: { "content-type": "application/json", [ANTET_CSRF]: "1" },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await r.text();
  return { status: r.status, corp: text ? JSON.parse(text) as unknown : null };
}
const stare = async (la = server): Promise<StareDosare> => (await cere("/api/dosare", { la })).corp as StareDosare;

async function tenantNou(nume: string): Promise<string> {
  const [t] = await prop.db.insert(tenant).values({ denumire: `${nume}-${Date.now()}` }).returning();
  tenanti.push(t!.id);
  await caTenant(prop.db, t!.id, (tx) => tx.insert(firma).values([
    { tenantId: t!.id, cod: "radoia", denumire: "RADOIA ISOLIRUNG SRL", serieOferta: "RAD" },
    { tenantId: t!.id, cod: "isorad", denumire: "R&F ISORAD SYSTEM SRL", serieOferta: "ISO" },
  ]).then(() => undefined));
  return t!.id;
}

beforeAll(async () => {
  if (!disponibila) return;
  tenantId = await tenantNou("DO-A");
  tenantStrain = await tenantNou("DO-B");
  server = serverCuCont({ db: app$.db, tenantId });
  strain = serverCuCont({ db: app$.db, tenantId: tenantStrain });
});

afterAll(async () => {
  if (disponibila) for (const t of tenanti) await purjeazaTenant(prop.db, t);
  await app$.inchide();
  await prop.inchide();
});

const ZI = "2026-12-21T08:00:00.000Z";
const CERERE = Buffer.from("fisierul clientului");
async function cerere(id: string, la = server): Promise<void> {
  const corp = {
    id, nume: `${id}.xlsx`, marime: CERERE.length, cand: ZI, model: null, pozitii: 1, tarifate: 1, valoare: 0,
    extrase: [], editari: [], fisier: CERERE.toString("base64"),
  };
  expect((await cere(`/api/cereri/${id}`, { method: "PUT", body: corp, la })).status).toBe(200);
}
async function oferta(id: string, numar: string, client: string, obiectiv: string, cod = "radoia", la = server): Promise<void> {
  const serie = cod === "radoia" ? "RAD" : "ISO";
  const continut = { linii: [], antet: { serie, numar, data: "21.12.2026", client, obiectiv }, provenienta: {} };
  expect((await cere(`/api/cereri/${id}/oferte`, { method: "POST", body: { firma: cod, continut }, la })).status).toBe(200);
}
const xlsx = (text: string): Buffer => Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from(`xl/workbook.xml ${text}`), Buffer.from([0, 255, 128])]);
const pdf = (text: string): Buffer => Buffer.from(`%PDF-1.7 ${text}`);
const pastreaza = (c: string, fel: string, document: string, continut: Buffer) => cere("/api/dosare/pastreaza", {
  method: "POST", body: { cerere: c, fel, document, nume: `Oferta ${document}.xlsx`, fisier: continut.toString("base64") },
});
const pune = (id: string, unde: { beneficiar: string; dosar?: string }, nume: string, continut: Buffer) =>
  cere("/api/fisiere", { method: "POST", body: { id, ...unde, nume, fisier: continut.toString("base64") } });
const dosarul = (st: StareDosare, c: string) => st.dosare.find((d) => d.cerere === c)!;

describe("dosarele, pe server", () => {
  daca()("două lucrări pentru același beneficiar ajung la el, pe firma lor; cu lucrări la ambele firme, apare la amândouă", async () => {
    for (const id of ["C-1", "C-2", "C-3"]) await cerere(id);
    await oferta("C-1", "1", "Nisal", "Hala Nord");
    await oferta("C-2", "2", "S.C. NISAL S.R.L.", "Hala Sud");
    await oferta("C-3", "3", "Nisal SRL", "Hala Est", "isorad");
    const st = await stare();
    expect(st.beneficiari.map((b) => b.firma).sort()).toEqual(["isorad", "radoia"]);
    const radoia = st.beneficiari.find((b) => b.firma === "radoia")!;
    expect(radoia.denumire).toBe("Nisal");
    expect(st.dosare.filter((d) => d.beneficiar === radoia.id).map((d) => d.nume).sort()).toEqual(["Hala Nord", "Hala Sud"]);
    // Aceeași listă și în datele comune, fără conținut.
    const comune = (await cere("/api/date")).corp as DateComune;
    expect(comune.dosare?.dosare).toHaveLength(3);
  });

  daca()("documentul descărcat e cel din dosar, octet cu octet, o singură dată, mereu ca atașament", async () => {
    const doc = xlsx("oferta");
    expect((await pastreaza("C-1", "oferta", "1", doc)).corp).toEqual({ rezultat: "pus" });
    expect((await pastreaza("C-1", "oferta", "1", doc)).corp).toEqual({ rezultat: "era" });
    expect((await pastreaza("C-1", "oferta", "2", xlsx("alta"))).corp).toEqual({ rezultat: "pus" });
    const st = await stare();
    const ale = st.fisiere.filter((f) => f.dosar === dosarul(st, "C-1").id);
    expect(ale).toHaveLength(2);
    const r = await server.request(`/api/fisiere/${ale[0]!.id}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(Buffer.from(await r.arrayBuffer()).equals(doc)).toBe(true);
    const c = await server.request("/api/cereri/C-1/fisier");
    expect(c.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(Buffer.from(await c.arrayBuffer()).equals(CERERE)).toBe(true);
  });

  daca()("fișierele și dosarele omului: refuzuri, duplicate, redenumire, ștergere doar goale", async () => {
    let st = await stare();
    const b = st.beneficiari.find((x) => x.firma === "radoia")!.id;
    const d1 = dosarul(st, "C-1").id;
    expect((await pune("f-html", { beneficiar: b }, "x.html", Buffer.from("<html>"))).status).toBe(400);
    expect((await pune("f-svg", { beneficiar: b }, "x.pdf", Buffer.from("<svg onload=alert(1)>"))).status).toBe(400);
    expect((await pune("f-1", { beneficiar: b, dosar: d1 }, "plan.pdf", pdf("plan"))).corp).toEqual({ rezultat: "pus" });
    expect((await pune("f-2", { beneficiar: b, dosar: d1 }, "plan.pdf", pdf("plan"))).corp).toEqual({ rezultat: "era" });

    expect((await cere("/api/dosare", { method: "POST", body: { id: "D-om", beneficiar: b, nume: "Contracte" } })).status).toBe(200);
    expect((await cere("/api/dosare", { method: "POST", body: { id: "D-om2", beneficiar: b, nume: " contracte " } })).status).toBe(409);
    expect((await cere("/api/dosare", { method: "POST", body: { id: "D-sub", beneficiar: b, parinte: d1, nume: "Planuri" } })).status).toBe(200);
    expect((await cere("/api/dosare", { method: "POST", body: { id: "D-3", beneficiar: b, parinte: "D-om", nume: "Prea adânc" } })).status).toBe(400);
    expect((await cere("/api/dosare/D-om", { method: "PUT", body: { nume: "Contracte vechi" } })).status).toBe(200);
    expect((await cere(`/api/dosare/${d1}`, { method: "PUT", body: { nume: "Altfel" } })).status).toBe(409);
    expect((await cere(`/api/dosare/${d1}`, { method: "DELETE" })).status).toBe(409);
    expect((await pune("f-3", { beneficiar: b, dosar: "D-om" }, "contract.pdf", pdf("contract"))).status).toBe(200);
    expect((await cere("/api/dosare/D-om", { method: "DELETE" })).status).toBe(409);
    expect((await cere("/api/fisiere/f-3", { method: "DELETE" })).status).toBe(200);
    expect((await cere("/api/dosare/D-om", { method: "DELETE" })).status).toBe(200);
    st = await stare();
    expect(st.dosare.map((d) => d.id)).not.toContain("D-om");
  });

  daca()("documentul aplicației nu se șterge și nu se schimbă, nici ocolind aplicația", async () => {
    const st = await stare();
    const f = st.fisiere.find((x) => x.fel === "oferta")!;
    expect((await cere(`/api/fisiere/${f.id}`, { method: "DELETE" })).status).toBe(409);
    await expect(caTenant(app$.db, tenantId, (tx) => tx.execute(sql`delete from fisier where id = ${f.id}`))).rejects.toThrow();
    await expect(caTenant(app$.db, tenantId, (tx) => tx.execute(sql`update fisier set nume = 'altul' where id = ${f.id}`))).rejects.toThrow();
  });

  daca()("izolarea: altă firmă-client nu vede și nu atinge nimic, pe niciunul din cele trei tabele", async () => {
    const st = await stare();
    const f = st.fisiere[0]!;
    expect(await stare(strain)).toEqual({ beneficiari: [], dosare: [], fisiere: [], poze: [] });
    expect((await strain.request(`/api/fisiere/${f.id}`)).status).toBe(404);
    expect((await strain.request("/api/cereri/C-1/fisier")).status).toBe(404);
    expect((await cere("/api/fisiere", {
      la: strain, method: "POST", body: { id: "furt", beneficiar: f.beneficiar, nume: "a.pdf", fisier: pdf("a").toString("base64") },
    })).status).toBe(404);
    for (const t of [beneficiar, dosar, fisier]) {
      // Fără niciun `where`: izolarea e în bază.
      expect((await caTenant(app$.db, tenantStrain, (tx) => tx.select().from(t))).length).toBe(0);
      expect((await caTenant(app$.db, tenantId, (tx) => tx.select().from(t))).length).toBeGreaterThan(0);
      expect((await app$.db.select().from(t)).length).toBe(0);
    }
    const [firmaMea] = await caTenant(app$.db, tenantId, (tx) => tx.select().from(firma));
    await expect(caTenant(app$.db, tenantStrain, (tx) => tx.insert(beneficiar).values({
      tenantId, id: "strecurat", firmaId: firmaMea!.id, denumire: "X", cheie: "X",
    }))).rejects.toThrow();
    // Același beneficiar la altă firmă-client e al ei, nu al nostru.
    await cerere("C-1", strain);
    await oferta("C-1", "1", "Nisal", "Alt obiectiv", "radoia", strain);
    const alStrainului = await stare(strain);
    expect(alStrainului.beneficiari).toHaveLength(1);
    expect(st.beneficiari.map((b) => b.id)).not.toContain(alStrainului.beneficiari[0]!.id);
  });

  daca()("beneficiarul scris altfel pe versiunea următoare: dosarul îl urmează, iar cel rămas gol pleacă", async () => {
    await cerere("C-4");
    await oferta("C-4", "4", "Nisla", "Hala Vest");
    await pastreaza("C-4", "oferta", "1", xlsx("vest"));
    await oferta("C-4", "4", "Transavia", "Hala Vest 2");
    const st = await stare();
    const d = dosarul(st, "C-4");
    expect(d.nume).toBe("Hala Vest 2");
    expect(st.beneficiari.find((b) => b.id === d.beneficiar)?.denumire).toBe("Transavia");
    expect(st.fisiere.filter((f) => f.dosar === d.id).map((f) => f.beneficiar)).toEqual([d.beneficiar]);
    expect(st.beneficiari.map((b) => b.denumire)).not.toContain("Nisla");
  });

  daca()("unirea: totul trece la cel ales, iar o ofertă nouă pe numele vechi ajunge tot la el", async () => {
    let st = await stare();
    const nisal = st.beneficiari.find((b) => b.firma === "radoia" && b.denumire === "Nisal")!.id;
    const transavia = st.beneficiari.find((b) => b.denumire === "Transavia")!.id;
    const isorad = st.beneficiari.find((b) => b.firma === "isorad")!.id;
    expect((await cere(`/api/beneficiari/${transavia}/unire`, { method: "POST", body: { cu: isorad } })).status).toBe(400);
    expect((await cere(`/api/beneficiari/${transavia}/unire`, { method: "POST", body: { cu: nisal } })).status).toBe(200);
    st = await stare();
    expect(st.beneficiari.map((b) => b.id)).not.toContain(transavia);
    expect(dosarul(st, "C-4").beneficiar).toBe(nisal);
    await cerere("C-5");
    await oferta("C-5", "5", "TRANSAVIA SRL", "Hala Noua");
    expect(dosarul(await stare(), "C-5").beneficiar).toBe(nisal);
  });

  daca()("„Șterge lucrarea”: dosarul și documentele aplicației pleacă, fișierele omului trec la beneficiar", async () => {
    let st = await stare();
    const d1 = dosarul(st, "C-1");
    expect((await pune("f-sub", { beneficiar: d1.beneficiar, dosar: "D-sub" }, "etaj.pdf", pdf("etaj"))).status).toBe(200);
    expect((await cere("/api/stergere", { method: "POST", body: { cerere: "C-1" } })).status).toBe(200);
    st = await stare();
    expect(st.dosare.some((d) => d.cerere === "C-1")).toBe(false);
    expect(st.fisiere.filter((f) => f.fel !== "incarcat" && f.dosar === d1.id)).toEqual([]);
    const plan = st.fisiere.find((f) => f.id === "f-1")!;
    expect(plan.beneficiar).toBe(d1.beneficiar);
    expect(plan.dosar).toBeUndefined();
    // Dosarul făcut de om în cel al lucrării trece și el la beneficiar, cu ce are în el.
    const sub = st.dosare.find((d) => d.id === "D-sub")!;
    expect(sub.beneficiar).toBe(d1.beneficiar);
    expect(sub.parinte).toBeUndefined();
    expect(st.fisiere.find((f) => f.id === "f-sub")?.dosar).toBe("D-sub");
    const r = await server.request("/api/fisiere/f-1");
    expect(Buffer.from(await r.arrayBuffer()).equals(pdf("plan"))).toBe(true);
    expect(dosarul(st, "C-2")).toBeDefined();
  });

  daca()("dosarele ofertelor vechi se fac o dată; a doua rulare nu mai face nimic", async () => {
    // Ca ofertele de dinainte de 0021: oferta există, dosarul nu.
    await caTenant(app$.db, tenantId, (tx) => tx.execute(sql`delete from dosar where cerere_id = 'C-2'`));
    const ctx = { tenantId, utilizatorId: null };
    const intai = await caTenant(app$.db, tenantId, (tx) => dosareleLucrarilor(tx, ctx));
    expect(intai.filter((r) => r.fel === "facut").map((r) => r.nume)).toEqual(["Hala Sud"]);
    const apoi = await caTenant(app$.db, tenantId, (tx) => dosareleLucrarilor(tx, ctx));
    expect(apoi.every((r) => r.fel === "era")).toBe(true);
    expect(apoi).toHaveLength(intai.length);
  });

  daca()("mărimea datelor se poate citi", async () => {
    const m = (await cere("/api/marime")).corp as { total: number; baza: number; separat: number; dosare: number; fisiere: number };
    expect(m.baza).toBeGreaterThan(1_000_000);
    // Fișierele scrise de server stau în depozit: se adună la bază, cel puțin cât cele din dosare.
    expect(m.separat).toBeGreaterThanOrEqual(m.dosare);
    expect(m.total).toBe(m.baza + m.separat);
    expect(m.dosare).toBeGreaterThan(0);
    expect(m.fisiere).toBeGreaterThan(0);
  });
});
