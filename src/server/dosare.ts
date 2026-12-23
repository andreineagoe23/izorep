/**
 * Beneficiarii, cu dosare (plan v2, Faza 4; migrarea 0021). Un beneficiar pe
 * firma emitentă, câte un dosar pe lucrare și dosarele făcute de om.
 *
 * Dosarul lucrării se face singur, la salvarea ofertei (`dosarulLucrarii`), și
 * o urmează: beneficiarul scris altfel pe următoarea versiune îl mută la cel
 * nou. Documentele oficiale intră cu octeții care au plecat
 * (`pastreazaDocument`), o singură dată la aceeași amprentă.
 *
 * `repo.ts` cheamă de aici dosarul (la ofertă, la ștergere, la mutare), iar de
 * acolo vine `Refuz`: cele două fișiere se importă unul pe altul, dar numai în
 * funcții, nimic nu rulează la încărcare.
 */
import { createHash, randomUUID } from "node:crypto";
import { Hono, type Context as HonoCtx } from "hono";
import { z } from "zod";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Baza } from "../db/client.js";
import { beneficiar, cerere, dosar, firma, fisier, masuratoare, oferta, santier } from "../db/schema.js";
import {
  CE_SE_PRIMESTE, FELURI_DOCUMENT, MARIME_MAXIMA, cheieBeneficiar, cheieDosar, numeCurat, tipFisier,
  type FelDocument, type FelFisier, type RezultatPastrare, type StareDosare,
} from "../lucrari/dosare.js";
import type { Stergere } from "../../web/stergere.js";
import type { Context } from "./contract.js";
import type { DepozitFisiere } from "./depozit-fisiere.js";
import { deSters, octetii, puneFisier } from "./fisiere.js";
import { Refuz } from "./repo.js";

const iso = (d: Date): string => d.toISOString();

/* ------------------------------------------------------------- citirea */

/** Listele, fără conținut: intră în `/api/date`, deci se țin la zi cu mesajele serverului. */
export async function stareDosare(tx: Baza): Promise<StareDosare> {
  const ben = await tx.select({ id: beneficiar.id, firma: firma.cod, denumire: beneficiar.denumire }).from(beneficiar)
    .innerJoin(firma, eq(firma.id, beneficiar.firmaId)).where(isNull(beneficiar.unitIn)).orderBy(asc(beneficiar.denumire), asc(beneficiar.id));
  const dos = await tx.select().from(dosar).orderBy(asc(dosar.creatLa), asc(dosar.id));
  const fis = await tx.select({
    id: fisier.id, beneficiar: fisier.beneficiarId, dosar: fisier.dosarId, nume: fisier.nume, marime: fisier.marime,
    fel: fisier.fel, document: fisier.document, cand: fisier.creatLa,
  }).from(fisier).orderBy(asc(fisier.creatLa), asc(fisier.id));
  const poze = await tx.select({ id: masuratoare.id, santier: masuratoare.santierId, cand: masuratoare.creatLa }).from(masuratoare)
    .where(and(or(isNotNull(masuratoare.poza), isNotNull(masuratoare.cheie)), isNotNull(masuratoare.santierId)))
    .orderBy(asc(masuratoare.creatLa), asc(masuratoare.id));
  return {
    beneficiari: ben.map((b) => ({ id: b.id, firma: b.firma ?? "", denumire: b.denumire })),
    dosare: dos.map((d) => ({
      id: d.id, beneficiar: d.beneficiarId, nume: d.nume, creat: iso(d.creatLa),
      ...(d.parinteId ? { parinte: d.parinteId } : {}), ...(d.cerereId ? { cerere: d.cerereId } : {}),
      ...(d.santierId ? { santier: d.santierId } : {}),
    })),
    fisiere: fis.map((f) => ({
      id: f.id, beneficiar: f.beneficiar, nume: f.nume, marime: f.marime, fel: f.fel as FelFisier, cand: iso(f.cand),
      ...(f.dosar ? { dosar: f.dosar } : {}), ...(f.document ? { document: f.document } : {}),
    })),
    poze: poze.map((p) => ({ id: p.id, santier: p.santier!, cand: iso(p.cand) })),
  };
}

/* ----------------------------------------------------- dosarul lucrării */

