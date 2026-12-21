/**
 * Situația de lucrări ca `.xlsx`, ca oferta: pur, fără DOM (`Blob` stă în
 * `web/descarca.ts`), testat în Node.
 *
 * Două documente din aceeași situație (demo-ul din 16 noiembrie 2026, N2, N13,
 * N14; `docs/plan-v1.md`, Etapa 1):
 *
 * - **pentru aprobare**: fără bani. Pleacă la șeful de lucrări al clientului:
 *   poziția cu descrierea întreagă din ofertă, UM, ofertat, executat înainte,
 *   acum și cumulat, plus unde s-a executat (D16) și semnăturile. Fără coloana
 *   „Aprobat” (D18): ce taie clientul se scrie în aplicație, la „A aprobat-o”.
 * - **recepția**: după aprobare, aceleași rânduri cu prețul unitar din ofertă și
 *   valorile, locul, totalurile ca oferta (adaosul de foc, discountul) și foaia
 *   „Consum”, materialul pus în situație.
 *
 * Formatul exact al firmei nu l-am primit; e al nostru, după ce au spus la demo.
 * Când vine al lor (poza 2, cerută), se schimbă doar aici. Locul e ultima
 * coloană la amândouă, ca restul coloanelor și totalurile să nu se mute.
 */
import { inMonedaPlanului, randuriSituatie, simbolPlan, totalSituatie, type PlanSantier, type Situatie, type Totaluri } from "../src/lucrari/situatii.js";
import type { PusInSituatie } from "../src/stoc/consum.js";
import { numeArticol } from "./stoc-vizual.js";

export type FelSituatie = "aprobare" | "receptie";

type Foaie = import("exceljs").Worksheet;

const ziRo = (iso: string): string =>
  new Date(iso).toLocaleDateString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Bucharest" });

/** Antetul comun: titlul, beneficiarul, obiectivul, oferta. Întoarce rândul tabelului. */
function antet(ws: Foaie, plan: PlanSantier, s: Situatie, titlu: string, coloane: number): number {
  const ultima = String.fromCharCode(64 + coloane);
  ws.getCell("A1").value = titlu;
  ws.mergeCells(`A1:${ultima}1`);
  ws.getCell("A1").font = { bold: true, size: 14 };
  ws.getCell("A1").alignment = { horizontal: "center" };
  ws.getCell("A3").value = `Beneficiar : ${plan.client}`;
  ws.getCell("A4").value = `Obiectiv : ${plan.denumire}`;
  ws.getCell("A5").value = plan.oferta ? `Conform ofertei ${plan.oferta}` : `Conform ofertei din ${plan.fisier}`;
  ws.getCell("A6").value = `Executant : ${plan.firma}`
    // Oferta în lei: cursul e cel din ofertă, același la fiecare situație (plan v2, Faza 3).
    + (plan.moneda === "RON" && plan.curs ? ` · Prețuri în lei, la cursul ofertei de ${String(plan.curs).replace(".", ",")} lei/euro`
      + (plan.dataCurs ? ` din ${plan.dataCurs}` : "") : "");
  if (s.nota) ws.getCell("A7").value = s.nota;
  return 9;
}

const UNDE = "Unde s-a executat";
const latimiText = { wrapText: true, vertical: "top" as const };

/** Lucrarea adăugată pe șantier (N11) se vede ca atare și la client. */
const denumire = (poz: PlanSantier["pozitii"][number]): string =>
  poz.peste ? `${poz.denumire} (lucrare în plus față de ofertă)` : poz.denumire;

