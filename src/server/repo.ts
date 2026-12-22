/**
 * Datele comune, citite si scrise in contextul unui tenant. Fiecare functie
 * primeste tranzactia deschisa de `caTenant`: aici nu exista `where tenant_id`
 * (RLS il pune), doar `tenantId` la INSERT, pe care politica il verifica.
 *
 * Formele sunt cele ale browserului (`contract.ts`). Cantitatile si preturile
 * vin din `numeric` ca text si trec in `number` aici, la granita: logica din
 * `src/stoc/` si ecranele lucreaza deja cu numere rotunjite la bani. Totalul
 * ofertei se verifica pe server din liniile ei (`salveazaOferta`).
 */
import { and, asc, desc, eq, inArray, isNotNull, max, ne, sql } from "drizzle-orm";
import type { Baza } from "../db/client.js";
import {
  ambalaj, anexaSantier, articol, cerere, comanda, depozit, documentFurnizor, firma, listaPreturi, masuratoare, miscare, necesar,
  oferta, santier, situatie,
} from "../db/schema.js";
import { ceSeSterge, type Stergere, type TintaStergere } from "../../web/stergere.js";
import { CLASE_EI, CONLIT_IMPLICIT, SISTEM_CONLIT, valideazaConlit, type ListaConlit, type ListaPeMp } from "../pricing/conlit.js";
import { GROSIMI_PIROROCK, PIROROCK_IMPLICIT, SISTEM_PIROROCK, valideazaPirorock, type ListaPirorock } from "../pricing/pirorock.js";
import { aprobaSituatia, cuPozitiePeste, eAprobata, faraAprobare, inapoiLaDeTrimis, opresteSituatiaNoua, stareSituatie, valideazaSituatie, type PozitieNoua, type Situatie, type PlanSantier, type StareSituatie } from "../lucrari/situatii.js";
import { valideazaMiscare, type Ambalaj, type Miscare, type UM } from "../stoc/registru.js";
import type { Categorie } from "../stoc/necesar.js";
import { locuriCurate } from "../lucrari/locuri.js";
import { anuleazaConsumSituatie, consumDinSituatie } from "../stoc/consum.js";
import {
  LOCURI_PORNIRE, ajustariInventar, estePornire, intrareDePornire, valideazaInventar, valideazaPornire,
  type Inventar, type Pornire,
} from "../stoc/inventar.js";
import {
  anulareReceptie, cheieDocument, inlocuiesteCuFactura, intrariDinReceptie, returLaFurnizor, valideazaReceptie, valideazaRetur,
  type Comanda, type DocumentAtasat, type DocumentIntrare, type Factura, type Receptie, type Retur,
} from "../stoc/comenzi.js";
import { numeArticol } from "../../web/stoc-vizual.js";
import { valoareInMoneda, valoareOferta, type CerereOferta } from "../../web/oferta.js";
import { dosareleLucrarilor, dosarulLucrarii, stareDosare, stergeDinDosare } from "./dosare.js";
import { deSters, puneFisier, type UndeE } from "./fisiere.js";
import { tipFisier } from "../lucrari/dosare.js";
import { createHash, randomUUID } from "node:crypto";
import type { NecesarLucrare, StareDepozit } from "../../web/depozit-local.js";
import type { OfertaEmisa } from "../../web/oferte-local.js";
import type { IntrareIstoric } from "../../web/istoric.js";
import type {
  CererePeFir, Context, DateComune, MasuratoareDeSalvat, Mutare, OfertaDeSalvat, OfertaSalvata, RezultatMutare,
} from "./contract.js";

/** O cerere care nu se poate face; mesajul ajunge pe ecran, deci e in romana. */
export class Refuz extends Error {
  constructor(public cod: 400 | 404 | 409 | 503, mesaj: string) { super(mesaj); }
}

const nr = (v: string | null): number | null => (v === null ? null : Number(v));
const iso = (d: Date): string => d.toISOString();

/* ------------------------------------------------------------- citirea */

export async function dateComune(tx: Baza): Promise<DateComune> {
  return {
    planuri: await planuri(tx), depozit: await stareDepozit(tx), oferte: await ultimeleOferte(tx), dosare: await stareDosare(tx),
  };
}

async function planuri(tx: Baza): Promise<PlanSantier[]> {
  const sant = await tx.select().from(santier).orderBy(desc(santier.creat));
  const sit = await tx.select().from(situatie).orderBy(asc(situatie.nr));
  return sant.map((s) => ({
    ...(s.plan as Omit<PlanSantier, "situatii">),
    ...(s.inchisLa ? { inchis: iso(s.inchisLa) } : {}),
    situatii: sit.filter((x) => x.santierId === s.id).map((x): Situatie => ({
      id: x.id, nr: x.nr, data: iso(x.data), cantitati: x.cantitati as Record<number, number>,
      ...(Object.keys(x.locuri).length ? { locuri: x.locuri } : {}),
      ...(x.nota ? { nota: x.nota } : {}),
      stare: x.stare as StareSituatie,
      ...(x.trimisaLa ? { trimisa: iso(x.trimisaLa) } : {}),
      ...(x.aprobataLa ? { aprobata: iso(x.aprobataLa) } : {}),
    })),
  }));
}

export async function stareDepozit(tx: Baza): Promise<StareDepozit> {
  const rows = await tx.select({ m: miscare, a: articol }).from(miscare)
    .innerJoin(articol, and(eq(articol.tenantId, miscare.tenantId), eq(articol.cheie, miscare.articolCheie)))
    .orderBy(asc(miscare.data), asc(miscare.creatLa));
  const miscari: Miscare[] = rows.map(({ m, a }) => ({
    id: m.id, data: iso(m.data), tip: m.tip as Miscare["tip"],
    articol: {
      cheie: a.cheie, sistem: a.sistem, grosime_mm: nr(a.grosimeMm), rand: nr(a.rand), um: a.um as UM,
      ...(a.forma ? { forma: a.forma as Categorie } : {}),
      ...(a.marca ? { marca: a.marca } : {}),
    },
    cantitate: Number(m.cantitate),
    ...(m.din ? { din: m.din } : {}),
    ...(m.spre ? { spre: m.spre } : {}),
    ...(m.lucrareId ? { lucrareId: m.lucrareId } : {}),
    ...(m.nota ? { nota: m.nota } : {}),
    ...(m.motiv ? { motiv: m.motiv } : {}),
    ...(m.situatieId ? { situatieId: m.situatieId } : {}),
    ...(m.anuleaza ? { anuleaza: m.anuleaza } : {}),
    ...(m.pret !== null ? {
      pret: { valoare: Number(m.pret), ...(m.pretLei !== null ? { lei: Number(m.pretLei) } : {}), ...(m.curs !== null ? { curs: Number(m.curs) } : {}) },
    } : {}),
    ...(m.comandaId && m.comandaLinie ? { comanda: { id: m.comandaId, linie: m.comandaLinie } } : {}),
    ...(m.document ? { document: m.document as NonNullable<Miscare["document"]> } : {}),
    ...(m.furnizor ? { furnizor: m.furnizor } : {}),
  }));
  const nec = await tx.select().from(necesar).orderBy(desc(sql`${necesar.continut}->>'creat'`));
  const amb = await tx.select().from(ambalaj);
  return {
    miscari,
    // Versiunea din bază, ca pagina s-o trimită înapoi la salvare (`puneNecesar`).
    necesare: nec.map((n) => ({ ...(n.continut as NecesarLucrare), versiune: n.versiune })),
    ambalaje: Object.fromEntries(amb.map((a) => [a.cheieBaza, { unitate: a.unitate, continut: Number(a.continut) }])),
    comenzi: await comenzi(tx),
    documente: await documente(tx),
    responsabili: Object.fromEntries((await tx.select({ id: depozit.id, r: depozit.responsabil }).from(depozit))
      .filter((d) => d.r).map((d) => [d.id, d.r!])),
  };
}

/**
 * Cine răspunde de un loc (S34). Centralul și atelierul se fac la nevoie (o
 * bază de dinainte de Faza 5 n-are atelier); depozitul unui șantier există
 * doar cu șantierul lui.
 */
export async function puneResponsabil(tx: Baza, ctx: Context, id: string, responsabil: string): Promise<void> {
  const r = responsabil || null;
  if (id === "central" || id === "atelier") {
    const firmaId = await firmaDupa(tx, "denumire", "RADOIA ISOLIRUNG SRL");
    await tx.insert(depozit).values({
      tenantId: ctx.tenantId, id, denumire: id === "central" ? "Depozit central" : "Atelier București", tip: id, firmaId, responsabil: r,
    }).onConflictDoUpdate({ target: [depozit.tenantId, depozit.id], set: { responsabil: r } });
    return;
  }
  const gasite = await tx.update(depozit).set({ responsabil: r }).where(eq(depozit.id, id)).returning({ id: depozit.id });
  if (gasite.length === 0) throw new Refuz(404, "Depozitul nu e pe server: șantierul nu a fost creat din ofertă.");
}

