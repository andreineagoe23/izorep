/**
 * Listele de prețuri ale firmei (plan v2, Faza 8, D24, D25), pe tiparul listei
 * Conlit (`repo.ts`): o schimbare e o versiune nouă, activă, iar cea de dinainte
 * rămâne în bază, arhivată. Lista activă nu se editează (trigger, 0001) și e una
 * singură pe material și tip de ofertă (indexul unic, 0004). Ofertele salvate
 * nu se ating: prețul e copiat în liniile lor.
 *
 * - `GET /api/liste`: toate listele active, cu versiunea și cine a scris-o;
 * - `PUT /api/liste/:sistem/:destinatie`: prețuri noi, sau o versiune pusă la loc;
 * - `GET /api/liste/:sistem/:destinatie/versiuni`: ce a fost înainte.
 *
 * Serverul doar ține listele și le dă paginii; nu instalează niciodată un catalog
 * (`lists.ts`): starea aceea e a modulului, iar aici ar amesteca firmele.
 */
import { isDeepStrictEqual } from "node:util";
import { Hono, type Context as HonoCtx } from "hono";
import { z } from "zod";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Baza } from "../db/client.js";
import { listaPreturi, utilizator } from "../db/schema.js";
import { DESTINATII, type Destinatie } from "../pricing/lists.js";
import {
  SISTEME_LISTE, catePreturiSchimbate, listaDePornire, listeDePornire, verificaLista,
  type ContinutLista, type ListaDeScris, type ListaFirma, type ListeFirma, type VersiuneVeche,
} from "../pricing/liste-firma.js";
import { SURSA_FISIERE, SURSA_LA_LOC, SURSA_OM, dinFisiere } from "../db/surse-liste.js";
import type { Sistem } from "../pricing/types.js";
import type { Context } from "./contract.js";
import { Refuz } from "./repo.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type InTenant = <T>(c: HonoCtx<any>, lucru: (tx: Baza, ctx: Context) => Promise<T>) => Promise<T>;

type Rand = typeof listaPreturi.$inferSelect;

/** Ziua de azi la București: listele sunt valabile pe zile, iar serverul merge pe UTC. */
const azi = (): string => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Bucharest" });

const alePerechii = (sistem: Sistem, d: Destinatie) =>
  and(eq(listaPreturi.sistem, sistem), eq(listaPreturi.destinatie, d));

/**
 * Ce conține lista activă. Rândul scris de `db:seed` e o copie a fișierelor din
 * ziua aceea: cât firma n-a schimbat lista, fișierele aplicației sunt cele care
 * contează, altfel o corectură venită cu un deploy ar fi acoperită de copia veche.
 */
const inUz = (r: Pick<Rand, "sursa" | "continut">, sistem: Sistem, d: Destinatie): ContinutLista =>
  (dinFisiere(r.sursa) ? listaDePornire(sistem, d) : undefined) ?? r.continut as ContinutLista;

const forma = (r: Rand, cine: string | null): ListaFirma => {
  const sistem = r.sistem as Sistem;
  const destinatie = r.destinatie as Destinatie;
  const aOmului = !dinFisiere(r.sursa);
  return {
    sistem, destinatie, versiune: r.id, cand: aOmului ? r.creatLa.toISOString() : null, cine: aOmului ? cine : null,
    continut: inUz(r, sistem, destinatie),
  };
};

/** Versiunile active, ca un singur text: intră în `/api/date`, ca paginile deschise să afle de o listă nouă. */
export async function semnulListelor(tx: Baza): Promise<string> {
  const r = await tx.select({ id: listaPreturi.id }).from(listaPreturi)
    .where(eq(listaPreturi.status, "activa")).orderBy(asc(listaPreturi.id));
  return r.map((x) => x.id).join(" ");
}

export async function listeleFirmei(tx: Baza): Promise<ListeFirma> {
  const randuri = await tx.select({ l: listaPreturi, cine: utilizator.nume }).from(listaPreturi)
    .leftJoin(utilizator, eq(utilizator.id, listaPreturi.creatDe))
    .where(and(eq(listaPreturi.status, "activa"), inArray(listaPreturi.sistem, [...SISTEME_LISTE])));
  const scrise = randuri.map((r) => forma(r.l, r.cine));
  // Ce nu e încă în bază (o firmă nouă, fără `db:seed`) vine din fișiere, ca până acum.
  const lipsa = listeDePornire().filter((p) => !scrise.some((s) => s.sistem === p.sistem && s.destinatie === p.destinatie));
  return { semn: await semnulListelor(tx), liste: [...scrise, ...lipsa] };
}

const numele = async (tx: Baza, id: string | null): Promise<string | null> => {
  if (!id) return null;
  const [u] = await tx.select({ nume: utilizator.nume }).from(utilizator).where(eq(utilizator.id, id));
  return u?.nume ?? null;
};