export type Lucrarea = { cerere: string } | { santier: string };

/** Ce scrie pe lucrare, din bază: firma, beneficiarul și obiectivul, în aceeași ordine ca `web/lucrare.ts`. */
interface DateLucrare { cerere: string | null; santier: string | null; firmaId: string | null; client: string; nume: string }

async function dateLucrare(tx: Baza, l: Lucrarea): Promise<DateLucrare> {
  const coloane = { id: santier.id, firmaId: santier.firmaId, denumire: santier.denumire, fisier: santier.fisier, ofertaId: santier.ofertaId, plan: santier.plan };
  let cerereId = "cerere" in l ? l.cerere : null;
  let s: { id: string; firmaId: string | null; denumire: string; fisier: string; ofertaId: string | null; plan: unknown } | undefined;
  if ("santier" in l) {
    [s] = await tx.select(coloane).from(santier).where(eq(santier.id, l.santier));
    if (!s) throw new Refuz(404, "Șantierul nu mai e în aplicație.");
    cerereId = (s.plan as { cerere?: string }).cerere ?? null;
    if (!cerereId && s.ofertaId) {
      const [o] = await tx.select({ c: oferta.cerereId }).from(oferta).where(eq(oferta.id, s.ofertaId));
      cerereId = o?.c ?? null;
    }
    // Planurile vechi, fără cerere: legate de cea mai nouă cerere cu același fișier, ca `lucrariDin`.
    if (!cerereId) {
      const [c] = await tx.select({ id: cerere.id }).from(cerere).where(eq(cerere.nume, s.fisier)).orderBy(desc(cerere.cand)).limit(1);
      cerereId = c?.id ?? null;
    }
  }
  const [c] = cerereId ? await tx.select({ id: cerere.id, nume: cerere.nume }).from(cerere).where(eq(cerere.id, cerereId)) : [];
  if ("cerere" in l && !c) throw new Refuz(404, "Cererea nu mai e în aplicație.");
  if (c && !s) {
    [s] = await tx.select(coloane).from(santier).where(sql`${santier.plan} ->> 'cerere' = ${c.id}`).orderBy(desc(santier.creat)).limit(1);
  }
  const [o] = c ? await tx.select({ firmaId: oferta.firmaId, client: oferta.client, obiectiv: oferta.obiectiv }).from(oferta)
    .where(eq(oferta.cerereId, c.id)).orderBy(desc(oferta.versiune)).limit(1) : [];
  const client = (o?.client.trim() || (s?.plan as { client?: string } | undefined)?.client?.trim()) ?? "";
  return {
    cerere: c?.id ?? null,
    santier: c ? null : s?.id ?? null,
    firmaId: s?.firmaId ?? o?.firmaId ?? null,
    client,
    nume: o?.obiectiv.trim() || s?.denumire.trim() || client || c?.nume || s?.fisier || "Lucrare",
  };
}

/** Beneficiarul după firmă și nume; unit cu altul, cel în care a intrat. Nou, se face. */
async function beneficiarulCu(tx: Baza, ctx: Context, firmaId: string, denumire: string): Promise<string> {
  const cheie = cheieBeneficiar(denumire);
  await tx.insert(beneficiar).values({
    tenantId: ctx.tenantId, id: randomUUID(), firmaId, denumire: denumire.replace(/\s+/g, " ").trim(), cheie, creatDe: ctx.utilizatorId,
  }).onConflictDoNothing();
  const [b] = await tx.select({ id: beneficiar.id, unitIn: beneficiar.unitIn }).from(beneficiar)
    .where(and(eq(beneficiar.firmaId, firmaId), eq(beneficiar.cheie, cheie)));
  return b!.unitIn ?? b!.id;
}

/** Un beneficiar rămas fără dosare și fără fișiere (numele greșit de pe prima versiune) pleacă, cu cele unite în el. */
async function curataBeneficiar(tx: Baza, id: string): Promise<void> {
  const [d] = await tx.select({ id: dosar.id }).from(dosar).where(eq(dosar.beneficiarId, id)).limit(1);
  const [f] = await tx.select({ id: fisier.id }).from(fisier).where(eq(fisier.beneficiarId, id)).limit(1);
  if (d || f) return;
  await tx.delete(beneficiar).where(eq(beneficiar.unitIn, id));
  await tx.delete(beneficiar).where(eq(beneficiar.id, id));
}

