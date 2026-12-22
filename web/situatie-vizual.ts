/**
 * Ce s-a adaugat pe randurile formularului de situatie in Faza 5 a planului v2:
 * locul unde s-a executat (D16), avertismentul de material (D17) si anularea
 * completarilor in masa (D21). Pur, fara DOM; `santier-panou.ts` le pune pe
 * ecran si le reimprospateaza la fiecare tasta.
 */
import { cifra, numeArticol } from "./stoc-vizual.js";
import { umScurt } from "../src/stoc/registru.js";
import { esc } from "./ecrane/tip.js";
import { LUNGIME_LOC, propuneriLocuri } from "../src/lucrari/locuri.js";
import type { PusInMasa } from "../src/lucrari/completare.js";
import type { AvertismentMaterial } from "../src/lucrari/material-situatie.js";
import type { Potrivire } from "../src/lucrari/potrivire.js";
import type { PlanSantier, PozitiePlan, Situatie } from "../src/lucrari/situatii.js";

/** O completare in masa care se poate intoarce: ce a pus si cum era ecranul inainte. */
export interface Completare {
  /** Pe buton: „Anulează „Tot restul””. */
  eticheta: string;
  puse: PusInMasa[];
  /** Ce era scris in casete si nu era numar („12a”), ca sa revina exact cum era. */
  texte: Record<number, string>;
  /** Locul pus odata cu cantitatea, si ce era inainte la pozitia aceea. */
  loc?: { nr: number; inainte?: string; dupa: string };
  /** Randurile „De ales” de dinainte, cand completarea a luat unul. */
  dinPoze?: Potrivire;
}

export const ID_LOCURI = "locuri-propuse";

/** Propunerile, o data pe formular: aceleasi la fiecare caseta. */
export const listaLocuri = (plan: PlanSantier, s: Situatie): string =>
  `<datalist id="${ID_LOCURI}">${propuneriLocuri(plan, s).map((l) => `<option value="${esc(l)}"></option>`).join("")}</datalist>`;

const um = (a: AvertismentMaterial["articol"]): string => umScurt(a.um);

/** Un avertisment, cum il citeste omul. `scris`: cat e in caseta randului. */
export function textAvertisment(a: AvertismentMaterial, poz: Pick<PozitiePlan, "um">, scris: number): string {
  const q = (n: number): string => `${cifra(n)} ${um(a.articol)}`;
  const nume = numeArticol(a.articol).replace(/^./, (c) => c.toLowerCase());
  if (a.fel === "lipsa") {
    const pentru = a.pozitii.length === 1 ? `Pentru ${cifra(scris)}${poz.um ? ` ${poz.um}` : ""}` : "Pentru tot ce e scris în situație";
    const are = a.peSantier <= 0
      ? (a.dejaConsumat ? "pe șantier nu mai e deloc" : "pe șantier n-a venit încă")
      : `pe șantier ${a.dejaConsumat ? "mai sunt" : "au venit"} ${q(a.peSantier)}`;
    return `${pentru} trebuie ${q(a.trebuie)} de ${nume}; ${are}.`;
  }
  if (a.fel === "rest") return `Rămân ${q(a.ramane)} de ${nume}: îi muți în depozit sau pe alt șantier.`;
  return `Rămân pe șantier ${q(a.ramane)} de ${nume}, pentru ce mai e de executat.`;
}

/**
 * Avertismentele de sub o caseta. Legatura spre Materiale apare doar cand ce e
 * scris se tine singur in browser (situatia noua): altfel plecatul de pe pagina
 * ar pierde modificarile.
 */
export function avertismente(
  lista: readonly AvertismentMaterial[] | undefined, poz: Pick<PozitiePlan, "um">, scris: number, legatura?: string,
): string {
  return (lista ?? []).map((a) => `<p class="sit-avert"${a.fel === "pentru_restul" ? "" : ' data-ton="atentie"'}>${
    esc(textAvertisment(a, poz, scris))}${a.fel === "rest" && legatura
    ? ` <a class="legatura" href="${esc(legatura)}">Vezi materialele</a>` : ""}</p>`).join("");
}

/**
 * Randul de sub pozitie: unde s-a executat si avertismentele. Ascuns cat timp nu
 * e nimic scris la pozitie, ca formularul sa ramana scurt; la prima cifra apare.
 * La aprobare locul nu se mai scrie, doar se vede.
 */
export function randSub(
  poz: PozitiePlan, o: { scris: number; loc: string; blocat: boolean; averturi: string },
): string {
  const loc = o.blocat
    ? (o.loc ? `<p class="hint">Unde s-a executat: ${esc(o.loc)}</p>` : "")
    : `<label class="sit-loc"><span>Unde s-a executat</span><input name="loc-${poz.nr}" list="${ID_LOCURI}" value="${esc(o.loc)}"
        maxlength="${LUNGIME_LOC}" autocomplete="off" placeholder="de ex. centrală, etajul 1"
        aria-label="Unde s-a executat, poziția ${poz.nr}" /></label>`;
  return `<tr class="sit-sub" data-sub="${poz.nr}"${o.scris > 0 ? "" : " hidden"}><td colspan="3">${loc}<div data-avert="${poz.nr}" aria-live="polite">${o.averturi}</div></td></tr>`;
}

/** Drumul inapoi al ultimei completari; fara niciuna, nimic. */
export const butonAnulare = (c: Completare | undefined): string =>
  c ? `<button type="button" class="secundar" data-act="anuleaza-completarea">Anulează „${esc(c.eticheta)}”</button>` : "";
