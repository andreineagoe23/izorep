/**
 * Lista de produse a firmei (Excel-ul „Denumiri produse RADOIA ISORAD 2025”,
 * din `../attachments/referinte/`) → `data/referinte/denumiri-produse.json`.
 *
 *   npx tsx scripts/denumiri-produse.ts [fisier.xlsx]
 *
 * Foaia „Denumiri produse”: col. A numarul, col. B denumirea. Foaia „Variante
 * unite”: col. A denumirea pastrata, col. B varianta socotita dublura. Fisierul
 * firmei nu se comite; JSON-ul da (doar denumiri, fara preturi).
 */
import ExcelJS from "exceljs";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const AICI = dirname(fileURLToPath(import.meta.url));
const SURSA = process.argv[2] ?? join(AICI, "../../attachments/referinte/Denumiri_produse_RADOIA_ISORAD_2025.xlsx");
const IESIRE = join(AICI, "../data/referinte/denumiri-produse.json");

const text = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("");
  if (typeof v === "object" && "result" in v) return String(v.result ?? "");
  return String(v);
};
const curat = (s: string): string => s.replace(/\s+/g, " ").trim();

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(SURSA);
const produse = wb.getWorksheet("Denumiri produse");
const variante = wb.getWorksheet("Variante unite");
if (!produse || !variante) throw new Error("Lipsesc foile „Denumiri produse” sau „Variante unite”.");

const denumiri: string[] = [];
produse.eachRow((r, n) => {
  if (n === 1) return;
  const d = curat(text(r.getCell(2).value));
  if (d && !denumiri.includes(d)) denumiri.push(d);
});
const unite: Record<string, string> = {};
variante.eachRow((r, n) => {
  if (n === 1) return;
  const pastrata = curat(text(r.getCell(1).value));
  const dublura = curat(text(r.getCell(2).value));
  if (pastrata && dublura && pastrata !== dublura) unite[dublura] = pastrata;
});

writeFileSync(IESIRE, `${JSON.stringify({
  sursa: "Denumiri_produse_RADOIA_ISORAD_2025.xlsx",
  produse: denumiri,
  variante: unite,
}, null, 1)}\n`);
console.log(`${denumiri.length} denumiri, ${Object.keys(unite).length} variante → ${IESIRE}`);
