import { describe, expect, it } from "vitest";
import { agrega, FARA_ZONA, unesteRanduri, type RandSantier } from "../src/santier/agrega.js";
import { cheieLoc, numeLoc } from "../src/santier/loc.js";
import { continuaLocurile, inOrdine, intervalePagini, rezumatLocuri, type PaginaCuLoc } from "../src/santier/pagini.js";
import { RaspunsPoza, type AntetPagina, type TermenPoza } from "../src/santier/schema.js";
import { executatDinMasuratori } from "../src/lucrari/potrivire.js";
import { cardPagina, cardRezumat, type PaginaSantier } from "../web/santier-vizual.js";

/**
 * Pozele lui Adrian de la PROMENADA AMERO (22 decembrie 2026), ca termeni:
 * ① „ET 1 (VT 30)”, ② fara antet, ③ „PROMENADA AMERO / PARTER (VT 30)”,
 * ④ si ⑤ fara antet. Pozele s-au incarcat in alta ordine decat numerele.
 */
const VT30 = { izolatie: "vata_minerala", grosime_mm: 30, jacheta: null } as const;
const FARA = { izolatie: null, grosime_mm: null, jacheta: null } as const;

function t(zona: string | null, dim: string, cantitate: number, extra: Partial<TermenPoza> = {}, straturi: Pick<TermenPoza, "izolatie" | "grosime_mm" | "jacheta"> = zona ? VT30 : FARA): TermenPoza {
  const rect = dim.includes("/");
  const [a, b] = dim.split("/").map(Number);
  return {
    zona, diametru_valoare: rect ? a! : Number(dim.replace("ø", "")), diametru_tip: rect ? "rectangular" : "exterior",
    latura_b_mm: rect ? b! : null, latura_c_mm: null, lungime_cot_m: null, ...straturi,
    element: "ml", cantitate, multiplicator: 1, pret_dublu: false, text: `${dim} = ${cantitate}`, nesigur: false, ...extra,
  };
}

const antet = (zona: string, s: Pick<AntetPagina, "izolatie" | "grosime_mm" | "jacheta"> = VT30): AntetPagina => ({ zona, ...s });

let idUrm = 0;
function pagina(numar: number | null, antete: AntetPagina[], termeni: TermenPoza[]): PaginaCuLoc & PaginaSantier {
  return {
    id: `p${++idUrm}`, nume: `poza${idUrm}.jpg`, url: "blob:x", stare: "gata", eroare: "", note: [], verificata: true, faraModel: false,
    numar, antete, randuri: agrega(termeni).map((r) => ({ ...r, id: `${r.id}#${idUrm}` })),
  };
}

function carnet() {
  const p1 = pagina(1, [antet("ET 1 (VT 30)")], [
    t("ET 1 (VT 30)", "ø315", 12), t("ET 1 (VT 30)", "ø250", 9), t("ET 1 (VT 30)", "ø100", 6),
    t("ET 1 (VT 30)", "500/300", 1.5), t("ET 1 (VT 30)", "500/400", 1.5), t("ET 1 (VT 30)", "600/400", 4), t("ET 1 (VT 30)", "400/300", 5),
  ]);
  const p2 = pagina(2, [], [
    t(null, "1200/600", 1.2), t(null, "1000/600", 16.5), t(null, "900/600", 14),
    t(null, "900/600", 1, { element: "cot", lungime_cot_m: 1.8, text: "1 CT R=1,80" }),
    t(null, "400/300", 18), t(null, "400/300", 4, { element: "cot", lungime_cot_m: 0.55, text: "4 CT R=0,55" }),
    t(null, "ø315", 8), t(null, "ø315", 1, { element: "teu", text: "1 TEU" }),
    t(null, "ø250", 7), t(null, "ø250", 7, { element: "cot", text: "7 CT" }),
  ]);
  const P = "PROMENADA AMERO / PARTER (VT 30)";
  const p3 = pagina(3, [antet(P)], [t(P, "ø250", 20), t(P, "ø315", 15), t(P, "ø100", 4)]);
  const p4 = pagina(4, [], [t(null, "500/300", 10), t(null, "600/400", 3)]);
  const p5 = pagina(5, [], [t(null, "500/300", 2.5), t(null, "800/400", 6)]);
  // Ordinea incarcarii: ③, ①, ⑤, ②, ④.
  return { p1, p2, p3, p4, p5, toate: [p3, p1, p5, p2, p4] };
}

