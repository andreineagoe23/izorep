/**
 * Plan v2, Faza 8, pe Postgres real: versiunile listelor de prețuri, doi oameni
 * pe aceeași listă, izolarea dintre firme și ce lasă `db:seed` pe loc. Fără bază
 * se sar (`bazaDisponibila`), ca tests/server.test.ts.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { bazaDisponibila } from "./conditii.js";
import { serverCuCont } from "./cu-cont.js";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR } from "../src/db/client.js";
import { firma, listaPreturi, tenant } from "../src/db/schema.js";
import { SURSA_FISIERE, refacuteDeSeed } from "../src/db/surse-liste.js";
import { ANTET_CSRF } from "../src/server/app.js";
import type { DateComune } from "../src/server/contract.js";
import type { RandJurnal } from "../src/server/jurnal.js";
import type { ListaGoluriFoc, ListaPreturi } from "../src/pricing/lists.js";
import { copiaListei, listaDePornire, listeDePornire, type ListaFirma, type ListeFirma, type VersiuneVeche } from "../src/pricing/liste-firma.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele listelor de prețuri");
const daca = () => (disponibila ? it : it.skip);

type Om = "ana" | "dan" | "alta";
const tenanti: string[] = [];
const servere = {} as Record<Om, ReturnType<typeof serverCuCont>>;

async function cere<T>(om: Om, cale: string, method = "GET", body?: unknown): Promise<{ status: number; corp: T }> {
  const r = await servere[om].request(cale, {
    method, headers: { "content-type": "application/json", [ANTET_CSRF]: "1" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, corp: await r.json() as T };
}
const lista = async (om: Om, sistem: string, destinatie = "rezidential"): Promise<ListaFirma> =>
  (await cere<ListeFirma>(om, "/api/liste")).corp.liste.find((l) => l.sistem === sistem && l.destinatie === destinatie)!;
const versiuni = async (om: Om, cale: string): Promise<VersiuneVeche[]> => (await cere<VersiuneVeche[]>(om, `/api/liste/${cale}/versiuni`)).corp;
/** Lista de pornire cu un singur preț schimbat. Cheia e fixă: `jsonb` nu ține ordinea lor. */
const cheia = (l: ListaPreturi): string => Object.keys(l.cells).sort()[0]!;
const cuPret = (sistem: "elastomer" | "pvc" | "vata_minerala", pret: number): ListaPreturi => {
  const l = structuredClone(listaDePornire(sistem, "rezidential")) as ListaPreturi;
  l.cells[cheia(l)] = pret;
  return l;
};
const pretul = (l: ListaFirma): number => { const c = l.continut as ListaPreturi; return c.cells[cheia(c)]!; };

beforeAll(async () => {
  if (!disponibila) return;
  for (const nume of ["liste-A", "liste-B"]) {
    const [t] = await prop.db.insert(tenant).values({ denumire: `${nume}-${Date.now()}` }).returning();
    tenanti.push(t!.id);
    await caTenant(prop.db, t!.id, async (tx) => {
      await tx.insert(firma).values({ tenantId: t!.id, cod: "radoia", denumire: "RADOIA", serieOferta: "RAD" });
    });
  }
  servere.ana = serverCuCont({ db: app$.db, tenantId: tenanti[0]! }, "Ana");
  servere.dan = serverCuCont({ db: app$.db, tenantId: tenanti[0]! }, "Dan");
  servere.alta = serverCuCont({ db: app$.db, tenantId: tenanti[1]! }, "Alt om");
});
afterAll(async () => {
  if (disponibila) for (const t of tenanti) await purjeazaTenant(prop.db, t);
  await app$.inchide();
  await prop.inchide();
});

