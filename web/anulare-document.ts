/**
 * Ștergerea unui document primit (factura sau avizul), comună pentru Comenzi ›
 * Detalii („Anulează recepția”) și fila Materiale a lucrării („Șterge factura”).
 *
 * Întâi recepția (`anuleazaReceptia`: storno pe intrări, refuzat la sold negativ
 * sau pe șantier închis), apoi, dacă documentul era singurul de pe o comandă
 * făcută din „Am primit o factură”, și comanda (`comandaDeAnulat`): altfel ar
 * rămâne „comandat, vine” și materialul n-ar mai apărea la „Lipsește”. Pe server
 * cele două cereri pleacă în ordine, pe aceeași coadă (`trimite`).
 */
import { anuleazaComanda, anuleazaReceptia, citesteDepozit } from "./date.js";
import { depozite } from "./materiale.js";
import { numeArticol } from "./stoc-vizual.js";
import { CENTRAL, receptiiPeComanda } from "../src/stoc/comenzi.js";
import { comandaDeAnulat } from "../src/stoc/documente-santier.js";

/** Locul în propoziția refuzului: „depozitul central”, „„Șantier TRANSAVIA””. */
export const numeLoc = (d: string): string =>
  d === CENTRAL ? "depozitul central" : `„${depozite().find((x) => x.id === d)?.nume ?? d}”`;

/** Motivul refuzului, sau null; `comandaAnulata` spune că a plecat și comanda din factură. */
export function anuleazaDocumentul(comanda: string, cheie: string): { eroare: string } | { comandaAnulata: boolean } {
  const c = (citesteDepozit().comenzi ?? []).find((x) => x.id === comanda);
  if (!c) return { eroare: "Comanda nu mai există." };
  const r = receptiiPeComanda(c, citesteDepozit().miscari).find((x) => x.cheie === cheie);
  // Anulat deja (alt clic, alt calculator): nimic de făcut.
  if (!r) return { comandaAnulata: false };
  const gresit = anuleazaReceptia(c.id, r, { loc: numeLoc, articol: numeArticol });
  if (gresit) return { eroare: gresit };
  if (!comandaDeAnulat(c, citesteDepozit().miscari)) return { comandaAnulata: false };
  anuleazaComanda(c.id);
  return { comandaAnulata: true };
}
