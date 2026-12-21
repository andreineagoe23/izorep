/**
 * Faza 9 (planul v2): anularea, unde lipsea. Partea pură: situația trimisă din
 * greșeală, aprobarea anulată (cu consumul stornat și rescris la reaprobare) și
 * recepția anulată întreagă. Rutele și trigger-ul: `anulari-server.test.ts`.
 */
import { describe, it, expect } from "vitest";
import { aprobaSituatia, faraAprobare, inapoiLaDeTrimis, type PlanSantier, type Situatie, type StareSituatie } from "../src/lucrari/situatii.js";
import { anuleazaConsumSituatie, consumDinSituatie, consumSituatie, type PlanConsum } from "../src/stoc/consum.js";
import {
  anulareReceptie, cheieDocument, inlocuiesteCuFactura, intrariDinReceptie, primitPeLinii, receptiiPeComanda, type Comanda,
} from "../src/stoc/comenzi.js";
import { articolDin, solduri, type Miscare } from "../src/stoc/registru.js";
import type { MaterialNecesar } from "../src/stoc/necesar.js";

const zi = "2026-12-21T10:00:00.000Z";
const S = "S-1";

const sit = (nr: number, stare: StareSituatie, extra: Partial<Situatie> = {}): Situatie =>
  ({ id: `sit-${nr}`, nr, data: zi, cantitati: { 1: 10 }, stare, ...extra });
const plan = (situatii: Situatie[], extra: Partial<PlanSantier> = {}): PlanSantier => ({
  id: S, creat: zi, denumire: "Probă", client: "Client", firma: "RADOIA", oferta: "", fisier: "", destinatie: "rezidential",
  ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [{ nr: 1, denumire: "Di114 g50", um: "ml", cantitate: 100, pretUnitar: 30, foc: false }],
  situatii, ...extra,
} as PlanSantier);

describe("„Nu am trimis-o încă”", () => {
  it("trimisă → de trimis, fără data trimiterii", () => {
    const s = inapoiLaDeTrimis(plan([sit(1, "trimisa", { trimisa: zi })]), "sit-1");
    expect(s).toMatchObject({ id: "sit-1", stare: "de_trimis" });
    expect((s as Situatie).trimisa).toBeUndefined();
  });

  it("doar pe cea trimisă, și nu pe șantierul închis", () => {
    expect(inapoiLaDeTrimis(plan([sit(1, "de_trimis")]), "sit-1")).toBe("Situația nr. 1 nu e trimisă.");
    expect(inapoiLaDeTrimis(plan([sit(1, "aprobata")]), "sit-1")).toBe("Situația nr. 1 e aprobată.");
    expect(inapoiLaDeTrimis(plan([sit(1, "trimisa")], { inchis: zi }), "sit-1")).toMatch(/închis/);
    expect(inapoiLaDeTrimis(plan([]), "sit-1")).toBe("Situația nu mai există.");
  });
});

