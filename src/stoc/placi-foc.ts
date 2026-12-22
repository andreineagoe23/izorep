/**
 * Placile de protectie la foc, separate de vata minerala (Adrian, 22 decembrie
 * 2026: „Conlit, ca e 60 sau 120, sa faca separat fata de vata minerala, fiind
 * o vata mai speciala; la fel si pentru Pirorock EI40/60 (Techrock)”).
 *
 * - **Conlit** se tine pe clasa de foc: EI60 si EI120 sunt materiale diferite in
 *   stoc chiar la aceeasi grosime (hotarat cu Adrian). Pe factura: „Rockwool
 *   CONLIT PLUS 120 ALS 60mm” (EI120, 60 mm) costa 210–220 lei/m², „CONLIT
 *   PLUS ALU 60/1200/1000” 144–148 lei/m² (Banda Tech, 2026). Cand clasa nu se
 *   poate citi sigur, articolul e `conlit`, fara clasa: de ales de om, nu vata.
 * - **Pirorock** (Techrock 80 ALS, „Pirorock” / „Pyrorock” pe factura) se tine
 *   pe grosime: 40 si 60 mm (Adrian: „EI40/60” e grosimea placii).
 *
 * Sistemul e text (`articol.sistem`, `cheieMaterial`), deci fara migrare. Stocul
 * trecut inainte de 22 decembrie 2026 ca „vata_minerala|placa|…” din facturi
 * Conlit / Techrock ramane cum e (nu se rescriu miscarile).
 *
 * Pur, fara importuri: il pot folosi si listele de preturi (`pirorock`).
 */

/** Clasele Conlit din lista de preturi (`CLASE_EI`, `src/pricing/conlit.ts`). */
export const CLASE_CONLIT = ["60", "120", "180"] as const;

/** Clasele EI care se pot scrie pe un rand („EI30” … „EI240”): fiecare e alt articol. */
const CLASE_SCRISE = new Set(["30", "45", "60", "90", "120", "180", "240"]);

/** Conlit cu clasa nescrisa (sau necitita sigur) pe document: de ales de om. */
export const SISTEM_CONLIT = "conlit";
/** Pirorock (Techrock), pe grosime. Acelasi nume il folosesc listele de preturi. */
export const SISTEM_PIROROCK = "pirorock";

/** Sistemele placilor de foc, in ordinea din necesar si din listele de alegere. */
export const SISTEME_PLACI_FOC = ["conlit_ei60", "conlit_ei120", "conlit_ei180", SISTEM_CONLIT, SISTEM_PIROROCK] as const;

const RE_CONLIT = /^conlit(?:_ei(\d{2,3}))?$/;

export const esteConlit = (sistem: string): boolean => RE_CONLIT.test(sistem);
export const estePlacaFoc = (sistem: string): boolean => esteConlit(sistem) || sistem === SISTEM_PIROROCK;

/** Clasa unui sistem Conlit („conlit_ei120” → „120”); null la `conlit` si la restul. */
export const clasaConlit = (sistem: string): string | null => RE_CONLIT.exec(sistem)?.[1] ?? null;

/**
 * Sistemul Conlit pentru clasa scrisa: „120” → `conlit_ei120`. Fara clasa, sau
 * cu una care nu exista ca EI („EI75”), `conlit`.
 */
export const sistemConlit = (clasa: string | null): string =>
  clasa && CLASE_SCRISE.has(clasa) ? `conlit_ei${clasa}` : SISTEM_CONLIT;

/** „Conlit EI60”, „Conlit”, „Pirorock (Techrock)”; null daca nu e placa de foc. */
export function materialPlacaFoc(sistem: string): string | null {
  if (sistem === SISTEM_PIROROCK) return "Pirorock (Techrock)";
  if (!esteConlit(sistem)) return null;
  const c = clasaConlit(sistem);
  return c ? `Conlit EI${c}` : "Conlit";
}

/**
 * Cum se scrie articolul pentru om: „Conlit EI60 60 mm”, „Conlit 60 mm (clasa
 * nescrisă)”, „Pirorock (Techrock) 40 mm”. Null daca nu e placa de foc.
 */
export function numePlacaFoc(sistem: string, grosime_mm: number | null): string | null {
  const m = materialPlacaFoc(sistem);
  if (!m) return null;
  const g = grosime_mm !== null ? ` ${grosime_mm.toLocaleString("ro-RO", { maximumFractionDigits: 2 })} mm` : "";
  return sistem === SISTEM_CONLIT ? `${m}${g} (clasa nescrisă)` : `${m}${g}`;
}