/** Fișierele omului, mutate direct la beneficiarul `spre`; ce e deja acolo, la aceeași amprentă, nu se dublează. */
async function mutaFisiereLibere(tx: Baza, ctx: Context, ids: readonly string[], spre: string): Promise<void> {
  for (const id of ids) {
    const [f] = await tx.select({ sha: fisier.sha256 }).from(fisier).where(eq(fisier.id, id));
    if (!f) continue;
    // Același fișier e deja la beneficiar: rămâne unul singur, conținutul e identic.
    const [are] = await tx.select({ id: fisier.id }).from(fisier)
      .where(and(eq(fisier.beneficiarId, spre), isNull(fisier.dosarId), eq(fisier.fel, "incarcat"), eq(fisier.sha256, f.sha))).limit(1);
    if (are && are.id !== id) deSters(ctx, await tx.delete(fisier).where(eq(fisier.id, id)).returning({ cheie: fisier.cheie }));
    else await tx.update(fisier).set({ beneficiarId: spre, dosarId: null }).where(eq(fisier.id, id));
  }
}

export interface RezultatDosar {
  fel: "facut" | "era" | "mutat" | "fara-beneficiar" | "fara-firma";
  id: string | null;
  nume: string;
  client: string;
}

/**
 * Dosarul lucrării, făcut dacă lipsește. Stă la beneficiarul de pe ultima
 * ofertă, pe firma lucrării, și poartă numele obiectivului: amândouă se pot
 * schimba la o versiune nouă, iar dosarul le urmează, cu tot ce e în el. Fără
 * beneficiar scris nu se inventează unul: `id` e null.
 */
export async function dosarulLucrarii(tx: Baza, ctx: Context, l: Lucrarea): Promise<RezultatDosar> {
  const d = await dateLucrare(tx, l);
  const rest = { nume: d.nume, client: d.client };
  const alLui = d.cerere ? eq(dosar.cerereId, d.cerere) : eq(dosar.santierId, d.santier!);
  const [are] = await tx.select().from(dosar).where(alLui);
  if (!cheieBeneficiar(d.client)) return { fel: are ? "era" : "fara-beneficiar", id: are?.id ?? null, ...rest };
  // Fără firmă scrisă pe lucrare, prima firmă, ca `firmaLucrare`.
  const firmaId = d.firmaId ?? (await tx.select({ id: firma.id }).from(firma).where(eq(firma.cod, "radoia")))[0]?.id;
  if (!firmaId) return { fel: are ? "era" : "fara-firma", id: are?.id ?? null, ...rest };
  const ben = await beneficiarulCu(tx, ctx, firmaId, d.client);
  if (!are) {
    await tx.insert(dosar).values({
      tenantId: ctx.tenantId, id: randomUUID(), beneficiarId: ben, cerereId: d.cerere, santierId: d.santier, nume: d.nume, creatDe: ctx.utilizatorId,
    }).onConflictDoNothing();
    const [nou] = await tx.select({ id: dosar.id }).from(dosar).where(alLui);
    return { fel: "facut", id: nou!.id, ...rest };
  }
  if (are.nume !== d.nume) await tx.update(dosar).set({ nume: d.nume }).where(eq(dosar.id, are.id));
  if (are.beneficiarId === ben) return { fel: "era", id: are.id, ...rest };
  const copii = await tx.select({ id: dosar.id }).from(dosar).where(eq(dosar.parinteId, are.id));
  const ids = [are.id, ...copii.map((c) => c.id)];
  await tx.update(dosar).set({ beneficiarId: ben }).where(inArray(dosar.id, ids));
  await tx.update(fisier).set({ beneficiarId: ben }).where(inArray(fisier.dosarId, ids));
  await curataBeneficiar(tx, are.beneficiarId);
  return { fel: "mutat", id: are.id, ...rest };
}

/**
 * Dosarele tuturor ofertelor salvate și ale șantierelor fără cerere: o dată,
 * pentru cele de dinainte de Faza 4 (`npm run dosare`), și la mutarea datelor
 * din browser. Idempotentă.
 */