/** Lista documentelor atasate, fara fisiere: ecranul le cere unul cate unul. */
async function documente(tx: Baza): Promise<DocumentAtasat[]> {
  const rows = await tx.select({
    id: documentFurnizor.id, comanda: documentFurnizor.comandaId, tip: documentFurnizor.tip,
    numar: documentFurnizor.numar, nume: documentFurnizor.nume,
  }).from(documentFurnizor).orderBy(asc(documentFurnizor.creatLa));
  return rows.map((r) => ({ ...r, tip: r.tip as DocumentAtasat["tip"] }));
}

async function comenzi(tx: Baza): Promise<Comanda[]> {
  const rows = await tx.select().from(comanda).orderBy(desc(comanda.creatLa));
  return rows.map((r) => ({
    ...(r.continut as Comanda),
    ...(r.trimisaLa ? { trimisa: iso(r.trimisaLa) } : {}),
    ...(r.anulataLa ? { anulata: iso(r.anulataLa) } : {}),
  }));
}

async function ultimeleOferte(tx: Baza): Promise<Record<string, OfertaEmisa>> {
  // Fara `continut`: se cere la fiecare schimbare de ecran, iar liniile tuturor
  // versiunilor n-au ce cauta acolo (le da `versiuniOferta`). Din antet doar moneda.
  const rows = await tx.select({
    cerereId: oferta.cerereId, versiune: oferta.versiune, numar: oferta.numar, data: oferta.data, client: oferta.client,
    obiectiv: oferta.obiectiv, valoare: oferta.valoare, pozitii: oferta.pozitii, creatLa: oferta.creatLa,
    moneda: sql<string | null>`${oferta.continut} -> 'antet' ->> 'moneda'`,
  }).from(oferta).orderBy(asc(oferta.versiune));
  // In ordinea versiunilor: ultima o inlocuieste pe cea dinainte, ca `noteazaOferta`.
  const ultime = new Map(rows.map((o) => [o.cerereId, o]));
  const out: Record<string, OfertaEmisa> = Object.fromEntries([...ultime].map(([id, o]) => [id, {
    numar: o.numar, data: o.data, client: o.client, obiectiv: o.obiectiv, valoare: Number(o.valoare),
    pozitii: o.pozitii, cand: iso(o.creatLa),
  }]));
  // Oferta în lei (plan v2, Faza 3): lucrarea arată ce plătește clientul în lei, socotit din oferta salvată,
  // ca în documentul trimis. Puține (doar cele în lei), deci conținutul se citește doar pentru ele.
  for (const [id, o] of ultime) {
    if (o.moneda !== "RON") continue;
    const [r] = await tx.select({ continut: oferta.continut }).from(oferta)
      .where(and(eq(oferta.cerereId, id), eq(oferta.versiune, o.versiune)));
    const v = r ? valoareInMoneda(r.continut as CerereOferta) : null;
    if (v?.moneda === "RON") out[id] = { ...out[id]!, moneda: "RON", valoareMoneda: v.valoare };
  }
  return out;
}

/* -------------------------------------------------------- cererile */

const meta = (c: typeof cerere.$inferSelect): IntrareIstoric => ({
  id: c.id, nume: c.nume, marime: c.marime, cand: iso(c.cand), model: c.model,
  pozitii: c.pozitii, tarifate: c.tarifate, valoare: Number(c.valoare),
  ...(c.destinatie ? { destinatie: c.destinatie as NonNullable<IntrareIstoric["destinatie"]> } : {}),
});

/**
 * Refuzul unei salvări peste a unui coleg (21 octombrie 2026): până atunci
 * câștiga tăcut ultimul care salva. Spune cine și când, ca omul să știe pe
 * cine să întrebe.
 */
function schimbatIntreTimp(ce: string, cine: string | null, cand: Date): Refuz {
  const ora = cand.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
  // `ce` e mereu feminin („Cererea”, „Lista de materiale”).
  return new Refuz(409, `${ce} a fost salvată de ${cine ?? "un coleg"} la ${ora}, după ce ai deschis-o tu. `
    + "Reîncarcă pagina ca să vezi ce s-a schimbat, apoi fă din nou modificarea.");
}

export async function listaCereri(tx: Baza): Promise<IntrareIstoric[]> {
  // Din lucrul omului doar datele ofertei și câte poziții cer ochi (14 noiembrie
  // 2026): lista „Lucrări” spune din ele obiectivul, refuzul și ce urmează. Restul
  // lucrului (extragerile, corecturile) rămâne la deschiderea cererii.
  const rows = await tx.select({
    id: cerere.id, nume: cerere.nume, marime: cerere.marime, cand: cerere.cand, model: cerere.model,
    pozitii: cerere.pozitii, tarifate: cerere.tarifate, valoare: cerere.valoare, destinatie: cerere.destinatie,
    antet: sql<IntrareIstoric["antet"] | null>`${cerere.lucru}->'antet'`,
    deVerificat: sql<number | null>`(${cerere.lucru}->>'deVerificat')::int`,
    intrebari: sql<number | null>`(${cerere.lucru}->>'intrebari')::int`,
  }).from(cerere).orderBy(desc(cerere.cand));
  return rows.map(({ antet, deVerificat, intrebari, ...r }) => ({
    ...meta({ ...r, tenantId: "", fisier: null, cheie: null, sha256: null, lucru: {}, creatDe: null, actualizatLa: r.cand, versiune: 0, actualizatDe: null }),
    ...(antet ? { antet } : {}), ...(deVerificat !== null && deVerificat !== undefined ? { deVerificat } : {}),
    ...(intrebari !== null && intrebari !== undefined ? { intrebari } : {}),
  }));
}

/**
 * Cererea, fără fișier: ruta îl aduce după tranzacție (`octetii`), din depozit
 * sau, la cererile nemutate încă, din bază. Pagina îl primește în base64.
 */
export async function citesteCerere(tx: Baza, id: string): Promise<{ cerere: CererePeFir; fisier: UndeE } | null> {
  const [c] = await tx.select().from(cerere).where(eq(cerere.id, id));
  if (!c) return null;
  return {
    cerere: { ...meta(c), ...(c.lucru as object), versiune: c.versiune } as CererePeFir,
    fisier: { cheie: c.cheie, octeti: c.fisier },
  };
}

const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** Fișierul clientului, pus în depozit: rândul nou primește cheia și amprenta, nu octeții. */
async function fisierCerere(ctx: Context, id: string, nume: string, base64: string): Promise<{ cheie: string; sha256: string }> {
  const octeti = Buffer.from(base64, "base64");
  const tip = tipFisier(nume, octeti) ?? "application/octet-stream";
  return { cheie: await puneFisier(ctx, "cerere", id, octeti, tip), sha256: sha256(octeti) };
}

/** Lucrul omului pe cerere: tot ce nu e metadata sau fisier. */
function lucruDin(c: CererePeFir): Record<string, unknown> {
  const {
    id: _i, nume: _n, marime: _m, cand: _c, model: _mo, pozitii: _p, tarifate: _t, valoare: _v, destinatie: _d, fisier: _f,
    versiune: _ver, ...lucru
  } = c;
  return lucru;
}

/**
 * Salvează cererea și întoarce versiunea nouă. Cu `versiune` (cea citită de
 * pagină), salvarea trece doar peste aceeași versiune: altfel a salvat un
 * coleg între timp, iar munca lui nu se mai pierde tăcut (409).
 */
export async function salveazaCerere(tx: Baza, ctx: Context, c: CererePeFir): Promise<number> {
  const val = {
    nume: c.nume, marime: c.marime, cand: new Date(c.cand), model: c.model, destinatie: c.destinatie ?? null,
    pozitii: c.pozitii, tarifate: c.tarifate, valoare: c.valoare.toFixed(2), lucru: lucruDin(c), actualizatLa: new Date(),
    actualizatDe: ctx.nume ?? null, versiune: sql`${cerere.versiune} + 1`,
  };
  const [are] = await tx.select({ versiune: cerere.versiune, de: cerere.actualizatDe, la: cerere.actualizatLa })
    .from(cerere).where(eq(cerere.id, c.id)).for("update");
  if (are && c.versiune !== undefined && are.versiune !== c.versiune) throw schimbatIntreTimp("Cererea", are.de, are.la);
  if (!are) {
    if (c.fisier === undefined) throw new Refuz(400, "Cererea nu e pe server: trimite-o cu tot cu fișier.");
    await tx.insert(cerere).values({
      tenantId: ctx.tenantId, id: c.id, ...await fisierCerere(ctx, c.id, c.nume, c.fisier), creatDe: ctx.utilizatorId, ...val, versiune: 1,
    });
    return 1;
  }
  const [r] = await tx.update(cerere).set(val).where(eq(cerere.id, c.id)).returning({ versiune: cerere.versiune });
  return r!.versiune;
}