export async function registruSituatie(
  planOferta: PlanSantier, s: Situatie, fel: FelSituatie = "receptie", consum: readonly PusInSituatie[] = [],
): Promise<ArrayBuffer> {
  // În moneda ofertei: la o ofertă în lei, prețurile unitare în lei la cursul ei, ca în oferta trimisă.
  const plan = inMonedaPlanului(planOferta);
  const m = simbolPlan(plan);
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = plan.firma;
  const randuri = randuriSituatie(plan, s);
  const data = ziRo(s.data);

  if (fel === "aprobare") {
    const ws = wb.addWorksheet(`Situatia ${s.nr}`);
    ws.columns = [{ width: 6 }, { width: 70 }, { width: 7 }, { width: 12 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 28 }];
    let r = antet(ws, plan, s, `SITUATIE DE LUCRARI NR. ${s.nr} / ${data} - SPRE APROBARE`, 8);
    ws.getRow(r).values = ["Nr.", "Denumire", "UM", "Cant. ofertă", "Cant. anterioară", "Cant. în perioadă", "Cant. cumulată", UNDE];
    ws.getRow(r).font = { bold: true };
    r++;
    for (const x of randuri.filter((y) => y.curent > 0)) {
      ws.getRow(r).values = [x.poz.nr, denumire(x.poz), x.poz.um, x.poz.cantitate, x.anterior, x.curent, x.cumulat, s.locuri?.[x.poz.nr] ?? null];
      for (const c of ["B", "H"]) ws.getCell(`${c}${r}`).alignment = latimiText;
      r++;
    }
    r += 2;
    ws.getCell(`A${r}`).value = "Întocmit (executant)";
    ws.getCell(`E${r}`).value = "Aprobat (beneficiar / șef de lucrări)";
    r++;
    ws.getCell(`A${r}`).value = plan.firma;
    ws.getCell(`E${r}`).value = "Nume, semnătură, data";
    return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  }

  const ws = wb.addWorksheet(`Receptia ${s.nr}`);
  ws.columns = [
    { width: 6 }, { width: 60 }, { width: 7 }, { width: 12 }, { width: 12 },
    { width: 13 }, { width: 13 }, { width: 13 }, { width: 16 }, { width: 16 }, { width: 28 },
  ];
  let r = antet(ws, plan, s, `SITUATIE DE LUCRARI NR. ${s.nr} / ${data} - RECEPTIE`, 11);
  if (s.aprobata) ws.getCell("A8").value = `Aprobată de beneficiar pe ${ziRo(s.aprobata)}`;
  ws.getRow(r).values = [
    "Nr.", "Denumire", "UM", "Cant. ofertă", `Preț unitar ${m}`,
    "Cant. anterioară", "Cant. în perioadă", "Cant. cumulată", `Valoare perioadă ${m}`, `Valoare cumulată ${m}`, UNDE,
  ];
  ws.getRow(r).font = { bold: true };
  r++;
  for (const x of randuri) {
    ws.getRow(r).values = [
      x.poz.nr, denumire(x.poz), x.poz.um, x.poz.cantitate, x.poz.pretUnitar,
      x.anterior, x.curent, x.cumulat,
      Math.round(x.poz.pretUnitar * x.curent * 10000) / 10000,
      Math.round(x.poz.pretUnitar * x.cumulat * 10000) / 10000, s.locuri?.[x.poz.nr] ?? null,
    ];
    for (const c of ["B", "K"]) ws.getCell(`${c}${r}`).alignment = latimiText;
    for (const c of ["E", "I", "J"]) ws.getCell(`${c}${r}`).numFmt = "#,##0.00";
    r++;
  }

  const { curent, cumulat } = totalSituatie(plan, s);
  r++;
  const rand = (eticheta: string, cheie: keyof Totaluri): void => {
    ws.getCell(`A${r}`).value = eticheta;
    ws.mergeCells(`A${r}:H${r}`);
    ws.getCell(`I${r}`).value = curent[cheie];
    ws.getCell(`J${r}`).value = cumulat[cheie];
    for (const c of ["I", "J"]) ws.getCell(`${c}${r}`).numFmt = "#,##0.00";
    ws.getRow(r).font = { bold: true };
    r++;
  };
  rand("TOTAL LUCRARI (fara TVA)", "lucrari");
  if (plan.adaosFocProcent > 0) rand(`ADAOS INCHIDERI GOLURI LA FOC ${plan.adaosFocProcent} %`, "adaosFoc");
  if (plan.discountProcent > 0) rand(`DISCOUNT ${plan.discountProcent} %`, "discount");
  if (plan.adaosFocProcent > 0 || plan.discountProcent > 0) rand("TOTAL DE FACTURAT (fara TVA)", "total");
  r++;
  ws.getCell(`A${r}`).value = plan.firma;

  const wc = wb.addWorksheet("Consum");
  wc.columns = [{ width: 50 }, { width: 14 }, { width: 6 }];
  wc.getCell("A1").value = `Materialul pus în situația nr. ${s.nr} / ${data}`;
  wc.getCell("A1").font = { bold: true };
  wc.getRow(3).values = ["Material", "Cantitate", "UM"];
  wc.getRow(3).font = { bold: true };
  if (consum.length === 0) wc.getCell("A4").value = "Fără material socotit (șantierul n-are listă de materiale, sau situația nu e aprobată).";
  consum.forEach((m, i) => { wc.getRow(4 + i).values = [numeArticol(m.articol), m.cantitate, m.articol.um === "m2" ? "m²" : "ml"]; });
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** `Situatie-3-Transavia-29.09.2026.xlsx` / `Receptie-3-…`: nume fără caractere care strică pe Windows. */
export function numeSituatie(plan: PlanSantier, s: Situatie, fel: FelSituatie = "receptie"): string {
  const zi = new Date(s.data).toLocaleDateString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric" });
  const obiectiv = plan.denumire.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, "-").slice(0, 40);
  return `${fel === "aprobare" ? "Situatie" : "Receptie"}-${s.nr}-${obiectiv}-${zi}.xlsx`;
}
