/**
 * Formatul situației de lucrări al firmei (poza 2, 21 decembrie 2026; D16, D18):
 * pe loc, pe tipul izolației, cu câte un tabel pe diametre. Cifrele sunt cele
 * de pe pagina fotografiată, deci testul spune dacă mai scriem ce scriu ei.
 */
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { CLIENTI, cuClienti } from "./conditii.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { formatSituatie } from "../src/lucrari/format-situatie.js";
import { situatieNoua, totalSituatie, type PlanSantier, type PozitiePlan, type Situatie } from "../src/lucrari/situatii.js";
import { planDinOferta } from "../web/oferta.js";
import { documentSituatie } from "../web/document-situatie.js";
import { numeSituatie, registruSituatie } from "../web/situatie.js";
import { pdfSituatie } from "../web/situatie-pdf.js";

const plan = (pozitii: PozitiePlan[], extra: Partial<PlanSantier> = {}): PlanSantier => ({
  id: "p", creat: "2026-12-01T10:00:00.000Z", denumire: "TRANSAVIA", client: "Grup SA", firma: "RADOIA ISOLIRUNG SRL",
  oferta: "RAD284 / 27.05.2026", fisier: "f.xlsx", destinatie: "industrial", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii, situatii: [], ...extra,
});
const poz = (nr: number, x: Partial<PozitiePlan>): PozitiePlan =>
  ({ nr, denumire: `Poziția ${nr}`, um: "buc", cantitate: 100, pretUnitar: 10, foc: false, ...x });

/** Pagina din poză: loc, grosime, ø, rândul tablei, piesele cu preț și cantitate. */
const POZA: [string, number, number, number, [string, number, number][]][] = [
  ...["M03", "M04", "M05"].map((m) => [m, 40, 22, 110, [["ml", 25.68, 4], ["cot", 17.78, 4], ["robinet", 47.41, 10]]] as [string, number, number, number, [string, number, number][]]),
  ["CAMERA POMPE NCS", 50, 114, 220, [["ml", 45.24, 16], ["cot", 76.43, 6], ["robinet", 121.67, 3]]],
  ["CAMERA POMPE NCS", 50, 140, 240, [["robinet", 138.33, 4]]],
  ["CAMERA POMPE NCS", 50, 168, 270, [["ml", 51.44, 16], ["cot", 102.88, 4], ["robinet", 145.49, 3]]],
  ["CAMERA POMPE NCS", 60, 273, 400, [["ml", 72.58, 6], ["cot", 145.16, 4], ["robinet", 205.11, 2]]],
];
function dinPoza(): { p: PlanSantier; s: Situatie } {
  const pozitii: PozitiePlan[] = [];
  const cantitati: Record<number, number> = {};
  const locuri: Record<number, string> = {};
  // Invers, ca ordinea din poză să vină din format, nu din ofertă, în afară de locuri.
  for (const [loc, g, d, t, piese] of POZA) for (const [forma, pretUnitar, cat] of [...piese].reverse()) {
    const nr = pozitii.length + 1;
    pozitii.push(poz(nr, { um: forma === "ml" ? "m" : "buc", pretUnitar, amprenta: `${forma}|vata_minerala:${g}:${d}+tabla:0.8:${t}` }));
    cantitati[nr] = cat;
    locuri[nr] = loc;
  }
  const p = plan(pozitii);
  const s: Situatie = { ...situatieNoua(p, "a", "2026-12-21T12:00:00.000Z"), cantitati, locuri };
  return { p: { ...p, situatii: [s] }, s };
}

