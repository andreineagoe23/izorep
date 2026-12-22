/**
 * Factura fara comanda (planul v2, Faza 6, D15): `POST /api/facturi`.
 *
 * O singura cerere si o singura tranzactie: comanda, trimiterea ei, intrarile
 * cu preturi si factura atasata, prin aceleasi operatii ca drumul cu comanda
 * (`repo.ts`). Comanda se scrie intai ciorna si apoi se trimite, ca
 * trigger-ul `comanda_trimisa_inghetata` sa vada drumul obisnuit. Pagina
 * trimite doar ce scrie pe factura si id-urile; cantitatile in stoc, preturile
 * in euro si transportul se socotesc aici.
 */
import { Hono, type Context as HonoCtx } from "hono";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import type { Baza } from "../db/client.js";
import { comanda } from "../db/schema.js";
import { ACCESORIU, articolAccesoriu, articolDin, UM_ACCESORII, type Articol, type UmAccesoriu } from "../stoc/registru.js";
import { receptieDinFactura, valideazaFactura, type FacturaDirecta } from "../stoc/factura-directa.js";
import { estePlacaFoc } from "../stoc/placi-foc.js";
import type { Context } from "./contract.js";
import { ataseazaDocument, puneComanda, receptioneaza, Refuz, santierInchis, stareDepozit, trimiteComanda } from "./repo.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type InTenant = <T>(c: HonoCtx<any>, lucru: (tx: Baza, ctx: Context) => Promise<T>) => Promise<T>;

const Id = z.string().min(1).max(200);
const DataZ = z.string().max(40).refine((d) => !Number.isNaN(new Date(d).getTime()), "Data nu e o dată.");
const PretZ = z.object({ valoare: z.number().finite().nonnegative().max(1e9), moneda: z.enum(["EUR", "RON"]) });
/**
 * Cheia si unitatea nu se cred din pagina: le reface `articolDin`. La accesoriu
 * (lista de produse a firmei) din denumire si unitatea de pe factura.
 */
const ArticolZ = z.object({
  // Placile de foc (Conlit pe clasa, Pirorock) au sistemul lor, nu vata minerala (`placi-foc.ts`).
  sistem: z.string().refine((s) => (["elastomer", "vata_minerala", "tabla", "tabla_inox", "pvc", ACCESORIU] as string[]).includes(s)
    || estePlacaFoc(s), "Materialul nu e cunoscut."),
  forma: z.enum(["tub", "placa", "saltea", "tabla"]).optional(),
  grosime_mm: z.number().finite().nullable(), rand: z.number().finite().nullable(),
  denumire: z.string().trim().min(1).max(150).optional(), um: z.enum(UM_ACCESORII).optional(),
}).refine((a) => a.sistem !== ACCESORIU || (a.denumire && a.um), "Accesoriul are nevoie de denumire și unitate.");
const articolCurat = (a: z.infer<typeof ArticolZ>): Articol =>
  a.sistem === ACCESORIU ? articolAccesoriu(a.denumire!, a.um as UmAccesoriu) : articolDin(a as Articol);
export const FacturaDirectaZ = z.object({
  id: Id, creat: DataZ, santier: Id.optional(), spre: Id, firma: z.string().min(1).max(200), furnizor: z.string().min(1).max(200),
  document: z.object({
    tip: z.literal("factura"), serie: z.string().max(50).optional(), numar: z.string().min(1).max(100), data: DataZ,
  }),
  curs: z.number().finite().positive().optional(), transport: PretZ.optional(),
  linii: z.array(z.object({ id: Id, articol: ArticolZ, cantitate: z.number().finite().positive().max(1e9), pret: PretZ })).min(1).max(500),
  /** Id-urile intrarilor, cate unul pe linie. */
  ids: z.array(Id).min(1).max(500),
  /** Poza sau PDF-ul facturii, atasat comenzii. Doar poze si PDF, ca la receptie. */
  atasat: z.object({
    id: Id, nume: z.string().min(1).max(200),
    fisier: z.string().regex(/^data:(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf);base64,/),
  }).optional(),
});
export type FacturaPeFir = z.infer<typeof FacturaDirectaZ>;

/** Scrie factura. Trimisa din nou (aceeasi comanda), nu schimba nimic si intoarce 0. */
export async function treceFacturaDirecta(tx: Baza, ctx: Context, corp: FacturaPeFir): Promise<number> {
  const { ids, atasat, linii, ...rest } = corp;
  // Doi oameni care trec aceeasi factura deodata: al doilea asteapta si o gaseste trecuta.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`factura:${ctx.tenantId}`}))`);
  const [exista] = await tx.select({ id: comanda.id }).from(comanda).where(eq(comanda.id, rest.id));
  if (exista) return 0;
  const f = {
    ...rest,
    linii: linii.map((l) => ({ ...l, articol: articolCurat(l.articol) })),
  } as FacturaDirecta;
  const inchis = await santierInchis(tx, [f.santier, f.spre]);
  if (inchis) throw new Refuz(409, `Șantierul ${inchis} e închis: nu mai primește material.`);
  const { miscari } = await stareDepozit(tx);
  const gresit = valideazaFactura(f, []);
  if (gresit) throw new Refuz(400, gresit);
  const deja = valideazaFactura(f, miscari);
  if (deja) throw new Refuz(409, deja);
  const { comanda: c, ...r } = receptieDinFactura(f);
  await puneComanda(tx, ctx, c);
  await trimiteComanda(tx, c.id, f.creat);
  const scrise = await receptioneaza(tx, ctx, c.id, r, ids, f.creat);
  // Id-uri de miscari deja folosite: comanda ar ramane fara marfa. Mai bine nimic.
  if (scrise !== f.linii.length) throw new Refuz(409, "Factura nu s-a putut trece întreagă. Încearcă din nou.");
  if (atasat) {
    await ataseazaDocument(tx, ctx, {
      ...atasat, comanda: c.id, tip: "factura", numar: [f.document.serie, f.document.numar].filter(Boolean).join(" "),
    });
  }
  return scrise;
}

export function ruteFactura(inTenant: InTenant): Hono {
  const app = new Hono();
  app.post("/facturi", async (c) => {
    const corp = FacturaDirectaZ.parse(await c.req.json());
    return c.json({ scrise: await inTenant(c, (tx, ctx) => treceFacturaDirecta(tx, ctx, corp)) });
  });
  return app;
}
