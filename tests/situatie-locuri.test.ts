/**
 * Situația, Faza 5 din planul v2: unde s-a executat fiecare poziție (D16) și
 * drumul înapoi al completărilor în masă (D21). Doar logica și marcajul pur.
 */
import { describe, expect, it } from "vitest";
import { adaugaLoc, cuLocuriCurate, locuriPeScurt, LUNGIME_LOC, propuneriLocuri } from "../src/lucrari/locuri.js";
import { cuTotRestul, faraCompletare, schimbari } from "../src/lucrari/completare.js";
import { aprobaSituatia, situatieNoua, type PlanSantier, type Situatie } from "../src/lucrari/situatii.js";
import { refaPePlan } from "../web/situatie-local.js";
import { butonAnulare, listaLocuri, randSub } from "../web/situatie-vizual.js";

const poz = (nr: number, cantitate: number, zona?: string) =>
  ({ nr, denumire: `Poziția ${nr}`, um: "ml", cantitate, pretUnitar: 10, foc: false, ...(zona ? { zona } : {}) });
const plan = (situatii: Situatie[] = []): PlanSantier => ({
  id: "S", creat: "", denumire: "T", client: "C", firma: "F", oferta: "", fisier: "t.xlsx", destinatie: "rezidential",
  ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [poz(1, 50, "Subsol"), poz(2, 30, "Etajul 1"), poz(3, 20)], situatii,
});
const sit = (p: Partial<Situatie>): Situatie => ({ ...situatieNoua(plan(), "a", "2026-12-21T12:00:00.000Z"), ...p });

describe("unde s-a executat (D16)", () => {
  it("se păstrează doar locurile scrise, pe poziții cu ceva executat", () => {
    const s = cuLocuriCurate(sit({ cantitati: { 1: 5, 2: 0 }, locuri: { 1: "  centrala   termică ", 2: "etaj", 3: "acoperiș" } }));
    expect(s.locuri).toEqual({ 1: "centrala termică" });
    expect("locuri" in cuLocuriCurate(sit({ cantitati: { 1: 5 }, locuri: { 1: "  " } }))).toBe(false);
    expect(cuLocuriCurate(sit({ cantitati: { 1: 5 }, locuri: { 1: "x".repeat(300) } })).locuri![1]).toHaveLength(LUNGIME_LOC);
  });

  it("propunerile: situația asta, cele de dinainte (cea mai nouă întâi), apoi zonele cererii; fără dubluri", () => {
    const p = plan([
      sit({ id: "s1", nr: 1, locuri: { 1: "Hala veche" } }),
      sit({ id: "s2", nr: 2, locuri: { 1: "centrală", 2: "etajul 1" } }),
    ]);
    expect(propuneriLocuri(p, sit({ id: "s3", locuri: { 1: "acoperiș" } })))
      .toEqual(["acoperiș", "centrală", "etajul 1", "Hala veche", "Subsol"]);
  });

  it("la aprobare locurile rămân cum au fost trimise, chiar dacă se taie cantități", () => {
    const s = sit({ cantitati: { 1: 20 }, locuri: { 1: "centrală" } });
    const a = aprobaSituatia(plan([s]), "a", { 1: 15 }, "2026-12-22T08:00:00.000Z");
    expect(a).toMatchObject({ stare: "aprobata", cantitati: { 1: 15 }, locuri: { 1: "centrală" } });
  });

  it("situația începută, refăcută pe planul de acum, își ține locurile pe pozițiile care mai există", () => {
    const x = refaPePlan({ situatie: sit({ cantitati: { 1: 2, 9: 1 }, locuri: { 1: "parter", 9: "dispărut" } }), dinPoze: null, cand: "x" }, plan());
    expect(x!.situatie.locuri).toEqual({ 1: "parter" });
  });

  it("două zone din carnet pe aceeași poziție: amândouă, fiecare o dată", () => {
    expect(adaugaLoc(adaugaLoc(adaugaLoc(undefined, "parter"), "Etaj 1"), "Parter")).toBe("parter, Etaj 1");
    expect(locuriPeScurt({ locuri: { 1: "centrală", 2: "etaj 1", 3: "Centrală" } })).toBe("centrală, etaj 1");
  });

  it("marcajul: apare la prima cifră, nu injectează HTML, iar la aprobare nu se mai scrie", () => {
    const rau = `"><img src=x onerror=alert(1)>`;
    const p = plan([sit({ id: "v", nr: 1, locuri: { 1: rau } })]);
    expect(listaLocuri(p, sit({ id: "n" }))).not.toContain("<img");
    const o = { loc: rau, blocat: false, averturi: "" };
    expect(randSub(p.pozitii[0]!, { ...o, scris: 0 })).toMatch(/^<tr class="sit-sub" data-sub="1" hidden>/);
    const scris = randSub(p.pozitii[0]!, { ...o, scris: 3 });
    expect(scris).not.toMatch(/ hidden>|<img/);
    expect(scris).toContain('name="loc-1"');
    const blocat = randSub(p.pozitii[0]!, { ...o, scris: 3, blocat: true });
    expect(blocat).not.toMatch(/<input|<img/);
  });
});

describe("„Tot restul” și „Anulează” (D21)", () => {
  it("anulat, casetele revin exact cum erau: goale, cu cifra lor, sau cu text pe jumătate", () => {
    const s = sit({ cantitati: { 1: 12, 3: NaN } });
    const dupa = cuTotRestul(plan(), s);
    expect(dupa).toEqual({ 1: 12, 2: 30, 3: 20 });
    const puse = schimbari(s.cantitati, dupa);
    const r = faraCompletare(dupa, puse);
    expect(r.cantitati).toEqual({ 1: 12, 3: NaN });
    expect(r.laLoc).toEqual([2, 3]);
  });

  it("ce a corectat omul după completare rămâne", () => {
    const s = sit({ cantitati: {} });
    const dupa = cuTotRestul(plan(), s);
    expect(faraCompletare({ ...dupa, 2: 25 }, schimbari(s.cantitati, dupa)).cantitati).toEqual({ 2: 25 });
  });

  it("„Anulează” apare doar când e ceva de întors", () => {
    expect(butonAnulare(undefined)).toBe("");
    expect(butonAnulare({ eticheta: "Tot restul", puse: [], texte: {} })).toContain("Anulează „Tot restul”");
  });
});
