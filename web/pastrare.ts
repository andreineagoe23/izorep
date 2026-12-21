/**
 * Descărcarea unui document oficial (oferta, oferta în fișierul clientului,
 * situația, recepția, comanda), cu aceiași octeți puși și în dosarul lucrării
 * (plan v2, Faza 4). Singurul drum pentru ele: ecranele cheamă
 * `descarcaInDosar(buf, nume, legatura)` în loc de `descarca(buf, nume)`.
 *
 * Întâi pleacă fișierul la om, apoi copia în dosar, pe fundal: o păstrare
 * căzută nu oprește descărcarea, dar se spune pe ecran (`pastreazaInDosar`).
 */
import type { LegaturaDocument } from "../src/lucrari/dosare.js";
import type { Comanda } from "../src/stoc/comenzi.js";
import { pastreazaInDosar } from "./date.js";
import { descarca, MIME_XLSX } from "./descarca.js";

/** O dată fixă pentru intrările arhivei: ora din zip nu e a documentului, ci a clicului. */
const DATA_ARHIVA = new Date(Date.UTC(2000, 0, 1));

/**
 * Același document, aceiași octeți. ExcelJS și JSZip scriu în fișier ora la
 * care s-a apăsat butonul, deci aceeași ofertă descărcată de două ori dădea
 * două amprente și dosarul se umplea de dubluri. Aici ora iese: din arhivă și,
 * la registrele făcute de noi (`ore`), din proprietățile documentului. Fișierul
 * clientului își păstrează proprietățile lui.
 *
 * Ce nu e zip (PDF-ul) trece neschimbat. O arhivă care nu se poate citi, la fel:
 * mai bine o dublură în dosar decât o descărcare oprită.
 */
export async function fisierStabil(continut: ArrayBuffer, ore = true): Promise<ArrayBuffer> {
  const b = new Uint8Array(continut);
  if (b[0] !== 0x50 || b[1] !== 0x4b) return continut;
  try {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(continut);
    const proprietati = "docProps/core.xml";
    const core = ore ? await zip.file(proprietati)?.async("string") : undefined;
    if (core) {
      zip.file(proprietati, core.replace(/<dcterms:(created|modified)\b[^>]*>[^<]*<\/dcterms:\1>/g, ""), { createFolders: false });
    }
    for (const f of Object.values(zip.files)) f.date = DATA_ARHIVA;
    return await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
  } catch {
    return continut;
  }
}

/**
 * Dă fișierul omului și pune o copie în dosarul lucrării. `leg` null = documentul
 * nu e al unei lucrări (o comandă pentru depozitul central): doar se descarcă.
 */
export async function descarcaInDosar(continut: ArrayBuffer, nume: string, leg: LegaturaDocument | null, mime = MIME_XLSX): Promise<void> {
  const buf = await fisierStabil(continut, leg?.fel !== "oferta_client");
  descarca(buf, nume, mime);
  if (leg) void pastreazaInDosar(buf, nume, leg);
}

/** Lucrarea unei comenzi: șantierul pentru care se cumpără, sau cel unde vine marfa. Pentru depozit, niciuna. */
export function legaturaComenzii(c: Comanda, santiere: readonly { id: string }[]): LegaturaDocument | null {
  const s = santiere.find((p) => p.id === c.santier) ?? santiere.find((p) => p.id === c.spre);
  return s ? { lucrare: { santier: s.id }, fel: "comanda", document: c.id } : null;
}
