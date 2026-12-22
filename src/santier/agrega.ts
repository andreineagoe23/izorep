import type { Element, Izolatie, Jacheta, TermenPoza } from "./schema.js";
import { numeLoc } from "./loc.js";

/**
 * Din termenii cititi de model, randurile pe care le confirma omul.
 *
 * Un rand = o zona, un diametru, aceleasi straturi, acelasi element. Cantitatea
 * e suma termenilor, fiecare inmultit cu multiplicatorul grupului lui („× 2").
 * Termenii raman pe rand, ca omul sa vada de unde vine suma: „6 + 4 + 2 CT".
 */
export interface RandSantier {
  /** Stabil cat timp nu se schimba cheia: aceeasi zona, diametru, straturi, element. */
  id: string;
  zona: string;
  /** La tubulatura rectangulara: latura A, in mm. */
  diametru_valoare: number | null;
  diametru_tip: "exterior" | "DN" | "rectangular" | null;
  /**
   * Latura B a tubulaturii rectangulare (A × B, ca in oferta). Optional: paginile
   * salvate inainte de 22 decembrie 2026 (IndexedDB, `masuratoare` pe server)
   * nu-l au, iar acolo nimic nu e rectangular.
   */
  latura_b_mm?: number | null;
  /** A treia latura a cutiei plenum / schimbatorului (A × B × C). Optional, ca latura B. */
  latura_c_mm?: number | null;
  /** „R=1,8” la cotul rectangular: lungimea unui cot, in metri, socotita ca metri de tubulatura. */
  lungime_cot_m?: number | null;
  izolatie: Izolatie | null;
  grosime_mm: number | null;
  jacheta: Jacheta | null;
  element: Element;
  /** Scris pe foaie „(pret dublu)”: oferta il ia dublu; se vede ca nota pe rand, nu ca o coloana. */
  pret_dublu: boolean;
  /**
   * Pretul unitar scris de om, in euro, la un rand care nu e in oferta
   * santierului: randul devine „lucrare in plus” la pretul asta (D20). Al
   * randurilor din oferta vine din plan si nu se tine aici.
   */
  pret?: number;
  cantitate: number;
  termeni: { text: string; cantitate: number; multiplicator: number; nesigur: boolean }[];
  /** Macar un termen e nesigur: omul trebuie sa se uite la poza. */
  nesigur: boolean;
  /**
   * Randul n-avea antet pe pagina lui: locul e al paginii de dinainte, pus de
   * `continuaLocurile`, si se socoteste din nou cand se schimba ordinea paginilor.
   */
  zona_continuata?: boolean;
  /**
   * Straturile nu erau scrise pe rand si nici in antetul lui: sunt ale locului
   * numit aici (acelasi loc, de pe alta pagina, sau locul de dinainte). Pleaca
   * cand omul schimba straturile.
   */
  straturi_de_la?: string;
}

export type CampuriRand = Omit<RandSantier, "id" | "cantitate" | "termeni" | "nesigur" | "pret" | "zona_continuata" | "straturi_de_la">;

/** Randurile fara antet pe foaie. */
export const FARA_ZONA = "Fără zonă";

export const esteRectangular = (r: Pick<CampuriRand, "diametru_tip">): boolean => r.diametru_tip === "rectangular";

/**
 * Laturile A × B, cea mare intai: 500 × 300 si 300 × 500 sunt aceeasi
 * tubulatura (acelasi perimetru, acelasi pret), scrise in alta ordine.
 */
export function laturi(r: Pick<CampuriRand, "diametru_tip" | "diametru_valoare" | "latura_b_mm">): [number, number] | null {
  if (!esteRectangular(r) || r.diametru_valoare === null || r.latura_b_mm == null) return null;
  return r.diametru_valoare >= r.latura_b_mm ? [r.diametru_valoare, r.latura_b_mm] : [r.latura_b_mm, r.diametru_valoare];
}

/** Cutia plenum si schimbatorul: trei laturi, pe bucata, oricare ar fi notatia citita. */
export const esteCutie = (r: Pick<CampuriRand, "element">): boolean => r.element === "plenum" || r.element === "schimbator";

/** Cotul de tubulatura rectangulara: are nevoie de R (lungimea lui), altfel n-are pret. */
export const esteCotRectangular = (r: Pick<CampuriRand, "diametru_tip" | "element">): boolean => esteRectangular(r) && r.element === "cot";

/** Laturile cutiei, de la cea mai mare: 500 × 300 × 200 e aceeasi cutie in orice ordine. */
export function laturiCutie(r: Pick<CampuriRand, "diametru_valoare" | "latura_b_mm" | "latura_c_mm">): [number, number, number] | null {
  const v = [r.diametru_valoare, r.latura_b_mm ?? null, r.latura_c_mm ?? null];
  if (v.some((x) => x === null)) return null;
  return (v as number[]).sort((a, b) => b - a) as [number, number, number];
}

/** Dimensiunile randului sunt scrise toate: diametrul, A × B (si R la cot) sau A × B × C. */
export function dimensiuniComplete(r: Omit<CampuriRand, "zona">): boolean {
  if (esteCutie(r)) return laturiCutie(r) !== null;
  if (esteRectangular(r)) return laturi(r) !== null && (r.element !== "cot" || (r.lungime_cot_m ?? 0) > 0);
  return r.diametru_valoare !== null;
}

