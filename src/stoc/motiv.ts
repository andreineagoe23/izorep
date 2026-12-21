/**
 * Motivul unei ajustari, cum il vede omul (planul v2, D22). Firma a cerut
 * „Nejustificat” in loc de „Furat”: un rest care lipseste la numarat nu e o
 * acuzatie. In baza motivul ramane `furat`: miscarile nu se rescriu, iar
 * cifrele inchiderii se socotesc dupa el (`fluxuri`). Cuvantul se schimba doar
 * la afisare, deci si pe miscarile de dinainte.
 *
 * Ce scrie omul cu mana lui („furat de pe schela”) ramane cum l-a scris.
 */
const CHEIE = "furat";
export const NEJUSTIFICAT = "nejustificat";

export const motivAfisat = (motiv: string): string => (motiv.trim().toLowerCase() === CHEIE ? NEJUSTIFICAT : motiv);

/** Nota pusa de inchidere pana pe 21 decembrie 2026 se termina cu cheia motivului. */
export const notaAfisata = (nota: string): string =>
  nota.replace(/(închiderea șantierului: )furat$/, `$1${NEJUSTIFICAT}`);
