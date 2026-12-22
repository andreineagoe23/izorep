/**
 * Lista Pirorock (Techrock): protectia la foc a tubulaturii cu placi Pirorock,
 * in €/m², pe GROSIMEA placii, 40 mm si 60 mm.
 *
 * Firma (Adrian, 22 decembrie 2026): „Pirorock EI40/60 (TechRock) … pretul
 * pentru Pirorock se pune manual, deci il poti trece si la preturi”. Lamurit cu
 * el: 40/60 e grosimea placii, ca pe facturile Bandatech („TECHROCK 80 ALS
 * 040/01000/0600” si „060/…”), nu clasa de foc. Clasa (EI60, EI120) ramane a
 * listei Conlit, unde pretul e pe clasa.
 *
 * Lista porneste GOALA: n-avem niciun pret de vanzare semnat pe Pirorock. Pana
 * il scrie firma in Setari › Liste de preturi, randul iese „Fara pret”, cu
 * pretul de mana.
 *
 * Pur: lista vine ca argument (din baza, prin server; pe linkul demo, implicita).
 */
import { valideazaPeMp, type ListaPeMp } from "./conlit.js";

export const GROSIMI_PIROROCK = ["40", "60"] as const;
export type GrosimePirorock = (typeof GROSIMI_PIROROCK)[number];
/** `lista_preturi.sistem` pe care sta lista Pirorock in baza (Conlit e `protectie_foc`). */
export const SISTEM_PIROROCK = "protectie_foc_pirorock";

export type ListaPirorock = ListaPeMp<GrosimePirorock>;

export const PIROROCK_IMPLICIT: ListaPirorock = {
  valabil: "2026-12-22",
  pe_mp: { 40: null, 60: null },
  implicita: true,
};

/**
 * Randul spune Pirorock / Pyrorock / Techrock si nu spune Conlit. Cu amandoua
 * scrise („placi Conlit sau Techrock”) ramane pe lista Conlit, ca inainte: nu
 * stim pe care o vrea clientul, iar Conlit are pret pe clasa.
 */
export function estePirorock(text: string): boolean {
  return /techrock|p[iy]rorock/i.test(text) && !/conlit/i.test(text);
}

/**
 * Grosimea placii scrisa pe rand: „Techrock 40 mm”, „Pirorock 60mm”, codul de
 * pe factura „TECHROCK 80 ALS 040/01000/0600” (80 e densitatea, 040 grosimea),
 * „g40”, „grosime 60 mm”. Null cand randul n-o scrie. „120 min” e clasa, nu
 * grosimea; „400x300 mm” e tubulatura, de aceea mm-ul se cauta doar langa
 * numele placii.
 */
export function grosimePirorock(text: string): number | null {
  const als = /(?<![a-z])ALS\s?0?(\d{2,3})\s?\//i.exec(text)?.[1];
  if (als) return Number(als);
  const langa = /(?:techrock|p[iy]rorock)(?:\s*80\s*als)?\D{0,30}?(?<![\d.,x×])0?(\d{2,3})\s?mm\b/i.exec(text)?.[1];
  if (langa) return Number(langa);
  const g = /\bg\.?\s?(\d{2,3})\b|grosime\w*\s*(?:de\s*)?(\d{2,3})\s?mm/i.exec(text);
  return g ? Number(g[1] ?? g[2]) : null;
}

/** Pretul pe m² al grosimii din lista; null cand lista n-o are (sau n-are pret pe ea). */
export function pretPirorock(lista: ListaPirorock, grosime: number): number | null {
  const k = String(grosime);
  return (GROSIMI_PIROROCK as readonly string[]).includes(k) ? lista.pe_mp[k as GrosimePirorock] : null;
}

/** De ce nu e buna o lista Pirorock scrisa de om; null = e buna. */
export function valideazaPirorock(x: unknown): string | null {
  return valideazaPeMp(x, GROSIMI_PIROROCK, (g) => `${g} mm`, "grosime");
}