/** Cheia unui rand, fara zona. Si pentru comparatia cu referinta. */
export function cheieElement(r: Omit<CampuriRand, "zona">): string {
  // Rectangularul are doua laturi in cheie, deci 500 × 300 nu cade pe ø500;
  // teava rotunda pastreaza cheia de dinainte (referinta Ecoterm, scorul).
  // Coturile cu alt R sunt alte randuri; cutia are cele trei laturi.
  const l = esteRectangular(r) ? laturi(r) : null;
  const c = esteCutie(r) ? laturiCutie(r) : null;
  const dim = esteCutie(r) ? ["cutie", c ? c.join("x") : `${r.diametru_valoare ?? "-"}x${r.latura_b_mm ?? "-"}x${r.latura_c_mm ?? "-"}`]
    : esteRectangular(r) ? ["rect", l ? `${l[0]}x${l[1]}` : `${r.diametru_valoare ?? "-"}x${r.latura_b_mm ?? "-"}`,
      ...(r.element === "cot" ? [`R${r.lungime_cot_m ?? "-"}`] : [])]
    : [r.diametru_tip ?? "-", r.diametru_valoare ?? "-"];
  return [
    ...dim, r.izolatie ?? "-", r.grosime_mm ?? "-",
    r.jacheta ?? "-", r.element, r.pret_dublu ? "dublu" : "simplu",
  ].join("|");
}

export const cheieRand = (r: CampuriRand): string => `${r.zona}|${cheieElement(r)}`;

/** Doua zecimale, ca 1,50 × 2 sa dea 3 si nu 3,0000000004. */
const rotunjeste = (n: number): number => Math.round(n * 100) / 100;

export function agrega(termeni: readonly TermenPoza[]): RandSantier[] {
  const randuri = new Map<string, RandSantier>();
  for (const t of termeni) {
    const cutie = esteCutie(t);
    const campuri: CampuriRand = {
      // „PROMENADA AMERO / PARTER (VT 30)” si „Parter” sunt acelasi loc: aceeasi zona, acelasi rand.
      zona: numeLoc(t.zona) || FARA_ZONA,
      diametru_valoare: t.diametru_valoare,
      // Cutia are laturi, nu diametru: notatia citita (ø, DN) nu conteaza.
      diametru_tip: cutie ? "rectangular" : t.diametru_tip,
      // Latura B doar pe rectangular: un model care o pune si pe ø60 n-are voie sa rupa randul in doua.
      latura_b_mm: t.diametru_tip === "rectangular" || cutie ? t.latura_b_mm ?? null : null,
      latura_c_mm: cutie ? t.latura_c_mm ?? null : null,
      lungime_cot_m: t.diametru_tip === "rectangular" && t.element === "cot" ? t.lungime_cot_m ?? null : null,
      izolatie: t.izolatie,
      // Grosimea fara izolatie n-are sens: „doar Al" nu are strat de vata.
      grosime_mm: t.izolatie ? t.grosime_mm : null,
      jacheta: t.jacheta,
      element: t.element,
      pret_dublu: t.pret_dublu,
    };
    const id = cheieRand(campuri);
    const multiplicator = t.multiplicator > 0 ? t.multiplicator : 1;
    const rand = randuri.get(id) ?? { ...campuri, id, cantitate: 0, termeni: [], nesigur: false };
    rand.cantitate = rotunjeste(rand.cantitate + t.cantitate * multiplicator);
    rand.termeni.push({ text: t.text, cantitate: t.cantitate, multiplicator, nesigur: t.nesigur });
    rand.nesigur ||= t.nesigur;
    randuri.set(id, rand);
  }
  return [...randuri.values()];
}

/**
 * Randurile de pe mai multe pagini, unite pe loc si element: parterul scris pe
 * doua foi e un singur rand cu suma lor. Termenii raman toti, ca formula sa
 * arate de unde vine suma. Ordinea e a primei aparitii.
 */
export function unesteRanduri(randuri: readonly RandSantier[]): RandSantier[] {
  const out = new Map<string, RandSantier>();
  for (const r of randuri) {
    const k = cheieRand(r);
    const v = out.get(k);
    if (!v) { out.set(k, { ...r, termeni: [...r.termeni] }); continue; }
    v.cantitate = rotunjeste(v.cantitate + r.cantitate);
    v.termeni.push(...r.termeni);
    v.nesigur ||= r.nesigur;
    if (v.pret === undefined && r.pret !== undefined) v.pret = r.pret;
  }
  return [...out.values()];
}

const cifra = (n: number): string => n.toLocaleString("ro-RO", { maximumFractionDigits: 2 });

/** De unde vine suma, pe intelesul omului: „6 + 14 + 10", „(40 + 1) × 2". */
export function formula(r: Pick<RandSantier, "termeni">): string {
  const grupuri = new Map<number, number[]>();
  for (const t of r.termeni) grupuri.set(t.multiplicator, [...(grupuri.get(t.multiplicator) ?? []), t.cantitate]);
  return [...grupuri.entries()].map(([m, c]) => {
    const suma = c.map(cifra).join(" + ");
    if (m === 1) return suma;
    return `${c.length > 1 ? `(${suma})` : suma} × ${cifra(m)}`;
  }).join(" + ");
}
