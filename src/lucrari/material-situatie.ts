/**
 * Materialul fata de executat, la fiecare tasta (D17, plan v2, Faza 5): cat
 * scrie omul in situatie, cat material cere asta si cat e pe santier.
 *
 * Nu are socoteala lui: ce trebuie e consumul pe care l-ar scrie situatia
 * aprobata asa (`consumDinSituatie`, cu pierderea la croit), iar ce e pe santier
 * e soldul lui (`stocSantier`), din care consumul situatiilor de dinainte a
 * iesit deja. Deci avertismentul spune exact ce s-ar vedea dupa aprobare.
 *
 * Doar spune, nu opreste salvarea: pe santier se lucreaza uneori inainte ca
 * intrarea sa fie trecuta.
 */
import { articolDin, cheieBaza, type Articol, type Miscare } from "../stoc/registru.js";
import { consumDinSituatie } from "../stoc/consum.js";
import type { MaterialNecesar } from "../stoc/necesar.js";
import { stocSantier } from "./inchidere.js";
import type { PlanSantier, Situatie } from "./situatii.js";

/** Sub un metru (sau un m²) ramas nu se spune nimic: e rotunjirea la bax, nu material de mutat. */
export const PRAG_REST = 1;

export interface AvertismentMaterial {
  /**
   * `lipsa`: executatul cere mai mult decat e pe santier. `rest`: pozitiile care
   * folosesc materialul s-au terminat si el a ramas. `pentru_restul`: ramane
   * material, iar oferta mai are de executat cu el (informatie, nu problema).
   */
  fel: "lipsa" | "rest" | "pentru_restul";
  articol: Articol;
  /** Cat cere situatia asta. */
  trebuie: number;
  /** Cat e pe santier acum. */
  peSantier: number;
  /** Cat ramane dupa ea (la `rest` si `pentru_restul`). */
  ramane: number;
  /** Din material a mai iesit ceva (consum, transfer, inventar): „mai sunt”, nu „au venit”. */
  dejaConsumat: boolean;
  /** Pozitiile din situatie care il folosesc: la mai multe, „ce e scris in situatie”, nu metrii unui rand. */
  pozitii: number[];
}

const doi = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Avertismentele situatiei, pe numarul pozitiei sub care se arata. Un material
 * apare o singura data, desi tabla e pe toate pozitiile: la lipsa, pe pozitia
 * la care nu mai ajunge (in ordinea planului); la rest, pe ultima care il
 * foloseste. Altfel aceeasi lipsa ar sta sub zeci de casete.
 *
 * Un santier fara nicio miscare nu primeste nimic: firma nu-i tine materialul
 * in aplicatie, iar „n-a venit” sub fiecare rand ar fi fals.
 */
export function avertismenteMaterial(
  plan: PlanSantier, s: Situatie, materiale: readonly MaterialNecesar[], miscari: readonly Miscare[],
): Map<number, AvertismentMaterial[]> {
  const out = new Map<number, AvertismentMaterial[]>();
  const stoc = stocSantier(miscari, plan.id);
  if (!miscari.some((m) => m.spre === plan.id || m.din === plan.id)) return out;

  const cantitati = Object.fromEntries(Object.entries(s.cantitati).filter(([, v]) => Number.isFinite(v) && v > 0));
  const cuCeva = plan.pozitii.filter((p) => (cantitati[p.nr] ?? 0) > 0).map((p) => p.nr);
  if (cuCeva.length === 0) return out;
  const scrisa = { ...s, cantitati };
  const cuEa: PlanSantier = { ...plan, situatii: [...plan.situatii.filter((x) => x.nr < s.nr), scrisa] };
  const cere = new Map<string, number>();
  for (const x of consumDinSituatie(cuEa, materiale, miscari, scrisa)) {
    const k = cheieBaza(x.articol);
    cere.set(k, doi((cere.get(k) ?? 0) + x.cantitate));
  }
  const executat = (nr: number): number => cuEa.situatii.reduce((t, x) => t + (x.cantitati[nr] ?? 0), 0);

  const vazute = new Set<string>();
  for (const m of materiale) {
    if (vazute.has(m.cheie) || m.alClientului || m.manual) continue;
    vazute.add(m.cheie);
    const ale = new Map(m.pePozitie.map((x) => [x.pozitie, x.peUnitate]));
    const pozitii = cuCeva.filter((nr) => ale.has(nr));
    if (pozitii.length === 0) continue;
    const trebuie = cere.get(m.cheie) ?? 0;
    const peSantier = doi(stoc.filter((x) => cheieBaza(x.articol) === m.cheie).reduce((t, x) => t + x.cantitate, 0));
    const ramane = doi(peSantier - trebuie);
    const pune = (nr: number, fel: AvertismentMaterial["fel"]): void => {
      out.set(nr, [...(out.get(nr) ?? []), {
        fel, articol: articolDin(m), trebuie, peSantier, ramane, pozitii,
        dejaConsumat: miscari.some((x) => cheieBaza(x.articol) === m.cheie && (x.din === plan.id || (x.tip === "ajustare" && x.spre === plan.id))),
      }]);
    };
    // Un ban de rotunjire (necesarul e la doua zecimale) nu e lipsa.
    if (ramane < -0.05) {
      // Pe rand, in ordinea planului, fiecare pozitie ia din material cat cere ea:
      // prima la care nu mai ajunge poarta avertismentul.
      const greutate = (nr: number): number => ale.get(nr)! * cantitati[nr]!;
      const total = pozitii.reduce((t, nr) => t + greutate(nr), 0);
      let luat = 0;
      const unde = pozitii.find((nr) => (trebuie * (luat += greutate(nr))) / total > peSantier + 0.05);
      pune(unde ?? pozitii.at(-1)!, "lipsa");
      continue;
    }
    if (ramane < PRAG_REST) continue;
    const terminate = plan.pozitii.filter((p) => ale.has(p.nr)).every((p) => executat(p.nr) >= p.cantitate - 1e-9);
    if (terminate) { pune(pozitii.at(-1)!, "rest"); continue; }
    // Doar la tuburi: au diametrul randului, deci cifra spune ceva despre el. Tabla si placile sunt pe toata lucrarea.
    if (m.rand !== null) pune(pozitii.at(-1)!, "pentru_restul");
  }
  return out;
}
