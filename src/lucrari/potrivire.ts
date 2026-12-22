/**
 * Masuratorile din timpul lucrarii, puse pe pozitiile planului de santier.
 *
 * Pozele din carnet vin in doua momente (Andrei, 2 octombrie 2026): inainte de
 * oferta — la clientii din apropiere firma masoara si oferta se face din poze —
 * si in timpul lucrarii, cand spun ce s-a executat. Al doilea drum se termina
 * aici: randurile confirmate de om devin cantitatile unei situatii noi.
 *
 * Potrivirea nu are reguli proprii. Randurile din poze trec prin acelasi import
 * care a facut oferta (`executatDinMasuratori`), deci primesc aceleasi straturi,
 * pe aceleasi randuri din lista, ca pozitiile planului. Amprenta compara exact
 * asta: forma si, strat cu strat, materialul, grosimea si randul din lista.
 * Notatia nu conteaza — „DN50” din cererea clientului si „ø60” din carnet cad
 * pe acelasi rand.
 *
 * Cand acelasi material e pe mai multe pozitii (zone, etaje), decide zona
 * randului; daca nici ea nu alege una singura, alege omul. Nimic nu se pune
 * pe o pozitie ghicita.
 */
import { parseFoiBuffer } from "../import/parse-workbook.js";
import { proceseazaRegistru } from "../import/nucleu.js";
import { stocInMemorie } from "../import/memorie.js";
import type { Destinatie } from "../pricing/lists.js";
import { FARA_ZONA, dimensiuniComplete, type RandSantier } from "../santier/agrega.js";
import { bani } from "../pricing/engine.js";
import { spreCerere } from "../santier/spre-cerere.js";
import { registruCerere } from "../santier/registru.js";
import type { PlanSantier, PozitieNoua } from "./situatii.js";
import { aceeasiLucrare, amprenta } from "./amprenta.js";
import { adaugaLoc } from "./locuri.js";
import { cheieLoc } from "../santier/loc.js";

export { amprenta };

/** Un rand executat, citit din poze si trecut prin import. */
export interface RandExecutat {
  /** Textul randului, cum il vede omul („Izolatie conducta ø60 cu vata …”). */
  text: string;
  zona: string;
  um: "ml" | "buc";
  cantitate: number;
  amprenta: string | null;
  /** Pretul scris de om (euro) la un rand care nu e in oferta: devine „lucrare in plus” (D20). */
  pret?: number;
  /**
   * Pretul unitar din listele firmei, cum il da importul (la „preț dublu”, de
   * doua ori, ca la verificare). Lipsa = fara pret in liste. Doar pentru
   * rezumatul pozelor pentru oferta: oferta adevarata iese dupa verificare.
   */
  pretLista?: number;
}

/**
 * Randurile confirmate, prin acelasi import ca o cerere de oferta, pe tipul
 * ofertei din plan. Fara memoria de sabloane: ce a invatat ecranul de import
 * nu are voie sa schimbe ce s-a executat.
 */
export async function executatDinMasuratori(randuri: readonly RandSantier[], destinatie: Destinatie): Promise<RandExecutat[]> {
  const linii = spreCerere(randuri);
  // Aceleasi randuri, in aceeasi ordine: `spreCerere` le lasa afara pe cele fara cantitate.
  const surse = randuri.filter((r) => r.cantitate > 0);
  if (linii.length === 0) return [];
  const foi = await parseFoiBuffer(await registruCerere(linii, "Masuratori din timpul lucrarii"));
  const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), destinatie });
  const izolatie = rez.linii.filter((l) => l.extras.sistem !== null);
  // `spreCerere` scrie cate un rand de registru pe linie, in ordine, si fiecare
  // e citit determinist (`tests/santier.test.ts`): a i-a pozitie e a i-a linie.
  return linii.map((c, i) => ({
    text: c.text, zona: c.zona, um: c.um, cantitate: c.cantitate,
    ...(surse[i]?.pret !== undefined ? { pret: surse[i]!.pret } : {}),
    ...(izolatie[i]?.pret && izolatie[i]!.bruta.cantitate === c.cantitate
      ? { pretLista: Math.round(izolatie[i]!.pret!.pret_unitar * (surse[i]?.pret_dublu ? 2 : 1) * 100) / 100 } : {}),
    // „Altceva” (o piesa nenumita) n-are forma, iar fara forma amprenta e a
    // metrului: trei piese ar fi intrat ca trei metri de teava.
    amprenta: surse[i]?.element !== "alt" && izolatie[i] && izolatie[i]!.bruta.cantitate === c.cantitate ? amprenta(izolatie[i]!) : null,
  }));
}