const RAND_ORA = { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" } as const;

export async function scrieLista(tx: Baza, ctx: Context, sistem: Sistem, d: Destinatie, x: ListaDeScris): Promise<ListaFirma> {
  // Trimisă de două ori (răspunsul pierdut pe drum): versiunea ei există deja.
  const [deja] = await tx.select().from(listaPreturi).where(and(alePerechii(sistem, d), eq(listaPreturi.id, x.id)));
  if (deja) return forma(deja, await numele(tx, deja.creatDe));

  // Rândul activ, blocat: a doua salvare venită în același timp așteaptă, apoi
  // vede că versiunea ei de pornire nu mai e cea activă.
  const [acum] = await tx.select().from(listaPreturi)
    .where(and(alePerechii(sistem, d), eq(listaPreturi.status, "activa"))).for("update");
  if ((acum?.id ?? null) !== x.baza) {
    const [noua] = await tx.select().from(listaPreturi).where(and(alePerechii(sistem, d), eq(listaPreturi.status, "activa")));
    const cine = noua ? await numele(tx, noua.creatDe) : null;
    throw new Refuz(409, `${cine ?? "Un coleg"} a schimbat lista asta între timp${
      noua ? ` (${noua.creatLa.toLocaleString("ro-RO", RAND_ORA)})` : ""}. Prețurile tale nu s-au salvat peste ale lui.`);
  }

  let propus: unknown;
  let sursa = SURSA_OM;
  if ("versiune" in x) {
    const [veche] = await tx.select({ continut: listaPreturi.continut }).from(listaPreturi)
      .where(and(alePerechii(sistem, d), eq(listaPreturi.id, x.versiune)));
    if (!veche) throw new Refuz(404, "Versiunea asta nu mai există.");
    propus = veche.continut;
    sursa = SURSA_LA_LOC;
  } else propus = x.continut;
  const v = verificaLista(sistem, d, propus);
  if ("problema" in v) throw new Refuz(400, v.problema);

  // Prima schimbare a omului: lista de pornire intră și ea la „Versiunile”, ca să
  // se poată pune la loc. Rândul din `db:seed` ajunge, dacă are chiar prețurile folosite.
  const pornire = listaDePornire(sistem, d);
  const eraDePornire = !acum || dinFisiere(acum.sursa);
  if (eraDePornire && pornire && !(acum && isDeepStrictEqual(acum.continut, pornire))) {
    await tx.insert(listaPreturi).values({
      tenantId: ctx.tenantId, sistem, destinatie: d, denumire: pornire.denumire, contine: pornire.contine, moneda: pornire.moneda,
      valabilDeLa: "2026-01-01", valabilPanaLa: azi(), status: "arhivata", sursa: SURSA_FISIERE, continut: pornire,
      // Înaintea oricărei versiuni a omului, nu în aceeași clipă cu cea nouă.
      creatLa: new Date("2026-01-01T00:00:00Z"),
    });
  }
  if (acum) {
    await tx.update(listaPreturi).set({ status: "arhivata", valabilPanaLa: azi() }).where(eq(listaPreturi.id, acum.id));
  }
  const [scrisa] = await tx.insert(listaPreturi).values({
    id: x.id, tenantId: ctx.tenantId, sistem, destinatie: d, denumire: v.lista.denumire, contine: v.lista.contine,
    moneda: v.lista.moneda, valabilDeLa: azi(), status: "activa", sursa, continut: v.lista, creatDe: ctx.utilizatorId,
  }).returning();
  return forma(scrisa!, await numele(tx, ctx.utilizatorId));
}

/** Versiunile unei liste, cea mai nouă întâi. */
export async function versiunileListei(tx: Baza, sistem: Sistem, d: Destinatie): Promise<VersiuneVeche[]> {
  const randuri = await tx.select({ l: listaPreturi, cine: utilizator.nume }).from(listaPreturi)
    .leftJoin(utilizator, eq(utilizator.id, listaPreturi.creatDe))
    .where(alePerechii(sistem, d)).orderBy(desc(listaPreturi.creatLa)).limit(100);
  if (randuri.length === 0) {
    return listaDePornire(sistem, d)
      ? [{ id: null, cand: null, cine: null, activa: true, pusaLaLoc: false, schimbate: null }] : [];
  }
  return randuri.map(({ l, cine }, i) => {
    const f = forma(l, cine);
    const inainte = randuri[i + 1]?.l;
    return {
      id: l.id, cand: f.cand, cine: f.cine, activa: l.status === "activa", pusaLaLoc: l.sursa === SURSA_LA_LOC,
      schimbate: inainte ? catePreturiSchimbate(inainte.continut as ContinutLista, l.continut as ContinutLista) : null,
    };
  });
}

const PerecheZ = z.object({
  sistem: z.enum(SISTEME_LISTE as unknown as [Sistem, ...Sistem[]]),
  destinatie: z.enum(DESTINATII as unknown as [Destinatie, ...Destinatie[]]),
});
const Baza_ = { id: z.string().uuid(), baza: z.string().uuid().nullable() };
const ListaZ = z.union([
  z.object({ ...Baza_, versiune: z.string().uuid() }).strict(),
  // Conținutul îl verifică `verificaLista`, cu mesaje pentru om.
  z.object({ ...Baza_, continut: z.object({}).passthrough() }).strict(),
]);

export function ruteListe(inTenant: InTenant): Hono {
  const app = new Hono();
  app.get("/liste", async (c) => c.json(await inTenant(c, (tx) => listeleFirmei(tx))));
  app.get("/liste/:sistem/:destinatie/versiuni", async (c) => {
    const p = PerecheZ.parse(c.req.param());
    return c.json(await inTenant(c, (tx) => versiunileListei(tx, p.sistem, p.destinatie)));
  });
  app.put("/liste/:sistem/:destinatie", async (c) => {
    const p = PerecheZ.parse(c.req.param());
    const corp = ListaZ.parse(await c.req.json()) as unknown as ListaDeScris;
    return c.json(await inTenant(c, (tx, ctx) => scrieLista(tx, ctx, p.sistem, p.destinatie, corp)));
  });
  return app;
}