describe("„Anulează aprobarea”", () => {
  it("aprobată → trimisă; cantitățile aprobate rămân", () => {
    const s = faraAprobare(plan([sit(1, "aprobata", { trimisa: zi, aprobata: zi, cantitati: { 1: 7 } })]), "sit-1");
    expect(s).toMatchObject({ stare: "trimisa", trimisa: zi, cantitati: { 1: 7 } });
    expect((s as Situatie).aprobata).toBeUndefined();
  });

  it("doar pe ultima, doar pe cea aprobată, doar cu șantierul deschis", () => {
    const doua = plan([sit(1, "aprobata"), sit(2, "aprobata")]);
    expect(faraAprobare(doua, "sit-1")).toMatch(/doar pe ultima/);
    expect(faraAprobare(doua, "sit-2")).toMatchObject({ stare: "trimisa" });
    expect(faraAprobare(plan([sit(1, "trimisa")]), "sit-1")).toBe("Situația nr. 1 nu e aprobată.");
    expect(faraAprobare(plan([sit(1, "aprobata")], { inchis: zi }), "sit-1")).toMatch(/redeschide/);
  });

  // Un tub, consumat pe metri: 100 ml executați = 100 ml de material.
  const tub: MaterialNecesar = {
    cheie: "vata_minerala|tub|50|114", sistem: "vata_minerala", grosime_mm: 50, rand: 114, categorie: "tub",
    ml: 100, m2: 0, piese: 0, piesePresupuse: 0, pierdere: 0, pozitii: 1,
    pePozitie: [{ pozitie: 1, peUnitate: 1 }], valoareOferta: 3000,
  };
  const intrare: Miscare = { id: "i1", data: zi, tip: "intrare", articol: articolDin(tub), cantitate: 120, spre: S };
  const pc = (s: Situatie): PlanConsum => ({ id: S, situatii: [s], pozitii: plan([]).pozitii });

  it("consumul se stornează și se scrie din nou la reaprobare, cu alt id", () => {
    const s = sit(1, "aprobata", { cantitati: { 1: 40 } });
    const c1 = consumDinSituatie(pc(s), [tub], [intrare], s);
    expect(c1.map((m) => [m.id, m.cantitate])).toEqual([[`consum-${S}-sit-1-${tub.cheie}`, 40]]);
    const storno = anuleazaConsumSituatie(s, [intrare, ...c1], zi, "aprobarea anulată");
    expect(storno.map((m) => [m.id, m.anuleaza, m.nota]))
      .toEqual([[`anulare-${c1[0]!.id}`, c1[0]!.id, "anulează consumul situației nr. 1, aprobarea anulată"]]);
    const dupa = [intrare, ...c1, ...storno];
    expect(consumSituatie(dupa, "sit-1")).toEqual([]);
    expect(solduri(dupa).map((x) => x.cantitate)).toEqual([120]);

    // Reaprobată, tăiată la 30: consum nou, pe id-ul următor (cel vechi e al unei mișcări anulate).
    const s2 = { ...s, cantitati: { 1: 30 } };
    const c2 = consumDinSituatie(pc(s2), [tub], dupa, s2);
    expect(c2.map((m) => [m.id, m.cantitate])).toEqual([[`${c1[0]!.id}-2`, 30]]);
    // Retrimisă, nu mai scrie nimic; a doua anulare și a treia aprobare merg la fel.
    expect(consumDinSituatie(pc(s2), [tub], [...dupa, ...c2], s2)).toEqual([]);
    const st2 = anuleazaConsumSituatie(s2, [...dupa, ...c2], zi, "aprobarea anulată");
    expect(st2.map((m) => m.id)).toEqual([`anulare-${c1[0]!.id}-2`]);
    const c3 = consumDinSituatie(pc(s2), [tub], [...dupa, ...c2, ...st2], s2);
    expect(c3.map((m) => m.id)).toEqual([`${c1[0]!.id}-3`]);
  });

  it("nota de la ștergere rămâne cea de dinainte", () => {
    const s = sit(1, "aprobata", { cantitati: { 1: 40 } });
    const c = consumDinSituatie(pc(s), [tub], [intrare], s);
    expect(anuleazaConsumSituatie(s, [intrare, ...c], zi)[0]!.nota).toBe("anulează consumul situației nr. 1, ștearsă");
  });

  it("aprobarea din nou pornește de la situația întoarsă", () => {
    const p = plan([sit(1, "aprobata", { trimisa: zi, aprobata: zi, cantitati: { 1: 7 } })]);
    const inapoi = faraAprobare(p, "sit-1") as Situatie;
    const din = aprobaSituatia({ ...p, situatii: [inapoi] }, "sit-1", { 1: 5 }, "2026-12-22T00:00:00.000Z");
    expect(din).toMatchObject({ stare: "aprobata", cantitati: { 1: 5 }, trimisa: zi });
  });
});

