/**
 * Serverul, pe Postgres real (ca tests/db.test.ts): izolarea dintre firme pe
 * tabelele noi, documentele care nu se mai schimba, oferta TRANSAVIA salvata
 * si recitita la ban, mutarea din browser fara dubluri, stratul cu model.
 *
 * Fara intrare (10 octombrie 2026): un server serveste o firma, deci testele
 * fac cate un server pe firma (A, B). Serverul e chemat direct
 * (`app.request`), fara retea. Tenantii de test se sterg ca proprietar
 * (`purjeazaTenant`): aplicatia n-ar putea, si asta e chiar ce se verifica.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLIENTI, areClienti, bazaDisponibila } from "./conditii.js";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR } from "../src/db/client.js";
import { firma, oferta, miscare, tenant } from "../src/db/schema.js";
import { ANTET_CSRF, LIMITA_IMPLICITA, type OptiuniServer } from "../src/server/app.js";
import { serverCuCont } from "./cu-cont.js";
import { depozitInMemorie } from "../src/server/depozit-fisiere.js";
import { limitaDinBaza, plafoaneDinMediu } from "../src/server/limita-model.js";
import type { CererePeFir, DateComune, Mutare, RezultatMutare } from "../src/server/contract.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { valoareOferta, type CerereOferta } from "../web/oferta.js";
import type { Miscare } from "../src/stoc/registru.js";
import type { IntrareIstoric } from "../web/istoric.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import { CONLIT_IMPLICIT } from "../src/pricing/conlit.js";
import { PIROROCK_IMPLICIT } from "../src/pricing/pirorock.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele serverului");
const daca = () => (disponibila ? it : it.skip);
const aplicatiaEProprietarul = disponibila && await app$.db.execute(sql`
  select current_user = (select tableowner from pg_tables where tablename = 'miscare') as e`)
  .then((r) => (r as unknown as { e: boolean }[])[0]!.e);

const sufix = Date.now();
let tenantA = "";
let tenantB = "";
/** A2: alt server (alt calculator) al aceleiasi firme A. */
type Firma = "A" | "A2" | "B";
const servere = {} as Record<Firma, ReturnType<typeof serverCuCont>>;
/** Un singur depozit de fișiere, ca R2-ul de pe Render: îl văd toate serverele (cheile sunt pe firmă). */
const fisiere = depozitInMemorie();
const serverPentru = (tenantId: string, extra: Partial<OptiuniServer> = {}) =>
  serverCuCont({ db: app$.db, tenantId, fisiere, ...extra });