export async function dosareleLucrarilor(tx: Baza, ctx: Context): Promise<RezultatDosar[]> {
  const cuOferta = await tx.selectDistinct({ id: oferta.cerereId }).from(oferta).orderBy(asc(oferta.cerereId));
  const santiere = await tx.select({ id: santier.id }).from(santier).orderBy(asc(santier.id));
  const out: RezultatDosar[] = [];
  const vazute = new Set<string>();
  for (const l of [...cuOferta.map((c) => ({ cerere: c.id })), ...santiere.map((s) => ({ santier: s.id }))]) {
    const r = await dosarulLucrarii(tx, ctx, l);
    // Șantierul unei cereri deja văzute dă același dosar.
    const cheie = r.id ?? JSON.stringify(l);
    if (!vazute.has(cheie)) out.push(r);
    vazute.add(cheie);
  }
  return out;
}

/* --------------------------------------------------------- fișierele */

const amprenta = (b: Buffer): string => createHash("sha256").update(b).digest("hex");

/**
 * Același conținut, de același fel, e deja în același loc (`fisier_amprenta_idx`):
 * nu se mai pune în depozit, ca să nu rămână un obiect fără rând.
 */
async function eDeja(tx: Baza, loc: { beneficiar: string; dosar: string | null; fel: string; sha: string }): Promise<boolean> {
  const [f] = await tx.select({ id: fisier.id }).from(fisier).where(and(
    eq(fisier.beneficiarId, loc.beneficiar), loc.dosar ? eq(fisier.dosarId, loc.dosar) : isNull(fisier.dosarId),
    eq(fisier.fel, loc.fel), eq(fisier.sha256, loc.sha),
  )).limit(1);
  return Boolean(f);
}

/** Documentul descărcat acum din aplicație, în dosarul lucrării lui, cu octeții care au plecat. */
export async function pastreazaDocument(
  tx: Baza, ctx: Context, x: { lucrare: Lucrarea; fel: FelDocument; document?: string | undefined; nume: string; continut: Buffer },
): Promise<RezultatPastrare> {
  const nume = numeCurat(x.nume);
  const tip = tipFisier(nume, x.continut);
  if (!tip) throw new Refuz(400, "Documentul nu are forma așteptată.");
  const d = await dosarulLucrarii(tx, ctx, x.lucrare);
  if (!d.id) return "fara-beneficiar";
  const [loc] = await tx.select({ ben: dosar.beneficiarId }).from(dosar).where(eq(dosar.id, d.id));
  const sha = amprenta(x.continut);
  if (await eDeja(tx, { beneficiar: loc!.ben, dosar: d.id, fel: x.fel, sha })) return "era";
  const id = randomUUID();
  const pus = await tx.insert(fisier).values({
    tenantId: ctx.tenantId, id, beneficiarId: loc!.ben, dosarId: d.id, nume, tip, marime: x.continut.length,
    sha256: sha, cheie: await puneFisier(ctx, "fisier", id, x.continut, tip), fel: x.fel, document: x.document ?? null,
    creatDe: ctx.utilizatorId,
  }).onConflictDoNothing().returning({ id: fisier.id });
  return pus.length ? "pus" : "era";
}

/** Un fișier al omului. Retrimis (același id) sau pus de două ori în același loc, nu se dublează. */
export async function adaugaFisier(
  tx: Baza, ctx: Context, x: { id: string; beneficiar: string; dosar?: string | undefined; nume: string; continut: Buffer },
): Promise<RezultatPastrare> {
  const nume = numeCurat(x.nume);
  if (x.continut.length > MARIME_MAXIMA) throw new Refuz(400, `„${nume}” are peste 15 MB. ${CE_SE_PRIMESTE}`);
  const tip = tipFisier(nume, x.continut);
  if (!tip) throw new Refuz(400, `„${nume}” nu se poate pune: nu e fișierul pe care îl arată numele. ${CE_SE_PRIMESTE}`);
  await beneficiarDeschis(tx, x.beneficiar);
  if (x.dosar) {
    const [d] = await tx.select({ ben: dosar.beneficiarId }).from(dosar).where(eq(dosar.id, x.dosar));
    if (!d || d.ben !== x.beneficiar) throw new Refuz(404, "Dosarul nu mai există sau e la alt beneficiar.");
  }
  const sha = amprenta(x.continut);
  // Retrimis (același id) sau pus de două ori în același loc: e deja, fără un obiect în plus.
  const [acelasi] = await tx.select({ id: fisier.id }).from(fisier).where(eq(fisier.id, x.id));
  if (acelasi || await eDeja(tx, { beneficiar: x.beneficiar, dosar: x.dosar ?? null, fel: "incarcat", sha })) return "era";
  const pus = await tx.insert(fisier).values({
    tenantId: ctx.tenantId, id: x.id, beneficiarId: x.beneficiar, dosarId: x.dosar ?? null, nume, tip, marime: x.continut.length,
    sha256: sha, cheie: await puneFisier(ctx, "fisier", x.id, x.continut, tip), fel: "incarcat", creatDe: ctx.utilizatorId,
  }).onConflictDoNothing().returning({ id: fisier.id });
  return pus.length ? "pus" : "era";
}

