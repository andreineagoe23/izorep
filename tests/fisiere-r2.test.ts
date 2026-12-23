/**
 * Fișierele în depozit, nu în bază (docs/plan-r2.md, Faza 1, migrarea 0025):
 * ce scrie serverul pleacă în depozit cu cheia pe rând, rândurile vechi (cu
 * `bytea`) se citesc ca înainte, un depozit căzut nu lasă rânduri fără fișier,
 * iar trigger-ele lasă rândul să se schimbe doar ca mutare a fișierului.
 * La sfârșit, același cod S3 pe SeaweedFS (local și în CI), ca pe R2.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { bazaDisponibila, depozitDisponibil } from "./conditii.js";
import { serverCuCont } from "./cu-cont.js";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR } from "../src/db/client.js";
import { firma, tenant } from "../src/db/schema.js";
import { ANTET_CSRF } from "../src/server/app.js";
import {
  cheieFisier, depozitInMemorie, depozitS3, DepozitIndisponibil, FisierLipsa, S3_LOCAL, optiuniDinMediu,
} from "../src/server/depozit-fisiere.js";
import { NU_SE_ADUCE, NU_SE_SALVEAZA } from "../src/server/fisiere.js";
import { mutaFisierele } from "../src/server/muta-fisiere.js";
import { copiazaDepozitul, copiazaInDepozit, potrivire, restaureazaDepozitul, stergeOrfanii } from "../src/server/curatenie-fisiere.js";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("cheia și variabilele depozitului", () => {
  it("cheia e firma, tabelul, id-ul și scrierea; id-ul cu alte caractere intră prin amprentă", () => {
    expect(cheieFisier("t1", "cerere", "transavia-1.2_x", "s1")).toBe("t1/cerere/transavia-1.2_x/s1");
    const ciudat = cheieFisier("t1", "fisier", "a/b ?ș", "s1");
    expect(ciudat).toMatch(/^t1\/fisier\/h-[0-9a-f]{64}\/s1$/);
    expect(cheieFisier("t1", "fisier", "a/b ?ș", "s1")).toBe(ciudat);
    expect(cheieFisier("t1", "fisier", "..", "s1")).toMatch(/\/h-/);
    // Fiecare scriere, alt obiect.
    expect(cheieFisier("t1", "cerere", "c")).not.toBe(cheieFisier("t1", "cerere", "c"));
  });

  it("R2 cu toate patru; local fără niciuna; câteva sau producția fără ele: refuz", () => {
    const r2 = { R2_ENDPOINT: "https://x.eu.r2.cloudflarestorage.com", R2_BUCKET: "b", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s" };
    expect(optiuniDinMediu(r2)).toMatchObject({ endpoint: r2.R2_ENDPOINT, bucket: "b", regiune: "auto", local: false });
    expect(optiuniDinMediu({})).toMatchObject({ ...S3_LOCAL, local: true });
    expect(() => optiuniDinMediu({ R2_BUCKET: "b" })).toThrow(/lipsesc R2_ENDPOINT/);
    expect(() => optiuniDinMediu({ RENDER: "true" })).toThrow(/nu pornește/);
    expect(() => optiuniDinMediu({ NODE_ENV: "production" })).toThrow(/nu pornește/);
    expect(optiuniDinMediu({ ...r2, RENDER: "true" }).local).toBe(false);
  });
});

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele depozitului de fișiere");
const daca = () => (disponibila ? it : it.skip);

const fisiere = depozitInMemorie();
let tenantId = "";
let server: ReturnType<typeof serverCuCont>;

async function cere(cale: string, init: { method?: string; body?: unknown } = {}) {
  const r = await server.request(cale, {
    method: init.method ?? "GET", headers: { "content-type": "application/json", [ANTET_CSRF]: "1" },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await r.text();
  return { status: r.status, corp: text ? JSON.parse(text) as Record<string, unknown> : null };
}
const cerereCu = (id: string, octeti: Buffer) => ({
  id, nume: "lista.xlsx", marime: octeti.length, cand: "2026-12-22T08:00:00.000Z", model: null,
  pozitii: 0, tarifate: 0, valoare: 0, extrase: [], editari: [], fisier: octeti.toString("base64"),
});
const inTenant = <T>(f: Parameters<typeof caTenant<T>>[2]) => caTenant(app$.db, tenantId, f);
const rand = async (q: ReturnType<typeof sql>) => (await inTenant((tx) => tx.execute(q)) as unknown as Record<string, unknown>[])[0];

beforeAll(async () => {
  if (!disponibila) return;
  const [t] = await prop.db.insert(tenant).values({ denumire: `R2-${Date.now()}` }).returning();
  tenantId = t!.id;
  await caTenant(prop.db, tenantId, (tx) => tx.insert(firma).values({ tenantId, cod: "radoia", denumire: "RADOIA ISOLIRUNG SRL", serieOferta: "RAD" }));
  server = serverCuCont({ db: app$.db, tenantId, fisiere });
});
afterAll(async () => {
  if (disponibila && tenantId) await purjeazaTenant(prop.db, tenantId);
  await app$.inchide();
  await prop.inchide();
});

describe("drumul fișierelor prin server", () => {
  daca()("cererea: fișierul în depozit, în bază doar cheia și amprenta; înapoi aceiași octeți", async () => {
    const octeti = Buffer.from("PK\x03\x04 fisierul clientului");
    expect((await cere("/api/cereri/c-1", { method: "PUT", body: cerereCu("c-1", octeti) })).status).toBe(200);
    const r = await rand(sql`select fisier, cheie, sha256 from cerere where id = 'c-1'`);
    expect(r).toMatchObject({ fisier: null, cheie: expect.stringMatching(new RegExp(`^${tenantId}/cerere/c-1/`)) });
    expect(r!["sha256"]).toMatch(/^[0-9a-f]{64}$/);
    expect(fisiere.obiecte.get(r!["cheie"] as string)!.octeti.equals(octeti)).toBe(true);

    const inapoi = await cere("/api/cereri/c-1");
    expect(Buffer.from(inapoi.corp!["fisier"] as string, "base64").equals(octeti)).toBe(true);
    const descarcat = await server.request("/api/cereri/c-1/fisier");
    expect(Buffer.from(await descarcat.arrayBuffer()).equals(octeti)).toBe(true);

    // Același fișier se găsește după amprentă, din coloană.
    const sha = r!["sha256"] as string;
    expect((await cere(`/api/cereri-dupa-fisier?amprenta=${sha}`)).corp).toEqual(["c-1"]);
  });

  daca()("rândul vechi, cu fișierul în bază, se citește ca înainte", async () => {
    await inTenant((tx) => tx.execute(sql`insert into cerere (tenant_id, id, nume, marime, cand, pozitii, tarifate, valoare, fisier, sha256, lucru)
      values (${tenantId}, 'c-veche', 'veche.xlsx', 5, now(), 0, 0, 0, ${Buffer.from("vechi")}, 'x', '{}')`));
    const inapoi = await cere("/api/cereri/c-veche");
    expect(Buffer.from(inapoi.corp!["fisier"] as string, "base64").toString()).toBe("vechi");
  });

  daca()("poza din carnet: în depozit, cu mărimea pe rând", async () => {
    const poza = Buffer.from("\xff\xd8\xff poza", "latin1");
    expect((await cere("/api/masuratori", { method: "POST", body: { scop: "oferta", poza: `data:image/jpeg;base64,${poza.toString("base64")}`, randuri: [] } })).status).toBe(200);
    const r = await rand(sql`select id, poza, cheie, marime, tip_poza from masuratoare order by creat_la desc limit 1`);
    expect(r).toMatchObject({ poza: null, marime: poza.length, tip_poza: "image/jpeg" });
    expect(r!["cheie"]).toMatch(new RegExp(`^${tenantId}/masuratoare/${r!["id"]}/`));
    const descarcat = await server.request(`/api/poze/${r!["id"]}`);
    expect(Buffer.from(await descarcat.arrayBuffer()).equals(poza)).toBe(true);
  });

  daca()("depozitul căzut la scriere: 503 cu mesajul pentru om, niciun rând", async () => {
    fisiere.cazut = true;
    try {
      const r = await cere("/api/cereri/c-cazut", { method: "PUT", body: cerereCu("c-cazut", Buffer.from("x")) });
      expect(r).toEqual({ status: 503, corp: expect.objectContaining({ eroare: NU_SE_SALVEAZA }) });
      expect(await rand(sql`select count(*)::int as n from cerere where id = 'c-cazut'`)).toEqual({ n: 0 });
    } finally { fisiere.cazut = false; }
  });

  daca()("depozitul căzut la citire: 503 cu mesajul pentru om", async () => {
    fisiere.cazut = true;
    try {
      expect(await cere("/api/cereri/c-1")).toEqual({ status: 503, corp: expect.objectContaining({ eroare: NU_SE_ADUCE }) });
      expect((await server.request("/api/cereri/c-1/fisier")).status).toBe(503);
    } finally { fisiere.cazut = false; }
  });
});

describe("baza ține de rând: o singură sursă, schimbat doar ca mutare", () => {
  daca()("un rând fără fișier și fără cheie, sau cu amândouă, nu intră", async () => {
    await expect(inTenant((tx) => tx.execute(sql`insert into cerere (tenant_id, id, nume, marime, cand, pozitii, tarifate, valoare, lucru)
      values (${tenantId}, 'c-gol', 'gol.xlsx', 0, now(), 0, 0, 0, '{}')`))).rejects.toMatchObject({ cause: { code: "23514" } });
    await expect(inTenant((tx) => tx.execute(sql`insert into cerere (tenant_id, id, nume, marime, cand, pozitii, tarifate, valoare, fisier, cheie, lucru)
      values (${tenantId}, 'c-doua', 'd.xlsx', 1, now(), 0, 0, 0, ${Buffer.from("a")}, 'k', '{}')`))).rejects.toMatchObject({ cause: { code: "23514" } });
  });

  daca()("poza se mută din bază în depozit doar cu `app.muta_fisier`, și nimic altceva nu se schimbă", async () => {
    await inTenant((tx) => tx.execute(sql`insert into masuratoare (tenant_id, id, scop, poza, marime, tip_poza, randuri)
      values (${tenantId}, '00000000-0000-4000-8000-000000000001', 'oferta', ${Buffer.from("p")}, 1, 'image/png', '[]')`));
    const id = "00000000-0000-4000-8000-000000000001";
    // O cheie ca a serverului, cu obiectul pus: curățenia de mai jos vede baza și depozitul potrivite.
    const kPoza = cheieFisier(tenantId, "masuratoare", id, "s1");
    await fisiere.pune(kPoza, Buffer.from("p"), "image/png");
    const muta = (cu: boolean, extra = sql``) => inTenant(async (tx) => {
      if (cu) await tx.execute(sql`select set_config('app.muta_fisier', ${tenantId}, true)`);
      await tx.execute(sql`update masuratoare set poza = null, cheie = ${kPoza} ${extra} where id = ${id}`);
    });
    await expect(muta(false)).rejects.toThrow();
    await expect(muta(true, sql`, scop = 'situatie'`)).rejects.toThrow();
    await muta(true);
    expect(await rand(sql`select poza, cheie, scop from masuratoare where id = ${id}`)).toEqual({ poza: null, cheie: kPoza, scop: "oferta" });
    // Odată mutată, nici cu setarea nu se mai schimbă.
    await expect(inTenant(async (tx) => {
      await tx.execute(sql`select set_config('app.muta_fisier', ${tenantId}, true)`);
      await tx.execute(sql`update masuratoare set cheie = 'alta' where id = ${id}`);
    })).rejects.toThrow();
  });
});

describe("ștergerea: obiectul pleacă după commit, nu înainte", () => {
  const cheiaCererii = async (id: string) => (await rand(sql`select cheie from cerere where id = ${id}`))!["cheie"] as string;

  daca()("cererea ștearsă își ia obiectul din depozit", async () => {
    await cere("/api/cereri/c-sters", { method: "PUT", body: cerereCu("c-sters", Buffer.from("de sters")) });
    const cheie = await cheiaCererii("c-sters");
    expect(fisiere.obiecte.has(cheie)).toBe(true);
    expect((await cere("/api/cereri/c-sters", { method: "DELETE" })).status).toBe(200);
    await vi.waitFor(() => expect(fisiere.obiecte.has(cheie)).toBe(false));
  });

  daca()("lucrarea ștearsă de tot își ia obiectul cererii", async () => {
    await cere("/api/cereri/c-lucrare", { method: "PUT", body: cerereCu("c-lucrare", Buffer.from("lucrarea")) });
    const cheie = await cheiaCererii("c-lucrare");
    expect((await cere("/api/stergere", { method: "POST", body: { cerere: "c-lucrare" } })).status).toBe(200);
    await vi.waitFor(() => expect(fisiere.obiecte.has(cheie)).toBe(false));
  });

  daca()("ștergerea refuzată (cererea are ofertă) lasă și rândul, și obiectul", async () => {
    await cere("/api/cereri/c-oferta", { method: "PUT", body: cerereCu("c-oferta", Buffer.from("cu oferta")) });
    const continut = { linii: [], antet: { serie: "RAD", numar: "1", data: "22.12.2026", client: "Probă R2", obiectiv: "Hala" }, provenienta: {} };
    expect((await cere("/api/cereri/c-oferta/oferte", { method: "POST", body: { firma: "radoia", continut } })).status).toBe(200);
    const cheie = await cheiaCererii("c-oferta");
    expect((await cere("/api/cereri/c-oferta", { method: "DELETE" })).status).toBe(409);
    await new Promise((r) => setTimeout(r, 20));
    expect(fisiere.obiecte.has(cheie)).toBe(true);
    expect(await cheiaCererii("c-oferta")).toBe(cheie);
  });
});

describe("mutarea rândurilor vechi în depozit (`npm run fisiere-r2`)", () => {
  daca()("fără `scrie` doar numără; cu `scrie` mută, octeții sunt aceiași, a doua rulare nu mai găsește nimic", async () => {
    await inTenant((tx) => tx.execute(sql`insert into masuratoare (tenant_id, id, scop, poza, marime, tip_poza, randuri)
      values (${tenantId}, '00000000-0000-4000-8000-000000000002', 'oferta', ${Buffer.from("poza veche")}, 10, 'image/png', '[]')`));
    const inainte = fisiere.obiecte.size;
    const numarat = await mutaFisierele(prop.db, fisiere, tenantId, { scrie: false });
    const pe = (r: typeof numarat, t: string) => r.find((x) => x.tabel === t)!;
    expect(pe(numarat, "cerere")).toMatchObject({ randuri: 1, octeti: 5, mutate: 0 });
    expect(pe(numarat, "masuratoare")).toMatchObject({ randuri: 1, octeti: 10, mutate: 0 });
    expect(fisiere.obiecte.size).toBe(inainte);

    const mutat = await mutaFisierele(prop.db, fisiere, tenantId, { scrie: true });
    expect(pe(mutat, "cerere").mutate).toBe(1);
    expect(pe(mutat, "masuratoare").mutate).toBe(1);
    const c = await rand(sql`select fisier, cheie from cerere where id = 'c-veche'`);
    expect(c!["fisier"]).toBeNull();
    expect(fisiere.obiecte.get(c!["cheie"] as string)!.octeti.toString()).toBe("vechi");
    const m = await rand(sql`select poza, cheie from masuratoare where id = '00000000-0000-4000-8000-000000000002'`);
    expect(m!["poza"]).toBeNull();
    expect(fisiere.obiecte.get(m!["cheie"] as string)!.tip).toBe("image/png");
    // Serverul o citește acum din depozit, la fel.
    expect(Buffer.from((await cere("/api/cereri/c-veche")).corp!["fisier"] as string, "base64").toString()).toBe("vechi");

    const iar = await mutaFisierele(prop.db, fisiere, tenantId, { scrie: true });
    expect(iar.every((r) => r.randuri === 0 && r.mutate === 0)).toBe(true);
  });

  daca()("depozitul căzut la mutare: rândul rămâne în bază, neatins", async () => {
    await inTenant((tx) => tx.execute(sql`insert into masuratoare (tenant_id, id, scop, poza, marime, tip_poza, randuri)
      values (${tenantId}, '00000000-0000-4000-8000-000000000003', 'oferta', ${Buffer.from("p3")}, 2, 'image/png', '[]')`));
    fisiere.cazut = true;
    try {
      await expect(mutaFisierele(prop.db, fisiere, tenantId, { scrie: true })).rejects.toBeInstanceOf(DepozitIndisponibil);
    } finally { fisiere.cazut = false; }
    const m = await rand(sql`select poza, cheie from masuratoare where id = '00000000-0000-4000-8000-000000000003'`);
    expect(m).toEqual({ poza: Buffer.from("p3"), cheie: null });
  });
});

describe("curățenia: obiectele fără rând (`--orfani`, `--sterge-orfani`)", () => {
  const ZI = 24 * 60 * 60 * 1000;
  const peste = (zile: number) => new Date(Date.now() + zile * ZI);

  daca()("după ce a scris serverul, baza și depozitul se potrivesc: nimic orfan, nimic lipsă", async () => {
    const p = await potrivire(prop.db, fisiere, { doar: tenantId });
    expect(p.chei).toBeGreaterThan(0);
    expect(p.obiecte).toBe(p.chei);
    expect(p).toMatchObject({ orfani: [], preaNoi: 0, lipsa: [] });
  });

  daca()("un obiect fără rând: lăsat cât e nou, șters după o zi; rândurile rămân cu obiectele lor", async () => {
    const orfan = `${tenantId}/cerere/c-picata/s1`;
    await fisiere.pune(orfan, Buffer.from("tranzactie picata"), "application/octet-stream");
    const nou = await potrivire(prop.db, fisiere, { doar: tenantId });
    expect(nou).toMatchObject({ orfani: [], preaNoi: 1, lipsa: [] });

    const sters = await stergeOrfanii(prop.db, fisiere, { doar: tenantId, acum: peste(2) });
    expect(sters.sterse).toBe(1);
    expect(sters.orfani.map((o) => o.cheie)).toEqual([orfan]);
    expect(fisiere.obiecte.has(orfan)).toBe(false);
    expect(await potrivire(prop.db, fisiere, { doar: tenantId })).toMatchObject({ orfani: [], lipsa: [] });
  });

  daca()("perechea greșită (un rând fără obiect, sau baza goală lângă un depozit plin): nu se șterge nimic", async () => {
    const cheie = (await rand(sql`select cheie from cerere where id = 'c-oferta'`))!["cheie"] as string;
    const obiect = fisiere.obiecte.get(cheie)!;
    const orfan = `${tenantId}/fisier/f-picat/s1`;
    await fisiere.pune(orfan, Buffer.from("x"), "application/octet-stream");
    fisiere.obiecte.delete(cheie);
    try {
      const p = await potrivire(prop.db, fisiere, { doar: tenantId, acum: peste(2) });
      expect(p.lipsa).toEqual([cheie]);
      await expect(stergeOrfanii(prop.db, fisiere, { doar: tenantId, acum: peste(2) })).rejects.toThrow(/perechea bună/);
      expect(fisiere.obiecte.has(orfan)).toBe(true);
    } finally { fisiere.obiecte.set(cheie, obiect); }

    // Altă firmă, fără niciun fișier în bază, cu depozitul nostru „al ei”: totul ar părea orfan.
    const strain = depozitInMemorie();
    await strain.pune(`${tenantId}/cerere/c-oferta/s9`, Buffer.from("y"), "application/octet-stream");
    const [gol] = await prop.db.insert(tenant).values({ denumire: `R2-gol-${Date.now()}` }).returning();
    try {
      const fals = depozitInMemorie();
      for (const [c, o] of strain.obiecte) fals.obiecte.set(c.replace(tenantId, gol!.id), { ...o, cand: new Date(0) });
      await expect(stergeOrfanii(prop.db, fals, { doar: gol!.id })).rejects.toThrow(/niciun obiect/);
      expect(fals.obiecte.size).toBe(1);
    } finally { await purjeazaTenant(prop.db, gol!.id); }
    await fisiere.sterge([orfan]);
  });
});

describe("copia depozitului pe disc (`--copie`, `--restaureaza`)", () => {
  it("copiază tot, a doua oară doar ce lipsește; restaurează doar ce nu e; cheia care iese din dosar e refuz", async () => {
    const dosar = await mkdtemp(join(tmpdir(), "izorep-copie-"));
    try {
      const sursa = depozitInMemorie();
      await sursa.pune("t1/cerere/c1/s1", Buffer.from("cererea"), "application/vnd.ms-excel");
      await sursa.pune("t1/masuratoare/m1/s1", Buffer.from([0, 1, 2, 255]), "image/png");
      expect(await copiazaDepozitul(sursa, dosar)).toEqual({ aduse: 2, erau: 0, octeti: 11 });
      expect(await readFile(join(dosar, "t1", "cerere", "c1", "s1"), "utf8")).toBe("cererea");

      await sursa.pune("t2/fisier/f1/s1", Buffer.from("nou"), "application/pdf");
      expect(await copiazaDepozitul(sursa, dosar)).toEqual({ aduse: 1, erau: 2, octeti: 3 });
      // Un fișier stricat pe disc (altă mărime) se aduce din nou.
      await writeFile(join(dosar, "t2", "fisier", "f1", "s1"), "n");
      expect((await copiazaDepozitul(sursa, dosar)).aduse).toBe(1);

      const gol = depozitInMemorie();
      await gol.pune("t1/cerere/c1/s1", Buffer.from("deja aici"), "application/vnd.ms-excel");
      expect(await restaureazaDepozitul(gol, dosar)).toEqual({ puse: 2, erau: 1 });
      expect(gol.obiecte.get("t1/cerere/c1/s1")!.octeti.toString()).toBe("deja aici");
      expect(gol.obiecte.get("t1/masuratoare/m1/s1")!.octeti.equals(Buffer.from([0, 1, 2, 255]))).toBe(true);
      expect((await gol.lista()).map((o) => o.cheie)).toEqual([...sursa.obiecte.keys()].sort());

      const rau = depozitInMemorie();
      await rau.pune("t1/../../iesit", Buffer.from("x"), "text/plain");
      await expect(copiazaDepozitul(rau, dosar)).rejects.toThrow(/nu se poate scrie pe disc/);
    } finally { await rm(dosar, { recursive: true, force: true }); }
  });
});

describe("copia în alt depozit (`--copie-in`, jobul săptămânal)", () => {
  it("aduce doar ce lipsește, nu șterge nimic din copie, sare proba de la pornire; în același depozit, refuz", async () => {
    const sursa = depozitInMemorie("sursa");
    const copie = depozitInMemorie("copie");
    await sursa.pune("t1/cerere/c1/s1", Buffer.from("cererea"), "application/vnd.ms-excel");
    await sursa.pune("t1/fisier/f1/s1", Buffer.from("pdf"), "application/pdf");
    await sursa.pune("_proba/x", Buffer.from("izorep"), "text/plain");
    expect(await copiazaInDepozit(sursa, copie)).toEqual({ aduse: 2, erau: 0, octeti: 10 });
    expect([...copie.obiecte.keys()].sort()).toEqual(["t1/cerere/c1/s1", "t1/fisier/f1/s1"]);

    // Ștearsă din aplicație: rămâne în copie. Una nouă: doar ea se aduce. Una stricată în copie: adusă iar.
    await sursa.sterge(["t1/fisier/f1/s1"]);
    await sursa.pune("t1/masuratoare/m1/s1", Buffer.from([1, 2]), "image/png");
    copie.obiecte.set("t1/cerere/c1/s1", { octeti: Buffer.from("c"), tip: "x", cand: new Date() });
    expect(await copiazaInDepozit(sursa, copie)).toEqual({ aduse: 2, erau: 0, octeti: 9 });
    expect(copie.obiecte.has("t1/fisier/f1/s1")).toBe(true);
    expect(copie.obiecte.get("t1/cerere/c1/s1")!.octeti.toString()).toBe("cererea");
    expect(await copiazaInDepozit(sursa, copie)).toEqual({ aduse: 0, erau: 2, octeti: 0 });

    await expect(copiazaInDepozit(sursa, sursa)).rejects.toThrow(/același depozit/);
  });
});

/* -------------------------------------------------- S3 pe SeaweedFS */