describe("locul scris în carnet", () => {
  it("același loc, oricum ar fi scris, fără straturi și fără proiect", () => {
    for (const x of ["PARTER", "Parter", "P", "PROMENADA AMERO / PARTER (VT 30)", "parterul", "AMERO / P"]) expect(numeLoc(x)).toBe("Parter");
    for (const x of ["ET 1", "ET1", "ETAJ 1", "Et. 1", "E1", "ET 1 (VT 30)", "etajul 1", "Etaj I"]) expect(numeLoc(x)).toBe("Etaj 1");
    expect(numeLoc("SUBSOL")).toBe("Subsol");
    expect(numeLoc("ETAJ 2 (VT 50)")).toBe("Etaj 2");
    // Zonele Ecoterm rămân cum sunt scrise; doar straturile din paranteză pleacă.
    expect(numeLoc("A) Zona Amaschelo")).toBe("A) Zona Amaschelo");
    expect(numeLoc("D) Soda 1 (doar Al)")).toBe("D) Soda 1");
    expect(numeLoc("Parter + Etaj 1")).toBe("Parter + Etaj 1");
    expect(numeLoc("PROMENADA AMERO / ZONA A")).toBe("ZONA A");
    expect(numeLoc("  ")).toBe("");
    expect(cheieLoc("ETAJ 1")).toBe(cheieLoc("Et.1"));
    // Agregarea ține locul pe aceeași formă: două scrieri, un rând.
    expect(agrega([t("ET 1 (VT 30)", "ø315", 2), t("ETAJ 1", "ø315", 3)])).toHaveLength(1);
  });

  it("paginile în ordinea cifrei încercuite; fără cifră, după poza încărcată înainte", () => {
    const { p1, p2, p3, p4, p5, toate } = carnet();
    expect(inOrdine(toate).map((p) => p.id)).toEqual([p1, p2, p3, p4, p5].map((p) => p.id));
    const a = pagina(null, [], []); const b = pagina(4, [], []); const c = pagina(null, [], []); const d = pagina(2, [], []);
    expect(inOrdine([a, b, c, d]).map((p) => p.id)).toEqual([a.id, d.id, b.id, c.id]);
    expect(intervalePagini([7, 1, 2, 3])).toBe("1–3, 7");
    expect(intervalePagini([5])).toBe("5");
  });
});