export async function stergeFisier(tx: Baza, ctx: Context, id: string): Promise<void> {
  const [f] = await tx.select({ fel: fisier.fel }).from(fisier).where(eq(fisier.id, id));
  if (!f) return;
  if (f.fel !== "incarcat") throw new Refuz(409, "Documentele făcute de aplicație rămân în dosar: arată exact ce a plecat. Se șterg doar odată cu lucrarea.");
  deSters(ctx, await tx.delete(fisier).where(eq(fisier.id, id)).returning({ cheie: fisier.cheie }));
}

/* ------------------------------------------------- dosarele omului */

async function beneficiarDeschis(tx: Baza, id: string): Promise<{ firmaId: string; denumire: string }> {
  const [b] = await tx.select({ firmaId: beneficiar.firmaId, denumire: beneficiar.denumire }).from(beneficiar)
    .where(and(eq(beneficiar.id, id), isNull(beneficiar.unitIn)));
  if (!b) throw new Refuz(404, "Beneficiarul nu mai există: poate a fost unit cu altul.");
  return b;
}

/** Două dosare cu același nume unul lângă altul nu se mai deosebesc. */
async function numeLiber(tx: Baza, ben: string, parinte: string | null, nume: string, inAfara?: string): Promise<void> {
  const vecine = await tx.select({ id: dosar.id, nume: dosar.nume }).from(dosar)
    .where(and(eq(dosar.beneficiarId, ben), parinte ? eq(dosar.parinteId, parinte) : isNull(dosar.parinteId)));
  if (vecine.some((v) => v.id !== inAfara && cheieDosar(v.nume) === cheieDosar(nume))) {
    throw new Refuz(409, `Există deja un dosar „${nume}” aici. Alege alt nume.`);
  }
}

export async function faDosar(
  tx: Baza, ctx: Context, x: { id: string; beneficiar: string; parinte?: string | undefined; nume: string },
): Promise<void> {
  const [are] = await tx.select({ id: dosar.id }).from(dosar).where(eq(dosar.id, x.id));
  if (are) return;
  await beneficiarDeschis(tx, x.beneficiar);
  if (x.parinte) {
    const [p] = await tx.select().from(dosar).where(eq(dosar.id, x.parinte));
    if (!p || p.beneficiarId !== x.beneficiar) throw new Refuz(404, "Dosarul nu mai există sau e la alt beneficiar.");
    if (!p.cerereId && !p.santierId) throw new Refuz(400, "Un dosar nou se face la beneficiar sau în dosarul unei lucrări.");
  }
  await numeLiber(tx, x.beneficiar, x.parinte ?? null, x.nume);
  await tx.insert(dosar).values({
    tenantId: ctx.tenantId, id: x.id, beneficiarId: x.beneficiar, parinteId: x.parinte ?? null, nume: x.nume, creatDe: ctx.utilizatorId,
  }).onConflictDoNothing();
}

/** Doar dosarele omului: cel al lucrării își ia numele din ofertă. */
async function dosarDeOm(tx: Baza, id: string): Promise<typeof dosar.$inferSelect> {
  const [d] = await tx.select().from(dosar).where(eq(dosar.id, id));
  if (!d) throw new Refuz(404, "Dosarul nu mai există.");
  if (d.cerereId || d.santierId) throw new Refuz(409, "Dosarul unei lucrări ține de lucrare: își ia numele din ofertă și se șterge odată cu ea.");
  return d;
}