export interface Potrivire {
  /** Cantitatea executata, pe numarul pozitiei din plan. */
  cantitati: Record<number, number>;
  /** Randurile puse pe o pozitie, cu numarul ei. */
  puse: { rand: RandExecutat; pozitie: number }[];
  /** Acelasi material pe mai multe pozitii, iar zona nu decide: alege omul. */
  deAles: { rand: RandExecutat; pozitii: number[] }[];
  /** Nu e in plan: lucrare in plus, sau citita altfel. Decide omul. */
  nepotrivite: RandExecutat[];
  /** Planul e facut inainte sa pastreze amprentele: nu se poate potrivi nimic. */
  planVechi: boolean;
}

/**
 * Pozitiile din plan pe care poate sta randul: niciuna (nu e in oferta), una,
 * sau mai multe cand acelasi material e in mai multe locuri si zona nu decide.
 */
export function pozitiiPentru(plan: PlanSantier, rand: Pick<RandExecutat, "amprenta" | "zona">): number[] {
  const candidati = plan.pozitii.filter((x) => aceeasiLucrare(x.amprenta, rand.amprenta));
  // Locul pe aceeasi forma de ambele parti: „ET. 1” din oferta e „Etaj 1” din carnet.
  const inZona = candidati.length > 1 ? candidati.filter((x) => x.zona && cheieLoc(x.zona) === cheieLoc(rand.zona)) : candidati;
  return (inZona.length > 0 ? inZona : candidati).map((x) => x.nr);
}

/** Planul de dinainte de amprente: nimic nu se poate potrivi, deci nici nu se poate spune ca ceva lipseste din el. */
export const ePlanVechi = (plan: PlanSantier): boolean => {
  const aleOfertei = plan.pozitii.filter((x) => !x.peste);
  return aleOfertei.length > 0 && aleOfertei.every((x) => x.amprenta === undefined);
};

export function potriveste(plan: PlanSantier, executat: readonly RandExecutat[]): Potrivire {
  const p: Potrivire = { cantitati: {}, puse: [], deAles: [], nepotrivite: [], planVechi: false };
  if (ePlanVechi(plan)) {
    return { ...p, nepotrivite: [...executat], planVechi: true };
  }
  for (const rand of executat) {
    const pozitii = pozitiiPentru(plan, rand);
    if (pozitii.length === 0) p.nepotrivite.push(rand);
    else if (pozitii.length === 1) pune(p, rand, pozitii[0]!);
    else p.deAles.push({ rand, pozitii });
  }
  return p;
}

function pune(p: Potrivire, rand: RandExecutat, nr: number): void {
  p.cantitati[nr] = Math.round(((p.cantitati[nr] ?? 0) + rand.cantitate) * 1000) / 1000;
  p.puse.push({ rand, pozitie: nr });
}

/**
 * Randurile fara pozitie, cu pretul scris de om, puse ca „lucrare in plus” la
 * pretul asta (D20). `adauga` face pozitia (o operatie, ca „Adauga o lucrare
 * care nu e in oferta”) si intoarce numarul ei, sau de ce nu s-a putut. Aceeasi
 * lucrare, la acelasi pret, e o singura pozitie, chiar pe doua zone, si o
 * regaseste pe cea adaugata deja: trimise de doua ori, pozele nu o dubleaza.
 * Fara pret, sau pe un plan vechi, randul ramane omului (`nepotrivite`).
 */
