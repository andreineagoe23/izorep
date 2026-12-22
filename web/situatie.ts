/**
 * Situația de lucrări ca `.xlsx`, în formatul firmei (poza 2, 21 decembrie
 * 2026): pur, fără DOM (`Blob` stă în `web/descarca.ts`), testat în Node.
 * Același conținut ca PDF: `web/situatie-pdf.ts`.
 *
 * Două documente din aceeași situație (demo-ul din 16 noiembrie 2026, N2, N13,
 * N14), amândouă cu foaia situației pe locuri, tipuri de izolație și diametre:
 *
 * - **pentru aprobare**: fără bani. Pleacă la șeful de lucrări al clientului;
 *   ce taie el se scrie în aplicație, la „A aprobat-o” (D18).
 * - **recepția**: după aprobare, cu „Pret unitar”, „Pret total”, totalurile ca
 *   oferta și foaia „Consum”, materialul pus în situație.
 *
 * Ce nu e în formatul lor și îi trebuie totuși clientului ca să verifice
 * (cantitatea din ofertă, executat înainte, cumulat, poziția din ofertă) stă pe
 * foaia a doua, „Cumulat”.
 */
import { inMonedaPlanului, randuriSituatie, simbolPlan, type PlanSantier, type Situatie } from "../src/lucrari/situatii.js";
import type { PusInSituatie } from "../src/stoc/consum.js";
import { documentSituatie, numeColoana, ziRo, type DocumentSituatie, type FelSituatie } from "./document-situatie.js";
import type { LogoRegistru } from "./registru-oferta.js";
import { umScurt } from "../src/stoc/registru.js";
import { numeArticol } from "./stoc-vizual.js";

export type { FelSituatie } from "./document-situatie.js";

type Foaie = import("exceljs").Worksheet;

const BANI = "#,##0.00";
const SUBTIRE = { style: "thin" } as const;
const CHENAR = { top: SUBTIRE, left: SUBTIRE, bottom: SUBTIRE, right: SUBTIRE };
const litera = (n: number): string => String.fromCharCode(64 + n);
const LATIME_NR = 9;
/** A4 în picioare, la litera de 11: atâtea caractere încap fără ca Excel să micșoreze pagina. */
const LATIME_PAGINA = 92;

function foaiaSituatiei(ws: Foaie, d: DocumentSituatie): void {
  const n = d.coloane.length + 2;
  const ultima = litera(n);
  const latimeText = LATIME_PAGINA - LATIME_NR - d.coloane.reduce((t, c) => t + c.latime, 0);
  ws.columns = [{ width: LATIME_NR }, { width: latimeText }, ...d.coloane.map((c) => ({ width: c.latime }))];
  const intins = (r: number, text: string, font: object = {}, horizontal: "left" | "center" = "left"): void => {
    ws.mergeCells(`A${r}:${ultima}${r}`);
    const c = ws.getCell(`A${r}`);
    c.value = text;
    c.font = font;
    c.alignment = { horizontal, vertical: "middle", wrapText: true };
    const linii = Math.ceil(text.length / (LATIME_PAGINA + 15));
    if (linii > 1) ws.getRow(r).height = 15 * linii;
  };

  // Antetul firmei: rândul 1 ține logo-ul; cu cele două rânduri de date se repetă pe fiecare pagină tipărită.
  let r = 2;
  for (const t of d.dateFirma) intins(r++, t, { size: 10 }, "center");
  for (let c = 1; c <= n; c++) ws.getCell(`${litera(c)}${r - 1}`).border = { bottom: { style: "medium" } };
  ws.pageSetup.printTitlesRow = `1:${r}`;
  r++;

  intins(r++, d.titlu, { bold: true, size: 14 }, "center");
  r++;
  for (const t of d.detalii) intins(r++, t, { bold: /^(Beneficiar|Obiectiv) :/.test(t) });

  for (const loc of d.locuri) {
    r++;
    if (loc.titlu) intins(r++, loc.titlu, { bold: true, underline: true });
    loc.grupuri.forEach((g, i) => {
      if (i > 0) r++;
      intins(r++, `${g.nr}. ${g.titlu}`, { bold: true });
      const scrie = (rand: number, valori: (string | number)[], bold = false): void => {
        valori.forEach((v, k) => {
          const c = ws.getCell(`${litera(k + 1)}${rand}`);
          c.value = v;
          c.border = CHENAR;
          c.alignment = { horizontal: k === 1 && g.coloana === "denumire" && !bold ? "left" : "center", vertical: "middle", wrapText: true };
          if (bold) c.font = { bold: true };
          else if (k > 1 && d.coloane[k - 2]!.bani) c.numFmt = BANI;
        });
      };
      scrie(r, ["Nr. crt.", numeColoana(g.coloana), ...d.coloane.map((c) => c.titlu)], true);
      ws.getRow(r++).height = 30;
      for (const l of g.linii) {
        const de = r;
        const text = g.coloana === "diametru" ? Number(l.text) : l.text;
        for (const x of l.randuri) scrie(r++, [l.nr, text, ...d.coloane.map((c) => c.valoare(x))]);
        if (r - de > 1) for (const c of ["A", "B"]) ws.mergeCells(`${c}${de}:${c}${r - 1}`);
        // Excel nu crește singur rândul cu text rupt.
        const linii = Math.ceil(l.text.length / (latimeText - 2));
        if (linii > r - de) ws.getRow(de).height = 15 * linii;
      }
    });
  }

  r++;
  for (const t of d.totaluri) {
    ws.mergeCells(`A${r}:${litera(n - 1)}${r}`);
    ws.getCell(`A${r}`).value = t.eticheta;
    const v = ws.getCell(`${ultima}${r}`);
    v.value = t.valoare;
    v.numFmt = BANI;
    v.alignment = { horizontal: "center" };
    ws.getRow(r++).font = { bold: true };
  }

  r += 2;
  const dreapta = litera(Math.max(3, n - 2));
  d.semnaturi.forEach(([cine, ce], i) => {
    const c = i === 0 ? "A" : dreapta;
    ws.getCell(`${c}${r}`).value = cine;
    ws.getCell(`${c}${r}`).font = { bold: true };
    ws.getCell(`${c}${r + 1}`).value = ce;
  });
}

