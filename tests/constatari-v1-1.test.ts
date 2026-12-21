/**
 * Constatările lui Adrian din `docs/constatari.md` rămase deschise după v1.0,
 * reparate pe 21 decembrie 2026 (v1.1). Cele de comenzi și de lucrare au
 * testele lângă ale lor (`comenzi.test.ts`, `comenzi-rest.test.ts`, `lucrare.test.ts`).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { parseFoi } from "../src/import/parse-workbook.js";
import { proceseazaRegistru, reevalueaza, type LinieProcesata } from "../src/import/nucleu.js";
import { mapariStatice } from "../src/import/mapari-statice.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { potrivit } from "../web/validare.js";
import { patchDinCamp } from "../web/import/verificare-vizual.js";
import { explicaRand } from "../web/import/explica.js";
import { articolDin } from "../src/stoc/registru.js";
import { pretPropus } from "../src/stoc/preturi-furnizori.js";
import { eticheteSituatie } from "../web/ecrane/santier-panou.js";
import { campuriRand } from "../src/import/editare.js";

const EX1 = join(__dirname, "../exemple-AI/exemplu-1-abur-industrial/1-cerere-de-oferta-fabrica-demo-abur.xlsx");
const stare = (l: LinieProcesata): string =>
  potrivit(l, "gata") ? "gata" : potrivit(l, "de_validat") ? "verif" : potrivit(l, "netarifate") ? "fara" : "alt";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "izorep-c-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

async function importa(randuri: (string | number | null)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lista");
  ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
  for (const r of randuri) ws.addRow(r);
  const cale = join(dir, "cerere.xlsx");
  await wb.xlsx.writeFile(cale);
  const opt = { stoc: stocInMemorie(), destinatie: "industrial" as const };
  return { rez: await proceseazaRegistru(await parseFoi(cale), opt), opt };
}

describe("C-24: caseta de armături fără „cu flanșe” se socotește ca flanșa", () => {
  it("exemplul 1, r21: omul alege vata 50 și tabla → 78,52 € pe industrial, ca în cheia lui Adrian (era 39,26, pe metru)", async () => {
    const opt = { stoc: stocInMemorie(), mapari: mapariStatice(), destinatie: "industrial" as const };
    const rez = await proceseazaRegistru(await parseFoi(EX1), opt);
    const l = rez.linii.find((x) => x.bruta.foaie === "Izolatii" && x.bruta.rand === 21)!;
    expect(l.extras.forma).toBe("flansa");
    let e = { ...l.extras, ...patchDinCamp(l.extras, "sistem", "vata_minerala") };
    e = { ...e, ...patchDinCamp(e, "grosime", "50") };
    e = { ...e, ...patchDinCamp(e, "protectie", "tabla|") };
    rez.rezolvate.set(l.extras.index, { extras: e, sursa: "om" });
    reevalueaza(rez, opt);
    const ales = rez.linii.find((x) => x.bruta.foaie === "Izolatii" && x.bruta.rand === 21)!;
    expect([stare(ales), ales.pret?.pret_unitar]).toEqual(["gata", 78.52]);
  });

  it("citită din text, cu materialul scris: prețul flanșei, „De verificat”, cu propoziția ei", async () => {
    const { rez } = await importa([
      [1, "Casetă izolație armături DN80, vată minerală 50 mm și tablă de aluminiu", "buc", 4],
      [2, "Caseta izolatie armaturi cu flanse DN80, vata minerala 50 mm si tabla de aluminiu", "buc", 4],
    ]);
    const [caseta, cuFlanse] = [2, 3].map((r) => rez.linii.find((x) => x.bruta.rand === r)!);
    expect(caseta!.extras.forma).toBe("flansa");
    expect(stare(caseta!)).toBe("verif");
    expect(caseta!.pret?.motiveDeVerificat).toContain("caseta_armaturi");
    // Același preț ca rândul care spune „cu flanșe”; acela rămâne „Gata”.
    expect(caseta!.pret?.pret_unitar).toBe(cuFlanse!.pret?.pret_unitar);
    expect(stare(cuFlanse!)).toBe("gata");
    expect(explicaRand(caseta!)?.text).toContain("Casetă de armături fără „cu flanșe”");
  });
});

describe("C-11: protecția la foc fără grosime are acum grosime (Conlit 60 mm)", () => {
  it("„Protecție la foc EI60 a tubulaturii … Conlit” fără mm: 60 mm pe rând, deci și pe necesar", async () => {
    const { rez } = await importa([[1, "Protectie la foc EI60 pentru tubulatura de ventilatie, placi Conlit", "mp", 20]]);
    const l = rez.linii.find((x) => x.bruta.rand === 2)!;
    expect(l.pret && "straturi" in l.pret ? l.pret.straturi[0]!.grosime_mm : null).toBe(60);
  });
});

describe("C-12 / C-34 / C-13: prețurile de cumpărare din evidență", () => {
  it("folia de PVC are preț și furnizor (Banda Tech, pe m²)", () => {
    const p = pretPropus(articolDin({ sistem: "pvc", grosime_mm: null, rand: null }), "Banda Tech");
    expect(p).toMatchObject({ furnizor: "Banda Tech", moneda: "RON" });
  });

  it("tabla de inox, cumpărată pe foaie (BUC), are preț pe kg: foaia împărțită la 2 m² × 3,172 kg/m²", () => {
    const p = pretPropus(articolDin({ sistem: "tabla_inox", grosime_mm: 0.4, rand: null }), "Direct Line Inox");
    expect(p?.moneda).toBe("RON");
    // Inoxul costă zeci de lei pe kg, nu sute (prețul foii întregi).
    expect(p!.valoare).toBeGreaterThan(10);
    expect(p!.valoare).toBeLessThan(60);
  });

  it("placa de elastomer 19 mm la Ravago: nu 330 lei/m² (o factură greșită, lângă zeci de ~30-40)", () => {
    const p = pretPropus(articolDin({ sistem: "elastomer", grosime_mm: 19, rand: null }), "Ravago Rom");
    expect(p === null || p.valoare < 100).toBe(true);
  });
});

describe("C-32: valoarea situației spune ce e în ea", () => {
  it("adaosul de foc și discountul, când sunt", () => {
    expect(eticheteSituatie({ discountProcent: 0, adaosFocProcent: 0 })).toBe("Valoarea situației");
    expect(eticheteSituatie({ discountProcent: 3, adaosFocProcent: 0 })).toBe("Valoarea situației, cu discountul de 3 % scăzut");
    expect(eticheteSituatie({ discountProcent: 2.5, adaosFocProcent: 20 }))
      .toBe("Valoarea situației, cu adaosul de 20 % la foc, cu discountul de 2,5 % scăzut");
  });
});

describe("C-19: rândul fără UM își alege unitatea pe loc", () => {
  it("celula goală din coloana „UM” e caseta rândului; scrisă „ml”, rândul se recitește", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Lista");
    ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
    ws.addRow([1, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di76, g50", null, 16]);
    ws.addRow([2, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di76, g50", "ml", 16]);
    const cale = join(dir, "fara-um.xlsx");
    await wb.xlsx.writeFile(cale);
    const [foaie] = await parseFoi(cale);
    const [fara, cu] = [2, 3].map((r) => foaie!.randuri.find((x) => x.rand === r)!);
    expect(campuriRand(fara!, foaie!.antet).um).toEqual({ cel: 2, eticheta: "UM", v: "" });
    expect(campuriRand(cu!, foaie!.antet).um).toMatchObject({ cel: 2, v: "ml" });
    // Fără coloană de UM în antet, nimic de ales: editorul nu ghicește unde să scrie.
    const fa = { ...foaie!.antet!, celule: foaie!.antet!.celule.map((c, i) => (i === 2 ? { ...c, v: "Obs." } : c)) };
    expect(campuriRand(fara!, fa).um).toBeUndefined();
  });
});