/** O cerere ca din browser, la serverul firmei: JSON, cu antetul CSRF. */
async function cere(cale: string, firma: Firma, init: { method?: string; body?: unknown; faraCsrf?: boolean } = {}) {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (!init.faraCsrf) h[ANTET_CSRF] = "1";
  const r = await servere[firma].request(cale, {
    method: init.method ?? "GET", headers: h,
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await r.text();
  return { status: r.status, corp: text ? JSON.parse(text) as unknown : null, antete: r.headers };
}

async function tenantNou(nume: string): Promise<string> {
  const [t] = await prop.db.insert(tenant).values({ denumire: `${nume}-${sufix}` }).returning();
  await caTenant(prop.db, t!.id, async (tx) => {
    await tx.insert(firma).values({ tenantId: t!.id, cod: "radoia", denumire: "RADOIA ISOLIRUNG SRL", serieOferta: "RAD" });
  });
  return t!.id;
}

beforeAll(async () => {
  if (!disponibila) return;
  tenantA = await tenantNou("A");
  tenantB = await tenantNou("B");
  servere.A = serverPentru(tenantA);
  servere.A2 = serverPentru(tenantA);
  servere.B = serverPentru(tenantB);
});

afterAll(async () => {
  if (disponibila) for (const t of [tenantA, tenantB]) if (t) await purjeazaTenant(prop.db, t);
  await app$.inchide();
  await prop.inchide();
});

const cerereMica = (id: string): CererePeFir => ({
  id, nume: "test.xlsx", marime: 3, cand: "2026-10-09T08:00:00.000Z", model: null,
  pozitii: 0, tarifate: 0, valoare: 0, extrase: [], editari: [],
  fisier: Buffer.from("abc").toString("base64"),
});

const miscareMica = (id: string, extra: Partial<Miscare> = {}): Miscare => ({
  id, data: "2026-10-09T08:00:00.000Z", tip: "intrare", cantitate: 12.5, spre: "central",
  articol: { cheie: "elastomer|tub|19|22|Armaflex", sistem: "elastomer", grosime_mm: 19, rand: 22, forma: "tub", um: "ml", marca: "Armaflex" },
  pret: { valoare: 3.1 }, ...extra,
});

describe("serverul unei firme", () => {
  daca()("spune ce firmă servește și cine e intrat", async () => {
    expect((await cere("/api/stare", "A")).corp).toEqual({
      firma: `A-${sufix}`, eu: expect.objectContaining({ nume: "Om de test", parolaTemporara: false }),
    });
  });

  daca()("un număr de ofertă e al unei singure cereri; versiunile aceleiași cereri îl păstrează", async () => {
    // 16 octombrie 2026: același fișier importat din nou și salvat tot ca 284 dubla oferta pe tablou.
    const t = await tenantNou("NR");
    const srv = serverPentru(t);
    const post = async (cale: string, metoda: string, corp: unknown) => {
      const r = await srv.request(cale, { method: metoda, body: JSON.stringify(corp), headers: { "content-type": "application/json", [ANTET_CSRF]: "1" } });
      return { status: r.status, corp: await r.json() as { eroare?: string } };
    };
    const continut = (numar: string) => ({ firma: "radoia", continut: { linii: [], antet: { serie: "RAD", numar, data: "01.10.2026", client: "C", obiectiv: "O" }, provenienta: {} } });
    try {
      for (const id of ["nr-1", "nr-2"]) expect((await post(`/api/cereri/${id}`, "PUT", cerereMica(id))).status).toBe(200);
      expect((await post("/api/cereri/nr-1/oferte", "POST", continut("284"))).status).toBe(200);
      expect((await post("/api/cereri/nr-1/oferte", "POST", continut("284"))).status).toBe(200);
      const dublu = await post("/api/cereri/nr-2/oferte", "POST", continut("284"));
      expect(dublu.status).toBe(409);
      expect(dublu.corp.eroare).toContain("RAD284 e deja pe oferta cererii „test.xlsx” (C, 01.10.2026)");
      // Numărul următor îl dă serverul: cel mai mare de pe seria firmei + 1.
      expect(await (await srv.request("/api/oferte/urmatorul?firma=radoia")).json()).toEqual({ numar: "285" });
      expect((await post("/api/cereri/nr-2/oferte", "POST", continut("285"))).status).toBe(200);
    } finally {
      await purjeazaTenant(prop.db, t);
    }
  });

  daca()("lista cererilor aduce din lucrul omului antetul (cu refuzul) și câte poziții sunt de verificat", async () => {
    // Planul UX, Faza 2 (14 noiembrie 2026): lista „Lucrări” spune obiectivul, refuzul și ce
    // urmează fără să deschidă fiecare cerere; restul lucrului nu pleacă în listă.
    const t = await tenantNou("LISTA");
    const srv = serverPentru(t);
    const pune = (c: CererePeFir) => srv.request(`/api/cereri/${c.id}`, {
      method: "PUT", body: JSON.stringify(c), headers: { "content-type": "application/json", [ANTET_CSRF]: "1" },
    });
    const antet = {
      firma: "radoia", numar: "284", data: "27.05.2026", client: "Grup Energoinstal", obiectiv: "Transavia Alba-Iulia",
      persoana: "", localitate: "Alba-Iulia", discount: 3, refuzat: "2026-11-14T09:30:00.000Z",
    };
    try {
      expect((await pune({ ...cerereMica("lista-1"), antet, deVerificat: 2, cand: "2026-11-14T09:00:00.000Z" })).status).toBe(200);
      expect((await pune({ ...cerereMica("lista-2"), cand: "2026-11-13T09:00:00.000Z" })).status).toBe(200);
      const lista = await (await srv.request("/api/cereri")).json() as IntrareIstoric[];
      expect(lista.map((c) => c.id)).toEqual(["lista-1", "lista-2"]);
      expect(lista[0]).toMatchObject({ antet, deVerificat: 2 });
      // Extragerile și corecturile rămân la deschiderea cererii.
      expect(lista[0]).not.toHaveProperty("extrase");
      // Fără lucru salvat, câmpurile lipsesc, nu vin goale.
      expect(lista[1]).not.toHaveProperty("antet");
      expect(lista[1]).not.toHaveProperty("deVerificat");
    } finally {
      await purjeazaTenant(prop.db, t);
    }
  });

  daca()("o cerere prea mare e refuzată înainte să ajungă la bază", async () => {
    const mare = "x".repeat(LIMITA_IMPLICITA + 1);
    const r = await cere("/api/miscari", "A", { method: "POST", body: miscareMica("mare", { nota: mare }) });
    expect(r.status).toBe(413);
  });

  daca()("fără antetul X-Izorep, nicio schimbare nu trece (CSRF)", async () => {
    const r = await cere("/api/miscari", "A", { method: "POST", body: miscareMica("csrf"), faraCsrf: true });
    expect(r.status).toBe(403);
  });
});

describe("izolarea dintre firme, pe tabelele noi", () => {
  daca()("ce scrie A nu vede B, nici cerând direct", async () => {
    expect((await cere("/api/cereri/izo-1", "A", { method: "PUT", body: cerereMica("izo-1") })).status).toBe(200);
    expect((await cere("/api/miscari", "A", { method: "POST", body: miscareMica("izo-m1") })).status).toBe(200);

    const dA = (await cere("/api/date", "A")).corp as DateComune;
    expect(dA.depozit.miscari.map((m) => m.id)).toContain("izo-m1");
    expect(dA.depozit.miscari.find((m) => m.id === "izo-m1")).toEqual(miscareMica("izo-m1"));

    const dB = (await cere("/api/date", "B")).corp as DateComune;
    expect(dB.depozit.miscari).toEqual([]);
    expect((await cere("/api/cereri/izo-1", "B")).status).toBe(404);
    expect((await cere("/api/cereri", "B")).corp).toEqual([]);
    // Acelasi id la B e alta inregistrare, nu o suprascriere a lui A.
    expect((await cere("/api/cereri/izo-1", "B", { method: "PUT", body: cerereMica("izo-1") })).status).toBe(200);
    expect((await cere("/api/cereri", "A")).corp).toHaveLength(1);
  });

  daca()("fără context de tenant, aplicația nu vede niciun rând nou", async () => {
    const r = await app$.db.execute(sql`select count(*)::int as n from miscare`);
    expect((r as unknown as { n: number }[])[0]!.n).toBe(0);
  });
});

describe("lista Conlit (Etapa 2, N7)", () => {
  daca()("fără listă scrisă, cea de pornire; scrisă, versiune nouă, una singură activă, doar pe firma ei; refuză ce nu e bun", async () => {
    expect((await cere("/api/liste/conlit", "A")).corp).toEqual(CONLIT_IMPLICIT);
    const rau = await cere("/api/liste/conlit", "A", { method: "PUT", body: { valabil: "2026-12-01", pe_mp: { 60: -1, 120: null, 180: null } } });
    expect(rau.status).toBe(400);
    expect((rau.corp as { eroare: string }).eroare).toContain("EI60");
    const l1 = { valabil: "2026-12-01", pe_mp: { 60: 50, 120: 70, 180: null } };
    expect((await cere("/api/liste/conlit", "A", { method: "PUT", body: l1 })).corp).toEqual(l1);
    const l2 = { valabil: "2027-01-15", pe_mp: { 60: 52, 120: 72, 180: 95.5 } };
    expect((await cere("/api/liste/conlit", "A", { method: "PUT", body: { ...l2, implicita: true, alt: 1 } })).corp).toEqual(l2);
    expect((await cere("/api/liste/conlit", "A")).corp).toEqual(l2);
    // Firma B nu vede lista lui A.
    expect((await cere("/api/liste/conlit", "B")).corp).toEqual(CONLIT_IMPLICIT);
    const liste = await caTenant(app$.db, tenantA, (tx) => tx.execute(sql`select status, valabil_pana_la::text as pana, continut
      from lista_preturi where sistem = 'protectie_foc' order by creat_la`));
    expect(liste.map((x) => [x["status"], x["pana"]])).toEqual([["arhivata", "2027-01-15"], ["activa", null]]);
    // Jurnalul o spune.
    const j = (await cere("/api/jurnal", "A")).corp as { actiune: string }[];
    expect(j.some((x) => x.actiune === "a schimbat prețurile Conlit")).toBe(true);
  });
});

describe("lista Pirorock (22 decembrie 2026)", () => {
  daca()("pornește goală; scrisă, versiune nouă pe sistemul ei; Conlit neatins; refuză ce nu e bun", async () => {
    expect((await cere("/api/liste/pirorock", "A")).corp).toEqual(PIROROCK_IMPLICIT);
    const gol = await cere("/api/liste/pirorock", "A", { method: "PUT", body: PIROROCK_IMPLICIT });
    expect(gol.status).toBe(400);
    expect((gol.corp as { eroare: string }).eroare).toContain("grosime");
    const l1 = { valabil: "2026-12-22", pe_mp: { 40: 35, 60: null } };
    expect((await cere("/api/liste/pirorock", "A", { method: "PUT", body: { ...l1, implicita: true } })).corp).toEqual(l1);
    expect((await cere("/api/liste/pirorock", "A")).corp).toEqual(l1);
    expect((await cere("/api/liste/pirorock", "B")).corp).toEqual(PIROROCK_IMPLICIT);
    const n = await caTenant(app$.db, tenantA, (tx) => tx.execute(sql`select count(*)::int as n
      from lista_preturi where sistem = 'protectie_foc_pirorock' and status = 'activa'`));
    expect(n[0]!["n"]).toBe(1);
    const j = (await cere("/api/jurnal", "A")).corp as { actiune: string }[];
    expect(j.some((x) => x.actiune === "a schimbat prețurile Pirorock")).toBe(true);
  });
});

describe("ce nu se mai schimbă", () => {
  daca()("mișcarea de stoc: nici UPDATE, nici DELETE, nici ca aplicație cu tenantul pus", async () => {
    await cere("/api/miscari", "A", { method: "POST", body: miscareMica("imu-m1") });
    await expect(caTenant(app$.db, tenantA, (tx) => tx.update(miscare).set({ cantitate: "1" }).where(sql`id = 'imu-m1'`)))
      .rejects.toThrow();
    await expect(caTenant(app$.db, tenantA, (tx) => tx.delete(miscare).where(sql`id = 'imu-m1'`))).rejects.toThrow();
  });

  // Fara `izorep_app` (baza unde proprietarul n-a avut CREATEROLE, 0002),
  // aplicatia E proprietarul: purjarea nu se mai poate rezerva unui alt rol.
  (aplicatiaEProprietarul ? it.skip : daca())("purjarea e rezervată proprietarului, nici cu setarea pusă de aplicație", async () => {
    await cere("/api/miscari", "A", { method: "POST", body: miscareMica("imu-p1") });
    await expect(caTenant(app$.db, tenantA, async (tx) => {
      await tx.execute(sql`select set_config('app.purjare', ${tenantA}, true)`);
      await tx.delete(miscare).where(sql`id = 'imu-p1'`);
    })).rejects.toThrow();
  });

  daca()("o mișcare trimisă de două ori intră o dată; datele de exemplu nu intră deloc", async () => {
    await cere("/api/miscari", "A", { method: "POST", body: miscareMica("dub-1") });
    await cere("/api/miscari", "A", { method: "POST", body: miscareMica("dub-1") });
    const d = (await cere("/api/date", "A")).corp as DateComune;
    expect(d.depozit.miscari.filter((m) => m.id === "dub-1")).toHaveLength(1);
    const ex = await cere("/api/miscari", "A", { method: "POST", body: miscareMica("ex-1", { exemplu: true }) });
    expect(ex.status).toBe(400);
  });

  daca()("situațiile: se șterge doar ultima, iar planul se îngheață la prima", async () => {
    const plan: PlanSantier = {
      id: "S-imu", creat: "2026-10-09T08:00:00.000Z", denumire: "Test", client: "C", firma: "RADOIA ISOLIRUNG SRL",
      oferta: "", fisier: "test.xlsx", destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
      pozitii: [{ nr: 1, denumire: "p", um: "ml", cantitate: 10, pretUnitar: 5, foc: false }], situatii: [],
    };
    expect((await cere("/api/santiere/S-imu", "A", { method: "PUT", body: plan })).status).toBe(200);
    // Fara situatii, planul se poate reface din oferta.
    expect((await cere("/api/santiere/S-imu", "A", { method: "PUT", body: { ...plan, denumire: "Test 2" } })).status).toBe(200);
    // 0020: situația pleacă de trimis; cât nu e aprobată se schimbă, iar următoarea vine după aprobare.
    const sit = (nr: number) => ({ id: `sit-${nr}`, nr, data: "2026-10-09T08:00:00.000Z", cantitati: { 1: 2 }, locuri: { 1: " centrală " }, stare: "aprobata" });
    const locuri = async () => ((await cere("/api/date", "A")).corp as DateComune).planuri.find((x) => x.id === "S-imu")!.situatii[0]!.locuri;
    expect((await cere("/api/santiere/S-imu/situatii", "A", { method: "POST", body: sit(1) })).status).toBe(200);
    expect((await cere("/api/santiere/S-imu/situatii", "A", { method: "POST", body: sit(2) })).status).toBe(409);
    const schimba = (c: Record<number, number>) => cere("/api/santiere/S-imu/situatii/1", "A", {
      method: "PUT", body: { id: "sit-1", data: "2026-10-10T08:00:00.000Z", cantitati: c, nota: "etaj 1" },
    });
    expect((await schimba({ 1: 3 })).status).toBe(200);
    // 0022: o pagină de dinainte de locuri nu le șterge; trimise, se schimbă; după aprobare rămân.
    expect(await locuri()).toEqual({ 1: "centrală" });
    expect((await cere("/api/santiere/S-imu/situatii/1", "A", {
      method: "PUT", body: { id: "sit-1", data: "2026-10-10T08:00:00.000Z", cantitati: { 1: 3 }, nota: "etaj 1", locuri: { 1: "etajul 1" } },
    })).status).toBe(200);
    expect((await cere("/api/santiere/S-imu/situatii/1", "A", { method: "PUT", body: { id: "alta", data: "2026-10-10T08:00:00.000Z", cantitati: { 1: 3 } } })).status).toBe(409);
    expect((await cere("/api/santiere/S-imu/situatii/1/trimisa", "A", { method: "POST", body: { id: "sit-1", cand: "2026-10-11T08:00:00.000Z" } })).status).toBe(200);
    expect((await cere("/api/santiere/S-imu/situatii/1/aprobata", "A", { method: "POST", body: { id: "sit-1", cand: "2026-10-12T08:00:00.000Z", cantitati: { 1: 2 } } })).status).toBe(200);
    // Aprobată: nu se mai schimbă; aprobarea retrimisă nu face nimic.
    expect((await schimba({ 1: 5 })).status).toBe(409);
    expect((await cere("/api/santiere/S-imu/situatii/1/aprobata", "A", { method: "POST", body: { id: "sit-1", cand: "2026-10-13T08:00:00.000Z", cantitati: { 1: 9 } } })).status).toBe(200);
    const d1 = (await cere("/api/date", "A")).corp as DateComune;
    expect(d1.planuri.find((x) => x.id === "S-imu")!.situatii[0]).toMatchObject({
      stare: "aprobata", cantitati: { 1: 2 }, locuri: { 1: "etajul 1" }, nota: "etaj 1", trimisa: "2026-10-11T08:00:00.000Z", aprobata: "2026-10-12T08:00:00.000Z",
    });
    const r2 = await cere("/api/santiere/S-imu/situatii", "A", { method: "POST", body: sit(2) });
    expect(r2.status).toBe(200);
    // Starea o pune serverul, nu browserul (sit(2) a trimis „aprobata”).
    expect(((await cere("/api/date", "A")).corp as DateComune).planuri.find((x) => x.id === "S-imu")!.situatii[1]!.stare).toBe("de_trimis");
    expect((await cere("/api/santiere/S-imu/situatii", "A", { method: "POST", body: { id: "x", nr: 5, data: "2026-10-09T08:00:00.000Z", cantitati: {} } })).status).toBe(409);
    expect((await cere("/api/santiere/S-imu/situatii/1?id=sit-1", "A", { method: "DELETE" })).status).toBe(409);
    // Alta situatie 2 decat cea vazuta (stearsa si scrisa din nou de un coleg): nu se sterge.
    expect((await cere("/api/santiere/S-imu/situatii/2?id=alta", "A", { method: "DELETE" })).status).toBe(409);
    expect((await cere("/api/santiere/S-imu/situatii/2", "A", { method: "DELETE" })).status).toBe(400);
    expect((await cere("/api/santiere/S-imu", "A", { method: "PUT", body: { ...plan, pozitii: [] } })).status).toBe(409);
    expect((await cere("/api/santiere/S-imu", "A", { method: "DELETE" })).status).toBe(409);
    expect((await cere("/api/santiere/S-imu/situatii/2?id=sit-2", "A", { method: "DELETE" })).status).toBe(200);

    const d = (await cere("/api/date", "A")).corp as DateComune;
    const p = d.planuri.find((x) => x.id === "S-imu")!;
    expect(p.denumire).toBe("Test 2");
    expect(p.situatii.map((s) => s.nr)).toEqual([1]);

    // Direct în bază, fără aplicație (0020): aprobata nu se schimbă, starea nu se întoarce,
    // iar peste una neaprobată nu intră alta.
    const inBaza = (q: ReturnType<typeof sql>) => caTenant(app$.db, tenantA, (tx) => tx.execute(q));
    await expect(inBaza(sql`update situatie set cantitati = '{"1": 9}' where santier_id = 'S-imu' and nr = 1`)).rejects.toThrow();
    await expect(inBaza(sql`update situatie set locuri = '{"1": "altundeva"}' where santier_id = 'S-imu' and nr = 1`)).rejects.toThrow();
    await inBaza(sql`insert into situatie (tenant_id, santier_id, nr, id, data, cantitati, stare)
      values (${tenantA}, 'S-imu', 2, 'sit-2b', now(), '{"1": 1}', 'trimisa')`);
    await expect(inBaza(sql`update situatie set stare = 'de_trimis' where santier_id = 'S-imu' and nr = 2`)).rejects.toThrow();
    await expect(inBaza(sql`update situatie set nr = 3 where santier_id = 'S-imu' and nr = 2`)).rejects.toThrow();
    await expect(inBaza(sql`insert into situatie (tenant_id, santier_id, nr, id, data, cantitati)
      values (${tenantA}, 'S-imu', 3, 'sit-3', now(), '{"1": 1}')`)).rejects.toThrow();
    await inBaza(sql`update situatie set cantitati = '{"1": 2}' where santier_id = 'S-imu' and nr = 2`);

    // Lucrarea în plus (N11): la sfârșitul planului, chiar cu situații; restul planului rămâne înghețat.
    const poz = await cere("/api/santiere/S-imu/pozitii", "A", { method: "POST", body: { denumire: "Izolație în plus", um: "ml", pretUnitar: 7.5 } });
    expect(poz).toMatchObject({ status: 200, corp: { ok: true, nr: 2 } });
    const dupa = ((await cere("/api/date", "A")).corp as DateComune).planuri.find((x) => x.id === "S-imu")!;
    expect(dupa.pozitii[1]).toEqual({ nr: 2, denumire: "Izolație în plus", um: "ml", cantitate: 0, pretUnitar: 7.5, foc: false, peste: true });
    expect((await cere("/api/santiere/S-imu/pozitii", "A", { method: "POST", body: { denumire: " ", um: "ml", pretUnitar: 1 } })).status).toBe(400);
    expect((await cere("/api/santiere/S-imu", "A", { method: "PUT", body: { ...plan, denumire: "Test 2", pozitii: [...dupa.pozitii, { nr: 3, denumire: "x", um: "ml", cantitate: 5, pretUnitar: 1, foc: false }] } })).status).toBe(409);
    await expect(inBaza(sql`update santier set plan = jsonb_set(plan, '{pozitii,0,pretUnitar}', '9') where id = 'S-imu'`)).rejects.toThrow();
    await expect(inBaza(sql`update situatie set stare = 'altceva' where santier_id = 'S-imu' and nr = 2`)).rejects.toThrow();
  });
});

describe("oferta TRANSAVIA salvată pe un calculator se deschide pe altul la 94.575,06 €", () => {
  const CERERE = `${CLIENTI}/cerere-de-oferta-transavia-abur.xlsx`;

  it.skipIf(!disponibila || !areClienti)("salvată, versiune nouă la fiecare descărcare, valoarea socotită pe server din linii", async () => {
    const raport = await importaFisier(CERERE, { faraModel: true, stoc: stocInMemorie() });
    // „Confirmă toate cele 13” din ecran.
    const linii = raport.linii.map((l) => (l.pret ? { ...l, necesitaValidare: false } : l));
    const continut: CerereOferta = {
      linii,
      antet: { serie: "RAD", numar: "284", data: "27.05.2026", persoana: "—", client: "Grup Energoinstal",
        obiectiv: "Transavia Alba-Iulia", firma: "RADOIA ISOLIRUNG SRL", localitate: "PALTINIS" },
      provenienta: { generatLa: "2026-10-09T08:00:00.000Z", destinatie: "rezidential", model: null, sesiune: "transavia", fisierSursa: "cerere-de-oferta-transavia-abur.xlsx" },
    };
    expect(valoareOferta(continut).valoare).toBe(94575.06);

    const fisier = readFileSync(CERERE);
    const c: CererePeFir = { ...cerereMica("transavia"), nume: "cerere-de-oferta-transavia-abur.xlsx", marime: fisier.length, fisier: fisier.toString("base64") };
    expect((await cere("/api/cereri/transavia", "A", { method: "PUT", body: c })).status).toBe(200);

    const r1 = await cere("/api/cereri/transavia/oferte", "A", { method: "POST", body: { firma: "radoia", continut } });
    expect(r1.corp).toEqual({ versiune: 1, valoare: 94575.06 });
    const r2 = await cere("/api/cereri/transavia/oferte", "A", { method: "POST", body: { firma: "radoia", continut: { ...continut, antet: { ...continut.antet, discountProcent: 3 } } } });
    expect(r2.corp).toEqual({ versiune: 2, valoare: 91737.81 });

    // „Celalalt calculator”: alt server al aceleiasi firme.
    const altCalculator = "A2";
    const d = (await cere("/api/date", altCalculator)).corp as DateComune;
    expect(d.oferte["transavia"]).toMatchObject({ numar: "RAD284", valoare: 91737.81 });

    const versiuni = (await cere("/api/cereri/transavia/oferte", altCalculator)).corp as { versiune: number; valoare: string; continut: CerereOferta }[];
    expect(versiuni.map((v) => [v.versiune, v.valoare])).toEqual([[2, "91737.81"], [1, "94575.06"]]);
    expect(valoareOferta(versiuni[1]!.continut).valoare).toBe(94575.06);

    // Fisierul clientului vine inapoi byte cu byte: importul se reface identic.
    const inapoi = (await cere("/api/cereri/transavia", altCalculator)).corp as CererePeFir;
    expect(Buffer.from(inapoi.fisier!, "base64").equals(fisier)).toBe(true);

    // Oferta nu se modifica in baza, nici de catre aplicatie.
    await expect(caTenant(app$.db, tenantA, (tx) => tx.update(oferta).set({ valoare: "1" }))).rejects.toThrow();
    // Cererea cu oferta salvata nu se mai sterge.
    expect((await cere("/api/cereri/transavia", "A", { method: "DELETE" })).status).toBe(409);
  }, 60_000);
});

describe("mutarea datelor din browser", () => {
  daca()("de două ori: a doua oară nu mai intră nimic", async () => {
    const plan: PlanSantier = {
      id: "S-mut", creat: "2026-10-01T08:00:00.000Z", denumire: "Mutat", client: "C", firma: "RADOIA ISOLIRUNG SRL",
      oferta: "", fisier: "mut.xlsx", destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
      pozitii: [{ nr: 1, denumire: "p", um: "ml", cantitate: 10, pretUnitar: 5, foc: false }],
      situatii: [{ id: "ms-1", nr: 1, data: "2026-10-02T08:00:00.000Z", cantitati: { 1: 4 }, locuri: { 1: "subsol" } }],
    };
    const ex = miscareMica("mut-ex", { exemplu: true });
    const d: Mutare = {
      cereri: [cerereMica("mut-c1")],
      oferte: {
        "mut-c1": { numar: "RAD9", data: "01.10.2026", client: "C", obiectiv: "O", valoare: 1234.5, pozitii: 3, cand: "2026-10-01T09:00:00.000Z" },
        "disparuta": { numar: "", data: "", client: "", obiectiv: "", valoare: 1, pozitii: 1, cand: "2026-10-01T09:00:00.000Z" },
      },
      planuri: [plan],
      depozit: {
        miscari: [miscareMica("mut-m1"), ex, miscareMica("mut-st", { anuleaza: "mut-ex" })],
        necesare: [{ id: "mut-n1", creat: "2026-10-01T08:00:00.000Z", fisier: "mut.xlsx", obiectiv: "Mutat", santier: "S-mut", materiale: [], faraNecesar: 0 }],
        ambalaje: { "elastomer|19|22": { unitate: "cutie", continut: 24 } },
      },
    };
    const r1 = (await cere("/api/mutare", "A", { method: "POST", body: d })).corp as RezultatMutare;
    expect(r1).toEqual({ cereri: 1, oferte: 1, santiere: 1, situatii: 1, miscari: 1, necesare: 1, ambalaje: 1, comenzi: 0, oferteFaraCerere: 1 });
    const r2 = (await cere("/api/mutare", "A", { method: "POST", body: d })).corp as RezultatMutare;
    expect(r2).toEqual({ cereri: 0, oferte: 0, santiere: 0, situatii: 0, miscari: 0, necesare: 0, ambalaje: 0, comenzi: 0, oferteFaraCerere: 1 });

    const dupa = (await cere("/api/date", "A")).corp as DateComune;
    expect(dupa.oferte["mut-c1"]).toMatchObject({ numar: "RAD9", valoare: 1234.5 });
    expect(dupa.planuri.find((p) => p.id === "S-mut")!.situatii).toMatchObject([{ locuri: { 1: "subsol" } }]);
    expect(dupa.depozit.ambalaje).toEqual({ "elastomer|19|22": { unitate: "cutie", continut: 24 } });
    expect(dupa.depozit.miscari.some((m) => m.id === "mut-ex" || m.id === "mut-st")).toBe(false);
  });
});


describe("stratul cu model pe server: ieșirea verificată", () => {
  const trimise: number[] = [];
  const cuModel = () => serverPentru(tenantA, {
    model: {
      cheie: "test", model: "m-test", modelPoze: "m-poze", prag: 0.85, lot: 25, concurenta: 4,
      extrage: async (linii) => {
        trimise.push(linii.length);
        return linii.map((l) => ({
          index: l.index, sistem: "elastomer", diametru_valoare: 22, diametru_tip: "exterior", grosime_mm: 19,
          forma: "ml", gol_latime_mm: null, gol_inaltime_mm: null, straturi_extra: [], incredere: 0.9, motiv: "test",
        }));
      },
      citeste: async () => ({ termeni: [], note: ["din test"], model: "m-poze" }),
    },
  });
  const cereM = async (cale: string, corp?: unknown, csrf = true) => {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (csrf) h[ANTET_CSRF] = "1";
    const r = await cuModel().request(cale, { method: corp === undefined ? "GET" : "POST", headers: h, ...(corp !== undefined ? { body: JSON.stringify(corp) } : {}) });
    return { status: r.status, corp: await r.json() as Record<string, unknown> };
  };
  const linii = (n: number) => Array.from({ length: n }, (_, index) => ({ index, text: `Armaflex 19 mm ø22 ${index}` }));

  daca()("răspunde, plafonează la 400 de linii și cere antetul X-Izorep", async () => {
    expect((await cereM("/api/extrage")).corp).toMatchObject({ disponibil: true, model: "m-test", lot: 25 });
    expect((await cereM("/api/extrage", { linii: linii(2) }, false)).status).toBe(403);
    trimise.length = 0;
    const r = await cereM("/api/extrage", { linii: linii(450) });
    expect(r.status).toBe(200);
    expect(trimise).toEqual([400]);
    expect((r.corp["linii"] as unknown[]).length).toBe(400);
    expect(r.corp["trunchiat"]).toBe(50);
  });

  daca()("un răspuns stricat al modelului nu ajunge la ecran", async () => {
    const stricat = serverPentru(tenantA, {
      model: { cheie: "test", model: "m", modelPoze: "m", prag: 0.85, lot: 25, concurenta: 4,
        extrage: async (l) => l.map((x) => ({ index: x.index, sistem: "beton" }) as never) },
    });
    const r = await stricat.request("/api/extrage", {
      method: "POST", body: JSON.stringify({ linii: linii(1) }),
      headers: { "content-type": "application/json", [ANTET_CSRF]: "1" },
    });
    expect(r.status).toBe(502);
  });

  daca()("poza: doar imagine; răspunsul modelului ajunge la ecran", async () => {
    expect((await cereM("/api/poza")).corp).toEqual({ disponibil: true, model: "m-poze" });
    expect((await cereM("/api/poza", { imagine: "nu e poza" })).status).toBe(400);
    expect((await cereM("/api/poza", { imagine: "data:image/jpeg;base64,AA==" })).corp).toEqual({ termeni: [], note: ["din test"], numar_pagina: null, antete: [], model: "m-poze" });
  });

  daca()("plafonul zilnic: peste el, 429 cu mesajul pentru om, fără apel la model", async () => {
    const apeluri: string[] = [];
    const cuPlafon = serverPentru(tenantA, {
      model: { cheie: "test", model: "m", modelPoze: "m-poze", prag: 0.85, lot: 25, concurenta: 4,
        plafoane: { linii: 10, poze: 0 }, limita: async (tip) => { apeluri.push(tip); return false; },
        extrage: async () => { throw new Error("modelul nu trebuia chemat"); },
        citeste: async () => { throw new Error("modelul nu trebuia chemat"); },
        citesteAviz: async () => { throw new Error("modelul nu trebuia chemat"); } },
    });
    const post = (cale: string, corp: unknown) => cuPlafon.request(cale, {
      method: "POST", body: JSON.stringify(corp), headers: { "content-type": "application/json", [ANTET_CSRF]: "1" },
    });
    const r1 = await post("/api/extrage", { linii: linii(3) });
    expect(r1.status).toBe(429);
    expect(((await r1.json()) as { eroare: string }).eroare).toContain("10 de rânduri");
    expect((await post("/api/poza", { imagine: "data:image/jpeg;base64,AA==" })).status).toBe(429);
    expect((await post("/api/aviz", { fisier: "data:application/pdf;base64,AA==" })).status).toBe(429);
    expect(apeluri).toEqual(["linii", "poze", "poze"]);
  });

  daca()("plafonul se numără în bază și nu trece de limită, nici cu cereri deodată", async () => {
    // O zi din afara oricărei folosiri reale, ca testul să nu atingă plafonul de azi.
    const zi = `2999-01-${String(1 + (sufix % 28)).padStart(2, "0")}`;
    try {
      const limita = limitaDinBaza(app$.db, { linii: 10, poze: 3 }, zi);
      expect(await limita("linii", 11)).toBe(false);
      expect(await limita("linii", 6)).toBe(true);
      expect(await limita("linii", 5)).toBe(false);
      expect(await limita("linii", 4)).toBe(true);
      const deodata = await Promise.all(Array.from({ length: 8 }, () => limita("poze", 1)));
      expect(deodata.filter(Boolean)).toHaveLength(3);
      // Alt server (altă trezire pe Render) vede aceeași numărătoare.
      expect(await limitaDinBaza(app$.db, { linii: 10, poze: 3 }, zi)("poze", 1)).toBe(false);
    } finally {
      await prop.db.execute(sql`delete from folosire_model where zi = ${zi}::date`);
    }
    expect(plafoaneDinMediu({})).toEqual({ linii: 3000, poze: 100 });
    expect(plafoaneDinMediu({ IZOREP_PLAFON_POZE: "20", IZOREP_PLAFON_LINII: "x" })).toEqual({ linii: 3000, poze: 20 });
  });

  daca()("fără cheie, ecranele aud „indisponibil” și merg pe reguli", async () => {
    expect((await cere("/api/extrage", "A")).corp).toMatchObject({ disponibil: false });
    expect((await cere("/api/extrage", "A", { method: "POST", body: { linii: linii(1) } })).status).toBe(503);
    expect((await cere("/api/poza", "A")).corp).toMatchObject({ disponibil: false });
  });
});

describe("comenzile și recepția (Faza 4): operații, nu diferențe de stare", () => {
  const cochilie = { cheie: "vata_minerala|tub|50|140", sistem: "vata_minerala", grosime_mm: 50, rand: 140, forma: "tub" as const, um: "ml" as const };
  const ciorna = (id: string, cantitate = 350) => ({
    id, creat: "2026-07-13T10:37:00.000Z", furnizor: "Isoline", firma: "RADOIA ISOLIRUNG SRL",
    santier: "S-TR", spre: "S-TR", linii: [{ id: "L1", articol: cochilie, cantitate }],
  });
  const aviz = (ids: string[]) => ({
    document: { tip: "aviz", serie: "CS", numar: "20261262", data: "2026-07-17" },
    linii: [{ linie: "L1", cantitate: 350 }], ids, data: "2026-07-17T08:00:00.000Z",
  });
  const date = async (f: Firma = "A") => (await cere("/api/date", f)).corp as DateComune;

  // Marfa comenzilor vine pe șantierul S-TR: el există, ca în aplicație (un loc inventat e refuzat).
  beforeAll(async () => {
    if (!disponibila) return;
    const plan: PlanSantier = {
      id: "S-TR", creat: "2026-07-01T08:00:00.000Z", denumire: "TRANSAVIA", client: "C", firma: "RADOIA ISOLIRUNG SRL",
      oferta: "", fisier: "t.xlsx", destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
      pozitii: [{ nr: 1, denumire: "p", um: "ml", cantitate: 10, pretUnitar: 5, foc: false }], situatii: [],
    };
    await cere("/api/santiere/S-TR", "A", { method: "PUT", body: plan });
  });

  daca()("ciorna se scrie și se rescrie; trimisă, nu se mai schimbă și nu se șterge", async () => {
    expect((await cere("/api/comenzi/co-1", "A", { method: "PUT", body: ciorna("co-1", 300) })).status).toBe(200);
    expect((await cere("/api/comenzi/co-1", "A", { method: "PUT", body: ciorna("co-1") })).status).toBe(200);
    expect((await cere("/api/comenzi/co-1/trimite", "A", { method: "POST", body: { cand: "2026-07-13T10:40:00.000Z" } })).status).toBe(200);
    const c = (await date()).depozit.comenzi!.find((x) => x.id === "co-1")!;
    expect([c.linii[0]!.cantitate, c.trimisa]).toEqual([350, "2026-07-13T10:40:00.000Z"]);
    const din = await cere("/api/comenzi/co-1", "A", { method: "PUT", body: ciorna("co-1", 1) });
    expect(din.status).toBe(409);
    expect((await cere("/api/comenzi/co-1", "A", { method: "DELETE" })).status).toBe(409);
    // Nici pe lângă aplicație: trigger-ul din baza refuză.
    await expect(caTenant(app$.db, tenantA, (tx) => tx.execute(sql`update comanda set continut = '{}' where id = 'co-1'`)))
      .rejects.toThrow();
    // Firma B nu vede comanda firmei A.
    expect((await date("B")).depozit.comenzi).toEqual([]);
  });

  daca()("avizul pune marfa pe șantier; trimis de două ori, nu se dublează", async () => {
    await cere("/api/comenzi/co-2", "A", { method: "PUT", body: ciorna("co-2") });
    expect((await cere("/api/comenzi/co-2/receptii", "A", { method: "POST", body: aviz(["r-1"]) })).corp)
      .toEqual({ eroare: "Comanda nu a fost trimisă: trimite-o întâi." });
    await cere("/api/comenzi/co-2/trimite", "A", { method: "POST", body: { cand: "2026-07-13T10:40:00.000Z" } });
    expect((await cere("/api/comenzi/co-2/receptii", "A", { method: "POST", body: aviz(["r-1"]) })).corp).toEqual({ scrise: 1 });
    expect((await cere("/api/comenzi/co-2/receptii", "A", { method: "POST", body: aviz(["r-1"]) })).corp).toEqual({ scrise: 0 });
    const m = (await date()).depozit.miscari.find((x) => x.id === "r-1")!;
    expect(m).toMatchObject({ tip: "intrare", spre: "S-TR", cantitate: 350, comanda: { id: "co-2", linie: "L1" }, furnizor: "Isoline" });
    expect(m.document).toEqual({ tip: "aviz", serie: "CS", numar: "20261262", data: "2026-07-17" });
  });

  daca()("factura înlocuiește avizul: storno și intrare cu prețul ei, în lei și euro", async () => {
    const r = await cere("/api/comenzi/co-2/facturi", "A", { method: "POST", body: {
      aviz: "20261262", ids: ["f-s", "f-1"], data: "2026-07-20T08:00:00.000Z",
      factura: { document: { tip: "factura", serie: "CS", numar: "202627295", data: "2026-07-20" }, curs: 5.31,
        preturi: { L1: { valoare: 39.7719, moneda: "RON" } } },
    } });
    expect(r.corp).toEqual({ scrise: 2 });
    const d = await date();
    expect(d.depozit.miscari.find((x) => x.id === "f-s")!.anuleaza).toBe("r-1");
    expect(d.depozit.miscari.find((x) => x.id === "f-1")!.pret).toEqual({ valoare: 7.49, lei: 39.7719, curs: 5.31 });
    // A doua oară avizul nu mai are intrări: nimic de înlocuit.
    const iar = await cere("/api/comenzi/co-2/facturi", "A", { method: "POST", body: {
      aviz: "20261262", ids: ["g-s", "g-1"], data: "2026-07-20T08:00:00.000Z",
      factura: { document: { tip: "factura", numar: "202627295", data: "2026-07-20" }, curs: 5.31, preturi: {} },
    } });
    expect(iar.status).toBe(409);
  });

  daca()("anularea oprește comanda; nu se mai recepționează pe ea", async () => {
    await cere("/api/comenzi/co-3", "A", { method: "PUT", body: ciorna("co-3") });
    await cere("/api/comenzi/co-3/trimite", "A", { method: "POST", body: { cand: "2026-07-14T00:00:00.000Z" } });
    await cere("/api/comenzi/co-3/anuleaza", "A", { method: "POST", body: { cand: "2026-07-15T00:00:00.000Z" } });
    expect((await date()).depozit.comenzi!.find((x) => x.id === "co-3")!.anulata).toBe("2026-07-15T00:00:00.000Z");
    expect((await cere("/api/comenzi/co-3/receptii", "A", { method: "POST", body: aviz(["r-9"]) })).corp)
      .toEqual({ eroare: "Comanda e anulată." });
  });

  daca()("primită parțial pe aviz, apoi anulată: factura avizului tot se trece (audit 16 octombrie)", async () => {
    await cere("/api/comenzi/co-anulata", "A", { method: "PUT", body: ciorna("co-anulata") });
    await cere("/api/comenzi/co-anulata/trimite", "A", { method: "POST", body: { cand: "2026-07-14T00:00:00.000Z" } });
    const partial = { ...aviz(["r-40"]), linii: [{ linie: "L1", cantitate: 100 }] };
    expect((await cere("/api/comenzi/co-anulata/receptii", "A", { method: "POST", body: partial })).corp).toEqual({ scrise: 1 });
    await cere("/api/comenzi/co-anulata/anuleaza", "A", { method: "POST", body: { cand: "2026-07-16T00:00:00.000Z" } });
    const r = await cere("/api/comenzi/co-anulata/facturi", "A", { method: "POST", body: {
      aviz: "20261262", ids: ["f4-s", "f4-1"], data: "2026-07-20T08:00:00.000Z",
      factura: { document: { tip: "factura", numar: "F-4", data: "2026-07-20" }, preturi: { L1: { valoare: 7.49, moneda: "EUR" } } },
    } });
    expect(r.corp).toEqual({ scrise: 2 });
  });

  daca()("returul la furnizor: din stoc, pe linia comenzii; nu mai mult decât a venit", async () => {
    // co-2 are factura de mai sus: 350 ml pe S-TR, 7,49 €/ml.
    const retur = (id: string, cantitate: number) => ({ linie: "L1", cantitate, din: "S-TR", motiv: "strivite", id, data: "2026-07-25T00:00:00.000Z" });
    expect((await cere("/api/comenzi/co-2/retururi", "A", { method: "POST", body: retur("ret-1", 400) })).corp)
      .toEqual({ eroare: "Se returnează mai mult decât a venit pe linia asta." });
    expect((await cere("/api/comenzi/co-2/retururi", "A", { method: "POST", body: retur("ret-1", 20) })).corp).toEqual({ scrise: 1 });
    expect((await cere("/api/comenzi/co-2/retururi", "A", { method: "POST", body: retur("ret-1", 20) })).corp).toEqual({ scrise: 0 });
    const m = (await date()).depozit.miscari.find((x) => x.id === "ret-1")!;
    expect(m).toMatchObject({ tip: "retur", din: "S-TR", furnizor: "Isoline", cantitate: 20, comanda: { id: "co-2", linie: "L1" },
      pret: { valoare: 7.49, lei: 39.7719, curs: 5.31 } });
    expect(m.spre).toBeUndefined();
    // Baza nu primește un retur fără depozit de sosire și fără furnizor.
    await expect(caTenant(app$.db, tenantA, (tx) => tx.execute(sql`insert into miscare (tenant_id, id, data, tip, articol_cheie, cantitate, din)
      values (${tenantA}, 'ret-x', now(), 'retur', 'vata_minerala|tub|50|140', 1, 'S-TR')`))).rejects.toThrow();
  });

  daca()("avizul atașat se păstrează și se deschide; nu se schimbă", async () => {
    const pdf = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 aviz").toString("base64")}`;
    const doc = { id: "doc-1", tip: "aviz", numar: "CS 20261262", nume: "A-CS-20261262.PDF", fisier: pdf };
    expect((await cere("/api/comenzi/co-1/documente", "A", { method: "POST", body: { ...doc, fisier: "nu" } })).status).toBe(400);
    expect((await cere("/api/comenzi/co-2/documente", "A", { method: "POST", body: doc })).status).toBe(200);
    expect((await date()).depozit.documente).toEqual([{ id: "doc-1", comanda: "co-2", tip: "aviz", numar: "CS 20261262", nume: "A-CS-20261262.PDF" }]);
    const r = await servere.A.request("/api/documente/doc-1");
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("%PDF-1.4 aviz");
    expect((await servere.B.request("/api/documente/doc-1")).status).toBe(404);
    await expect(caTenant(app$.db, tenantA, (tx) => tx.execute(sql`delete from document_furnizor where id = 'doc-1'`))).rejects.toThrow();
    // Pe o ciornă nu se atașează nimic: avizul vine după trimitere.
    await cere("/api/comenzi/co-4", "A", { method: "PUT", body: ciorna("co-4") });
    expect((await cere("/api/comenzi/co-4/documente", "A", { method: "POST", body: { ...doc, id: "doc-2" } })).status).toBe(409);
  });

  daca()("avizul citit de model trece prin schemă înainte să ajungă la ecran", async () => {
    const citire = JSON.parse(readFileSync("tests/fixtures-aviz-isoline.json", "utf8")).aviz;
    const server = serverPentru(tenantA, { model: { cheie: "t", model: "m", modelPoze: "m-poze", prag: 0.85, lot: 25, concurenta: 4,
      citesteAviz: async () => ({ ...citire, model: "m-poze" }) } });
    const post = (corp: unknown) => server.request("/api/aviz", {
      method: "POST", body: JSON.stringify(corp), headers: { "content-type": "application/json", [ANTET_CSRF]: "1" },
    });
    expect(await (await server.request("/api/aviz")).json()).toEqual({ disponibil: true, model: "m-poze" });
    expect((await post({ fisier: "data:text/plain;base64,AA==" })).status).toBe(400);
    const r = await post({ fisier: "data:application/pdf;base64,AA==", nume: "aviz.pdf" });
    expect(await r.json()).toMatchObject({ tip: "aviz", numar: "20261262", linii: [{ denumire: "COCHILTECH AL. 140 X 50", cantitate: 350 }] });
    const stricat = serverPentru(tenantA, { model: { cheie: "t", model: "m", modelPoze: "m", prag: 0.85, lot: 25, concurenta: 4,
      citesteAviz: async () => ({ tip: "chitanta" }) as never } });
    expect((await stricat.request("/api/aviz", { method: "POST", body: JSON.stringify({ fisier: "data:image/png;base64,AA==" }),
      headers: { "content-type": "application/json", [ANTET_CSRF]: "1" } })).status).toBe(502);
    expect((await cere("/api/aviz", "A")).corp).toMatchObject({ disponibil: false });
  });
});

describe("factura fără comandă (planul v2, Faza 6): o singură tranzacție", () => {
  const tubul = { sistem: "vata_minerala", forma: "tub", grosime_mm: 40, rand: 60 };
  const factura = (id: string, numar: string, peste: Record<string, unknown> = {}) => ({
    id, creat: "2026-11-20T09:00:00.000Z", santier: "S-FD", spre: "S-FD", firma: "RADOIA ISOLIRUNG SRL", furnizor: "S.C. ISOLINE S.R.L.",
    document: { tip: "factura", serie: "DM", numar, data: "2026-11-20" }, curs: 5, transport: { valoare: 100, moneda: "RON" },
    linii: [{ id: "L1", articol: tubul, cantitate: 100, pret: { valoare: 20, moneda: "RON" } }], ids: [`${id}-m1`], ...peste,
  });
  const trece = (corp: unknown) => cere("/api/facturi", "A", { method: "POST", body: corp });
  const depozit = async () => ((await cere("/api/date", "A")).corp as DateComune).depozit;

  beforeAll(async () => {
    if (!disponibila) return;
    for (const id of ["S-FD", "S-FD2"]) {
      await cere(`/api/santiere/${id}`, "A", { method: "PUT", body: {
        id, creat: "2026-11-01T08:00:00.000Z", denumire: id, client: "C", firma: "RADOIA ISOLIRUNG SRL",
        oferta: "", fisier: `${id}.xlsx`, destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
        pozitii: [{ nr: 1, denumire: "p", um: "ml", cantitate: 10, pretUnitar: 5, foc: false }], situatii: [],
      } });
    }
  });

  daca()("comanda trimisă, marfa cu preț și documentul intră dintr-o dată; trimisă din nou, 0 scrieri", async () => {
    const pdf = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 factura").toString("base64")}`;
    const corp = factura("fd-1", "26110457", { atasat: { id: "fd-doc", nume: "factura.pdf", fisier: pdf } });
    expect(await trece(corp)).toMatchObject({ status: 200, corp: { scrise: 1 } });
    const d = await depozit();
    const c = d.comenzi!.find((x) => x.id === "fd-1")!;
    expect([c.furnizor, c.nota, c.trimisa, c.spre]).toEqual(["Isoline", "din factura DM 26110457", "2026-11-20T09:00:00.000Z", "S-FD"]);
    // (2.000 + 100 transport) lei / 5 / 100 ml = 4,2 €/ml; în lei, prețul de pe factură.
    expect(d.miscari.find((m) => m.id === "fd-1-m1")).toMatchObject({
      tip: "intrare", cantitate: 100, spre: "S-FD", lucrareId: "S-FD", furnizor: "Isoline", comanda: { id: "fd-1", linie: "L1" },
      articol: { cheie: "vata_minerala|tub|40|60" }, pret: { valoare: 4.2, lei: 20, curs: 5 }, nota: "factura DM 26110457",
    });
    expect(d.documente!.find((x) => x.id === "fd-doc")).toMatchObject({ comanda: "fd-1", tip: "factura", numar: "DM 26110457" });
    expect((await trece(corp)).corp).toEqual({ scrise: 0 });
    const iar = await depozit();
    expect([iar.miscari.length, iar.comenzi!.length]).toEqual([d.miscari.length, d.comenzi!.length]);
  });

  daca()("aceeași factură pe altă comandă e refuzată, cu mesaj, și nu lasă nimic în urmă", async () => {
    const r = await trece(factura("fd-2", "026110457"));
    expect(r.status).toBe(409);
    expect((r.corp as { eroare: string }).eroare).toContain("e deja trecută");
    expect((await depozit()).comenzi!.some((c) => c.id === "fd-2")).toBe(false);
  });

  daca()("un refuz la mijloc întoarce tot: nici comanda nu rămâne", async () => {
    // Id-ul intrării e deja folosit de fd-1: marfa nu s-ar scrie.
    expect((await trece(factura("fd-3", "900", { ids: ["fd-1-m1"] }))).status).toBe(409);
    // Un loc care nu există: refuzat la intrare, după ce comanda a fost scrisă.
    const { santier: _s, ...fara } = factura("fd-4", "901");
    expect((await trece({ ...fara, spre: "nicaieri" })).status).toBe(400);
    const ids = (await depozit()).comenzi!.map((c) => c.id);
    expect([ids.includes("fd-3"), ids.includes("fd-4")]).toEqual([false, false]);
  });

  daca()("fără curs, 400; pe un șantier închis, 409", async () => {
    const { curs: _c, ...faraCurs } = factura("fd-5", "902");
    expect(await trece(faraCurs)).toMatchObject({ status: 400, corp: { eroare: "Prețul e în lei: scrie cursul de pe factură." } });
    expect((await cere("/api/santiere/S-FD2/inchide", "A", { method: "POST", body: { inventar: [], ids: [], data: "2026-11-21T00:00:00.000Z" } })).status).toBe(200);
    const r = await trece(factura("fd-6", "903", { santier: "S-FD2", spre: "S-FD2" }));
    expect(r).toMatchObject({ status: 409, corp: { eroare: "Șantierul S-FD2 e închis: nu mai primește material." } });
  });
});

describe("Faza 5: atelierul și responsabilii, pe server", () => {
  daca()("tabla pusă deoparte în atelier pentru un șantier se vede pe alt calculator al firmei", async () => {
    const tabla: Miscare["articol"] = { cheie: "tabla|tabla|0.8|", sistem: "tabla", grosime_mm: 0.8, rand: null, forma: "tabla", um: "m2" };
    const intrare = miscareMica("f5-intrare", { articol: tabla, cantitate: 40, furnizor: "ISOLINE" });
    const atelier = miscareMica("f5-atelier", {
      tip: "transfer", articol: tabla, cantitate: 12, din: "central", spre: "atelier", lucrareId: "S-f5", nota: "10 ml ø100, 3 coturi, 10 carcase",
    });
    delete (atelier as Partial<Miscare>).pret;
    for (const m of [intrare, atelier]) expect((await cere("/api/miscari", "A", { method: "POST", body: m })).status).toBe(200);
    const d = (await cere("/api/date", "A2")).corp as { depozit: { miscari: Miscare[] } };
    const { inAtelier } = await import("../src/stoc/locuri.js");
    expect(inAtelier(d.depozit.miscari).map((x) => [x.pentru, x.cantitate, x.cereri]))
      .toEqual([["S-f5", 12, ["10 ml ø100, 3 coturi, 10 carcase"]]]);
  });

  daca()("responsabilul centralului și al atelierului se scrie; un șantier necunoscut e refuzat", async () => {
    expect((await cere("/api/depozite/atelier", "A", { method: "PUT", body: { responsabil: "Marius" } })).status).toBe(200);
    expect((await cere("/api/depozite/central", "A", { method: "PUT", body: { responsabil: "Ana" } })).status).toBe(200);
    expect((await cere("/api/depozite/nu-exista", "A", { method: "PUT", body: { responsabil: "X" } })).status).toBe(404);
    const d = (await cere("/api/date", "A2")).corp as { depozit: { responsabili: Record<string, string> } };
    expect(d.depozit.responsabili).toMatchObject({ atelier: "Marius", central: "Ana" });
    // Șters: rămâne fără responsabil.
    await cere("/api/depozite/central", "A", { method: "PUT", body: { responsabil: "" } });
    const d2 = (await cere("/api/date", "A2")).corp as { depozit: { responsabili: Record<string, string> } };
    expect(d2.depozit.responsabili["central"]).toBeUndefined();
    // Altă firmă nu vede nimic.
    const b = (await cere("/api/date", "B")).corp as { depozit: { responsabili: Record<string, string> } };
    expect(b.depozit.responsabili).toEqual({});
  });
});

describe("serverul verifică ce primește (audit 16 octombrie)", () => {
  const plan: PlanSantier = {
    id: "S-ver", creat: "2026-10-09T08:00:00.000Z", denumire: "Verificare", client: "C", firma: "RADOIA ISOLIRUNG SRL",
    oferta: "", fisier: "v.xlsx", destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
    pozitii: [{ nr: 1, denumire: "p", um: "ml", cantitate: 10, pretUnitar: 5, foc: false }], situatii: [],
  };
  beforeAll(async () => { if (disponibila) await cere("/api/santiere/S-ver", "A", { method: "PUT", body: plan }); });
  const eroare = async (cale: string, metoda: string, body: unknown) => {
    const r = await cere(cale, "A", { method: metoda, body });
    return { status: r.status, eroare: (r.corp as { eroare?: string })?.eroare ?? "" };
  };

  daca()("mișcarea: spre un loc care nu există, cu o dată stricată, sau o anulare care nu e oglinda originalului", async () => {
    expect(await eroare("/api/miscari", "POST", miscareMica("v-1", { spre: "nicaieri" }))).toEqual({ status: 400, eroare: "Locul „nicaieri” nu există." });
    expect((await eroare("/api/miscari", "POST", miscareMica("v-2", { data: "ieri" }))).status).toBe(400);
    expect((await cere("/api/miscari", "A", { method: "POST", body: miscareMica("v-3", { spre: "S-ver" }) })).status).toBe(200);
    const storno = (id: string, cantitate: number) => miscareMica(id, { spre: "S-ver", cantitate, anuleaza: "v-3" });
    expect(await eroare("/api/miscari", "POST", storno("v-s1", 99))).toEqual({ status: 400, eroare: "Anularea nu se potrivește cu mișcarea anulată." });
    expect((await cere("/api/miscari", "A", { method: "POST", body: storno("v-s2", 12.5) })).status).toBe(200);
    expect(await eroare("/api/miscari", "POST", storno("v-s3", 12.5))).toEqual({ status: 409, eroare: "Mișcarea a fost deja anulată." });
  });

  daca()("situația: doar pe pozițiile planului, cu cantități reale", async () => {
    const sit = (cantitati: Record<string, number>) => ({ id: "v-sit", nr: 1, data: "2026-10-10T08:00:00.000Z", cantitati });
    expect(await eroare("/api/santiere/S-ver/situatii", "POST", sit({ 7: 1 }))).toEqual({ status: 400, eroare: "Poziția 7 nu e în planul șantierului." });
    expect((await eroare("/api/santiere/S-ver/situatii", "POST", sit({ 1: -3 }))).status).toBe(400);
    // Locurile (0022): tot pe pozițiile planului, text scurt.
    const cuLoc = (locuri: Record<string, unknown>) => ({ ...sit({ 1: 1 }), locuri });
    expect(await eroare("/api/santiere/S-ver/situatii", "POST", cuLoc({ 7: "etaj" }))).toEqual({ status: 400, eroare: "Poziția 7 nu e în planul șantierului." });
    expect((await eroare("/api/santiere/S-ver/situatii", "POST", cuLoc({ 1: "x".repeat(121) }))).status).toBe(400);
    expect((await eroare("/api/santiere/S-ver/situatii", "POST", cuLoc({ 1: 5 }))).status).toBe(400);
  });

  daca()("lista de materiale: cantități reale, pe un șantier care există", async () => {
    const material = { cheie: "tabla|0.8", sistem: "tabla", ml: 0, m2: 10 };
    const lista = (p: object) => ({ id: "v-nec", creat: "2026-10-10", fisier: "v.xlsx", obiectiv: "V", materiale: [material], ...p });
    expect((await eroare("/api/necesare/v-nec", "PUT", lista({ materiale: [{ ...material, m2: -1 }] }))).status).toBe(400);
    expect(await eroare("/api/necesare/v-nec", "PUT", lista({ santier: "S-nu" }))).toEqual({ status: 400, eroare: "Șantierul „S-nu” nu e pe server." });
    expect((await cere("/api/necesare/v-nec", "A", { method: "PUT", body: lista({ santier: "S-ver" }) })).status).toBe(200);
  });
});