/** Foaia „Cumulat”: pozițiile ofertei una câte una, cu ce s-a executat înainte și în total. */
function foaiaCumulat(ws: Foaie, plan: PlanSantier, s: Situatie, fel: FelSituatie): void {
  const bani = fel === "receptie";
  const m = simbolPlan(plan) === "lei" ? "Lei" : "Euro";
  const col: [string, number][] = [
    ["Nr.", 6], ["Denumire", 60], ["UM", 7], ["Cant. ofertă", 12], ["Cant. anterioară", 12], ["Cant. în perioadă", 12], ["Cant. cumulată", 12],
    ...(bani ? [[`Pret unitar ${m}`, 13], [`Valoare perioadă ${m}`, 15], [`Valoare cumulată ${m}`, 15]] as [string, number][] : []),
    ["Unde s-a executat", 28],
  ];
  ws.columns = col.map(([, width]) => ({ width }));
  ws.getCell("A1").value = `Situația nr. ${s.nr} / ${ziRo(s.data)}, pe pozițiile ofertei`;
  ws.getCell("A1").font = { bold: true, size: 13 };
  const cap = ws.getRow(3);
  cap.values = col.map(([t]) => t);
  cap.font = { bold: true };
  cap.alignment = { wrapText: true, vertical: "middle" };
  let r = 4;
  for (const x of randuriSituatie(plan, s)) {
    // Spre aprobare pleacă doar ce s-a executat acum; recepția are toate pozițiile, ca să dea cumulatul.
    if (!bani && !(x.curent > 0)) continue;
    const rand = ws.getRow(r++);
    const valoare = (cat: number): number => Math.round(x.poz.pretUnitar * cat * 10000) / 10000;
    rand.values = [
      x.poz.nr, x.poz.denumire + (x.poz.peste ? " (lucrare în plus față de ofertă)" : ""), x.poz.um, x.poz.cantitate, x.anterior, x.curent, x.cumulat,
      ...(bani ? [x.poz.pretUnitar, valoare(x.curent), valoare(x.cumulat)] : []), s.locuri?.[x.poz.nr] ?? null,
    ];
    for (const c of [2, col.length]) rand.getCell(c).alignment = { wrapText: true, vertical: "top" };
    if (bani) for (const c of [8, 9, 10]) rand.getCell(c).numFmt = BANI;
  }
}

function foaiaConsum(ws: Foaie, s: Situatie, consum: readonly PusInSituatie[]): void {
  ws.columns = [{ width: 50 }, { width: 14 }, { width: 6 }];
  ws.getCell("A1").value = `Materialul pus în situația nr. ${s.nr} / ${ziRo(s.data)}`;
  ws.getCell("A1").font = { bold: true };
  ws.getRow(3).values = ["Material", "Cantitate", "UM"];
  ws.getRow(3).font = { bold: true };
  if (consum.length === 0) ws.getCell("A4").value = "Fără material socotit (șantierul n-are listă de materiale, sau situația nu e aprobată).";
  consum.forEach((m, i) => { ws.getRow(4 + i).values = [numeArticol(m.articol), m.cantitate, umScurt(m.articol.um)]; });
}

export async function registruSituatie(
  plan: PlanSantier, s: Situatie, fel: FelSituatie = "receptie", consum: readonly PusInSituatie[] = [], logo?: LogoRegistru,
): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = plan.firma;
  const pagina = { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  const jos = { oddFooter: "&CPagina &P din &N" };
  const ws = wb.addWorksheet(`${fel === "aprobare" ? "Situatia" : "Receptia"} ${s.nr}`, {
    pageSetup: { ...pagina, orientation: "portrait", horizontalCentered: true }, headerFooter: jos, views: [{ showGridLines: false }],
  });
  foaiaSituatiei(ws, documentSituatie(plan, s, fel));
  if (logo) {
    ws.getRow(1).height = logo.inaltime * 0.75 + 4;
    const id = wb.addImage({ base64: logo.base64, extension: "jpeg" });
    ws.addImage(id, { tl: { col: 0, row: 0 }, ext: { width: logo.latime, height: logo.inaltime }, editAs: "oneCell" });
  }
  foaiaCumulat(wb.addWorksheet("Cumulat", { pageSetup: { ...pagina, orientation: "landscape", printTitlesRow: "3:3" }, headerFooter: jos }),
    inMonedaPlanului(plan), s, fel);
  if (fel === "receptie") foaiaConsum(wb.addWorksheet("Consum"), s, consum);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** `Situatie-3-Transavia-29.09.2026.xlsx` / `Receptie-3-….pdf`: nume fără caractere care strică pe Windows. */
export function numeSituatie(plan: PlanSantier, s: Situatie, fel: FelSituatie = "receptie", extensie: "xlsx" | "pdf" = "xlsx"): string {
  const obiectiv = plan.denumire.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, "-").slice(0, 40);
  return `${fel === "aprobare" ? "Situatie" : "Receptie"}-${s.nr}-${obiectiv}-${ziRo(s.data)}.${extensie}`;
}
