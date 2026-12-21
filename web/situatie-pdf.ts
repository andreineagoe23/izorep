/**
 * Situația de lucrări ca PDF: același conținut ca Excelul (`documentSituatie`),
 * în formatul din poza 2, cu antetul firmei și „Pagina 2 din 3” pe fiecare pagină.
 *
 * pdfmake (cu Roboto, care are ș, ț, ă) se încarcă doar la descărcare, ca
 * ExcelJS. Fișierul nu poartă ora clicului, ci data situației: descărcat de două
 * ori dă aceiași octeți, deci o singură copie în dosarul lucrării.
 */
import type { PlanSantier, Situatie } from "../src/lucrari/situatii.js";
import type { GrupFormat } from "../src/lucrari/format-situatie.js";
import { documentSituatie, numeColoana, type DocumentSituatie, type FelSituatie } from "./document-situatie.js";
import type { LogoRegistru } from "./registru-oferta.js";

export const MIME_PDF = "application/pdf";

/** Marginile și lățimea utilă a unei pagini A4, în puncte. */
const MARGINE = 48;
const LATIME = 595.28 - 2 * MARGINE;
/** Cel mult atâtea rânduri țin un tabel pe o singură pagină; peste, se rupe între poziții. */
const RANDURI_PE_PAGINA = 34;

const bani = (n: number): string => n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cantitate = (n: number): string => n.toLocaleString("ro-RO", { maximumFractionDigits: 3 });

function tabel(d: DocumentSituatie, g: GrupFormat, linii = g.linii): object {
  const parti = d.coloane.reduce((t, c) => t + c.latime, 0) + 9;
  // Diametrul e îngust, ca în poză; denumirea ia tot locul rămas.
  const total = g.coloana === "diametru" ? parti + 17 : 110;
  const latimi = [9, total - parti, ...d.coloane.map((c) => c.latime)]
    .map((x) => x / total * LATIME - 9);
  const celula = (text: string, extra: object = {}): object => ({ text, alignment: "center", ...extra });
  const body: object[][] = [["Nr. crt.", numeColoana(g.coloana), ...d.coloane.map((c) => c.titlu)]
    .map((t) => celula(t.replace(" /elem", "\n/elem"), { bold: true }))];
  for (const l of linii) {
    l.randuri.forEach((r, i) => {
      const rowSpan = l.randuri.length;
      // pdfmake nu centrează pe verticală: rândurile unui diametru au aceeași înălțime, deci o împingem noi.
      const margin = [0, (rowSpan - 1) * 7.5, 0, 0];
      body.push([
        ...(i > 0 ? [{}, {}] : [celula(String(l.nr), { rowSpan, margin }),
          celula(l.text, { rowSpan, margin, ...(g.coloana === "denumire" ? { alignment: "left" } : {}) })]),
        ...d.coloane.map((c) => {
          const v = c.valoare(r);
          return celula(typeof v === "string" ? v : c.bani ? bani(v) : cantitate(v));
        }),
      ]);
    });
  }
  return {
    table: { headerRows: 1, dontBreakRows: true, keepWithHeaderRows: 1, widths: latimi, body },
    layout: { hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingTop: () => 1.2, paddingBottom: () => 1.2 },
  };
}

/** Liniile împărțite în bucăți care încap pe o pagină, fără să taie un diametru în două. */
function bucati(g: GrupFormat): GrupFormat["linii"][] {
  const out: GrupFormat["linii"][] = [[]];
  let n = 0;
  for (const l of g.linii) {
    if (n > 0 && n + l.randuri.length > RANDURI_PE_PAGINA) { out.push([]); n = 0; }
    out.at(-1)!.push(l);
    n += l.randuri.length;
  }
  return out;
}

export function paginiSituatie(d: DocumentSituatie, data: string, logo?: LogoRegistru): object {
  const corp: object[] = [
    { text: d.titlu, bold: true, fontSize: 13, alignment: "center", margin: [0, 0, 0, 10] },
    ...d.detalii.map((t) => ({ text: t, bold: /^(Beneficiar|Obiectiv) :/.test(t), margin: [0, 0, 0, 1] })),
  ];
  for (const loc of d.locuri) {
    loc.grupuri.forEach((g, i) => {
      const titluri = [
        ...(i === 0 && loc.titlu ? [{ text: loc.titlu, bold: true, decoration: "underline" }] : []),
        { text: `${g.nr}. ${g.titlu}`, bold: true, margin: [0, 0, 0, 1] },
      ];
      const parti = g.coloana === "diametru" ? bucati(g) : [g.linii];
      parti.forEach((linii, k) => corp.push({
        // Titlul locului și al tabelului stau pe aceeași pagină cu tabelul lor.
        stack: [...(k === 0 ? titluri : []), tabel(d, g, linii)],
        ...(g.coloana === "diametru" ? { unbreakable: true } : {}),
        margin: [0, k > 0 ? 0 : i === 0 ? 16 : 12, 0, 0],
      }));
    });
  }
  const final: object[] = d.totaluri.map((t) => ({
    columns: [{ text: t.eticheta, bold: true }, { text: bani(t.valoare), bold: true, alignment: "right", width: 100 }], margin: [0, 0, 0, 3],
  }));
  corp.push({
    unbreakable: true, margin: [0, 18, 0, 0],
    stack: [...final, {
      columns: d.semnaturi.map(([cine, ce]) => ({ stack: [{ text: cine, bold: true }, ce] })), margin: [0, 24, 0, 16],
    }],
  });

  const inaltimeLogo = logo ? Math.min(logo.inaltime * 0.75, 44) : 0;
  return {
    pageSize: "A4",
    pageMargins: [MARGINE, 30 + inaltimeLogo + d.dateFirma.length * 12 + 22, MARGINE, 50],
    defaultStyle: { fontSize: 9.5 },
    info: { title: d.titlu, author: d.firma, creationDate: new Date(data), modDate: new Date(data) },
    header: {
      margin: [MARGINE, 26, MARGINE, 0],
      stack: [
        ...(logo ? [{ image: `data:image/jpeg;base64,${logo.base64}`, width: logo.latime * inaltimeLogo / logo.inaltime }] : []),
        ...d.dateFirma.map((text) => ({ text, alignment: "center", fontSize: 9 })),
        { canvas: [{ type: "line", x1: 0, y1: 4, x2: LATIME, y2: 4, lineWidth: 1.2 }] },
      ],
    },
    footer: (pagina: number, din: number) => ({ text: `Pagina ${pagina} din ${din}`, alignment: "center", fontSize: 9, margin: [0, 16, 0, 0] }),
    content: corp,
  };
}

export async function pdfSituatie(plan: PlanSantier, s: Situatie, fel: FelSituatie = "receptie", logo?: LogoRegistru): Promise<ArrayBuffer> {
  const [{ default: pdfMake }, { default: fonturi }] = await Promise.all([
    import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"),
  ]);
  pdfMake.addVirtualFileSystem(fonturi);
  const b = await pdfMake.createPdf(paginiSituatie(documentSituatie(plan, s, fel), s.data, logo)).getBuffer();
  return new Uint8Array(b).buffer;
}