export async function redenumesteDosar(tx: Baza, id: string, nume: string): Promise<void> {
  const d = await dosarDeOm(tx, id);
  await numeLiber(tx, d.beneficiarId, d.parinteId, nume, id);
  await tx.update(dosar).set({ nume }).where(eq(dosar.id, id));
}

export async function stergeDosar(tx: Baza, id: string): Promise<void> {
  await dosarDeOm(tx, id);
  const [f] = await tx.select({ id: fisier.id }).from(fisier).where(eq(fisier.dosarId, id)).limit(1);
  if (f) throw new Refuz(409, "Dosarul nu e gol. Șterge întâi fișierele din el.");
  await tx.delete(dosar).where(eq(dosar.id, id));
}

/**
 * „Unește cu…”: tot ce e la `din` trece la `spre`. `din` rămâne în bază,
 * ascuns, ca o ofertă viitoare pe numele lui să ajungă tot la `spre`.
 */
export async function unesteBeneficiari(tx: Baza, ctx: Context, din: string, spre: string): Promise<void> {
  if (din === spre) throw new Refuz(400, "Alege alt beneficiar: e același.");
  const [a, b] = [await beneficiarDeschis(tx, din), await beneficiarDeschis(tx, spre)];
  if (a.firmaId !== b.firmaId) throw new Refuz(400, "Se unesc doar doi beneficiari ai aceleiași firme.");
  // Dosarele omului cu același nume rămân două, cu numele de unde vine al doilea: conținutul nu se amestecă.
  const aleLui = await tx.select().from(dosar).where(and(eq(dosar.beneficiarId, spre), isNull(dosar.parinteId)));
  for (const d of await tx.select().from(dosar).where(and(eq(dosar.beneficiarId, din), isNull(dosar.parinteId), isNull(dosar.cerereId), isNull(dosar.santierId)))) {
    if (aleLui.some((x) => cheieDosar(x.nume) === cheieDosar(d.nume))) {
      await tx.update(dosar).set({ nume: `${d.nume} (${a.denumire})` }).where(eq(dosar.id, d.id));
    }
  }
  await tx.update(dosar).set({ beneficiarId: spre }).where(eq(dosar.beneficiarId, din));
  await tx.update(fisier).set({ beneficiarId: spre }).where(and(eq(fisier.beneficiarId, din), isNotNull(fisier.dosarId)));
  const libere = await tx.select({ id: fisier.id }).from(fisier).where(and(eq(fisier.beneficiarId, din), isNull(fisier.dosarId)));
  await mutaFisiereLibere(tx, ctx, libere.map((f) => f.id), spre);
  // Cei uniți mai demult în `din` trec și ei: `beneficiarulCu` face un singur pas.
  await tx.update(beneficiar).set({ unitIn: spre }).where(or(eq(beneficiar.id, din), eq(beneficiar.unitIn, din)));
}

/* ------------------------------------------------- ștergerea lucrării */

/**
 * Partea de dosar din „Șterge lucrarea”, după `ceSeSterge` (care o și arată în
 * panou). Documentele aplicației se șterg; fișierele omului și dosarele lui
 * trec la beneficiar. `app.sterge_lucrare` e deja pus de `stergeLucrarea`.
 */
