/**
 * Lista Conlit: protecția la foc a tubulaturii (desfumare, ventilație), în €/m²,
 * pe clasa de rezistență la foc (demo-ul din 16 noiembrie 2026, N7;
 * `docs/plan-v1.md`, Etapa 2).
 *
 * Firma: „lista Conlit (EI60, EI120, EI180), doar la tubulatura de desfumare /
 * rectangulară, cu prețuri schimbate des de furnizor”, iar prețurile le schimbă
 * ei din aplicație. Lista furnizorului n-a venit; singurul preț semnat e EI60,
 * 48 €/m² (Oferta 27.04.2026, NISAL, „Entrauchungskanal … EI60 … vată 60 mm”).
 * De aceea lista pornește cu EI60 = 48, iar EI120 și EI180 goale: un rând pe o
 * clasă fără preț iese „Fără preț”, cu prețul de mână, până completează firma.
 *
 * Grosimea nu intră în preț (hotărât de noi, 30 noiembrie 2026): Conlit la 60 mm
 * pe toate clasele când rândul nu scrie altfel; grosimea mută doar suprafața pe
 * metru la tubulatura dată în metri.
 *
 * Pur: lista vine ca argument (din bază, prin server; pe linkul demo, implicita).
 */
export const CLASE_EI = ["60", "120", "180"] as const;
/** `lista_preturi.sistem` pe care stă lista Conlit în bază. */
export const SISTEM_CONLIT = "protectie_foc";
export type ClasaEI = (typeof CLASE_EI)[number];

/**
 * O lista de protectie la foc pe m², pe trepte: clasa EI la Conlit, grosimea
 * placii la Pirorock (`pirorock.ts`). Aceeasi forma, acelasi drum prin server
 * si prin Setari, ca un card sa le tina pe amandoua.
 */
export interface ListaPeMp<K extends string> {
  /** De la ce zi se aplică, `YYYY-MM-DD`. */
  valabil: string;
  /** €/m² fără TVA, pe treaptă; null = firma n-a dat încă prețul. */
  pe_mp: Record<K, number | null>;
  /** Lista de pornire, nescrisă încă de firmă. */
  implicita?: true;
}

export type ListaConlit = ListaPeMp<ClasaEI>;

export const CONLIT_IMPLICIT: ListaConlit = {
  valabil: "2026-04-27",
  pe_mp: { 60: 48, 120: null, 180: null },
  implicita: true,
};

/**
 * Clasa scrisă pe rând, în minute: „EI60”, „EI 120”, „EI-180 min”, și la
 * desfumare „E600 120” sau „E600 2h” (SRU Craiova, EN 12101-7: ore, nu minute),
 * sau durata lângă material, „Conlit 60 min” (Sun Plaza).
 * Null când rândul n-o scrie.
 */
export function clasaEI(text: string): string | null {
  const ore = /\bE(?:I|\d{3})\s?-?\s?(\d)\s?h\b/i.exec(text)?.[1];
  if (ore) return String(Number(ore) * 60);
  const ei = /\bE(?:I|\d{3})\s?-?\s?(\d{2,3})(?!\d)/i.exec(text)?.[1];
  if (ei) return ei;
  // „Conlit 60 min”, „Techrock 120 min” (Sun Plaza): durata scrisă lângă material.
  return /(?:conlit|techrock|p[iy]rorock)\D{0,20}?\b(30|60|90|120|180|240)\s?min/i.exec(text)?.[1] ?? null;
}

/** Prețul pe m² al clasei din listă; null când lista n-o are (sau n-are preț pe ea). */
export function pretConlit(lista: ListaConlit, clasa: string): number | null {
  return (CLASE_EI as readonly string[]).includes(clasa) ? lista.pe_mp[clasa as ClasaEI] : null;
}

/**
 * De ce nu e buna o lista pe m² scrisa de om; null = e buna. `eticheta` spune
 * treapta in cuvinte („EI60”, „40 mm”), `treapta` ce lipseste in mesajul final.
 */
export function valideazaPeMp<K extends string>(
  x: unknown, trepte: readonly K[], eticheta: (k: K) => string, treapta: string,
): string | null {
  if (!x || typeof x !== "object") return "Lista nu e scrisă.";
  const l = x as Partial<ListaPeMp<K>>;
  if (typeof l.valabil !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(l.valabil) || Number.isNaN(Date.parse(l.valabil))) {
    return "Scrie data de la care se aplică prețurile.";
  }
  if (!l.pe_mp || typeof l.pe_mp !== "object") return "Lista n-are prețuri.";
  for (const c of trepte) {
    const v = (l.pe_mp as Record<string, unknown>)[c];
    if (v === null) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 10_000) {
      return `Prețul la ${eticheta(c)} trebuie să fie un număr mai mare ca 0, sau gol.`;
    }
  }
  if (trepte.every((c) => l.pe_mp![c] === null)) return `Scrie prețul măcar la o ${treapta}.`;
  return null;
}

/** De ce nu e bună o listă Conlit scrisă de om; null = e bună. */
export function valideazaConlit(x: unknown): string | null {
  return valideazaPeMp(x, CLASE_EI, (c) => `EI${c}`, "clasă");
}
