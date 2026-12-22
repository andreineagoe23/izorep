/**
 * Accesoriile de pe factură (22 decembrie 2026): lista de produse a firmei
 * (`Denumiri_produse_RADOIA_ISORAD_2025.xlsx` → `data/referinte/denumiri-produse.json`).
 * Ce nu citește `articolDinDenumire` se caută acolo: aceeași denumire normalizată
 * se alege singură, una aproape la fel se propune de verificat, serviciile rămân afară.
 */
import { describe, expect, it } from "vitest";
import LISTA from "../data/referinte/denumiri-produse.json" with { type: "json" };
import { cheieDenumire, produseCatalog, produseDeAles, produsDinDenumire, umAccesoriu } from "../src/stoc/accesorii.js";
import { articolDinDenumire, denumireComanda } from "../src/stoc/produse.js";
import { receptieDinCitire, type LinieCitita } from "../src/stoc/aviz.js";
import { randuriDinCitire, receptieDinFactura, valideazaFactura, type FacturaDirecta } from "../src/stoc/factura-directa.js";
import { cantitateComanda, intrariDinReceptie, stareComanda, type Comanda } from "../src/stoc/comenzi.js";
import { articolAccesoriu, articolDin, cheieBaza, denumireAccesoriu, solduri } from "../src/stoc/registru.js";
import { cantitate, numeArticol } from "../web/stoc-vizual.js";
import { accesoriuCautat, umRand } from "../web/factura-vizual.js";
import { FacturaDirectaZ } from "../src/server/factura.js";

const linie = (denumire: string, um: string | null = "BUC", cantitate = 10, cod: string | null = null): LinieCitita =>
  ({ cod, denumire, cantitate, um, pret_unitar: 12.5 });
const contor = (p: string): (() => string) => { let i = 0; return () => `${p}${++i}`; };
const rand = (denumire: string, um: string | null = "BUC") => randuriDinCitire({ linii: [linie(denumire, um)] }, [], [], contor("r"))[0]!;
const CAND = "2026-12-22T09:00:00.000Z";

describe("lista de produse", () => {
  it("toate cele 1.162 de denumiri din Excel, cu variantele unite", () => {
    expect(LISTA.produse).toHaveLength(1162);
    expect(Object.keys(LISTA.variante)).toHaveLength(111);
  });

  it("fiecare denumire se găsește exact pe ea însăși, iar varianta pe denumirea păstrată", () => {
    const exacte = produseCatalog().filter((p) => produsDinDenumire(p.denumire)?.potrivire === "exacta");
    expect(exacte).toHaveLength(1162);
    for (const [dublura, pastrata] of Object.entries(LISTA.variante)) {
      const g = produsDinDenumire(dublura);
      expect(g?.potrivire, dublura).toBe("exacta");
      expect(g!.produs.cheie).toBe(cheieDenumire(pastrata));
    }
  });

  it("normalizarea: spații, diacritice, X între numere, virgula zecimală, gradele", () => {
    const la = (a: string, b: string) => expect(cheieDenumire(a), `${a} / ${b}`).toBe(cheieDenumire(b));
    la("ARMAFLEX ACE PLUS TUBES 06X22", "ARMAFLEX ACE Plus Tubes 06 X 22");
    la("armaflex ace plus tubes 6 x 22", "ARMAFLEX ACE Plus Tubes 06 X 22");
    la("COTURI PVC 90⁰ S 30X60", "COTURI PVC 90° S 30 X 60");
    la("COTURI PVC 90 S 30*60", "COTURI PVC 90° S 30 X 60");
    la("ADEZIV ARMAFLEX 520 2,5 L", "Adeziv Armaflex 520  2.5 l");
    la("Bandă adezivă EKAFIX PVC gri, 30 mm x 33 m", "Banda adeziva EKAFIX PVC GRI 30 mm x 33 m");
    la("BANDA ADEZIVA ALU 50MMX50M", "Banda adeziva alu 50 mm x 50 m");
    la("Banda aluminiu 30µ H100mm x 50", "BANDA ALUMINIU 30U H 100 MM X 50");
    // Virgula după grad nu e zecimală: „90⁰, 18/15” nu devine 90,18.
    expect(cheieDenumire("Cot protectie gri PVC 90⁰, 18/15")).toBe("COT PROTECTIE GRI PVC 90 18 15");
    expect(cheieDenumire("Cot protectie gri PVC 90⁰, 18/15")).not.toBe(cheieDenumire("Cot protectie gri PVC 90⁰, 28/20"));
  });

  it("serviciile nu sunt de stoc, iar izolația citită pe dimensiuni nu e de ales ca accesoriu", () => {
    const servicii = produseCatalog().filter((p) => p.fel === "serviciu").map((p) => p.denumire);
    expect(servicii).toEqual(expect.arrayContaining(["TRANSPORT", "AMBALAJ", "ALTE SERVICII CONEXE", "Taxa transport", "DISCOUNT", "PALET"]));
    expect(servicii).toHaveLength(12);
    const deAles = produseDeAles().map((p) => p.denumire);
    expect(deAles).toContain("ADEZIV ARMAFLEX 520 2,5 L");
    expect(deAles).not.toContain("COCHILTECH AL. 54 X 50");
    expect(deAles).not.toContain("TRANSPORT");
  });
});