export async function stergeDinDosare(tx: Baza, ctx: Context, s: Stergere): Promise<void> {
  const sterge = async (unde: SQL | undefined) => deSters(ctx, await tx.delete(fisier).where(unde).returning({ cheie: fisier.cheie }));
  if (s.documenteDosar?.length) await sterge(inArray(fisier.id, s.documenteDosar));
  for (const d of s.dosare ?? []) {
    const copii = await tx.select().from(dosar).where(eq(dosar.parinteId, d.id));
    const vecine = await tx.select({ nume: dosar.nume }).from(dosar).where(and(eq(dosar.beneficiarId, d.beneficiar), isNull(dosar.parinteId)));
    for (const c of copii) {
      const [f] = await tx.select({ id: fisier.id }).from(fisier).where(eq(fisier.dosarId, c.id)).limit(1);
      if (!f) { await tx.delete(dosar).where(eq(dosar.id, c.id)); continue; }
      const dublu = vecine.some((v) => cheieDosar(v.nume) === cheieDosar(c.nume));
      await tx.update(dosar).set({ parinteId: null, ...(dublu ? { nume: `${c.nume} (${d.nume})` } : {}) }).where(eq(dosar.id, c.id));
    }
    const aleOmului = await tx.select({ id: fisier.id }).from(fisier).where(and(eq(fisier.dosarId, d.id), eq(fisier.fel, "incarcat")));
    await mutaFisiereLibere(tx, ctx, aleOmului.map((f) => f.id), d.beneficiar);
    // Un document pus între timp de un coleg, după ce s-a socotit lista: pleacă și el, cu lucrarea.
    await sterge(eq(fisier.dosarId, d.id));
    await tx.delete(dosar).where(eq(dosar.id, d.id));
    await curataBeneficiar(tx, d.beneficiar);
  }
}

/* ------------------------------------------------------------- rutele */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type InTenant = <T>(c: HonoCtx<any>, lucru: (tx: Baza, ctx: Context) => Promise<T>) => Promise<T>;

const Id = z.string().min(1).max(200);
const Nume = z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(120));
/** Base64, neverificat ca text (o expresie regulată pe 20 MB e scumpă): conținutul îl verifică `tipFisier`. */
const Base64 = z.string().min(1);
const DocumentZ = z.object({
  cerere: Id.optional(), santier: Id.optional(), fel: z.enum(FELURI_DOCUMENT), document: z.string().max(200).optional(),
  nume: z.string().min(1).max(300), fisier: Base64,
}).refine((x) => (x.cerere === undefined) !== (x.santier === undefined), "O lucrare: cererea sau șantierul.");
const FisierZ = z.object({ id: Id, beneficiar: Id, dosar: Id.optional(), nume: z.string().min(1).max(300), fisier: Base64 });

/**
 * Mereu ca atașament, niciodată deschis ca pagină de pe domeniul nostru.
 * `encodeURIComponent` lasă apostroful și parantezele, pe care RFC 5987 nu le
 * vrea: unele browsere ar tăia numele acolo.
 */