export async function stergeCerere(tx: Baza, ctx: Context, id: string): Promise<void> {
  const [are] = await tx.select({ n: sql<number>`count(*)` }).from(oferta).where(eq(oferta.cerereId, id));
  if (Number(are?.n ?? 0) > 0) {
    throw new Refuz(409, "Cererea are o ofertă salvată și nu se mai șterge: oferta trimisă clientului rămâne în evidență.");
  }
  deSters(ctx, await tx.delete(cerere).where(eq(cerere.id, id)).returning({ cheie: cerere.cheie }));
}

/* --------------------------------------------------------- ofertele */

async function firmaDupa(tx: Baza, col: "cod" | "denumire", v: string): Promise<string | null> {
  const [f] = await tx.select({ id: firma.id }).from(firma).where(eq(col === "cod" ? firma.cod : firma.denumire, v));
  return f?.id ?? null;
}

/**
 * O versiune noua a ofertei, la „Descarca oferta”. Valoarea se socoteste aici,
 * din liniile salvate (`valoareOferta`), nu se crede din browser: suma din
 * evidenta e suma care iese din document.
 */
export async function salveazaOferta(tx: Baza, ctx: Context, cerereId: string, o: OfertaDeSalvat): Promise<OfertaSalvata> {
  const [c] = await tx.select({ id: cerere.id }).from(cerere).where(eq(cerere.id, cerereId));
  if (!c) throw new Refuz(404, "Cererea ofertei nu e pe server.");
  const a = o.continut.antet;
  const numar = a.numar ? `${a.serie}${a.numar}` : "";
  // Un număr de ofertă e al unei singure cereri. Același fișier importat din
  // nou și salvat tot ca 284 dubla oferta pe tablou (16 octombrie 2026).
  if (numar) {
    const [alta] = await tx.select({ nume: cerere.nume, client: oferta.client, data: oferta.data }).from(oferta)
      .innerJoin(cerere, and(eq(cerere.tenantId, oferta.tenantId), eq(cerere.id, oferta.cerereId)))
      .where(and(eq(oferta.numar, numar), ne(oferta.cerereId, cerereId))).limit(1);
    if (alta) {
      // Fișierul singur nu ajunge: un reimport are același nume.
      const care = [alta.client, alta.data].filter(Boolean).join(", ");
      throw new Refuz(409, `Numărul ${numar} e deja pe oferta cererii „${alta.nume}”${care ? ` (${care})` : ""}. `
        + "Scrie alt număr la pasul „Oferta”, sau deschide lucrarea aceea din Lucrări.");
    }
  }
  const { valoare, pozitii } = valoareOferta(o.continut);
  const [ultima] = await tx.select({ v: max(oferta.versiune) }).from(oferta).where(eq(oferta.cerereId, cerereId));
  const versiune = (ultima?.v ?? 0) + 1;
  await tx.insert(oferta).values({
    tenantId: ctx.tenantId, cerereId, versiune, firmaId: await firmaDupa(tx, "cod", o.firma),
    numar, data: a.data, client: a.client, obiectiv: a.obiectiv,
    valoare: valoare.toFixed(2), pozitii, continut: o.continut, creatDe: ctx.utilizatorId,
  });
  // Dosarul beneficiarului se face singur, odată cu oferta (plan v2, Faza 4, D10).
  await dosarulLucrarii(tx, ctx, { cerere: cerereId });
  return { versiune, valoare };
}

/**
 * Următorul număr de ofertă al firmei (21 octombrie 2026: „numărul îl dă
 * serverul”): cel mai mare număr salvat pe seria ei + 1. Fără nicio ofertă
 * salvată, null: seria firmei a început înainte de aplicație (284 la RADOIA),
 * deci primul număr îl scrie omul.
 */
export async function urmatorulNumar(tx: Baza, cod: string): Promise<string | null> {
  const [f] = await tx.select({ serie: firma.serieOferta }).from(firma).where(eq(firma.cod, cod));
  const serie = f?.serie ?? "";
  const rows = await tx.select({ numar: oferta.numar }).from(oferta);
  const numere = rows.map((r) => r.numar).filter((n) => n.startsWith(serie))
    .map((n) => Number(n.slice(serie.length))).filter((n) => Number.isInteger(n) && n > 0);
  return numere.length ? String(Math.max(...numere) + 1) : null;
}

export async function versiuniOferta(tx: Baza, cerereId: string): Promise<unknown[]> {
  return tx.select({
    versiune: oferta.versiune, numar: oferta.numar, data: oferta.data, valoare: oferta.valoare,
    mutata: oferta.mutata, creatLa: oferta.creatLa, continut: oferta.continut,
  }).from(oferta).where(eq(oferta.cerereId, cerereId)).orderBy(desc(oferta.versiune));
}

/* -------------------------------------------------------- santierele */

const planFara = (p: PlanSantier): Omit<PlanSantier, "situatii" | "inchis"> => {
  // Inchiderea sta in `santier.inchis_la` (Faza 7), nu in plan.
  const { situatii: _s, inchis: _i, ...rest } = p;
  return rest;
};

/** Santierul inchis dintre cei dati, daca e vreunul (Faza 7): nu mai primeste nimic. */
export async function santierInchis(tx: Baza, ids: readonly (string | undefined)[]): Promise<string | null> {
  const cauta = ids.filter((x): x is string => Boolean(x));
  if (cauta.length === 0) return null;
  const [s] = await tx.select({ denumire: santier.denumire }).from(santier)
    .where(and(inArray(santier.id, cauta), isNotNull(santier.inchisLa))).limit(1);
  return s?.denumire ?? null;
}

/** Santierul si depozitul lui. Planul se schimba doar cat n-are situatii (trigger). */
export async function puneSantier(tx: Baza, ctx: Context, p: PlanSantier): Promise<void> {
  const firmaId = await firmaDupa(tx, "denumire", p.firma);
  let ofertaId: string | null = null;
  if (p.cerere) {
    const [o] = await tx.select({ id: oferta.id }).from(oferta).where(eq(oferta.cerereId, p.cerere))
      .orderBy(desc(oferta.versiune)).limit(1);
    ofertaId = o?.id ?? null;
  }
  const val = { denumire: p.denumire, fisier: p.fisier, plan: planFara(p), firmaId, ofertaId };
  await tx.insert(santier).values({ tenantId: ctx.tenantId, id: p.id, creat: new Date(p.creat), ...val })
    .onConflictDoUpdate({ target: [santier.tenantId, santier.id], set: val });
  const dep = { denumire: `Șantier ${p.denumire}`, tip: "santier", firmaId, santierId: p.id };
  await tx.insert(depozit).values({ tenantId: ctx.tenantId, id: p.id, ...dep })
    .onConflictDoUpdate({ target: [depozit.tenantId, depozit.id], set: dep });
}

/**
 * Ștergerea de tot a unei cereri sau a unui șantier (`web/stergere.ts`), după
 * confirmarea omului. Ce se șterge se recalculează aici, din bază: pagina
 * spune doar ținta. Totul într-o tranzacție; trigger-ele de imutabilitate lasă
 * să treacă doar cu `app.sterge_lucrare` pus pe tenant, local tranzacției
 * (migrarea 0014). Întoarce ce s-a șters.
 */