export function cuLucrariInPlus(plan: PlanSantier, p: Potrivire, adauga: (x: PozitieNoua) => number | string): { potrivire: Potrivire; erori: string[] } {
  if (p.planVechi) return { potrivire: p, erori: [] };
  const out: Potrivire = { ...p, cantitati: { ...p.cantitati }, puse: [...p.puse], nepotrivite: [] };
  const erori: string[] = [];
  const cheie = (x: { denumire: string; um: string; pretUnitar: number }): string => `${x.denumire}|${x.um}|${bani(x.pretUnitar)}`;
  const facute = new Map(plan.pozitii.filter((x) => x.peste).map((x) => [cheie(x), x.nr]));
  for (const rand of p.nepotrivite) {
    if (rand.pret === undefined) { out.nepotrivite.push(rand); continue; }
    const x: PozitieNoua = { denumire: rand.text, um: rand.um, pretUnitar: rand.pret, ...(rand.amprenta ? { amprenta: rand.amprenta } : {}) };
    const nr = facute.get(cheie(x)) ?? adauga(x);
    if (typeof nr === "string") { erori.push(nr); out.nepotrivite.push(rand); continue; }
    facute.set(cheie(x), nr);
    pune(out, rand, nr);
  }
  return { potrivire: out, erori: [...new Set(erori)] };
}

/** Zona scrisa in carnet e locul unde s-a executat (D16): pe fiecare pozitie, zonele randurilor ei. */
export function locuriDinPoze(p: Pick<Potrivire, "puse">): Record<number, string> {
  const out: Record<number, string> = {};
  for (const { rand, pozitie } of p.puse) {
    if (rand.zona === FARA_ZONA) continue;
    const loc = adaugaLoc(out[pozitie], rand.zona);
    if (loc) out[pozitie] = loc;
  }
  return out;
}

/** Ce scrie in coloana „Pret” a unui rand din carnet, pentru situatie. */
export type PretRand =
  /** Randul e o pozitie din plan: pretul ei, in euro, nu se scrie aici. */
  | { fel: "din_plan"; pozitie: number; pret: number; peste: boolean }
  /** Mai multe pozitii posibile: pretul vine dupa ce alege omul, in situatie. */
  | { fel: "de_ales"; pozitii: number[] }
  /** Nu e in plan: pretul il scrie omul, iar randul devine lucrare in plus. */
  | { fel: "in_plus" }
  /** Planul nu tine ce lucrare e fiecare pozitie: nu se poate spune nimic. */
  | { fel: "plan_vechi" };

/**
 * Pretul fiecarui rand complet, pe id-ul lui, prin aceeasi potrivire care pune
 * apoi randurile in situatie, deci ce se vede in tabel e ce se intampla.
 */
export async function preturiPeRanduri(plan: PlanSantier, randuri: readonly RandSantier[]): Promise<Map<string, PretRand>> {
  // Un rand fara diametru sau fara niciun strat nu e inca o lucrare: pretul apare cand e complet.
  // Tubulatura rectangulara e completa cu ambele laturi (si R la cot), cutia cu trei.
  const complete = randuri.filter((r) => r.cantitate > 0 && dimensiuniComplete(r) && (r.izolatie || r.jacheta));
  const vechi = ePlanVechi(plan);
  const executat = vechi ? [] : await executatDinMasuratori(complete, plan.destinatie as Destinatie);
  return new Map(complete.map((r, i): [string, PretRand] => {
    if (vechi) return [r.id, { fel: "plan_vechi" }];
    const pozitii = pozitiiPentru(plan, executat[i]!);
    if (pozitii.length === 0) return [r.id, { fel: "in_plus" }];
    if (pozitii.length > 1) return [r.id, { fel: "de_ales", pozitii }];
    const poz = plan.pozitii.find((x) => x.nr === pozitii[0])!;
    return [r.id, { fel: "din_plan", pozitie: poz.nr, pret: poz.pretUnitar, peste: !!poz.peste }];
  }));
}