const caAtasament = (nume: string): string =>
  `attachment; filename*=UTF-8''${encodeURIComponent(nume).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;

export function ruteDosare(inTenant: InTenant, fisiere: DepozitFisiere): Hono {
  const app = new Hono();
  const trimite = (c: HonoCtx, f: { nume: string; tip: string; continut: Buffer }) =>
    c.body(new Uint8Array(f.continut), 200, { "Content-Type": f.tip, "Content-Disposition": caAtasament(f.nume) });

  app.get("/dosare", async (c) => c.json(await inTenant(c, stareDosare)));

  app.post("/dosare", async (c) => {
    const x = z.object({ id: Id, beneficiar: Id, parinte: Id.optional(), nume: Nume }).parse(await c.req.json());
    await inTenant(c, (tx, ctx) => faDosar(tx, ctx, x));
    return c.json({ ok: true });
  });
  app.post("/dosare/pastreaza", async (c) => {
    const x = DocumentZ.parse(await c.req.json());
    const lucrare: Lucrarea = x.cerere !== undefined ? { cerere: x.cerere } : { santier: x.santier! };
    return c.json({ rezultat: await inTenant(c, (tx, ctx) => pastreazaDocument(tx, ctx, {
      lucrare, fel: x.fel, document: x.document, nume: x.nume, continut: Buffer.from(x.fisier, "base64"),
    })) });
  });
  app.put("/dosare/:id", async (c) => {
    const { nume } = z.object({ nume: Nume }).parse(await c.req.json());
    await inTenant(c, (tx) => redenumesteDosar(tx, c.req.param("id"), nume));
    return c.json({ ok: true });
  });
  app.delete("/dosare/:id", async (c) => {
    await inTenant(c, (tx) => stergeDosar(tx, c.req.param("id")));
    return c.json({ ok: true });
  });

  app.post("/fisiere", async (c) => {
    const { fisier: continut, ...x } = FisierZ.parse(await c.req.json());
    return c.json({ rezultat: await inTenant(c, (tx, ctx) => adaugaFisier(tx, ctx, { ...x, continut: Buffer.from(continut, "base64") })) });
  });
  app.get("/fisiere/:id", async (c) => {
    const [f] = await inTenant(c, (tx) => tx.select({ nume: fisier.nume, tip: fisier.tip, cheie: fisier.cheie, octeti: fisier.continut }).from(fisier)
      .where(eq(fisier.id, c.req.param("id"))));
    if (!f) return c.json({ eroare: "Fișierul nu mai există." }, 404);
    return trimite(c, { nume: f.nume, tip: f.tip, continut: (await octetii(fisiere, f))! });
  });
  app.delete("/fisiere/:id", async (c) => {
    await inTenant(c, (tx, ctx) => stergeFisier(tx, ctx, c.req.param("id")));
    return c.json({ ok: true });
  });

  app.post("/beneficiari/:id/unire", async (c) => {
    const { cu } = z.object({ cu: Id }).parse(await c.req.json());
    await inTenant(c, (tx, ctx) => unesteBeneficiari(tx, ctx, c.req.param("id"), cu));
    return c.json({ ok: true });
  });

  /* Ce e deja în bază nu se copiază în dosar, doar se dă de aici. */
  app.get("/cereri/:id/fisier", async (c) => {
    const [f] = await inTenant(c, (tx) => tx.select({ nume: cerere.nume, cheie: cerere.cheie, octeti: cerere.fisier }).from(cerere)
      .where(eq(cerere.id, c.req.param("id"))));
    if (!f) return c.json({ eroare: "Cererea nu mai există." }, 404);
    const nume = numeCurat(f.nume);
    const continut = (await octetii(fisiere, f))!;
    // Cererile vechi nu s-au verificat la încărcare: un tip necunoscut pleacă doar ca octeți.
    return trimite(c, { nume, tip: tipFisier(nume, continut) ?? "application/octet-stream", continut });
  });
  app.get("/poze/:id", async (c) => {
    const id = z.string().uuid().parse(c.req.param("id"));
    const [r] = await inTenant(c, (tx) => tx.select({ cheie: masuratoare.cheie, octeti: masuratoare.poza, tip: masuratoare.tipPoza, cand: masuratoare.creatLa })
      .from(masuratoare).where(eq(masuratoare.id, id)));
    const poza = r ? await octetii(fisiere, r) : null;
    const p = r && poza ? { ...r, poza } : null;
    if (!p) return c.json({ eroare: "Poza nu mai există." }, 404);
    const ext = /^image\/(jpeg|png|webp|gif|heic|heif)$/.exec(p.tip ?? "")?.[1];
    return trimite(c, {
      nume: `Carnet ${iso(p.cand).slice(0, 10)}${ext ? `.${ext === "jpeg" ? "jpg" : ext}` : ""}`,
      tip: ext ? `image/${ext}` : "application/octet-stream", continut: p.poza,
    });
  });

  // Cât ocupă datele, în Setări: baza, plus fișierele ținute în afara ei (depozitul, 0025), cu mărimea de pe rând.
  // `tenant_id` explicit, ca la mutare: RLS îl pune oricum, dar suma rămâne a firmei și pe o conexiune care l-ar ocoli.
  app.get("/marime", async (c) => c.json(await inTenant(c, async (tx, ctx) => {
    const t = ctx.tenantId;
    const [b] = await tx.execute(sql`select pg_database_size(current_database())::text as total`) as unknown as { total: string }[];
    const [f] = await tx.select({ dosare: sql<string>`coalesce(sum(${fisier.marime}), 0)::text`, fisiere: sql<string>`count(*)::text` }).from(fisier);
    const [d] = await tx.execute(sql`select coalesce(sum(m), 0)::text as separat from (
      select marime::bigint as m from cerere where tenant_id = ${t} and cheie is not null
      union all select marime from fisier where tenant_id = ${t} and cheie is not null
      union all select marime from document_furnizor where tenant_id = ${t} and cheie is not null
      union all select marime from masuratoare where tenant_id = ${t} and cheie is not null) x`) as unknown as { separat: string }[];
    const baza = Number(b!.total), separat = Number(d!.separat);
    return { total: baza + separat, baza, separat, dosare: Number(f!.dosare), fisiere: Number(f!.fisiere) };
  })));

  return app;
}