export async function stergeLucrarea(
  tx: Baza, ctx: Context, t: { cerere: string } | { santier: string },
): Promise<Stergere> {
  let tinta: TintaStergere;
  let inPlus: string[] = [];
  if ("cerere" in t) {
    const [c] = await tx.select({ id: cerere.id, nume: cerere.nume }).from(cerere).where(eq(cerere.id, t.cerere));
    if (!c) throw new Refuz(404, "Cererea nu mai e pe server.");
    tinta = { cerere: c };
    // Șantierele făcute din ofertele ei, și cele pe care planul nu le leagă de cerere.
    const din = await tx.select({ id: santier.id }).from(santier).innerJoin(oferta, eq(santier.ofertaId, oferta.id))
      .where(eq(oferta.cerereId, t.cerere));
    inPlus = din.map((x) => x.id);
  } else {
    const [s] = await tx.select({ id: santier.id }).from(santier).where(eq(santier.id, t.santier));
    if (!s) throw new Refuz(404, "Șantierul nu mai e pe server.");
    tinta = { santier: t.santier };
  }
  const s = ceSeSterge(await dateComune(tx), tinta, inPlus);
  await tx.execute(sql`select set_config('app.sterge_lucrare', ${ctx.tenantId}, true)`);

  const ids = s.santiere.map((x) => x.id);
  await stergeDinDosare(tx, ctx, s);
  if (s.documente.length) {
    deSters(ctx, await tx.delete(documentFurnizor).where(inArray(documentFurnizor.id, s.documente)).returning({ cheie: documentFurnizor.cheie }));
  }
  if (s.miscari.length) await tx.delete(miscare).where(inArray(miscare.id, s.miscari));
  if (s.comenzi.length) await tx.delete(comanda).where(inArray(comanda.id, s.comenzi.map((c) => c.id)));
  if (s.necesare.length) await tx.delete(necesar).where(inArray(necesar.id, s.necesare.map((n) => n.id)));
  if (ids.length) {
    await tx.delete(situatie).where(inArray(situatie.santierId, ids));
    await tx.delete(anexaSantier).where(inArray(anexaSantier.santierId, ids));
    deSters(ctx, await tx.delete(masuratoare).where(inArray(masuratoare.santierId, ids)).returning({ cheie: masuratoare.cheie }));
    await tx.delete(depozit).where(and(inArray(depozit.id, ids), eq(depozit.tip, "santier")));
    await tx.delete(santier).where(inArray(santier.id, ids));
  }
  if (s.cerere) {
    await tx.delete(oferta).where(eq(oferta.cerereId, s.cerere.id));
    deSters(ctx, await tx.delete(cerere).where(eq(cerere.id, s.cerere.id)).returning({ cheie: cerere.cheie }));
  }
  return s;
}

export async function stergeSantier(tx: Baza, id: string): Promise<void> {
  const [are] = await tx.select({ n: sql<number>`count(*)` }).from(situatie).where(eq(situatie.santierId, id));
  if (Number(are?.n ?? 0) > 0) throw new Refuz(409, "Șantierul are situații de lucrări și nu se mai șterge.");
  await tx.delete(santier).where(eq(santier.id, id));
  await tx.delete(depozit).where(and(eq(depozit.id, id), eq(depozit.tip, "santier")));
}

/**
 * Situatia noua. Din 30 noiembrie 2026 (0020) pleaca `de_trimis`, fara consum:
 * consumul se scrie la aprobare (`aprobaSituatie`). Situatiile mutate din
 * browser (`muta`) n-au stare, deci sunt aprobate, ca inainte; consumul lor se
 * completeaza la final, dupa miscari (`consum: false`). Intoarce cate miscari de
 * consum s-au scris.
 */
export async function adaugaSituatie(
  tx: Baza, ctx: Context, santierId: string, s: Situatie, o: { consum: boolean } = { consum: true },
): Promise<number> {
  const inchis = await santierInchis(tx, [santierId]);
  if (inchis) throw new Refuz(409, `Șantierul ${inchis} e închis: nu mai primește situații.`);
  const plan = (await planuri(tx)).find((p) => p.id === santierId);
  if (!plan) throw new Refuz(404, "Șantierul nu e pe server.");
  pozitiiDinPlan(plan, s);
  const [ultima] = await tx.select({ v: max(situatie.nr) }).from(situatie).where(eq(situatie.santierId, santierId));
  if (s.nr !== (ultima?.v ?? 0) + 1) {
    throw new Refuz(409, `Situația ${s.nr} nu urmează după ultima de pe server (${ultima?.v ?? 0}): a scris-o cineva între timp. Ecranul arată acum ce e pe server.`);
  }
  const opreste = opresteSituatiaNoua(plan);
  if (opreste) throw new Refuz(409, opreste);
  const stare = s.stare ?? "aprobata";
  await tx.insert(situatie).values({
    tenantId: ctx.tenantId, santierId, nr: s.nr, id: s.id, data: new Date(s.data), cantitati: s.cantitati,
    locuri: locuriCurate(s.locuri, s.cantitati),
    nota: s.nota ?? null, creatDe: ctx.utilizatorId, stare,
    trimisaLa: s.trimisa ? new Date(s.trimisa) : null, aprobataLa: s.aprobata ? new Date(s.aprobata) : null,
  });
  return o.consum && stare === "aprobata" ? scrieConsum(tx, ctx, santierId, { ...s, stare }) : 0;
}

/** Cantitățile și locurile sunt pe pozițiile planului: o poziție inventată ar intra în situație și în consum. */
function pozitiiDinPlan(plan: PlanSantier, s: Pick<Situatie, "cantitati" | "locuri">): void {
  const pozitii = new Set(plan.pozitii.map((p) => String(p.nr)));
  const straina = [...Object.keys(s.cantitati), ...Object.keys(s.locuri ?? {})].find((k) => !pozitii.has(k));
  if (straina) throw new Refuz(400, `Poziția ${straina} nu e în planul șantierului.`);
}

/** Situația care așteaptă, cu numărul și id-ul văzute de om; altfel 409, cu motivul. */
async function inAsteptare(tx: Baza, santierId: string, nr: number, id: string): Promise<{ plan: PlanSantier; s: Situatie }> {
  const inchis = await santierInchis(tx, [santierId]);
  if (inchis) throw new Refuz(409, `Șantierul ${inchis} e închis: situațiile lui nu se mai schimbă.`);
  const plan = (await planuri(tx)).find((p) => p.id === santierId);
  const s = plan?.situatii.find((x) => x.nr === nr);
  if (!plan || !s || s.id !== id) throw new Refuz(409, `Situația ${nr} a fost schimbată între timp de un coleg. Ecranul arată acum varianta nouă.`);
  if (eAprobata(s)) throw new Refuz(409, `Situația ${nr} e deja aprobată: nu se mai schimbă.`);
  return { plan, s };
}

/**
 * O lucrare în plus față de ofertă (N11), la sfârșitul planului: calculată aici
 * din planul din bază (`cuPozitiePeste`), nu luată din browser. Întoarce numărul ei.
 */
export async function adaugaPozitiePeste(tx: Baza, santierId: string, x: PozitieNoua): Promise<number> {
  const inchis = await santierInchis(tx, [santierId]);
  if (inchis) throw new Refuz(409, `Șantierul ${inchis} e închis: nu mai primește poziții.`);
  const plan = (await planuri(tx)).find((p) => p.id === santierId);
  if (!plan) throw new Refuz(404, "Șantierul nu e pe server.");
  const nou = cuPozitiePeste(plan, x);
  if (typeof nou === "string") throw new Refuz(400, nou);
  await tx.update(santier).set({ plan: planFara(nou) }).where(eq(santier.id, santierId));
  return nou.pozitii.at(-1)!.nr;
}

/**
 * Cantitățile, locurile, nota și data unei situații încă neaprobate. Fără
 * `locuri` în cerere (o pagină deschisă dinainte de 0022), cele scrise rămân.
 */
export async function schimbaSituatie(
  tx: Baza, santierId: string, nr: number, id: string, x: Pick<Situatie, "cantitati" | "data" | "nota" | "locuri">,
): Promise<void> {
  const { plan, s } = await inAsteptare(tx, santierId, nr, id);
  pozitiiDinPlan(plan, x);
  const problema = valideazaSituatie(plan, { ...s, ...x });
  if (problema) throw new Refuz(400, problema);
  await tx.update(situatie).set({
    cantitati: x.cantitati, data: new Date(x.data), nota: x.nota ?? null, locuri: locuriCurate(x.locuri ?? s.locuri, x.cantitati),
  })
    .where(and(eq(situatie.santierId, santierId), eq(situatie.nr, nr)));
}

/** A plecat spre aprobare. Retrimisă pe una deja trimisă, nu schimbă ziua. */
export async function trimiteSituatie(tx: Baza, santierId: string, nr: number, id: string, cand: string): Promise<void> {
  const { s } = await inAsteptare(tx, santierId, nr, id);
  if (s.stare === "trimisa") return;
  await tx.update(situatie).set({ stare: "trimisa", trimisaLa: new Date(cand) })
    .where(and(eq(situatie.santierId, santierId), eq(situatie.nr, nr)));
}

/**
 * Clientul a aprobat-o, cu cantitățile lui (tăiate sau nu). Starea și consumul
 * intră în aceeași tranzacție; retrimisă pe una deja aprobată, nu face nimic.
 */