describe("locul dus de pe o pagină pe alta", () => {
  it("② merge la ET 1, ④ și ⑤ la Parter, cu izolația din antet", () => {
    const { p2, p4, p5, toate } = carnet();
    const leg = continuaLocurile(toate);
    for (const r of p2.randuri) expect(r).toMatchObject({ zona: "Etaj 1", zona_continuata: true, ...VT30, straturi_de_la: "Etaj 1" });
    for (const r of [...p4.randuri, ...p5.randuri]) expect(r).toMatchObject({ zona: "Parter", ...VT30 });
    const l2 = leg.find((x) => x.id === p2.id)!;
    expect(l2.locuri).toEqual(["Etaj 1"]);
    expect(l2.continuat?.dePe.numar).toBe(1);
    expect(l2.straturiDeLa).toEqual([]);
    expect(l2.schimbata).toBe(true);
    // A doua trecere nu mai schimbă nimic.
    expect(continuaLocurile(toate).every((x) => !x.schimbata)).toBe(true);
  });

  it("totalurile pe fiecare loc: ET 1 = paginile 1–2, Parter = 3–5", () => {
    const { toate } = carnet();
    continuaLocurile(toate);
    const rez = rezumatLocuri(toate);
    expect(rez.map((l) => [l.loc, intervalePagini(l.pagini)])).toEqual([["Etaj 1", "1–2"], ["Parter", "3–5"]]);
    const cant = (loc: string, dim: { a: number; b?: number }, element = "ml"): number | undefined =>
      rez.find((l) => l.loc === loc)!.randuri.find((x) => x.rand.element === element && x.rand.diametru_valoare === dim.a
        && (dim.b === undefined || x.rand.latura_b_mm === dim.b))?.cantitate;
    expect(cant("Etaj 1", { a: 400, b: 300 })).toBe(23);
    expect(cant("Etaj 1", { a: 315 })).toBe(20);
    expect(cant("Etaj 1", { a: 250 })).toBe(16);
    expect(cant("Etaj 1", { a: 250 }, "cot")).toBe(7);
    expect(cant("Etaj 1", { a: 315 }, "teu")).toBe(1);
    expect(cant("Etaj 1", { a: 400, b: 300 }, "cot")).toBe(4);
    expect(cant("Parter", { a: 500, b: 300 })).toBe(12.5);
    expect(cant("Parter", { a: 600, b: 400 })).toBe(3);
    expect(cant("Parter", { a: 800, b: 400 })).toBe(6);
    // Spre ofertă și situație: rândurile unite peste pagini, un rând pe loc și element.
    const unite = unesteRanduri(inOrdine(toate).flatMap((p) => p.randuri));
    expect(unite.filter((r) => r.zona === "Parter" && r.diametru_valoare === 500 && r.latura_b_mm === 300)).toEqual([
      expect.objectContaining({ cantitate: 12.5 }),
    ]);
  });

  it("„ETAJ 1” pe o pagină de mai târziu se unește cu ET 1 și ia izolația lui", () => {
    const { toate } = carnet();
    const p8 = pagina(8, [antet("ETAJ 1", FARA)], [t("ETAJ 1", "500/300", 3, {}, FARA)]);
    const p9 = pagina(9, [], [t(null, "ø100", 2)]);
    const leg = continuaLocurile([...toate, p9, p8]);
    expect(p8.randuri[0]).toMatchObject({ zona: "Etaj 1", ...VT30 });
    expect(p9.randuri[0]).toMatchObject({ zona: "Etaj 1", ...VT30 });
    expect(leg.find((x) => x.id === p8.id)!.straturiDeLa).toEqual([]);
    const et1 = rezumatLocuri([...toate, p8, p9]).find((l) => l.loc === "Etaj 1")!;
    expect(intervalePagini(et1.pagini)).toBe("1–2, 8–9");
    expect(et1.randuri.find((x) => x.rand.diametru_valoare === 500 && x.rand.latura_b_mm === 300)?.cantitate).toBe(4.5);
  });

  it("un loc nou fără izolație o ia de la locul de dinainte, marcat", () => {
    const { toate } = carnet();
    const p6 = pagina(6, [antet("SUBSOL", FARA)], [t("SUBSOL", "ø100", 10, {}, FARA)]);
    const leg = continuaLocurile([...toate, p6]);
    expect(p6.randuri[0]).toMatchObject({ zona: "Subsol", ...VT30, straturi_de_la: "Parter" });
    expect(leg.find((x) => x.id === p6.id)!.straturiDeLa).toEqual([{ loc: "Subsol", de: "Parter" }]);
    expect(rezumatLocuri([...toate, p6]).find((l) => l.loc === "Subsol")!.straturiDeLa).toEqual(["Parter"]);
  });

  it("alt număr de pagină mută rândurile, iar straturile scrise de om rămân ale lui", () => {
    const { p2, toate } = carnet();
    continuaLocurile(toate);
    // Omul îi pune paginii 2 numărul 6: acum vine după Parter.
    p2.numar = 6;
    continuaLocurile(toate);
    expect(new Set(p2.randuri.map((r) => r.zona))).toEqual(new Set(["Parter"]));
    // Grosimea schimbată de om (ecranul scoate `straturi_de_la`): nu se mai rescrie.
    const r = p2.randuri[0]!;
    r.grosime_mm = 50;
    delete r.straturi_de_la;
    continuaLocurile(toate);
    expect(r.grosime_mm).toBe(50);
  });

  it("paginile vechi, fără număr și fără anteturi, se încarcă și se leagă", () => {
    const veche = RaspunsPoza.parse({ termeni: [t(null, "ø60", 3)], note: [] });
    expect(veche.numar_pagina).toBeUndefined();
    const a: PaginaCuLoc = { id: "a", randuri: agrega([t("Zona 1", "ø60", 5, {}, { izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu" })]) };
    const b: PaginaCuLoc = { id: "b", randuri: agrega(veche.termeni) };
    continuaLocurile([a, b]);
    expect(b.randuri[0]).toMatchObject({ zona: "Zona 1", izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu" });
    // Prima pagină fără loc rămâne „Fără zonă”.
    const singura: PaginaCuLoc = { id: "c", randuri: agrega(veche.termeni) };
    continuaLocurile([singura]);
    expect(singura.randuri[0]!.zona).toBe(FARA_ZONA);
  });
});

describe("pe ecran", () => {
  it("pagina spune de unde continuă, iar numărul se alege dintr-o listă", () => {
    const { p2, toate } = carnet();
    const leg = continuaLocurile(toate);
    const html = cardPagina(p2, 4, { destinatie: "rezidential", legatura: leg.find((x) => x.id === p2.id)!, totalPagini: 5 });
    expect(html).toContain("Pagina 2");
    expect(html).toContain("Etaj 1 (continuat de pe pagina 1)");
    expect(html).toContain('data-sc="numar"');
    expect(html).not.toContain('type="number"');
  });

  it("rezumatul: locurile cu paginile, cantitățile, valoarea și totalul", () => {
    const { toate } = carnet();
    continuaLocurile(toate);
    const html = cardRezumat(rezumatLocuri(toate), {
      scop: "situatie",
      valoare: (r) => (r.zona === "Parter" ? { fel: "plan", bani: 10 * r.cantitate } : r.element === "teu" ? { fel: "nu_e" } : { fel: "plan", bani: r.cantitate }),
    });
    expect(html).toContain("Etaj 1");
    expect(html).toContain("paginile 1–2");
    expect(html).toContain("paginile 3–5");
    expect(html).toContain("nu e în ofertă");
    // Parter: (20 + 15 + 4 + 12,5 + 3 + 6) × 10 = 605; Etaj 1: tot fără teu.
    expect(html).toContain("605,00 €");
    const fara = cardRezumat(rezumatLocuri([pagina(1, [antet("<img src=x onerror=alert(1)>")], [t("<img src=x onerror=alert(1)>", "ø60", 1)])]), { scop: "comanda" });
    expect(fara).not.toContain("<img");
    expect(fara).toContain("nu se socotește valoarea");
  });

  it("prețul din liste pentru rezumatul pozelor de ofertă", async () => {
    const r = agrega([t("Parter", "ø60", 10, {}, { izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu" })]);
    const [ex] = await executatDinMasuratori(r as RandSantier[], "rezidential");
    expect(ex!.pretLista).toBeGreaterThan(0);
  });
});