describe("formatul situației, ca în poza 2", () => {
  it("locurile, tipurile, diametrele și valorile de pe pagina firmei", () => {
    const { p, s } = dinPoza();
    const f = formatSituatie(p, s);
    expect(f.map((l) => l.titlu)).toEqual(["M03", "M04", "M05", "CAMERA POMPE NCS"]);
    const pompe = f[3]!;
    expect(pompe.grupuri.map((g) => `${g.nr}. ${g.titlu}`)).toEqual([
      "1. Izolatii conducte cu vata minerala gr. 50 mm si protectie cu tabla de aluminiu (material + manopera) :",
      "2. Izolatii conducte cu vata minerala gr. 60 mm si protectie cu tabla de aluminiu (material + manopera) :",
    ]);
    expect(pompe.grupuri[0]!.linii.map((l) => [l.nr, l.text, ...l.randuri.map((r) => [r.um, r.pretUnitar, r.cantitate, r.valoare])])).toEqual([
      [1, "114", ["ml", 45.24, 16, 723.84], ["cot", 76.43, 6, 458.58], ["robinet", 121.67, 3, 365.01]],
      [2, "140", ["robinet", 138.33, 4, 553.32]],
      [3, "168", ["ml", 51.44, 16, 823.04], ["cot", 102.88, 4, 411.52], ["robinet", 145.49, 3, 436.47]],
    ]);
    expect(f[0]!.grupuri[0]!.linii[0]!.randuri.map((r) => r.valoare)).toEqual([102.72, 71.12, 474.1]);
  });

  it("Excelul recepției: capetele, Nr. crt. și diametrul îmbinate, antetul repetat, „Pagina 1 din 3”", async () => {
    const { p, s } = dinPoza();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await registruSituatie(p, s, "receptie"));
    const ws = wb.worksheets[0]!;
    let r = 0;
    ws.eachRow((x, i) => { if (!r && x.getCell(1).value === "CAMERA POMPE NCS") r = i; });
    const rand = (i: number): unknown[] => (ws.getRow(i).values as unknown[]).slice(1);
    expect(rand(r + 2)).toEqual(["Nr. crt.", "Diametru Ø", "Pret unitar Euro /elem", "UM", "Cantitate", "Pret total Euro"]);
    expect(rand(r + 3)).toEqual([1, 114, 45.24, "ml", 16, 723.84]);
    expect(ws.getCell(`B${r + 5}`).master.address).toBe(`B${r + 3}`);
    expect(rand(r + 6)).toEqual([2, 140, 138.33, "robinet", 4, 553.32]);
    expect(ws.getCell("A2").value).toContain("Com. Păltiniș nr. 185");
    expect(ws.pageSetup.printTitlesRow).toBe("1:4");
    expect(ws.headerFooter.oddFooter).toBe("&CPagina &P din &N");
  });

  it("PDF: același conținut, aceiași octeți la fiecare descărcare; aprobarea fără niciun preț", async () => {
    const { p, s } = dinPoza();
    const [a, b] = [await pdfSituatie(p, s, "receptie"), await pdfSituatie(p, s, "receptie")];
    expect(Buffer.from(a).subarray(0, 5).toString()).toBe("%PDF-");
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const d = documentSituatie(p, s, "aprobare");
    expect(d.coloane.map((c) => c.titlu)).toEqual(["UM", "Cantitate"]);
    expect(d.totaluri).toEqual([]);
    expect(numeSituatie(p, s, "aprobare", "pdf")).toBe("Situatie-1-TRANSAVIA-21.12.2026.pdf");
  });

  it("fără diametru: golurile la foc și restul, cu denumirea; fără loc scris, capitolul cererii, altfel la sfârșit", () => {
    const pozitii = [
      poz(1, { denumire: "Tubulatură 400×300", um: "m²", amprenta: "ml|vata_minerala:50:0" }),
      poz(2, { denumire: "Teava DN15 | 130/130", foc: true, amprenta: "goluri_foc|15|130x130" }),
      poz(3, { denumire: "Vată veche", um: "ml" }),
      poz(4, { um: "ml", zona: "Etaj 1", amprenta: "ml|elastomer:13:22+vata_minerala:40:48" }),
      poz(5, { denumire: "Demontare", peste: true, cantitate: 0 }),
      poz(6, { um: "ml", amprenta: "ml|elastomer:9:15" }),
    ];
    const p = plan(pozitii);
    const s = { ...situatieNoua(p, "a", "2026-12-21T12:00:00.000Z"), cantitati: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 } };
    const f = formatSituatie(p, s);
    expect(f.map((l) => l.titlu)).toEqual(["Etaj 1", "Fără loc precizat"]);
    expect(f[0]!.grupuri[0]!.titlu).toBe("Izolatii conducte cu elastomer gr. 13 mm si vata minerala gr. 40 mm (material + manopera) :");
    expect(f[1]!.grupuri.map((g) => [g.titlu, g.coloana, g.linii.map((l) => l.text)])).toEqual([
      ["Inchideri goluri la foc (material + manopera) :", "denumire", ["Teava DN15 | 130/130"]],
      ["Alte lucrari :", "denumire", ["Tubulatură 400×300", "Vată veche", "Demontare (lucrare în plus față de ofertă)"]],
    ]);
    // Niciun loc nicăieri: niciun titlu de loc.
    expect(formatSituatie(plan([pozitii[2]!]), { ...s, cantitati: { 3: 1 } }).map((l) => l.titlu)).toEqual([null]);
  });

  it("aceeași piesă de două ori: un rând cu suma; alt preț sau „preț dublu”: rând separat", () => {
    const a = "robinet|vata_minerala:50:114";
    const p = plan([poz(1, { amprenta: a }), poz(2, { amprenta: a }), poz(3, { amprenta: a, pretUnitar: 12 }), poz(4, { amprenta: `${a}|dublu`, pretUnitar: 20 })]);
    const f = formatSituatie(p, { ...situatieNoua(p, "a", "2026-12-21T12:00:00.000Z"), cantitati: { 1: 1.1, 2: 2.2, 3: 1, 4: 1 } });
    expect(f[0]!.grupuri[0]!.linii).toHaveLength(1);
    expect(f[0]!.grupuri[0]!.linii[0]!.randuri).toEqual([
      { um: "robinet", pretUnitar: 10, cantitate: 3.3, valoare: 33 },
      { um: "robinet", pretUnitar: 12, cantitate: 1, valoare: 12 },
      { um: "robinet (preț dublu)", pretUnitar: 20, cantitate: 1, valoare: 20 },
    ]);
  });

  cuClienti("TRANSAVIA, tot executat: nimic pierdut la grupare, suma tabelelor e totalul situației", async () => {
    const { linii } = await importaFisier(`${CLIENTI}/cerere-de-oferta-transavia-abur.xlsx`, { faraModel: true, stoc: stocInMemorie() });
    const p = planDinOferta({
      linii: linii.map((l) => (l.pret ? { ...l, necesitaValidare: false } : l)),
      antet: { serie: "RAD", numar: "284", data: "27.05.2026", persoana: "", client: "C", obiectiv: "O", firma: "RADOIA ISOLIRUNG SRL", localitate: "P" },
      provenienta: { generatLa: "2026-12-21T10:00:00.000Z", destinatie: "rezidential", model: null, sesiune: "s", fisierSursa: "t.xlsx" },
    }, "S");
    const s = { ...situatieNoua(p, "a", "2026-12-21T12:00:00.000Z"), cantitati: Object.fromEntries(p.pozitii.map((x) => [x.nr, x.cantitate])) };
    const f = formatSituatie(p, s);
    const suma = f.flatMap((l) => l.grupuri).flatMap((g) => g.linii).flatMap((l) => l.randuri).reduce((t, r) => t + r.valoare, 0);
    expect(Math.round(suma * 100) / 100).toBe(totalSituatie({ ...p, situatii: [s] }, s).curent.lucrari);
    expect(f.flatMap((l) => l.grupuri).filter((g) => g.coloana === "diametru").length).toBeGreaterThan(0);
  });
});