export async function aprobaSituatie(
  tx: Baza, ctx: Context, santierId: string, nr: number, id: string, cantitati: Record<number, number>, cand: string,
): Promise<number> {
  const plan = (await planuri(tx)).find((p) => p.id === santierId);
  const deja = plan?.situatii.find((x) => x.nr === nr && x.id === id);
  if (deja && eAprobata(deja)) return 0;
  const { plan: p } = await inAsteptare(tx, santierId, nr, id);
  pozitiiDinPlan(p, { cantitati });
  const noua = aprobaSituatia(p, id, cantitati, cand);
  if (typeof noua === "string") throw new Refuz(400, noua);
  await tx.update(situatie).set({
    cantitati: noua.cantitati, stare: "aprobata", aprobataLa: new Date(noua.aprobata!), trimisaLa: new Date(noua.trimisa!),
  }).where(and(eq(situatie.santierId, santierId), eq(situatie.nr, nr)));
  return scrieConsum(tx, ctx, santierId, noua);
}

/** Consumul situatiei `s` (deja in baza): diferenta fata de ce au scris situatiile de dinainte. */
async function scrieConsum(tx: Baza, ctx: Context, santierId: string, s: Situatie): Promise<number> {
  const plan = (await planuri(tx)).find((p) => p.id === santierId);
  const [n] = await tx.select({ c: necesar.continut }).from(necesar).where(eq(necesar.santierId, santierId)).limit(1);
  if (!plan || !n) return 0;
  const { miscari } = await stareDepozit(tx);
  let scrise = 0;
  for (const m of consumDinSituatie(plan, (n.c as NecesarLucrare).materiale, miscari, s)) {
    if (await adaugaMiscare(tx, ctx, m)) scrise++;
  }
  return scrise;
}

/** Se sterge doar ultima situatie; consumul ei se anuleaza cu storno, in aceeasi tranzactie. */
export async function stergeSituatie(tx: Baza, ctx: Context, santierId: string, nrSit: number, id: string, cand: string): Promise<void> {
  const sterse = await tx.delete(situatie)
    .where(and(eq(situatie.santierId, santierId), eq(situatie.nr, nrSit), eq(situatie.id, id)))
    .returning({ nr: situatie.nr });
  if (sterse.length === 0) throw new Refuz(409, `Situația ${nrSit} a fost schimbată între timp de un coleg. Ecranul arată acum varianta nouă.`);
  const { miscari } = await stareDepozit(tx);
  for (const m of anuleazaConsumSituatie({ id, nr: nrSit }, miscari, cand)) await adaugaMiscare(tx, ctx, m);
}

/**
 * Situatia `nr` cu id-ul `id`, citita din baza, pentru un pas inapoi (Faza 9).
 * Alt id = s-a schimbat intre timp (stearsa si refacuta de un coleg).
 */
async function situatiaPentruInapoi(tx: Baza, santierId: string, nr: number, id: string): Promise<{ plan: PlanSantier; s: Situatie }> {
  const plan = (await planuri(tx)).find((p) => p.id === santierId);
  const s = plan?.situatii.find((x) => x.nr === nr);
  if (!plan || !s || s.id !== id) throw new Refuz(409, `Situația ${nr} a fost schimbată între timp de un coleg. Ecranul arată acum varianta nouă.`);
  return { plan, s };
}

/**
 * Pasul inapoi pe o situatie: trigger-ul `situatie_doar_ultima` (0024) il lasa
 * doar cu `app.situatie_inapoi` pusa pe exact situatia asta, local tranzactiei.
 * Golita dupa, ca restul tranzactiei sa nu mai poata intoarce nimic.
 */
async function pasInapoi(
  tx: Baza, ctx: Context, santierId: string, s: Situatie, set: { stare: StareSituatie; trimisaLa?: null; aprobataLa?: null },
): Promise<void> {
  await tx.execute(sql`select set_config('app.situatie_inapoi', ${`${ctx.tenantId}:${santierId}:${s.id}`}, true)`);
  await tx.update(situatie).set(set).where(and(eq(situatie.santierId, santierId), eq(situatie.nr, s.nr), eq(situatie.id, s.id)));
  await tx.execute(sql`select set_config('app.situatie_inapoi', '', true)`);
}

/** „Nu am trimis-o încă”: trimisă → de trimis. Deja de trimis: 0 (retrimisă). */
export async function nuAmTrimisSituatia(tx: Baza, ctx: Context, santierId: string, nr: number, id: string): Promise<number> {
  const { plan, s } = await situatiaPentruInapoi(tx, santierId, nr, id);
  if (stareSituatie(s) === "de_trimis") return 0;
  const noua = inapoiLaDeTrimis(plan, id);
  if (typeof noua === "string") throw new Refuz(409, noua);
  await pasInapoi(tx, ctx, santierId, s, { stare: "de_trimis", trimisaLa: null });
  return 1;
}

/**
 * „Anulează aprobarea”: aprobată → trimisă, iar consumul scris la aprobare se
 * storneaza in aceeasi tranzactie (ca la stergerea situatiei). Cantitatile
 * aprobate raman. Nu mai e aprobata: 0 (retrimisa).
 */
export async function anuleazaAprobarea(
  tx: Baza, ctx: Context, santierId: string, nr: number, id: string, cand: string,
): Promise<number> {
  const { plan, s } = await situatiaPentruInapoi(tx, santierId, nr, id);
  if (!eAprobata(s)) return 0;
  const noua = faraAprobare(plan, id);
  if (typeof noua === "string") throw new Refuz(409, noua);
  await pasInapoi(tx, ctx, santierId, s, { stare: "trimisa", aprobataLa: null });
  const { miscari } = await stareDepozit(tx);
  let storno = 0;
  for (const m of anuleazaConsumSituatie({ id, nr }, miscari, cand, "aprobarea anulată")) {
    if (await adaugaMiscare(tx, ctx, m)) storno++;
  }
  return storno;
}

/* ------------------------------------------------------------- stocul */

/** Miscarea, cu articolul ei. Una cu acelasi id deja scrisa nu se dubleaza. */
/**
 * Locurile în care poate sta material: depozitul central, atelierul și
 * șantierele din bază. Până pe 21 octombrie 2026 o mișcare putea pleca spre
 * orice text, iar materialul dispărea într-un loc pe care nu-l arată nimeni.
 */
async function existaLoc(tx: Baza, id: string): Promise<boolean> {
  if (id === "central" || id === "atelier") return true;
  const [s] = await tx.select({ id: santier.id }).from(santier).where(eq(santier.id, id));
  return Boolean(s);
}

export async function adaugaMiscare(tx: Baza, ctx: Context, m: Miscare): Promise<boolean> {
  if (m.exemplu) throw new Refuz(400, "Datele de exemplu nu se scriu pe server.");
  const gresit = valideazaMiscare(m) ?? (estePornire(m) ? valideazaPornire({ depozit: m.spre ?? "", cantitate: m.cantitate }) : null);
  if (gresit) throw new Refuz(400, gresit);
  if (Number.isNaN(new Date(m.data).getTime())) throw new Refuz(400, "Data mișcării nu e o dată.");
  for (const loc of [m.din, m.spre]) {
    if (loc !== undefined && !(await existaLoc(tx, loc))) throw new Refuz(400, `Locul „${loc}” nu există.`);
  }
  // Anularea (storno) e oglinda unei mișcări care există și nu e deja anulată.
  if (m.anuleaza !== undefined) {
    const [o] = await tx.select().from(miscare).where(eq(miscare.id, m.anuleaza));
    const oglinda = o && o.articolCheie === m.articol.cheie && Number(o.cantitate) === m.cantitate && o.tip === m.tip
      && (o.din ?? undefined) === m.din && (o.spre ?? undefined) === m.spre && !o.anuleaza;
    if (!oglinda) throw new Refuz(400, "Anularea nu se potrivește cu mișcarea anulată.");
    const [deja] = await tx.select({ id: miscare.id }).from(miscare).where(eq(miscare.anuleaza, m.anuleaza));
    if (deja && deja.id !== m.id) throw new Refuz(409, "Mișcarea a fost deja anulată.");
  }
  const inchis = await santierInchis(tx, [m.din, m.spre]);
  if (inchis) {
    // Retrimisa (aceeasi miscare, scrisa inainte de inchidere) nu e o miscare noua.
    const [exista] = await tx.select({ id: miscare.id }).from(miscare).where(eq(miscare.id, m.id));
    if (exista) return false;
    throw new Refuz(409, `Șantierul ${inchis} e închis: nu mai primește mișcări.`);
  }
  const a = m.articol;
  await tx.insert(articol).values({
    tenantId: ctx.tenantId, cheie: a.cheie, sistem: a.sistem, um: a.um, marca: a.marca ?? null, forma: a.forma ?? null,
    grosimeMm: a.grosime_mm === null ? null : String(a.grosime_mm), rand: a.rand === null ? null : String(a.rand),
  }).onConflictDoNothing();
  const nou = await tx.insert(miscare).values({
    tenantId: ctx.tenantId, id: m.id, data: new Date(m.data), tip: m.tip, articolCheie: a.cheie,
    cantitate: String(m.cantitate), din: m.din ?? null, spre: m.spre ?? null, lucrareId: m.lucrareId ?? null,
    nota: m.nota ?? null, motiv: m.motiv ?? null, situatieId: m.situatieId ?? null, anuleaza: m.anuleaza ?? null, pret: m.pret ? String(m.pret.valoare) : null,
    pretLei: m.pret?.lei !== undefined ? String(m.pret.lei) : null, curs: m.pret?.curs !== undefined ? String(m.pret.curs) : null,
    comandaId: m.comanda?.id ?? null, comandaLinie: m.comanda?.linie ?? null,
    document: m.document ?? null, furnizor: m.furnizor ?? null,
    creatDe: ctx.utilizatorId,
  }).onConflictDoNothing().returning({ id: miscare.id });
  return nou.length > 0;
}