describe("pe rândul facturii", () => {
  it("accesoriul cu aceeași denumire se alege singur, în unitatea de pe factură", () => {
    const r = rand("Adeziv Armaflex 520 2.5 l", "BUC.");
    expect([r.articol?.sistem, r.articol?.denumire, r.articol?.um, r.cantitate, r.semn]).toEqual(
      ["accesoriu", "ADEZIV ARMAFLEX 520 2,5 L", "buc", 10, undefined]);
    expect(rand("COTURI PVC 90 S 30x60", "buc").articol?.denumire).toBe("COTURI PVC 90⁰ S 30X60");
    expect(rand("Bandă adezivă EKAFIX PVC gri 30mm x 33m", "ROLA").articol?.um).toBe("rola");
    expect(rand("SURUB AUTOFORANT CAP HEX 4,8X16 ZA SW8 (100 BUC)", "CUT").articol?.um).toBe("cutie");
  });

  it("cu codul în loc de denumire, la fel", () => {
    const [r] = randuriDinCitire({ linii: [linie("ART 1043", "KG", 2, "PROMASTOP CC LIQUID 12.5 KG")] }, [], [], contor("c"));
    expect([r!.articol?.denumire, r!.articol?.um]).toEqual(["PROMASTOP CC LIQUID 12.5 KG", "kg"]);
  });

  it("o denumire aproape la fel: propusă, de verificat; fără candidată sigură, de ales", () => {
    const r = rand("BANDA ALU COROPLAST 930 SE AUTOADEZIVA 50X50");
    expect([r.articol?.denumire, r.semn]).toEqual(["Banda alu Coroplast 930SE 50x50", "dupa_denumire"]);
    // Alte numere: alt produs, nu se ghicește.
    expect(rand("BANDA ALU COROPLAST 930 SE 60X50").semn).toBe("de_ales");
    // Prea puțin scris ca să fie sigur.
    expect(rand("BANDA 50X50").semn).toBe("de_ales");
    expect(rand("Ceva ce firma n-a cumpărat niciodată").semn).toBe("de_ales");
  });

  it("aceeași bandă scrisă altfel pe factură se alege singură (Render, 22 decembrie 2026)", () => {
    // Unitățile lângă numere și „aluminiu” nu schimbă produsul: aleasă, fără nimic de verificat.
    for (const d of ["BANDA ALU.COROPLAST 930SE 75x50", "BANDA ALU.COROPLAST 930SE 75mmx50m",
      "BANDA ALU. COROPLAST 930 SE 75 x 50 mm", "Banda aluminiu Coroplast 930 SE 75x50", "BANDA ALU COROPLAST 930SE 75X50 ROLA"]) {
      const r = rand(d, "BUC");
      expect([r.articol?.denumire, r.semn], d).toEqual(["Banda alu Coroplast 930SE 75x50", undefined]);
    }
    // Cu codul articolului sau cu ambalajul în denumire: aleasă, de verificat.
    for (const d of ["1002345 BANDA ALU.COROPLAST 930SE 75x50", "BANDA ALU.COROPLAST 930SE 75X50 (50m/rola)"]) {
      const r = rand(d, "BUC");
      expect([r.articol?.denumire, r.semn], d).toEqual(["Banda alu Coroplast 930SE 75x50", "dupa_denumire"]);
    }
  });

  it("serviciile din listă rămân în afara stocului", () => {
    for (const d of ["TRANSPORT", "Taxa transport", "AMBALAJ", "Alte servicii conexe"]) {
      const r = rand(d, "BUC");
      expect([r.afara, r.articol], d).toEqual([true, null]);
    }
  });

  it("unitatea: fără ea, bucăți de verificat; necunoscută, cantitatea o scrie omul", () => {
    expect([rand("ADEZIV ARMAFLEX 520 2,5 L", null).articol?.um, rand("ADEZIV ARMAFLEX 520 2,5 L", null).semn]).toEqual(["buc", "fara_um"]);
    const r = rand("ADEZIV ARMAFLEX 520 2,5 L", "FLACON");
    expect([r.articol?.um, r.cantitate, r.semn]).toEqual(["buc", null, "alt_um"]);
    expect(["BUC", "buc.", "Bucăți", "KG", "L", "litri", "Rola", "SET", "ML", "m²", "MP", "PUNGA", "", null].map(umAccesoriu)).toEqual(
      ["buc", "buc", "buc", "kg", "l", "l", "rola", "set", "ml", "m2", "m2", "pachet", null, null]);
  });

  it("izolația dă tot rezultatul de dinainte, pe toate denumirile din listă pe care le citește", () => {
    const izolatie = produseCatalog().filter((p) => p.izolatie);
    expect(izolatie.length).toBeGreaterThan(400);
    for (const p of izolatie) {
      const r = rand(p.denumire, "ML");
      expect(r.articol, p.denumire).toEqual(articolDin(articolDinDenumire(p.denumire)!));
      expect(r.articol!.cheie.startsWith("accesoriu")).toBe(false);
    }
    // Cheile izolației nu s-au schimbat: datele salvate rămân valide.
    expect(rand("COCHILTECH AL. 60 X 40", "ML").articol!.cheie).toBe("vata_minerala|tub|40|60");
    expect(rand("ARMAFLEX ACE PLUS TUBES 13X60", "ML").articol!.cheie).toBe("elastomer|tub|13|60");
  });

  it("variantele unite ale izolației dau același articol ca denumirea păstrată", () => {
    let n = 0;
    for (const [dublura, pastrata] of Object.entries(LISTA.variante)) {
      const izo = articolDinDenumire(pastrata);
      if (!izo) continue;
      n++;
      expect(rand(dublura, "ML").articol, dublura).toEqual(articolDin(izo));
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe("accesoriul în stoc", () => {
  const adeziv = articolAccesoriu("ADEZIV ARMAFLEX 520 2,5 L", "buc");

  it("cheia poartă denumirea și unitatea; numele e al produsului peste tot", () => {
    expect(adeziv.cheie).toBe("accesoriu|buc|ADEZIV ARMAFLEX 520 2,5 L");
    expect(cheieBaza(adeziv)).toBe(adeziv.cheie);
    // Citit din bază: doar cheia, fără câmpul denumirii.
    const { denumire: _d, ...dinBaza } = adeziv;
    expect([denumireAccesoriu(dinBaza), numeArticol(dinBaza), denumireComanda(dinBaza)]).toEqual(Array(3).fill("ADEZIV ARMAFLEX 520 2,5 L"));
    expect(articolDin(dinBaza)).toEqual(adeziv);
    expect(articolDin(adeziv, "Armaflex")).toEqual(adeziv);
    expect([cantitate(4, "buc"), cantitate(2, "rola"), cantitate(3, "m2"), umRand(adeziv, "BUC")]).toEqual(["4 buc", "2 rolă", "3 m²", "buc"]);
    expect(cantitateComanda({ articol: adeziv, cantitate: 4 })).toBe("4 buc");
  });

  it("factura cu un accesoriu: intră în stoc pe el, iar comanda iese primită", () => {
    const f: FacturaDirecta = {
      id: "fd-a", creat: CAND, spre: "central", firma: "RADOIA ISOLIRUNG SRL", furnizor: "Isoline",
      document: { tip: "factura", serie: "IS", numar: "77", data: "2026-12-22" }, curs: 5,
      linii: [{ id: "a1", articol: adeziv, cantitate: 4, pret: { valoare: 150, moneda: "RON" } }],
    };
    expect(valideazaFactura(f, [])).toBeNull();
    const r = receptieDinFactura(f);
    const m = intrariDinReceptie(r, contor("m"), CAND);
    expect([m[0]!.articol, m[0]!.cantitate, m[0]!.pret?.valoare]).toEqual([adeziv, 4, 30]);
    expect(solduri(m).map((s) => [s.depozit, s.articol.cheie, s.cantitate])).toEqual([["central", adeziv.cheie, 4]]);
    expect(stareComanda(r.comanda, m)).toBe("primita");
    // Pe server: accesoriul trece prin schemă, cu denumirea și unitatea lui.
    const corp = JSON.parse(JSON.stringify({ ...f, ids: ["1"] }));
    expect(FacturaDirectaZ.safeParse(corp).success).toBe(true);
    const { denumire: _d, ...fara } = adeziv;
    expect(FacturaDirectaZ.safeParse({ ...corp, linii: [{ ...corp.linii[0], articol: fara }] }).success).toBe(false);
  });

  it("avizul pe o comandă cu accesorii cade pe linia lor; alt UM nu se completează", () => {
    const c: Comanda = {
      id: "co", creat: CAND, furnizor: "Isoline", firma: "RADOIA ISOLIRUNG SRL", spre: "central", trimisa: CAND,
      linii: [
        { id: "L1", articol: adeziv, cantitate: 4 },
        { id: "L2", articol: articolDin({ sistem: "vata_minerala", categorie: "tub", grosime_mm: 40, rand: 60 }), cantitate: 100 },
      ],
    };
    const citire = {
      tip: "aviz" as const, serie: null, numar: "5", data: "2026-12-22", furnizor: null, moneda: "RON" as const, curs: null, transport: null,
      linii: [linie("Adeziv Armaflex 520 2.5 l", "BUC", 3), linie("COCHILTECH AL. 60 X 40", "ML", 100), linie("ADEZIV ARMAFLEX 520 2,5 L", "KG", 1)],
    };
    const r = receptieDinCitire(c, citire);
    expect([r.linii["L1"]?.cantitate, r.linii["L2"]?.cantitate]).toEqual([3, 100]);
    expect(r.umGresit.map((x) => x.um)).toEqual(["KG"]);
    expect(r.nepotrivite).toEqual([]);
  });

  it("căutat de om: doar o denumire din listă, în unitatea rândului", () => {
    expect(accesoriuCautat("adeziv armaflex 520 2.5 L", "BUC")).toEqual(adeziv);
    expect(accesoriuCautat("ADEZIV ARMAFLEX 520 2,5 L", null)?.um).toBe("buc");
    expect(accesoriuCautat("ADEZIV ARMAF", "BUC")).toBeNull();
    expect(accesoriuCautat("TRANSPORT", "BUC")).toBeNull();
    expect(accesoriuCautat("COCHILTECH AL. 54 X 50", "ML")?.cheie).toBe("vata_minerala|tub|50|54");
  });
});