const s3 = depozitS3({ ...S3_LOCAL, timeoutMs: 5000 });
const areS3 = depozitDisponibil(await s3.asiguraLocul().then(() => true, () => false), "testele S3");

describe("același cod S3 ca pe R2, pe SeaweedFS", () => {
  it.skipIf(!areS3)("pune, ia, șterge; lipsa e `FisierLipsa`, cheia greșită e refuz", async () => {
    const cheie = `test/fisier/${Date.now()}`;
    const octeti = Buffer.from([0, 1, 2, 255, 0x50, 0x4b]);
    await s3.pune(cheie, octeti, "application/octet-stream");
    expect((await s3.ia(cheie)).equals(octeti)).toBe(true);
    await s3.sterge([cheie, `${cheie}-nu-e`]);
    await expect(s3.ia(cheie)).rejects.toBeInstanceOf(FisierLipsa);

    const rau = depozitS3({ ...S3_LOCAL, secretAccessKey: "gresita", timeoutMs: 5000 });
    const e = await rau.pune(cheie, octeti, "text/plain").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(DepozitIndisponibil);
    expect((e as DepozitIndisponibil).stare).toBe(403);
  });

  it.skipIf(!areS3)("lista dă cheile de sub prefix, cu mărimea și data", async () => {
    const prefix = `test/lista-${Date.now()}/`;
    await s3.pune(`${prefix}b`, Buffer.from("doi"), "text/plain");
    await s3.pune(`${prefix}a`, Buffer.from("unu1"), "text/plain");
    try {
      const l = await s3.lista(prefix);
      expect(l.map((o) => [o.cheie, o.marime])).toEqual([[`${prefix}a`, 4], [`${prefix}b`, 3]]);
      expect(Math.abs(l[0]!.modificat.getTime() - Date.now())).toBeLessThan(10 * 60 * 1000);
      expect(await s3.lista(`${prefix}nu-e/`)).toEqual([]);
    } finally { await s3.sterge([`${prefix}a`, `${prefix}b`]); }
  });

  it("un depozit care nu răspunde e `DepozitIndisponibil`, nu o eroare oarecare", async () => {
    const nimic = depozitS3({ ...S3_LOCAL, endpoint: "http://127.0.0.1:9", timeoutMs: 2000 });
    await expect(nimic.ia("x")).rejects.toBeInstanceOf(DepozitIndisponibil);
  });
});