/**
 * Lista unui șantier închis nu se mai schimbă și nu se scoate: costul lui
 * față de ofertă e socotit pe ea (audit 16 octombrie; pagina o lăsa editabilă).
 */
async function refuzaPeInchis(tx: Baza, santierId: string | null | undefined): Promise<void> {
  if (!santierId) return;
  const [s] = await tx.select({ inchis: santier.inchisLa, denumire: santier.denumire }).from(santier).where(eq(santier.id, santierId));
  if (s?.inchis) throw new Refuz(409, `Șantierul „${s.denumire}” e închis: lista lui de materiale nu se mai schimbă.`);
}

/** Ca la cerere: cu `versiune`, salvarea trece doar peste versiunea pe care a citit-o pagina. */
export async function puneNecesar(tx: Baza, ctx: Context, n: NecesarLucrare): Promise<number> {
  const { versiune: citita, ...continut } = n;
  if (n.santier && !(await existaLoc(tx, n.santier))) throw new Refuz(400, `Șantierul „${n.santier}” nu e pe server.`);
  await refuzaPeInchis(tx, n.santier);
  const [vechi] = await tx.select({ santier: necesar.santierId }).from(necesar).where(eq(necesar.id, n.id));
  await refuzaPeInchis(tx, vechi?.santier);
  const val = {
    continut, santierId: n.santier ?? null, actualizatLa: new Date(), actualizatDe: ctx.nume ?? null,
    versiune: sql`${necesar.versiune} + 1`,
  };
  const [are] = await tx.select({ versiune: necesar.versiune, de: necesar.actualizatDe, la: necesar.actualizatLa })
    .from(necesar).where(eq(necesar.id, n.id)).for("update");
  if (are && citita !== undefined && are.versiune !== citita) throw schimbatIntreTimp("Lista de materiale", are.de, are.la);
  if (!are) {
    await tx.insert(necesar).values({ tenantId: ctx.tenantId, id: n.id, ...val, versiune: 1 });
    return 1;
  }
  const [r] = await tx.update(necesar).set(val).where(eq(necesar.id, n.id)).returning({ versiune: necesar.versiune });
  return r!.versiune;
}

export async function stergeNecesar(tx: Baza, id: string): Promise<void> {
  const [vechi] = await tx.select({ santier: necesar.santierId }).from(necesar).where(eq(necesar.id, id));
  await refuzaPeInchis(tx, vechi?.santier);
  await tx.delete(necesar).where(eq(necesar.id, id));
}

export async function puneAmbalaj(tx: Baza, ctx: Context, cheie: string, a: Ambalaj | null): Promise<void> {
  if (!a) {
    await tx.delete(ambalaj).where(eq(ambalaj.cheieBaza, cheie));
    return;
  }
  const val = { unitate: a.unitate, continut: String(a.continut) };
  await tx.insert(ambalaj).values({ tenantId: ctx.tenantId, cheieBaza: cheie, ...val })
    .onConflictDoUpdate({ target: [ambalaj.tenantId, ambalaj.cheieBaza], set: val });
}

/* ------------------------------------------- pornirea si inventarul (Faza 8) */

/** Locul exista: centralul si atelierul mereu, un santier doar creat din oferta. */
async function locCunoscut(tx: Baza, id: string): Promise<void> {
  if (id === "central" || id === "atelier") return;
  const [d] = await tx.select({ id: depozit.id }).from(depozit).where(eq(depozit.id, id));
  if (!d) throw new Refuz(404, "Locul nu e pe server: șantierul nu a fost creat din ofertă.");
}

/**
 * Stocul de pornire: intrarea marcata, calculata aici (pretul din ultima
 * cumparare, din miscarile din baza). Retrimisa, nu se dubleaza.
 */
export async function treceStocDePornire(
  tx: Baza, ctx: Context, depozitId: string, p: Omit<Pornire, "depozit">, id: string, data: string,
): Promise<number> {
  if (!LOCURI_PORNIRE.includes(depozitId)) throw new Refuz(400, valideazaPornire({ ...p, depozit: depozitId })!);
  const { miscari } = await stareDepozit(tx);
  if (miscari.some((m) => m.id === id)) return 0;
  let m: Miscare;
  try { m = intrareDePornire({ ...p, depozit: depozitId }, miscari, id, data); } catch (e) { throw new Refuz(400, (e as Error).message); }
  return (await adaugaMiscare(tx, ctx, m)) ? 1 : 0;
}

/**
 * Inventarul unui loc: ajustarile se socotesc aici, fata de soldul din baza,
 * deci aduc locul la ce s-a numarat chiar daca un coleg a miscat ceva intre
 * timp. `ids[i]` e id-ul ajustarii liniei `i`: un inventar retrimis (id-urile
 * deja scrise) nu mai scrie nimic.
 */
export async function inventariaza(
  tx: Baza, ctx: Context, depozitId: string, inv: Omit<Inventar, "depozit">, ids: string[], data: string,
): Promise<number> {
  const tot: Inventar = { ...inv, depozit: depozitId };
  const gresit = valideazaInventar(tot);
  if (gresit) throw new Refuz(400, gresit);
  if (ids.length !== inv.numarat.length) throw new Refuz(400, "Câte un id pe fiecare material numărat.");
  await locCunoscut(tx, depozitId);
  const { miscari } = await stareDepozit(tx);
  const scrise = new Set(miscari.map((m) => m.id));
  if (ids.some((x) => scrise.has(x))) return 0;
  let n = 0;
  for (const m of ajustariInventar(miscari, tot, (i) => ids[i]!, data)) if (await adaugaMiscare(tx, ctx, m)) n++;
  return n;
}

/* ------------------------------------------------------- masuratorile */

export async function adaugaMasuratoare(tx: Baza, ctx: Context, m: MasuratoareDeSalvat): Promise<void> {
  const poza = m.poza?.match(/^data:([^;]+);base64,(.*)$/s);
  // Id-ul se face aici, nu în bază: cheia pozei îl poartă, iar poza pleacă înaintea rândului.
  const id = randomUUID();
  const octeti = poza ? Buffer.from(poza[2]!, "base64") : null;
  await tx.insert(masuratoare).values({
    id, tenantId: ctx.tenantId, scop: m.scop, santierId: m.santierId ?? null,
    cheie: octeti ? await puneFisier(ctx, "masuratoare", id, octeti, poza![1]!) : null,
    marime: octeti?.length ?? null, tipPoza: poza?.[1] ?? null,
    randuri: m.randuri ?? [], creatDe: ctx.utilizatorId,
  });
}

/* ------------------------------------------------------------ mutarea */

/**
 * Ce era in browser, mutat o data. Ce exista deja pe server (acelasi id) nu se
 * atinge si nu se numara, deci butonul apasat de doua ori nu dubleaza nimic.
 * Datele de exemplu nu pleaca.
 */
