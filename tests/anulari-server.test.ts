/**
 * Planul v2, Faza 9, pe Postgres real: pașii înapoi pe situație (0024) trec doar
 * pe rutele lor, iar „Anulează recepția” stornează tot documentul odată, cu
 * refuz la sold negativ și pe șantierul închis. Partea pură: `anulari.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bazaDisponibila } from "./conditii.js";
import { and, eq, sql } from "drizzle-orm";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR, type Baza } from "../src/db/client.js";
import { firma, situatie, tenant } from "../src/db/schema.js";
import { ANTET_CSRF } from "../src/server/app.js";
import { serverCuCont } from "./cu-cont.js";
import type { DateComune } from "../src/server/contract.js";
import type { NecesarLucrare } from "../web/depozit-local.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import type { MaterialNecesar } from "../src/stoc/necesar.js";
import { consumSituatie } from "../src/stoc/consum.js";
import { stocSantier } from "../src/lucrari/inchidere.js";
import { articolDin } from "../src/stoc/registru.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele anulărilor pe server");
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
  const [t] = await prop.db.insert(tenant).values({ denumire: `F9-${Date.now()}` }).returning();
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
const tub: MaterialNecesar = {
  cheie: "vata_minerala|tub|50|114", sistem: "vata_minerala", grosime_mm: 50, rand: 114, categorie: "tub",
  ml: 100, m2: 0, piese: 0, piesePresupuse: 0, pierdere: 0, pozitii: 1,
  pePozitie: [{ pozitie: 1, peUnitate: 1 }], valoareOferta: 2568,
};
const plan = (id: string): PlanSantier => ({
  id, creat: ZI, denumire: `Hala ${id}`, client: "C", firma: "RADOIA ISOLIRUNG SRL", oferta: "", fisier: "t.xlsx",
  destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [{ nr: 1, denumire: "Vată 50 Di114", um: "ml", cantitate: 100, pretUnitar: 25.68, foc: false }], situatii: [],
});
const necesarul = (santier: string): NecesarLucrare => ({
  id: `n-${santier}`, creat: ZI, fisier: `${santier}.xlsx`, obiectiv: santier, santier, materiale: [tub], faraNecesar: 0,
});
async function santierNou(id: string, cuMaterial = true): Promise<void> {
  expect((await cere(`/api/santiere/${id}`, "PUT", plan(id))).status).toBe(200);
  if (!cuMaterial) return;
  expect((await cere(`/api/necesare/n-${id}`, "PUT", necesarul(id))).status).toBe(200);
  expect((await cere("/api/miscari", "POST", { id: `${id}-i1`, data: ZI, tip: "intrare", articol: articolDin(tub), cantitate: 120, spre: id })).status).toBe(200);
}
const sitId = (santier: string, nr: number) => `${santier}-s${nr}`;
async function situatieNoua(santier: string, nr: number, cantitate: number): Promise<void> {
  const s = { id: sitId(santier, nr), nr, data: ZI, cantitati: { 1: cantitate } };
  expect((await cere(`/api/santiere/${santier}/situatii`, "POST", s)).status).toBe(200);
}
const trimisa = (santier: string, nr: number) =>
  cere(`/api/santiere/${santier}/situatii/${nr}/trimisa`, "POST", { id: sitId(santier, nr), cand: ZI });
const aprobata = (santier: string, nr: number, cantitate: number) =>
  cere(`/api/santiere/${santier}/situatii/${nr}/aprobata`, "POST", { id: sitId(santier, nr), cand: ZI, cantitati: { 1: cantitate } });
const netrimisa = (santier: string, nr: number, id = sitId(santier, nr)) =>
  cere(`/api/santiere/${santier}/situatii/${nr}/netrimisa`, "POST", { id });
const neaprobata = (santier: string, nr: number, id = sitId(santier, nr)) =>
  cere(`/api/santiere/${santier}/situatii/${nr}/neaprobata`, "POST", { id, cand: "2026-12-02T08:00:00.000Z" });

describe("pașii înapoi pe situație, pe server", () => {
  daca()("„Nu am trimis-o încă” și „Anulează aprobarea”, cu consumul stornat și rescris la reaprobare", async () => {
    const S = "S-AN";
    await santierNou(S);
    await situatieNoua(S, 1, 40);
    expect((await trimisa(S, 1)).status).toBe(200);

    expect(await netrimisa(S, 1)).toEqual({ status: 200, corp: { ok: true, scrise: 1 } });
    expect(await netrimisa(S, 1)).toEqual({ status: 200, corp: { ok: true, scrise: 0 } });
    let s = (await planul(S)).situatii[0]!;
    expect(s.stare).toBe("de_trimis");
    expect(s.trimisa).toBeUndefined();
    // Alt id (situația altcuiva): refuz.
    expect((await netrimisa(S, 1, "alt-id")).status).toBe(409);

    expect((await trimisa(S, 1)).status).toBe(200);
    expect((await aprobata(S, 1, 40)).corp).toEqual({ ok: true, consum: 1 });
    // Pe una aprobată, „Nu am trimis-o încă” nu are sens.
    expect((await netrimisa(S, 1)).status).toBe(409);
    expect((await neaprobata(S, 1, "alt-id")).status).toBe(409);

    expect(await neaprobata(S, 1)).toEqual({ status: 200, corp: { ok: true, storno: 1 } });
    expect(await neaprobata(S, 1)).toEqual({ status: 200, corp: { ok: true, storno: 0 } });
    let d = await date();
    s = d.planuri.find((p) => p.id === S)!.situatii[0]!;
    expect(s).toMatchObject({ stare: "trimisa", trimisa: ZI, cantitati: { 1: 40 } });
    expect(s.aprobata).toBeUndefined();
    expect(consumSituatie(d.depozit.miscari, s.id)).toEqual([]);
    expect(stocSantier(d.depozit.miscari, S).map((x) => x.cantitate)).toEqual([120]);
    const storno = d.depozit.miscari.find((m) => m.anuleaza);
    expect(storno?.nota).toBe("anulează consumul situației nr. 1, aprobarea anulată");

    // Reaprobată, tăiată: consumul nou se scrie (alt id decât cel stornat), o singură dată.
    expect((await aprobata(S, 1, 30)).corp).toEqual({ ok: true, consum: 1 });
    expect((await aprobata(S, 1, 30)).corp).toEqual({ ok: true, consum: 0 });
    d = await date();
    expect(consumSituatie(d.depozit.miscari, sitId(S, 1)).map((x) => x.cantitate)).toEqual([30]);
    expect(d.depozit.miscari.filter((m) => m.situatieId === sitId(S, 1) && !m.anuleaza).map((m) => m.id).sort())
      .toEqual([`consum-${S}-${sitId(S, 1)}-${tub.cheie}`, `consum-${S}-${sitId(S, 1)}-${tub.cheie}-2`]);
    expect(stocSantier(d.depozit.miscari, S).map((x) => x.cantitate)).toEqual([90]);

    // Cu o situație după ea, aprobarea primei nu se mai anulează.
    await situatieNoua(S, 2, 20);
    expect((await aprobata(S, 2, 20)).status).toBe(200);
    expect((await neaprobata(S, 1)).status).toBe(409);
    expect((await neaprobata(S, 2)).corp).toEqual({ ok: true, storno: 1 });

    const jurnal = JSON.stringify((await cere("/api/jurnal")).corp);
    expect(jurnal).toContain("a pus situația înapoi la");
    expect(jurnal).toContain("a anulat aprobarea situației");
  });

  daca()("pe șantierul închis, nimic nu se întoarce", async () => {
    const S = "S-AI";
    await santierNou(S, false);
    await situatieNoua(S, 1, 10);
    expect((await aprobata(S, 1, 10)).status).toBe(200);
    expect((await cere(`/api/santiere/${S}/inchide`, "POST", { inventar: [], ids: [], data: ZI })).status).toBe(200);
    expect((await neaprobata(S, 1)).status).toBe(409);
    expect((await planul(S)).situatii[0]!.stare).toBe("aprobata");
  });

  daca()("trigger-ul: drumul înapoi doar cu setarea pe exact situația, și doar starea cu datele ei", async () => {
    const S = "S-AT";
    await santierNou(S, false);
    await situatieNoua(S, 1, 10);
    expect((await aprobata(S, 1, 10)).status).toBe(200);
    await situatieNoua(S, 2, 10);
    expect((await trimisa(S, 2)).status).toBe(200);

    /** Un UPDATE direct în bază, cu sau fără setare. */
    const direct = (setare: string | null, ce: Partial<typeof situatie.$inferInsert>, nr: number, db: Baza = app$.db) =>
      caTenant(db, tenantId, async (tx) => {
        if (setare !== null) await tx.execute(sql`select set_config('app.situatie_inapoi', ${setare}, true)`);
        await tx.update(situatie).set(ce).where(and(eq(situatie.santierId, S), eq(situatie.nr, nr)));
      });
    const buna = (nr: number) => `${tenantId}:${S}:${sitId(S, nr)}`;
    const inapoi = { stare: "de_trimis", trimisaLa: null } as const;

    // Fără setare, cu setarea altei situații, a altui șantier sau a altei firme: refuz.
    await expect(direct(null, inapoi, 2)).rejects.toThrow();
    await expect(direct(null, inapoi, 2, prop.db)).rejects.toThrow();
    await expect(direct(buna(1), inapoi, 2)).rejects.toThrow();
    await expect(direct(`${tenantId}:S-ALT:${sitId(S, 2)}`, inapoi, 2)).rejects.toThrow();
    await expect(direct(`00000000-0000-0000-0000-000000000000:${S}:${sitId(S, 2)}`, inapoi, 2)).rejects.toThrow();
    // Cu setarea bună: data trimiterii rămasă, altceva schimbat odată, sau pas greșit.
    await expect(direct(buna(2), { stare: "de_trimis" }, 2)).rejects.toThrow();
    await expect(direct(buna(2), { ...inapoi, cantitati: { 1: 5 } }, 2)).rejects.toThrow();
    await expect(direct(buna(2), { ...inapoi, nota: "alta" }, 2)).rejects.toThrow();
    // Aprobarea primei nu se anulează: după ea e alta.
    await expect(direct(buna(1), { stare: "trimisa", aprobataLa: null }, 1)).rejects.toThrow();
    // Aprobată → de trimis dintr-odată, nici atât.
    await expect(direct(buna(1), { stare: "de_trimis", aprobataLa: null, trimisaLa: null }, 1)).rejects.toThrow();
    expect((await planul(S)).situatii.map((x) => x.stare)).toEqual(["aprobata", "trimisa"]);

    // Cu setarea bună și doar starea: trece. Setarea e locală tranzacției.
    await direct(buna(2), inapoi, 2);
    expect((await planul(S)).situatii[1]).toMatchObject({ stare: "de_trimis" });
    await direct(null, { stare: "trimisa", trimisaLa: new Date(ZI) }, 2);
    await expect(direct(null, inapoi, 2)).rejects.toThrow();
  });
});

