/**
 * Completarile in masa din formularul situatiei si drumul lor inapoi (D21, plan
 * v2, Faza 5). „Tot restul” scria in toate casetele goale si nu se putea
 * intoarce: apasat din greseala, omul golea zeci de casete de mana.
 *
 * Fiecare completare tine minte, pe pozitie, ce era si ce a pus. Anularea pune
 * la loc exact ce era, dar numai unde a ramas ce a pus ea: o cifra corectata de
 * om dupa completare e a omului si nu se pierde.
 */
import { randuriSituatie, type PlanSantier, type Situatie } from "./situatii.js";

export interface PusInMasa {
  nr: number;
  /** Lipsa: caseta era goala. `NaN`: era scris ceva care nu e numar (textul il tine ecranul). */
  inainte?: number;
  dupa: number;
}

type Cantitati = Record<number, number>;

/** Ce a schimbat o completare, din cantitatile de dinainte si de dupa. */
export function schimbari(inainte: Readonly<Cantitati>, dupa: Readonly<Cantitati>): PusInMasa[] {
  return Object.entries(dupa)
    .filter(([nr, v]) => !Object.is(inainte[Number(nr)], v))
    .map(([nr, v]) => {
      const era = inainte[Number(nr)];
      return { nr: Number(nr), dupa: v, ...(era === undefined ? {} : { inainte: era }) };
    });
}

/** „Tot restul”: la pozitiile fara o cantitate scrisa, ce a mai ramas din oferta. */
export function cuTotRestul(plan: PlanSantier, s: Situatie): Cantitati {
  const cantitati = { ...s.cantitati };
  for (const x of randuriSituatie(plan, { ...s, cantitati: {} })) {
    if (x.rest > 0 && !(cantitati[x.poz.nr]! > 0)) cantitati[x.poz.nr] = x.rest;
  }
  return cantitati;
}

/** Cantitatile cu completarea intoarsa, si pozitiile puse la loc. */
export function faraCompletare(cantitati: Readonly<Cantitati>, puse: readonly PusInMasa[]): { cantitati: Cantitati; laLoc: number[] } {
  const out: Cantitati = { ...cantitati };
  const laLoc: number[] = [];
  for (const p of puse) {
    if (out[p.nr] !== p.dupa) continue;
    if (p.inainte === undefined) delete out[p.nr];
    else out[p.nr] = p.inainte;
    laLoc.push(p.nr);
  }
  return { cantitati: out, laLoc };
}