export async function muta(tx: Baza, ctx: Context, d: Mutare): Promise<RezultatMutare> {
  const r: RezultatMutare = {
    cereri: 0, oferte: 0, santiere: 0, situatii: 0, miscari: 0, necesare: 0, ambalaje: 0, comenzi: 0, oferteFaraCerere: 0,
  };

  for (const c of d.cereri) {
    if (!c.fisier) continue;
    // Ce e deja pe server nu se pune din nou în depozit: s-ar rescrie degeaba.
    const [are] = await tx.select({ id: cerere.id }).from(cerere).where(eq(cerere.id, c.id));
    if (are) continue;
    const nou = await tx.insert(cerere).values({
      tenantId: ctx.tenantId, id: c.id, nume: c.nume, marime: c.marime, cand: new Date(c.cand), model: c.model,
      destinatie: c.destinatie ?? null, pozitii: c.pozitii, tarifate: c.tarifate, valoare: c.valoare.toFixed(2),
      ...await fisierCerere(ctx, c.id, c.nume, c.fisier), lucru: lucruDin(c), creatDe: ctx.utilizatorId,
    }).onConflictDoNothing().returning({ id: cerere.id });
    r.cereri += nou.length;
  }

  // Browserul tinea doar sumarul ofertei: intra ca versiune „mutata”, fara
  // linii. Liniile se refac din cerere, mutata intreaga.
  for (const [cerereId, o] of Object.entries(d.oferte)) {
    const [c] = await tx.select({ id: cerere.id }).from(cerere).where(eq(cerere.id, cerereId));
    if (!c) { r.oferteFaraCerere++; continue; }
    const [are] = await tx.select({ id: oferta.id }).from(oferta).where(eq(oferta.cerereId, cerereId)).limit(1);
    if (are) continue;
    await tx.insert(oferta).values({
      tenantId: ctx.tenantId, cerereId, versiune: 1, numar: o.numar, data: o.data, client: o.client,
      obiectiv: o.obiectiv, valoare: o.valoare.toFixed(2), pozitii: o.pozitii, mutata: true,
      creatDe: ctx.utilizatorId, creatLa: new Date(o.cand),
    });
    r.oferte++;
  }

  for (const p of d.planuri) {
    const [are] = await tx.select({ id: santier.id }).from(santier).where(eq(santier.id, p.id));
    if (!are) {
      await puneSantier(tx, ctx, p);
      r.santiere++;
    }
    const [ultima] = await tx.select({ v: max(situatie.nr) }).from(situatie).where(eq(situatie.santierId, p.id));
    for (const s of p.situatii.filter((x) => x.nr > (ultima?.v ?? 0))) {
      await adaugaSituatie(tx, ctx, p.id, s, { consum: false });
      r.situatii++;
    }
  }

  // Stornourile datelor de exemplu pleaca odata cu ele.
  const exemple = new Set(d.depozit.miscari.filter((m) => m.exemplu).map((m) => m.id));
  for (const m of d.depozit.miscari) {
    if (m.exemplu || (m.anuleaza && exemple.has(m.anuleaza))) continue;
    if (await adaugaMiscare(tx, ctx, m)) r.miscari++;
  }

  for (const n of d.depozit.necesare) {
    const nou = await tx.insert(necesar).values({ tenantId: ctx.tenantId, id: n.id, santierId: n.santier ?? null, continut: n })
      .onConflictDoNothing().returning({ id: necesar.id });
    r.necesare += nou.length;
  }

  for (const c of d.depozit.comenzi ?? []) {
    const { trimisa, anulata, ...continut } = c;
    const nou = await tx.insert(comanda).values({
      tenantId: ctx.tenantId, id: c.id, continut, creatDe: ctx.utilizatorId,
      trimisaLa: trimisa ? new Date(trimisa) : null, anulataLa: anulata ? new Date(anulata) : null,
    }).onConflictDoNothing().returning({ id: comanda.id });
    r.comenzi += nou.length;
  }
  for (const [cheie, a] of Object.entries(d.depozit.ambalaje ?? {})) {
    const nou = await tx.insert(ambalaj).values({ tenantId: ctx.tenantId, cheieBaza: cheie, unitate: a.unitate, continut: String(a.continut) })
      .onConflictDoNothing().returning({ c: ambalaj.cheieBaza });
    r.ambalaje += nou.length;
  }

  // Consumul din situatii (Faza 6), dupa ce au intrat miscarile: cel scris deja
  // in browser are aceleasi id-uri si nu se dubleaza; o situatie de dinainte de
  // Faza 6 isi primeste consumul acum, pe stocul mutat.
  for (const p of d.planuri) {
    // Consumul e al situațiilor aprobate (0020): cea care așteaptă îl scrie la aprobare.
    const ultima = p.situatii.filter(eAprobata).at(-1);
    if (ultima) await scrieConsum(tx, ctx, p.id, ultima);
  }
  await dosareleLucrarilor(tx, ctx);
  return r;
}

/* ------------------------------------------------------------- comenzile */

async function comandaDinBaza(tx: Baza, id: string): Promise<Comanda> {
  const [r] = await tx.select().from(comanda).where(eq(comanda.id, id));
  if (!r) throw new Refuz(404, "Comanda nu există.");
  return {
    ...(r.continut as Comanda),
    ...(r.trimisaLa ? { trimisa: iso(r.trimisaLa) } : {}),
    ...(r.anulataLa ? { anulata: iso(r.anulataLa) } : {}),
  };
}

/** Ciorna: se scrie sau se rescrie cat nu e trimisa (trigger-ul o tine si el). */
export async function puneComanda(tx: Baza, ctx: Context, c: Comanda): Promise<void> {
  const [exista] = await tx.select({ t: comanda.trimisaLa, a: comanda.anulataLa }).from(comanda).where(eq(comanda.id, c.id));
  if (exista?.t || exista?.a) throw new Refuz(409, "Comanda a fost trimisă: nu se mai modifică. Fă o comandă suplimentară.");
  if (c.linii.length === 0) throw new Refuz(400, "Comanda nu are nicio linie.");
  if (c.linii.some((l) => !(l.cantitate > 0))) throw new Refuz(400, "Cantitățile de pe comandă trebuie să fie pozitive.");
  const { trimisa: _t, anulata: _a, ...continut } = c;
  await tx.insert(comanda).values({ tenantId: ctx.tenantId, id: c.id, continut, creatDe: ctx.utilizatorId })
    .onConflictDoUpdate({ target: [comanda.tenantId, comanda.id], set: { continut } });
}

export async function stergeComanda(tx: Baza, id: string): Promise<void> {
  const c = await comandaDinBaza(tx, id);
  if (c.trimisa) throw new Refuz(409, "Comanda a fost trimisă: nu se șterge, se anulează.");
  await tx.delete(comanda).where(eq(comanda.id, id));
}

export async function trimiteComanda(tx: Baza, id: string, cand: string): Promise<void> {
  const c = await comandaDinBaza(tx, id);
  if (c.anulata) throw new Refuz(409, "Comanda e anulată.");
  if (c.trimisa) return; // a doua apasare nu schimba nimic
  await tx.update(comanda).set({ trimisaLa: new Date(cand) }).where(eq(comanda.id, id));
}

export async function anuleazaComanda(tx: Baza, id: string, cand: string): Promise<void> {
  const c = await comandaDinBaza(tx, id);
  if (c.anulata) return;
  await tx.update(comanda).set({ anulataLa: new Date(cand) }).where(eq(comanda.id, id));
}

/** Id-urile vin de la browser: aceeasi receptie trimisa de doua ori nu se dubleaza. */
const dinLista = (ids: readonly string[]): (() => string) => {
  let i = 0;
  return () => {
    const id = ids[i++];
    if (!id) throw new Refuz(400, "Lipsesc id-urile mișcărilor.");
    return id;
  };
};

/**
 * Receptia: intrarile se calculeaza aici, din comanda din baza (nu din ce
 * crede browserul ca e pe ea), si se scriu toate sau niciuna.
 */
export async function receptioneaza(
  tx: Baza, ctx: Context, id: string, r: Omit<Receptie, "comanda">, ids: string[], data: string,
): Promise<number> {
  const c = await comandaDinBaza(tx, id);
  const receptie: Receptie = { ...r, comanda: c };
  const gresit = valideazaReceptie(receptie);
  if (gresit) throw new Refuz(400, gresit);
  let scrise = 0;
  for (const m of intrariDinReceptie(receptie, dinLista(ids), data)) if (await adaugaMiscare(tx, ctx, m)) scrise++;
  return scrise;
}

