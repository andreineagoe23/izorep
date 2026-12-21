/**
 * Planul v2, Faza 7 (D23), pe Postgres real: redeschiderea trece doar pe ruta
 * ei. Trigger-ul `santier_inchis` (0023) o refuză pe orice altă cale și nu lasă
 * nimic altceva să se schimbe sub aceeași setare.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bazaDisponibila } from "./conditii.js";
import { eq, sql } from "drizzle-orm";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR, type Baza } from "../src/db/client.js";
import { firma, santier, tenant } from "../src/db/schema.js";
import { ANTET_CSRF } from "../src/server/app.js";
import { serverCuCont } from "./cu-cont.js";
import type { DateComune } from "../src/server/contract.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import { cifreInchidere, miscariInchidere, stocSantier, type Destinatie, type Inchidere } from "../src/lucrari/inchidere.js";
import { articolDin, type Miscare } from "../src/stoc/registru.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele redeschiderii pe server");
const daca = () => (disponibila ? it : it.skip);

let tenantId = "";
let server: ReturnType<typeof serverCuCont>;

async function cere(cale: string, method = "GET", body?: unknown) {
  const r = await server.request(cale, {
    method, headers: { "content-type": "application/json", [ANTET_CSRF]: "1" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await r.text();
  return { status: r.status, corp: text ? JSON.parse(text) as unknown : null };
}
const date = async (): Promise<DateComune> => (await cere("/api/date")).corp as DateComune;
const planul = async (id: string): Promise<PlanSantier> => (await date()).planuri.find((p) => p.id === id)!;

beforeAll(async () => {
  if (!disponibila) return;
  const [t] = await prop.db.insert(tenant).values({ denumire: `F7R-${Date.now()}` }).returning();
  tenantId = t!.id;
  await caTenant(prop.db, tenantId, (tx) =>
    tx.insert(firma).values({ tenantId, cod: "radoia", denumire: "RADOIA ISOLIRUNG SRL", serieOferta: "RAD" }).then(() => undefined));
  server = serverCuCont({ db: app$.db, tenantId });
});

afterAll(async () => {
  if (disponibila && tenantId) await purjeazaTenant(prop.db, tenantId);
  await app$.inchide();
  await prop.inchide();
});

const ZI = "2026-12-01T08:00:00.000Z";
const vata = articolDin({ sistem: "vata_minerala", grosime_mm: 50, rand: 114 });
const plan = (id: string): PlanSantier => ({
  id, creat: ZI, denumire: `Hala ${id}`, client: "C", firma: "RADOIA ISOLIRUNG SRL", oferta: "", fisier: "t.xlsx",
  destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [{ nr: 1, denumire: "Vată 50 Di114", um: "ml", cantitate: 100, pretUnitar: 25.68, foc: false }], situatii: [],
});

async function misca(m: Omit<Miscare, "data" | "articol">): Promise<void> {
  expect((await cere("/api/miscari", "POST", { data: ZI, articol: vata, ...m })).status).toBe(200);
}
async function situatie(santierId: string, nr: number, cantitate: number): Promise<void> {
  const s = { id: `${santierId}-s${nr}`, nr, data: ZI, cantitati: { 1: cantitate } };
  expect((await cere(`/api/santiere/${santierId}/situatii`, "POST", s)).status).toBe(200);
  expect((await cere(`/api/santiere/${santierId}/situatii/${nr}/aprobata`, "POST", { id: s.id, cand: ZI, cantitati: s.cantitati })).status).toBe(200);
}
/** Corpul închiderii, cum îl face browserul. */
async function corpInchidere(santierId: string, unde: Destinatie, data: string, prefix: string) {
  const { miscari } = (await date()).depozit;
  const inc: Inchidere = {
    santier: santierId,
    inventar: stocSantier(miscari, santierId).map((s) => ({
      cheie: s.articol.cheie, scriptic: s.cantitate, numarat: s.cantitate, destinatii: [{ unde, cantitate: s.cantitate }],
    })),
  };
  let k = 0;
  return { inventar: inc.inventar, ids: miscariInchidere(inc, miscari, () => `${prefix}${++k}`, data).map((m) => m.id), data };
}
const inchide = (id: string, corp: unknown) => cere(`/api/santiere/${id}/inchide`, "POST", corp);
const redeschide = (id: string, inchis: string) => cere(`/api/santiere/${id}/redeschide`, "POST", { inchis });