describe("listele de prețuri ale firmei", () => {
  daca()("firmă nouă: listele de pornire, fără versiuni", async () => {
    const { status, corp } = await cere<ListeFirma>("alta", "/api/liste");
    expect(status).toBe(200);
    expect(corp.liste).toEqual(listeDePornire());
    expect(await versiuni("alta", "pvc/rezidential")).toEqual([
      { id: null, cand: null, cine: null, activa: true, pusaLaLoc: false, schimbate: null },
    ]);
  });

  daca()("salvată: versiune nouă, cu cine și când; cea de pornire rămâne; retrimisă nu se dublează; semnul se schimbă", async () => {
    const semn = (await cere<DateComune>("ana", "/api/date")).corp.liste;
    const corp = { id: randomUUID(), baza: null, continut: cuPret("elastomer", 111.5) };
    expect((await cere("ana", "/api/liste/elastomer/rezidential", "PUT", corp)).status).toBe(200);
    expect((await cere("ana", "/api/liste/elastomer/rezidential", "PUT", corp)).status).toBe(200);
    const l = await lista("dan", "elastomer");
    expect([l.versiune, l.cine, pretul(l)]).toEqual([corp.id, "Ana", 111.5]);
    const v = await versiuni("dan", "elastomer/rezidential");
    expect(v.map((x) => [x.activa, x.cine, x.schimbate])).toEqual([[true, "Ana", 1], [false, null, null]]);
    expect((await cere<DateComune>("dan", "/api/date")).corp.liste).not.toBe(semn);
    // Cealaltă listă a materialului și cealaltă firmă: neatinse.
    expect((await lista("ana", "elastomer", "industrial")).versiune).toBeNull();
    expect((await lista("alta", "elastomer")).versiune).toBeNull();
    const jurnal = (await cere<RandJurnal[]>("ana", "/api/jurnal")).corp;
    expect(jurnal.some((x) => x.actiune === "a schimbat o listă de prețuri" && x.obiect === "elastomer/rezidential" && x.cine === "Ana")).toBe(true);
  });

  daca()("doi oameni pe aceeași listă: a doua salvare primește 409, cu numele primului", async () => {
    const baza = (await lista("ana", "vata_minerala")).versiune;
    const trimite = (om: Om, pret: number) => cere<{ eroare?: string }>(om, "/api/liste/vata_minerala/rezidential", "PUT",
      { id: randomUUID(), baza, continut: cuPret("vata_minerala", pret) });
    expect((await trimite("ana", 21)).status).toBe(200);
    const r = await trimite("dan", 22);
    expect(r.status).toBe(409);
    expect(r.corp.eroare).toContain("Ana a schimbat lista asta între timp");
    expect(pretul(await lista("dan", "vata_minerala"))).toBe(21);
  });

  daca()("deodată, pe o listă care are deja versiuni: una singură trece", async () => {
    const baza = (await lista("ana", "vata_minerala")).versiune;
    const r = await Promise.all((["ana", "dan"] as const).map((om, i) => cere(om, "/api/liste/vata_minerala/rezidential", "PUT",
      { id: randomUUID(), baza, continut: cuPret("vata_minerala", 31 + i) })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  daca()("„Pune la loc”: versiune nouă, cu prețurile celei de pornire", async () => {
    const v = await versiuni("ana", "elastomer/rezidential");
    const veche = v.at(-1)!;
    const id = randomUUID();
    const r = await cere("dan", "/api/liste/elastomer/rezidential", "PUT", { id, baza: v[0]!.id, versiune: veche.id });
    expect(r.status).toBe(200);
    const l = await lista("ana", "elastomer");
    expect(l).toMatchObject({ versiune: id, cine: "Dan" });
    expect((l.continut as ListaPreturi).cells).toEqual((listaDePornire("elastomer", "rezidential") as ListaPreturi).cells);
    const dupa = await versiuni("ana", "elastomer/rezidential");
    expect(dupa).toHaveLength(v.length + 1);
    expect(dupa[0]).toMatchObject({ activa: true, pusaLaLoc: true, schimbate: 1 });
  });

  daca()("altă firmă nu vede și nu poate pune la loc versiunile acesteia", async () => {
    const [v] = await versiuni("ana", "elastomer/rezidential");
    expect(await versiuni("alta", "elastomer/rezidential")).toHaveLength(1);
    const r = await cere("alta", "/api/liste/elastomer/rezidential", "PUT", { id: randomUUID(), baza: null, versiune: v!.id });
    expect(r.status).toBe(404);
  });

  daca()("ce nu e bun nu intră: 0, lista altui material, goluri pe industrial, material necunoscut", async () => {
    const pune = (cale: string, continut: unknown) => cere("alta", `/api/liste/${cale}`, "PUT", { id: randomUUID(), baza: null, continut });
    expect((await pune("elastomer/rezidential", cuPret("elastomer", 0))).status).toBe(400);
    expect((await pune("pvc/rezidential", cuPret("elastomer", 5))).status).toBe(400);
    expect((await pune("goluri_foc/industrial", listaDePornire("goluri_foc", "rezidential") as ListaGoluriFoc)).status).toBe(400);
    expect((await pune("aur/rezidential", {})).status).toBe(400);
    expect((await cere<ListeFirma>("alta", "/api/liste")).corp.liste).toEqual(listeDePornire());
  });

  daca()("rafinăria: prima listă scrisă de mână, fără una de pornire", async () => {
    const continut = copiaListei(cuPret("pvc", 9), "rafinarie");
    expect((await cere("ana", "/api/liste/pvc/rafinarie", "PUT", { id: randomUUID(), baza: null, continut })).status).toBe(200);
    expect(await versiuni("ana", "pvc/rafinarie")).toHaveLength(1);
    expect(pretul(await lista("dan", "pvc", "rafinarie"))).toBe(9);
  });

  daca()("db:seed reface doar listele la care n-a scris nimeni", async () => {
    const t = tenanti[0]!;
    await caTenant(prop.db, t, async (tx) => {
      const inox = listaDePornire("tabla_inox", "industrial")!;
      await tx.insert(listaPreturi).values({
        tenantId: t, sistem: "tabla_inox", destinatie: "industrial", denumire: inox.denumire, contine: inox.contine,
        moneda: "EUR", valabilDeLa: "2026-01-01", status: "activa", sursa: SURSA_FISIERE, continut: inox,
      });
      const deRefacut = await tx.select({ s: listaPreturi.sistem, d: listaPreturi.destinatie }).from(listaPreturi)
        .where(and(eq(listaPreturi.tenantId, t), refacuteDeSeed()));
      expect(deRefacut).toEqual([{ s: "tabla_inox", d: "industrial" }]);
    });
  });
});