describe("„Anulează recepția”, pe server", () => {
  const cochilie = articolDin({ sistem: "vata_minerala", grosime_mm: 50, rand: 140 });
  const ciorna = (id: string, santier: string) => ({
    id, creat: "2026-12-01T10:00:00.000Z", furnizor: "Isoline", firma: "RADOIA ISOLIRUNG SRL",
    santier, spre: santier, linii: [{ id: "L1", articol: cochilie, cantitate: 100 }],
  });
  const document = (numar: string, tip: "aviz" | "factura" = "aviz") => ({ tip, serie: "CS", numar, data: "2026-12-02" });
  async function comandaPrimita(id: string, santier: string, numar: string, idIntrare: string, tip: "aviz" | "factura" = "aviz"): Promise<void> {
    expect((await cere(`/api/comenzi/${id}`, "PUT", ciorna(id, santier))).status).toBe(200);
    expect((await cere(`/api/comenzi/${id}/trimite`, "POST", { cand: "2026-12-01T10:05:00.000Z" })).status).toBe(200);
    expect((await cere(`/api/comenzi/${id}/receptii`, "POST", {
      document: document(numar, tip), linii: [{ linie: "L1", cantitate: 100 }], ids: [idIntrare], data: "2026-12-02T08:00:00.000Z",
    })).corp).toEqual({ scrise: 1 });
  }
  const anuleaza = (id: string, numar: string, ids: string[], tip: "aviz" | "factura" = "aviz") =>
    cere(`/api/comenzi/${id}/receptii/anulare`, "POST", { document: { tip, serie: "CS", numar }, ids, data: "2026-12-03T08:00:00.000Z" });

  daca()("tot documentul, odată; retrimisă, 0; recepția anulată nu se mai anulează", async () => {
    await santierNou("S-AR", false);
    await comandaPrimita("co-ar", "S-AR", "100", "ar-i1");
    // Numărul scris cu zerouri în față e același document.
    expect(await anuleaza("co-ar", "0100", ["ar-s1"])).toEqual({ status: 200, corp: { scrise: 1 } });
    expect(await anuleaza("co-ar", "100", ["ar-s1"])).toEqual({ status: 200, corp: { scrise: 0 } });
    expect((await anuleaza("co-ar", "100", ["ar-s2"])).status).toBe(409);
    const d = await date();
    expect(stocSantier(d.depozit.miscari, "S-AR")).toEqual([]);
    expect(d.depozit.miscari.find((m) => m.id === "ar-s1")).toMatchObject({ anuleaza: "ar-i1", tip: "intrare", spre: "S-AR", cantitate: 100 });
    expect(JSON.stringify((await cere("/api/jurnal")).corp)).toContain("a anulat o recepție");
    // Marfa poate veni din nou pe aceeași comandă.
    expect((await cere("/api/comenzi/co-ar/receptii", "POST", {
      document: document("101"), linii: [{ linie: "L1", cantitate: 100 }], ids: ["ar-i2"], data: "2026-12-04T08:00:00.000Z",
    })).corp).toEqual({ scrise: 1 });
  });

  daca()("refuz la sold negativ: o parte din marfă s-a mutat", async () => {
    await santierNou("S-AN2", false);
    await comandaPrimita("co-an2", "S-AN2", "200", "an2-i1");
    expect((await cere("/api/miscari", "POST", {
      id: "an2-t1", data: ZI, tip: "transfer", articol: cochilie, cantitate: 30, din: "S-AN2", spre: "central",
    })).status).toBe(200);
    const r = await anuleaza("co-an2", "200", ["an2-s1"]);
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.corp)).toContain("ar lipsi 30 ml");
    // Mutarea anulată din Istoric, recepția se anulează.
    expect((await cere("/api/miscari", "POST", {
      id: "an2-t1s", data: ZI, tip: "transfer", articol: cochilie, cantitate: 30, din: "S-AN2", spre: "central", anuleaza: "an2-t1",
    })).status).toBe(200);
    expect((await anuleaza("co-an2", "200", ["an2-s1"])).corp).toEqual({ scrise: 1 });
  });

  daca()("refuz pe șantierul închis", async () => {
    await santierNou("S-AC", false);
    // Pe factură: un aviz fără factură ar opri închiderea.
    await comandaPrimita("co-ac", "S-AC", "300", "ac-i1", "factura");
    const inventar = [{ cheie: cochilie.cheie, scriptic: 100, numarat: 100, destinatii: [{ unde: { fel: "depozit", depozit: "central" }, cantitate: 100 }] }];
    expect((await cere("/api/santiere/S-AC/inchide", "POST", { inventar, ids: ["ac-x1"], data: ZI })).status).toBe(200);
    const r = await anuleaza("co-ac", "300", ["ac-s1"], "factura");
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.corp)).toContain("închis");
  });
});