/** Factura venita dupa aviz: storno pe intrarile avizului si intrari noi, cu pretul ei. */
export async function treceFactura(
  tx: Baza, ctx: Context, id: string, aviz: string, f: Factura, ids: string[], data: string,
): Promise<number> {
  const c = await comandaDinBaza(tx, id);
  if (!f.document.numar.trim()) throw new Refuz(400, "Scrie numărul facturii.");
  const { miscari } = await stareDepozit(tx);
  const noi = inlocuiesteCuFactura(c, miscari, aviz, f, dinLista(ids), data);
  if (noi.length === 0) throw new Refuz(409, `Avizul ${aviz} nu are intrări pe comanda asta (sau a fost deja înlocuit).`);
  if (Object.values(f.preturi).some((p) => p.moneda === "RON") && !(f.curs && f.curs > 0)) {
    throw new Refuz(400, "Prețul e în lei: scrie cursul de pe factură.");
  }
  let scrise = 0;
  for (const m of noi) if (await adaugaMiscare(tx, ctx, m)) scrise++;
  return scrise;
}

/**
 * „Anulează recepția” (Faza 9): storno pe toate intrarile documentului, odata,
 * socotit aici din miscarile din baza (`anulareReceptie`). Refuz 409 cand ar
 * iesi sold negativ pe un loc sau marfa e pe un santier inchis. Retrimisa (toate
 * id-urile cerute deja scrise): 0; documentul fara intrari active altfel: 409.
 */
export async function anuleazaReceptia(
  tx: Baza, ctx: Context, id: string, doc: Pick<DocumentIntrare, "tip" | "serie" | "numar">, ids: string[], data: string,
): Promise<number> {
  const c = await comandaDinBaza(tx, id);
  const { miscari } = await stareDepozit(tx);
  const inchise = new Set((await tx.select({ id: santier.id }).from(santier).where(isNotNull(santier.inchisLa))).map((x) => x.id));
  const locuri = new Map((await tx.select({ id: depozit.id, denumire: depozit.denumire }).from(depozit)).map((x) => [x.id, x.denumire]));
  const loc = (d: string): string => (d === "central" ? "depozitul central" : d === "atelier" ? "atelier" : `„${locuri.get(d) ?? d}”`);
  const noi = anulareReceptie(c, miscari, cheieDocument(doc), dinLista(ids), data, inchise, { loc, articol: numeArticol });
  if (typeof noi === "string") throw new Refuz(409, noi);
  if (noi.length === 0) {
    if (ids.length > 0 && ids.every((x) => miscari.some((m) => m.id === x))) return 0;
    throw new Refuz(409, "Recepția nu mai e pe comandă: a fost anulată sau înlocuită între timp.");
  }
  let scrise = 0;
  for (const m of noi) if (await adaugaMiscare(tx, ctx, m)) scrise++;
  return scrise;
}

/** Returul la furnizor: calculat aici, din comanda si miscarile din baza. */
export async function returneaza(
  tx: Baza, ctx: Context, id: string, r: Omit<Retur, "comanda">, idMiscare: string, data: string,
): Promise<number> {
  const c = await comandaDinBaza(tx, id);
  const { miscari } = await stareDepozit(tx);
  // Retrimis (aceeasi miscare deja scrisa), nu se mai valideaza: s-ar socoti cu el inclus.
  if (miscari.some((m) => m.id === idMiscare)) return 0;
  const gresit = valideazaRetur({ ...r, comanda: c }, miscari);
  if (gresit) throw new Refuz(400, gresit);
  return (await adaugaMiscare(tx, ctx, returLaFurnizor({ ...r, comanda: c }, miscari, () => idMiscare, data))) ? 1 : 0;
}

/** Poza sau PDF-ul avizului, atasat la comanda trimisa. Retrimis, nu se dubleaza. */
export async function ataseazaDocument(
  tx: Baza, ctx: Context, d: DocumentAtasat & { fisier: string },
): Promise<void> {
  const c = await comandaDinBaza(tx, d.comanda);
  if (!c.trimisa) throw new Refuz(409, "Documentul se atașează după ce comanda a fost trimisă.");
  const f = d.fisier.match(/^data:([^;]+);base64,(.*)$/s);
  if (!f) throw new Refuz(400, "Fișierul nu are forma așteptată.");
  // Retrimis: e deja, iar fișierul lui nu se pune din nou.
  const [are] = await tx.select({ id: documentFurnizor.id }).from(documentFurnizor).where(eq(documentFurnizor.id, d.id));
  if (are) return;
  const octeti = Buffer.from(f[2]!, "base64");
  await tx.insert(documentFurnizor).values({
    tenantId: ctx.tenantId, id: d.id, comandaId: d.comanda, tip: d.tip, numar: d.numar, nume: d.nume,
    tipFisier: f[1]!, cheie: await puneFisier(ctx, "document_furnizor", d.id, octeti, f[1]!), marime: octeti.length,
    creatDe: ctx.utilizatorId,
  }).onConflictDoNothing();
}

export async function fisierDocument(tx: Baza, id: string): Promise<{ nume: string; tip: string; fisier: UndeE } | null> {
  const [r] = await tx.select({ nume: documentFurnizor.nume, tip: documentFurnizor.tipFisier, cheie: documentFurnizor.cheie, octeti: documentFurnizor.fisier })
    .from(documentFurnizor).where(eq(documentFurnizor.id, id));
  return r ? { nume: r.nume, tip: r.tip, fisier: { cheie: r.cheie, octeti: r.octeti } } : null;
}

/* --------------------------------------------- lista Conlit (Etapa 2, N7) */

/**
 * Lista Conlit (protecția la foc a tubulaturii) a firmei: activa din
 * `lista_preturi`, sistemul `protectie_foc`. O singură listă pentru ambele tipuri
 * de ofertă (firma n-a spus altfel). Fără nicio listă scrisă: cea de pornire.
 */
export async function listaConlit(tx: Baza): Promise<ListaConlit> {
  return listaPeMp(tx, SISTEM_CONLIT, CONLIT_IMPLICIT);
}

/**
 * Lista Pirorock (placile Techrock, pe grosime) a firmei: activa din
 * `lista_preturi`, sistemul `protectie_foc_pirorock`. Fara nicio lista scrisa:
 * cea de pornire, goala (pretul il pune firma).
 */
export async function listaPirorock(tx: Baza): Promise<ListaPirorock> {
  return listaPeMp(tx, SISTEM_PIROROCK, PIROROCK_IMPLICIT);
}

async function listaPeMp<K extends string>(tx: Baza, sistem: string, implicita: ListaPeMp<K>): Promise<ListaPeMp<K>> {
  const [l] = await tx.select({ c: listaPreturi.continut }).from(listaPreturi)
    .where(and(eq(listaPreturi.sistem, sistem), eq(listaPreturi.status, "activa"))).limit(1);
  return l ? (l.c as ListaPeMp<K>) : implicita;
}

/**
 * Prețuri noi: versiune nouă, activă, iar cea de dinainte arhivată, cu
 * valabilitatea închisă (lista activă nu se editează: trigger, 0001). Ofertele
 * salvate își păstrează prețul: e copiat în liniile lor.
 */
export async function schimbaConlit(tx: Baza, ctx: Context, x: unknown): Promise<ListaConlit> {
  return schimbaPeMp(tx, ctx, x, valideazaConlit, CLASE_EI, SISTEM_CONLIT, "Conlit, protecție la foc a tubulaturii");
}

/** Prețuri noi pe lista Pirorock: versiune nouă, ca la Conlit. */
export async function schimbaPirorock(tx: Baza, ctx: Context, x: unknown): Promise<ListaPirorock> {
  return schimbaPeMp(tx, ctx, x, valideazaPirorock, GROSIMI_PIROROCK, SISTEM_PIROROCK, "Pirorock (Techrock), protecție la foc a tubulaturii");
}

async function schimbaPeMp<K extends string>(
  tx: Baza, ctx: Context, x: unknown, valideaza: (x: unknown) => string | null,
  trepte: readonly K[], sistem: string, denumire: string,
): Promise<ListaPeMp<K>> {
  const problema = valideaza(x);
  if (problema) throw new Refuz(400, problema);
  const l = x as ListaPeMp<K>;
  // Doar treptele listei: ce mai trimite pagina (`implicita`, alte chei) nu intra in baza.
  const pe_mp = Object.fromEntries(trepte.map((k) => [k, l.pe_mp[k]])) as Record<K, number | null>;
  const lista: ListaPeMp<K> = { valabil: l.valabil, pe_mp };
  await tx.update(listaPreturi).set({ status: "arhivata", valabilPanaLa: lista.valabil })
    .where(and(eq(listaPreturi.sistem, sistem), eq(listaPreturi.status, "activa")));
  await tx.insert(listaPreturi).values({
    tenantId: ctx.tenantId, sistem, destinatie: "rezidential", denumire,
    contine: "material + manopera", moneda: "EUR", valabilDeLa: lista.valabil, status: "activa", sursa: "scrisă în aplicație",
    continut: lista, creatDe: ctx.utilizatorId,
  });
  return lista;
}
