/**
 * Placile de foc separate de vata minerala (22 decembrie 2026, Adrian: „cand e
 * pe factura Conlit imi pune ca material vata minerala”). Conlit pe clasa
 * (EI60 si EI120 sunt materiale diferite), Pirorock (Techrock) pe grosime.
 * Denumirile sunt cele din `data/referinte/denumiri-produse.json` si din
 * evidenta de achizitii.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { parseFoi } from "../src/import/parse-workbook.js";
import { proceseazaRegistru } from "../src/import/nucleu.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { articolDinDenumire, denumireComanda, kgPeMp } from "../src/stoc/produse.js";
import { produsDinDenumire, produseDeAles } from "../src/stoc/accesorii.js";
import { randuriDinCitire, type FacturaDirecta } from "../src/stoc/factura-directa.js";
import { receptieDinCitire, type LinieCitita } from "../src/stoc/aviz.js";
import { ambalajImplicit } from "../src/stoc/ambalaje.js";
import { furnizorPropus, type Comanda } from "../src/stoc/comenzi.js";
import { necesarDinLinii, sistemPlacaFoc, PIERDERI_IMPLICITE } from "../src/stoc/necesar.js";
import { articolDin } from "../src/stoc/registru.js";
import { clasaConlit, estePlacaFoc, numePlacaFoc, sistemConlit, SISTEME_PLACI_FOC } from "../src/stoc/placi-foc.js";
import { numeArticol } from "../web/stoc-vizual.js";
import { FacturaDirectaZ } from "../src/server/factura.js";

describe("denumirile de pe factură", () => {
  it.each([
    // Clasa scrisă: numărul din fața lui ALS, lipit de ALU, sau EI.
    ["Rockwool CONLIT PLUS 120 ALS 60mm 1200x1000mm", "conlit_ei120", 60],
    ["Rockwool CONLIT PLUS 60 ALS 60mm 1200x1000mm 24mp/palet", "conlit_ei60", 60],
    ["CONLIT PLUS ALU120 60/1200/1000", "conlit_ei120", 60],
    ["CONLIT PLUS ALU 120*1200*1000", "conlit_ei120", 60],
    ["Placa Conlit EI 120 60 mm", "conlit_ei120", 60],
    // „ALU 60” e EI60 (Adrian, 22 decembrie 2026), ca „ALU 120” e EI120.
    ["CONLIT PLUS ALU 60*1200*1000", "conlit_ei60", 60],
    ["CONLIT PLUS ALU 60/1200/1000", "conlit_ei60", 60],
    // Clasa nescrisă: Conlit fără clasă, nu vată minerală.
    ["ROCKWOOL placi Conlit 2000*1000*50", "conlit", 50],
    ["ROCKWOOL placi Conlit 2000*1000*60", "conlit", 60],
    // Pirorock (Techrock), pe grosime.
    ["TECHROCK 80 ALS 040/01000/0600", "pirorock", 40],
    ["TECHROCK 80 ALS 040/01000/0600 10PAC/PAL", "pirorock", 40],
    ["TECHROCK 80 ALS 040/01000/0600 7,2 mp/pach", "pirorock", 40],
    ["TECHROCK 80 ALS 060/01000/0600", "pirorock", 60],
    ["TECHROCK 80 ALS 060/01000/0600 4,8 mp/pach", "pirorock", 60],
    ["TECHROCK 80ALS 040/01000/0600 12 ST/PAC", "pirorock", 40],
    ["TECHROCK 80ALS 060/01000/0600 10PAC/ PAL", "pirorock", 60],
    ["TECHROCK 80ALS 40/1000/600 10PAC/PAL", "pirorock", 40],
    ["ROCKWOOL Techrock 80 ALS / 1.000 x 600 x 60 mm", "pirorock", 60],
    ["Vata bazaltica caserata ROCKWOOL TECHROCK 80ALS, gros 4 cm, 7.2 mp/pac", "pirorock", 40],
    ["VATA TECHROCK 80 AL.GR. 40 MM 7,2 MP/AMB", "pirorock", 40],
    ["Pirorock EI 60mm", "pirorock", 60],
    ["PYROROCK 40 MM", "pirorock", 40],
  ])("%s", (den, sistem, g) => {
    expect(articolDinDenumire(den)).toMatchObject({ sistem, forma: "placa", grosime_mm: g, rand: null });
  });

  it("Rockwool rămâne marca pe Conlit și Techrock", () => {
    expect(articolDinDenumire("CONLIT PLUS ALU120 60/1200/1000")?.marca).toBe("Rockwool");
    expect(articolDinDenumire("TECHROCK 80 ALS 040/01000/0600")?.marca).toBe("Rockwool");
  });

  it("adezivul Conlit e accesoriu, Prorox SL rămâne vată minerală placă", () => {
    expect(articolDinDenumire("ADEZIV CONLIT 20 KG/GAL.")).toBeNull();
    expect(articolDinDenumire("CONLIT GLUE / BUCKET 20 KG")).toBeNull();
    expect(articolDinDenumire("Rockwool Prorox SL 960 100mm")).toMatchObject({ sistem: "vata_minerala", forma: "placa", grosime_mm: 100 });
  });

  it("în lista de produse, plăcile de foc sunt izolație (nu se aleg ca accesorii), adezivul nu", () => {
    const deAles = new Set(produseDeAles().map((p) => p.denumire));
    for (const d of ["CONLIT PLUS ALU 120*1200*1000", "ROCKWOOL placi Conlit 2000*1000*50", "TECHROCK 80 ALS 040/01000/0600"]) {
      expect(deAles.has(d)).toBe(false);
      expect(produsDinDenumire(d)?.produs.izolatie).toBe(true);
    }
    expect(deAles.has("CONLIT GLUE / BUCKET 20 KG")).toBe(true);
  });
});

describe("sistemele", () => {
  it("un singur loc: Conlit pe clasă, fără clasă, Pirorock", () => {
    expect(SISTEME_PLACI_FOC).toEqual(["conlit_ei60", "conlit_ei120", "conlit_ei180", "conlit", "pirorock"]);
    expect([sistemConlit("120"), sistemConlit(null), sistemConlit("75")]).toEqual(["conlit_ei120", "conlit", "conlit"]);
    expect([clasaConlit("conlit_ei60"), clasaConlit("conlit"), clasaConlit("pirorock")]).toEqual(["60", null, null]);
    expect([estePlacaFoc("conlit_ei90"), estePlacaFoc("pirorock"), estePlacaFoc("vata_minerala")]).toEqual([true, true, false]);
  });

  it("numele, pe ecran și pe comandă", () => {
    expect(numePlacaFoc("conlit_ei60", 60)).toBe("Conlit EI60 60 mm");
    expect(numePlacaFoc("conlit", 60)).toBe("Conlit 60 mm (clasa nescrisă)");
    expect(numePlacaFoc("pirorock", 40)).toBe("Pirorock (Techrock) 40 mm");
    const a = articolDin({ sistem: "conlit_ei120", grosime_mm: 60, rand: null }, "Rockwool");
    expect(denumireComanda(a)).toBe("Conlit EI120 60 mm (Rockwool)");
    expect(numeArticol(a)).toBe("Conlit EI120 60 mm · placă, m² · Rockwool");
    expect(numeArticol(articolDin({ sistem: "pirorock", grosime_mm: 40, rand: null }))).toBe("Pirorock (Techrock) 40 mm · placă, m²");
  });

  it("placă pe m², fără kg, fără ambalaj implicit, 10 % pierdere, de la Banda Tech", () => {
    const a = articolDin({ sistem: "pirorock", grosime_mm: 40, rand: null });
    expect([a.forma, a.um, a.cheie]).toEqual(["placa", "m2", "pirorock|placa|40|-"]);
    expect(kgPeMp(a)).toBeNull();
    expect(ambalajImplicit({ sistem: "conlit_ei60", grosime_mm: 60, categorie: "placa" })).toBeNull();
    expect(PIERDERI_IMPLICITE.placa).toBe(0.1);
    expect(furnizorPropus(a)).toBe("Banda Tech");
  });
});

const contor = (p: string): (() => string) => { let i = 0; return () => `${p}${++i}`; };
const linie = (denumire: string, cantitate = 48): LinieCitita => ({ cod: null, denumire, cantitate, um: "MP", pret_unitar: 210 });

describe("factura și avizul aleg singure placa", () => {
  it("factura fără comandă: Conlit EI120 și Pirorock, nu vată minerală", () => {
    const r = randuriDinCitire({ linii: [linie("CONLIT PLUS ALU120 60/1200/1000"), linie("TECHROCK 80ALS 40/1000/600 10PAC/PAL")] },
      [], [], contor("r"));
    expect(r.map((x) => [x.articol?.cheie, x.cantitate, x.semn])).toEqual([
      ["conlit_ei120|placa|60|-", 48, undefined], ["pirorock|placa|40|-", 48, undefined],
    ]);
    // Pe server, sistemul nou trece de schemă.
    const f: FacturaDirecta = {
      id: "fd", creat: "2026-12-22T09:00:00.000Z", spre: "central", firma: "RADOIA ISOLIRUNG SRL", furnizor: "Banda Tech",
      document: { tip: "factura", numar: "202616278", data: "2026-01-21" }, curs: 5.15,
      linii: r.map((x) => ({ id: x.id, articol: x.articol!, cantitate: 48, pret: { valoare: 210, moneda: "RON" as const } })),
    };
    expect(FacturaDirectaZ.safeParse(JSON.parse(JSON.stringify({ ...f, ids: ["1", "2"] }))).success).toBe(true);
  });

  it("avizul pe o comandă de Conlit EI60 cade pe linia ei", () => {
    const art = articolDin({ sistem: "conlit_ei60", grosime_mm: 60, rand: null });
    const c: Comanda = {
      id: "co", creat: "2026-12-22T09:00:00.000Z", furnizor: "Banda Tech", firma: "RADOIA ISOLIRUNG SRL", spre: "central",
      trimisa: "2026-12-22T09:00:00.000Z", linii: [{ id: "L1", articol: art, cantitate: 72 }],
    };
    const citire = {
      tip: "aviz" as const, serie: null, numar: "5", data: "2026-12-22", furnizor: null, moneda: "RON" as const, curs: null, transport: null,
      linii: [linie("Rockwool CONLIT PLUS 60 ALS 60mm 1200x1000mm 24mp/palet", 72)],
    };
    const r = receptieDinCitire(c, citire);
    expect(r.linii["L1"]?.cantitate).toBe(72);
    expect(r.nepotrivite).toEqual([]);
  });
});

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "izorep-foc-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

async function linii(randuri: (string | number | null)[][], preturiManuale?: Map<number, number>) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lista");
  ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
  for (const r of randuri) ws.addRow(r);
  const cale = join(dir, "test.xlsx");
  await wb.xlsx.writeFile(cale);
  // EI120 cu preț, ca rândul să intre în ofertă (lista de pornire îl are gol).
  const conlit = { valabil: "2026-12-22", pe_mp: { 60: 48, 120: 70, 180: null } };
  // Lista Pirorock pornește goală: aici cu prețuri, ca rândurile Techrock să intre în ofertă.
  const pirorock = { valabil: "2026-12-22", pe_mp: { 40: 20, 60: 26 } };
  return (await proceseazaRegistru(await parseFoi(cale), { stoc: stocInMemorie(), conlit, pirorock: preturiManuale ? { valabil: "2026-12-22", pe_mp: { 40: null, 60: null } } : pirorock, ...(preturiManuale ? { preturiManuale } : {}) })).linii;
}

describe("necesarul din ofertă", () => {
  it("protecția la foc a tubulaturii: Conlit pe clasa rândului, Pirorock pe grosime", async () => {
    const l = await linii([
      [1, "Protectie la foc EI60 pentru tubulatura de desfumare, placi Conlit", "mp", 20],
      [2, "Protectie la foc EI120 pentru tubulatura de desfumare, placi Conlit", "mp", 10],
      [3, "Protectie la foc EI60 pentru tubulatura de desfumare, placi Techrock 40 mm", "mp", 5],
      [4, "Protectie la foc pentru tubulatura de desfumare, placi Pirorock 60 mm", "mp", 7],
    ]);
    // Rândurile Pirorock vin din lista lor, cu motivul `protectie_foc_pirorock`.
    expect(l.filter((x) => x.pret && "motiveDeVerificat" in x.pret && x.pret.motiveDeVerificat?.includes("protectie_foc_pirorock")))
      .toHaveLength(2);
    const n = necesarDinLinii(l, { pierderi: { placa: 0 } });
    const foc = n.materiale.map((m) => [m.sistem, m.grosime_mm, m.categorie, m.rand, m.m2]);
    expect(foc).toEqual([
      ["conlit_ei60", 60, "placa", null, 20], ["conlit_ei120", 60, "placa", null, 10],
      ["pirorock", 40, "placa", null, 5], ["pirorock", 60, "placa", null, 7],
    ]);
    expect(n.materiale.find((m) => m.sistem === "conlit_ei60")!.pierdere).toBe(0);
    expect(necesarDinLinii(l).materiale[0]!.pierdere).toBe(0.1);
  });

  it("și pe rândul cu preț de mână și pe cel care doar numește placa (22 decembrie 2026)", async () => {
    const l = await linii([
      [1, "Izolatie conducta DN100 cu vata minerala Conlit 60 mm", "ml", 15],
      [2, "Protectie la foc pentru tubulatura de desfumare, placi Pirorock 40 mm", "mp", 5],
    ], new Map([0, 1, 2, 3, 4].map((i) => [i, 30])));
    // Fără preț în lista Pirorock, cu preț de mână: placa rămâne, pe suprafața ei.
    const n = necesarDinLinii(l, { pierderi: { placa: 0 } });
    expect(n.materiale.map((m) => [m.sistem, m.grosime_mm, m.categorie])).toEqual([
      ["conlit", 60, "placa"], ["pirorock", 40, "placa"],
    ]);
    expect(n.materiale.find((m) => m.sistem === "pirorock")!.m2).toBe(5);
  });

  it("textul rândului alege placa", () => {
    expect(sistemPlacaFoc("Protectie la foc EI120 … Conlit")).toBe("conlit_ei120");
    expect(sistemPlacaFoc("Desfumare E600 2h")).toBe("conlit_ei120");
    expect(sistemPlacaFoc("Protectie la foc EI60, placi Techrock")).toBe("pirorock");
    expect(sistemPlacaFoc("Protectie la foc cu Pirorock 60 mm")).toBe("pirorock");
    expect(sistemPlacaFoc("Protectie la foc a tubulaturii")).toBe("conlit");
    // Conlit și Techrock pe același rând: lista Conlit (`estePirorock`), deci placa Conlit.
    expect(sistemPlacaFoc("Protectie la foc EI60, Conlit sau Techrock")).toBe("conlit_ei60");
  });
});
