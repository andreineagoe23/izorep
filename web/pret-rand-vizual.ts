/**
 * Coloana „Preț (€)” a pozelor pentru situatie (D20, plan v2, Faza 5), in locul
 * casetei „Preț dublu”: pretul vine din pozitia gasita in oferta santierului si
 * nu se scrie; doar randul care nu e in oferta primeste pretul de la om si
 * devine „lucrare in plus”. Pur, fara DOM.
 *
 * In euro si la ofertele in lei, ca „Adauga o lucrare care nu e in oferta”: planul
 * tine preturile in euro, iar un pret in lei trecut in euro si inapoi ar iesi cu
 * un ban altfel decat l-a scris omul.
 */
import type { PretRand } from "../src/lucrari/potrivire.js";
import type { RandSantier } from "../src/santier/agrega.js";
import { celulaNumar } from "./celula.js";
import { esc, nr } from "./ecrane/tip.js";

/** Pretul se cauta (importul ruleaza): randul e complet, dar raspunsul n-a venit. */
export type PretAratat = PretRand | "se_cauta" | undefined;

/** Continutul celulei; `cine` e randul, pentru numele accesibil. */
export function celulaPret(r: RandSantier, pret: PretAratat, cine: string, date: { pag: string; rand: string }): string {
  if (pret === undefined) return `<span class="hint">—</span>`;
  if (pret === "se_cauta") return `<span class="hint">se caută…</span>`;
  const nota = (t: string): string => `<span class="hint sant-pret-nota">${esc(t)}</span>`;
  switch (pret.fel) {
    case "din_plan": return `<b>${nr(pret.pret, 2)}</b>${nota(`poziția ${pret.pozitie}${pret.peste ? ", în plus" : ""}`)}`;
    case "de_ales": return nota("alegi poziția în situație");
    case "plan_vechi": return nota("se pune în situație");
    case "in_plus": return `${celulaNumar({ ed: "pret", valoare: r.pret ?? null, eticheta: `Prețul unitar în euro, ${cine}`, gol: "scrie", date })}${
      nota(r.pret === undefined ? "nu e în ofertă" : "lucrare în plus")}`;
  }
}

/** Cate randuri raman fara pret, deci nu intra singure in situatie. */
export const randuriFaraPret = (randuri: readonly RandSantier[], preturi: ReadonlyMap<string, PretRand>): number =>
  randuri.filter((r) => preturi.get(r.id)?.fel === "in_plus" && r.pret === undefined).length;