const PRIMA = "2026-12-10T12:00:00.000Z";
const ADOUA = "2026-12-20T12:00:00.000Z";
const inapoi: Destinatie = { fel: "depozit", depozit: "central" };

describe("redeschiderea șantierului, pe server", () => {
  daca()("închis, redeschis, cu o situație nouă și închis iar: cifrele unui șantier închis o dată cu aceleași mișcări", async () => {
    expect((await cere("/api/santiere/S-RD", "PUT", plan("S-RD"))).status).toBe(200);
    await misca({ id: "rd-i1", tip: "intrare", cantitate: 100, spre: "S-RD", pret: { valoare: 7.5 } });
    await misca({ id: "rd-c1", tip: "consum", cantitate: 60, din: "S-RD" });
    await situatie("S-RD", 1, 60);
    const corp1 = await corpInchidere("S-RD", inapoi, PRIMA, "rd-a");
    expect((await inchide("S-RD", corp1)).corp).toEqual({ scrise: 1 });

    // Altă închidere decât cea de pe ecran, sau un șantier care nu există: refuz, rămâne închis.
    expect((await redeschide("S-RD", ADOUA)).status).toBe(409);
    expect((await redeschide("S-NIMIC", PRIMA)).status).toBe(404);
    expect((await planul("S-RD")).inchis).toBe(PRIMA);

    expect(await redeschide("S-RD", PRIMA)).toEqual({ status: 200, corp: { scrise: 1 } });
    expect((await planul("S-RD")).inchis).toBeUndefined();
    // Retrimise: redeschiderea nu mai are ce face, iar prima închidere, ajunsă iar, nu-l închide la loc.
    expect((await redeschide("S-RD", PRIMA)).corp).toEqual({ scrise: 0 });
    expect((await inchide("S-RD", corp1)).corp).toEqual({ scrise: 0 });
    expect((await planul("S-RD")).inchis).toBeUndefined();
    // Materialul a rămas unde a plecat: șantierul e gol, centralul are restul.
    const dupa = (await date()).depozit.miscari;
    expect(stocSantier(dupa, "S-RD")).toEqual([]);
    expect(stocSantier(dupa, "central").map((s) => s.cantitate)).toEqual([40]);

    await misca({ id: "rd-t1", tip: "transfer", cantitate: 40, din: "central", spre: "S-RD" });
    await misca({ id: "rd-c2", tip: "consum", cantitate: 30, din: "S-RD" });
    await situatie("S-RD", 2, 30);
    expect((await inchide("S-RD", await corpInchidere("S-RD", { fel: "furat" }, ADOUA, "rd-b"))).corp).toEqual({ scrise: 1 });
    expect((await planul("S-RD")).inchis).toBe(ADOUA);
    // O redeschidere întârziată, de pe prima închidere, nu-l mai deschide.
    expect((await redeschide("S-RD", PRIMA)).status).toBe(409);

    // Același drum al materialului pe un șantier închis o singură dată.
    expect((await cere("/api/santiere/S-RU", "PUT", plan("S-RU"))).status).toBe(200);
    await misca({ id: "ru-i1", tip: "intrare", cantitate: 100, spre: "S-RU", pret: { valoare: 7.5 } });
    await misca({ id: "ru-c1", tip: "consum", cantitate: 60, din: "S-RU" });
    await situatie("S-RU", 1, 60);
    await misca({ id: "ru-t0", tip: "transfer", cantitate: 40, din: "S-RU", spre: "central" });
    await misca({ id: "ru-t1", tip: "transfer", cantitate: 40, din: "central", spre: "S-RU" });
    await misca({ id: "ru-c2", tip: "consum", cantitate: 30, din: "S-RU" });
    await situatie("S-RU", 2, 30);
    expect((await inchide("S-RU", await corpInchidere("S-RU", { fel: "furat" }, ADOUA, "ru-b"))).status).toBe(200);

    const d = await date();
    const cifre = (id: string) => cifreInchidere(d.planuri.find((p) => p.id === id)!, [], d.depozit.miscari);
    expect(cifre("S-RD")).toEqual(cifre("S-RU"));
    expect(cifre("S-RD").cost.cost).toBe(750);
    expect(cifre("S-RD").pierderi).toBe(75);

    const jurnal = JSON.stringify((await cere("/api/jurnal")).corp);
    expect(jurnal).toContain("a redeschis șantierul");
  });

  daca()("trigger-ul: nicio altă cale nu redeschide, iar sub setare nu se schimbă nimic altceva", async () => {
    const id = "S-RT";
    for (const x of [id, "S-RT2"]) {
      expect((await cere(`/api/santiere/${x}`, "PUT", plan(x))).status).toBe(200);
      expect((await inchide(x, { inventar: [], ids: [], data: PRIMA })).status).toBe(200);
    }
    // Planul trimis din nou, fără `inchis`, nu e o redeschidere: identic, nu schimbă nimic.
    await cere(`/api/santiere/${id}`, "PUT", plan(id));
    expect((await planul(id)).inchis).toBe(PRIMA);

    /** Un UPDATE direct în bază, cu sau fără setare. */
    const direct = (setare: string | null, ce: Partial<typeof santier.$inferInsert>, pe = id, db: Baza = app$.db) =>
      caTenant(db, tenantId, async (tx) => {
        if (setare !== null) await tx.execute(sql`select set_config('app.redeschide_santier', ${setare}, true)`);
        await tx.update(santier).set(ce).where(eq(santier.id, pe));
      });
    const buna = `${tenantId}:${id}`;
    await expect(direct(null, { inchisLa: null })).rejects.toThrow();
    // Nici proprietarul bazei, fără setare.
    await expect(direct(null, { inchisLa: null }, id, prop.db)).rejects.toThrow();
    // Setarea altui șantier, a altei firme, sau doar id-ul.
    await expect(direct(buna, { inchisLa: null }, "S-RT2")).rejects.toThrow();
    await expect(direct(`00000000-0000-0000-0000-000000000000:${id}`, { inchisLa: null })).rejects.toThrow();
    await expect(direct(id, { inchisLa: null })).rejects.toThrow();
    // Cu setarea bună: altă dată de închidere, alt nume, alt plan, sau redeschidere cu altceva pe lângă.
    await expect(direct(buna, { inchisLa: new Date(ADOUA) })).rejects.toThrow();
    await expect(direct(buna, { denumire: "Alt nume" })).rejects.toThrow();
    await expect(direct(buna, { inchisLa: null, denumire: "Alt nume" })).rejects.toThrow();
    await expect(direct(buna, { inchisLa: null, plan: { pozitii: [] } })).rejects.toThrow();
    await expect(caTenant(app$.db, tenantId, async (tx) => {
      await tx.execute(sql`select set_config('app.redeschide_santier', ${buna}, true)`);
      await tx.delete(santier).where(eq(santier.id, id));
    })).rejects.toThrow();
    expect(await planul(id)).toMatchObject({ inchis: PRIMA, denumire: `Hala ${id}` });

    // Setarea e locală tranzacției: după o redeschidere reușită, următoarea fără ea e refuzată.
    await direct(buna, { inchisLa: null });
    expect((await planul(id)).inchis).toBeUndefined();
    await expect(direct(null, { inchisLa: null }, "S-RT2")).rejects.toThrow();
    expect((await planul("S-RT2")).inchis).toBe(PRIMA);
  });
});