describe("„Anulează recepția”", () => {
  let n = 0;
  const id = (): string => `x${++n}`;
  const cochilie = articolDin({ sistem: "vata_minerala", grosime_mm: 50, rand: 140 });
  const tabla = articolDin({ sistem: "tabla", grosime_mm: 0.8, rand: null });
  const c: Comanda = {
    id: "C1", creat: zi, furnizor: "Banda Tech", firma: "RADOIA ISOLIRUNG SRL", santier: S, spre: S, trimisa: zi,
    linii: [{ id: "L1", articol: cochilie, cantitate: 100 }, { id: "L2", articol: tabla, cantitate: 50 }],
  };
  const aviz = { tip: "aviz" as const, serie: "CS", numar: "0012", data: "2026-12-20" };
  const nume = { loc: (d: string) => `locul ${d}`, articol: () => "Vată minerală 50 mm · tub ø140" };
  const primita = (): Miscare[] =>
    intrariDinReceptie({ comanda: c, document: aviz, linii: [{ linie: "L1", cantitate: 100 }, { linie: "L2", cantitate: 50 }] }, id, zi);

  it("toate intrările documentului, odată; comanda revine la „de primit”", () => {
    const intrari = primita();
    const r = receptiiPeComanda(c, intrari);
    expect(r).toHaveLength(1);
    expect(r[0]!.cheie).toBe(cheieDocument({ tip: "aviz", serie: "cs ", numar: "12" }));
    const storno = anulareReceptie(c, intrari, r[0]!.cheie, id, zi, new Set(), nume) as Miscare[];
    expect(storno.map((m) => m.anuleaza)).toEqual(r[0]!.intrari.map((m) => m.id));
    expect(storno.every((m) => m.tip === "intrare" && m.spre === S && m.nota === "anulează recepția (avizul CS 0012)")).toBe(true);
    const dupa = [...intrari, ...storno];
    expect(solduri(dupa)).toEqual([]);
    expect(primitPeLinii(c, dupa).get("L1")).toBe(0);
    // A doua oară: nimic de anulat.
    expect(receptiiPeComanda(c, dupa)).toEqual([]);
    expect(anulareReceptie(c, dupa, r[0]!.cheie, id, zi, new Set(), nume)).toEqual([]);
  });

  it("refuzată cu sold negativ: marfa s-a mutat între timp", () => {
    const intrari = primita();
    const mutat: Miscare = { id: "t1", data: zi, tip: "transfer", articol: intrari[0]!.articol, cantitate: 30, din: S, spre: "central" };
    const r = receptiiPeComanda(c, [...intrari, mutat])[0]!;
    const rez = anulareReceptie(c, [...intrari, mutat], r.cheie, id, zi, new Set(), nume);
    expect(rez).toBe("Recepția nu se poate anula: din marfa ei s-a mutat, s-a pus sau s-a returnat ceva, iar pe locul S-1 "
      + "ar lipsi 30 ml de Vată minerală 50 mm · tub ø140. Anulează întâi acele mișcări din Istoric.");
  });

  it("refuzată pe șantierul închis", () => {
    const intrari = primita();
    const r = receptiiPeComanda(c, intrari)[0]!;
    expect(anulareReceptie(c, intrari, r.cheie, id, zi, new Set([S]), nume)).toMatch(/închis/);
  });

  it("factura care a înlocuit avizul: recepția e a facturii, avizul rămâne stornat", () => {
    const intrari = primita();
    const f = inlocuiesteCuFactura(c, intrari, "0012", {
      document: { tip: "factura", serie: "CS", numar: "777", data: "2026-12-21" }, curs: 5, preturi: { L1: { valoare: 40, moneda: "RON" } },
    }, id, zi);
    const toate = [...intrari, ...f];
    const r = receptiiPeComanda(c, toate);
    expect(r.map((x) => x.cheie)).toEqual([cheieDocument({ tip: "factura", serie: "CS", numar: "777" })]);
    const storno = anulareReceptie(c, toate, r[0]!.cheie, id, zi, new Set(), nume) as Miscare[];
    expect(storno).toHaveLength(2);
    expect(solduri([...toate, ...storno])).toEqual([]);
  });

  it("două documente pe aceeași comandă se anulează separat", () => {
    const a1 = intrariDinReceptie({ comanda: c, document: { ...aviz, numar: "A1" }, linii: [{ linie: "L1", cantitate: 60 }] }, id, zi);
    const a2 = intrariDinReceptie({ comanda: c, document: { ...aviz, numar: "A2" }, linii: [{ linie: "L1", cantitate: 40 }] }, id, zi);
    const r = receptiiPeComanda(c, [...a1, ...a2]);
    expect(r.map((x) => x.document.numar)).toEqual(["A1", "A2"]);
    const storno = anulareReceptie(c, [...a1, ...a2], r[1]!.cheie, id, zi, new Set(), nume) as Miscare[];
    expect(storno.map((m) => m.anuleaza)).toEqual(a2.map((m) => m.id));
    expect(primitPeLinii(c, [...a1, ...a2, ...storno]).get("L1")).toBe(60);
  });
});
