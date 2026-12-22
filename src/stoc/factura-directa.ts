/**
 * Factura fara comanda (planul v2, Faza 6, D15): marfa cumparata direct, fara
 * sa fi trecut comanda prin aplicatie. Omul are doar factura in mana.
 *
 * Nu e un al doilea drum in stoc. Din randurile facturii se face o comanda
 * (trimisa, cu nota „din factura DM 26110457”) si receptia ei, iar intrarile le
 * socoteste tot `intrariDinReceptie`: aceeasi trecere kg → m², acelasi curs,
 * acelasi transport impartit pe linii. Asa, dupa salvare, returul, evidenta de
 * cumparari si ultimul pret al furnizorului merg fara nicio regula noua.
 *
 * Aceeasi regula ca la aviz (`aviz.ts`): modelul citeste, codul potriveste,
 * omul hotaraste. Un rand care nu se potriveste nu dispare: ramane cu „Alege
 * materialul” pana cand omul alege unul sau spune ca nu e de stoc.
 *
 * Pur, fara I/O: ruleaza la fel in pagina, pe server si in teste.
 */
import { articolDinDenumire, denumireComanda, kgPeMp } from "./produse.js";
import { articolAccesoriu, articolDin, cheieBaza, esteAnulata, formaArticol, type Articol, type Miscare } from "./registru.js";
import { produsDinDenumire, umAccesoriu } from "./accesorii.js";
import { umPotrivita, type CitireAviz, type LinieCitita } from "./aviz.js";
import {
  intrariPeAviz, stareComanda, valideazaReceptie, type Comanda, type DocumentIntrare, type PretPeUnitate, type Receptie,
} from "./comenzi.js";
import { numeFurnizor, PRETURI_FURNIZORI } from "./preturi-furnizori.js";
import type { Categorie } from "./necesar.js";

/**
 * Furnizorul cum scrie pe factura, pe numele din lista: „S.C. ISOLINE S.R.L.”
 * e Isoline. Evidenta de cumparari il scrie fara „S.C.”, deci `numeFurnizor`
 * singur nu l-ar recunoaste, iar aceeasi factura ar parea a altcuiva.
 */
export const furnizorCitit = (brut: string): string => numeFurnizor(brut.trim().replace(/^S\.?\s?C\.?\s+/i, ""));

/* --------------------------------------------- randurile, din citire */

/**
 * De ce sa se uite omul la un rand citit; lipsa = potrivit din denumire.
 * `dupa_denumire`: gasit in lista de produse a firmei dupa o denumire aproape
 * la fel, nu identica (`produsDinDenumire`).
 */
export type SemnRand = "de_ales" | "dupa_dimensiuni" | "dupa_denumire" | "alt_um" | "fara_um";

export interface RandFactura {
  id: string;
  /** Cum scrie pe factura; gol la randul adaugat de mana. */
  text: string;
  cantitateScrisa: number | null;
  um: string | null;
  /** Null = materialul inca neales. */
  articol: Articol | null;
  /** Pe document: kg la tabla, altfel ml sau m². Null = de scris. */
  cantitate: number | null;
  /** Pretul unitar fara TVA, in moneda facturii. */
  pret: number | null;
  /** Omul a spus ca nu e material de stoc (banda, suruburi): ramane in afara. */
  afara?: true;
  semn?: SemnRand;
}

const SISTEM_IN_TEXT: readonly [RegExp, string][] = [
  [/VATA|COCHILI/, "vata_minerala"], [/ELASTOMER|CAUCIUC|ARMAFLEX|K-?FLEX|KAIFLEX/, "elastomer"],
];

/**
 * Denumirea pe care n-o stie `articolDinDenumire` („COCHILII VATA CASERATE
 * 48/40”), dar care spune materialul, ø-ul si grosimea unui singur tub din
 * lista: se propune acela, iar omul e rugat sa verifice. Doua potriviri sau
 * niciuna: alege omul.
 */
function dupaDimensiuni(text: string, lista: readonly Articol[]): Articol | null {
  const t = text.toUpperCase();
  const sistem = SISTEM_IN_TEXT.find(([re]) => re.test(t))?.[1];
  if (!sistem) return null;
  const numere = (t.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replace(",", ".")));
  const gasite = new Map<string, Articol>();
  for (const a of lista) {
    if (a.sistem !== sistem || a.rand === null || a.grosime_mm === null || formaArticol(a) !== "tub") continue;
    // ø si grosimea sunt doua numere diferite de pe rand: „48/48” nu e ø48 cu 40 mm.
    const i = numere.indexOf(a.rand);
    if (i >= 0 && numere.some((n, j) => j !== i && n === a.grosime_mm)) gasite.set(cheieBaza(a), a);
  }
  return gasite.size === 1 ? articolDin([...gasite.values()][0]!) : null;
}

/**
 * Randurile facturii citite, fiecare cu materialul lui: intai denumirea
 * furnizorului (aceeasi citire ca la aviz), apoi dimensiunile fata de ce cere
 * santierul, apoi fata de restul materialelor cunoscute.
 */
export function randuriDinCitire(
  citire: Pick<CitireAviz, "linii">, necesar: readonly Articol[], cunoscute: readonly Articol[], id: () => string,
): RandFactura[] {
  return citire.linii.map((l) => potriveste(l, necesar, cunoscute, id()));
}

function potriveste(l: LinieCitita, necesar: readonly Articol[], cunoscute: readonly Articol[], id: string): RandFactura {
  const baza = {
    id, text: l.denumire, cantitateScrisa: l.cantitate, um: l.um?.trim() || null,
    pret: l.pret_unitar !== null && l.pret_unitar >= 0 ? l.pret_unitar : null,
  };
  const citit = articolDinDenumire(l.denumire) ?? (l.cod ? articolDinDenumire(l.cod) : null);
  // Fara marca, ca receptia pe o comanda din necesar: acelasi articol in stoc pe ambele drumuri.
  const articol = citit ? articolDin(citit) : dupaDimensiuni(l.denumire, necesar) ?? dupaDimensiuni(l.denumire, cunoscute);
  if (articol) return peIzolatie(baza, l.cantitate, articol, citit ? undefined : "dupa_dimensiuni");
  return dinLista(baza, l);
}

type BazaRand = Pick<RandFactura, "id" | "text" | "cantitateScrisa" | "um" | "pret">;

/** Randul pe un material de izolatie: unitatea de pe factura fata de a articolului. */
function peIzolatie(baza: BazaRand, cantitate: number, articol: Articol, semn?: SemnRand): RandFactura {
  const laKg = kgPeMp(articol) !== null;
  // Fara UM, tubul si placa au o singura unitate; tabla poate fi si kg, si m² (C-27).
  if (!baza.um && !laKg) return { ...baza, articol, cantitate, semn: semn ?? "fara_um" };
  if (!umPotrivita(baza.um, formaArticol(articol), laKg)) return { ...baza, articol, cantitate: null, semn: "alt_um" };
  return { ...baza, articol, cantitate, ...(semn ? { semn } : {}) };
}

/**
 * Denumirea pe care n-o citeste `articolDinDenumire`, cautata in lista de
 * produse a firmei (22 decembrie 2026): accesoriile (adeziv, banda, suruburi,
 * coturi PVC) intra in stoc pe denumirea lor si in unitatea de pe factura;
 * serviciile (transport, ambalaj, discount) raman in afara stocului.
 */
function dinLista(baza: BazaRand, l: LinieCitita): RandFactura {
  const gasit = produsDinDenumire(l.denumire) ?? (l.cod ? produsDinDenumire(l.cod) : null);
  if (!gasit) return { ...baza, articol: null, cantitate: l.cantitate, semn: "de_ales" };
  const semn = gasit.potrivire === "aproximativa" ? "dupa_denumire" as const : undefined;
  if (gasit.produs.fel === "serviciu") return { ...baza, articol: null, cantitate: l.cantitate, afara: true };
  // Izolatia din lista, scrisa pe factura putin altfel: articolul ei, nu un accesoriu.
  const izolatie = gasit.produs.izolatie ? articolDinDenumire(gasit.produs.denumire) : null;
  if (izolatie) return peIzolatie(baza, l.cantitate, articolDin(izolatie), semn);
  const um = umAccesoriu(baza.um);
  const articol = articolAccesoriu(gasit.produs.denumire, um ?? "buc");
  // Unitate scrisa, dar necunoscuta: cantitatea o scrie omul, in bucati.
  if (baza.um && !um) return { ...baza, articol, cantitate: null, semn: "alt_um" };
  return { ...baza, articol, cantitate: l.cantitate, ...(semn ? { semn } : !um ? { semn: "fara_um" as const } : {}) };
}

/**
 * Materialele pe care firma le-a cumparat vreodata (evidenta 2017–2026): lista
 * din care alege omul si pe o baza goala, unde nu exista inca niciun necesar.
 */
export function articoleDinEvidenta(): Articol[] {
  return Object.keys(PRETURI_FURNIZORI.preturi).map((cheie) => {
    const [sistem, forma, g, r] = cheie.split("|") as [string, string, string, string];
    const nr = (s: string): number | null => (s === "-" ? null : Number(s));
    return articolDin({ sistem, forma: forma as Categorie, grosime_mm: nr(g), rand: nr(r) });
  });
}

/* ------------------------------------------------ factura, comanda ei */

export interface LinieFactura {
  id: string;
  articol: Articol;
  /** Pe document: kg la tabla. */
  cantitate: number;
  pret: PretPeUnitate;
}

export interface FacturaDirecta {
  /** Id-ul comenzii care se face: din pagina, ca trimisa din nou sa nu se dubleze. */
  id: string;
  /** ISO. */
  creat: string;
  /** Santierul pentru care e marfa; lipsa = stocul general. */
  santier?: string;
  /** Unde a ajuns marfa: depozitul santierului sau centralul. */
  spre: string;
  firma: string;
  furnizor: string;
  document: DocumentIntrare & { tip: "factura" };
  curs?: number;
  transport?: PretPeUnitate;
  linii: LinieFactura[];
}

const numarDocument = (d: Pick<DocumentIntrare, "serie" | "numar">): string =>
  [d.serie?.trim(), d.numar.trim()].filter(Boolean).join(" ");

const rotunjit = (n: number): number => Math.round(n * 1000) / 1000;

/** Comanda pe care o presupune factura: cantitatile ei, in unitatea articolului, deja trimisa. */
export function comandaDinFactura(f: FacturaDirecta): Comanda {
  const nr = numarDocument(f.document);
  return {
    id: f.id, creat: f.creat, furnizor: furnizorCitit(f.furnizor), firma: f.firma, spre: f.spre,
    ...(f.santier ? { santier: f.santier } : {}),
    linii: f.linii.map((l) => {
      const kg = kgPeMp(l.articol);
      return {
        id: l.id, articol: l.articol,
        // Aceeasi rotunjire ca in `intrariDinReceptie`: comanda iese primita intreaga, nu „partial” cu 0,0004 m².
        cantitate: kg !== null ? rotunjit(l.cantitate / kg) : l.cantitate,
        pret: { ...l.pret, sursa: `factura ${nr}`, ...(f.curs ? { curs: f.curs } : {}) },
      };
    }),
    nota: `din factura ${nr}`, trimisa: f.creat,
  };
}

/** Receptia intregii facturi, pe comanda ei: intra in `intrariDinReceptie`, ca oricare alta. */
export function receptieDinFactura(f: FacturaDirecta): Receptie {
  return {
    comanda: comandaDinFactura(f), document: f.document,
    ...(f.curs ? { curs: f.curs } : {}), ...(f.transport ? { transport: f.transport } : {}),
    linii: f.linii.map((l) => ({ linie: l.id, cantitate: l.cantitate, pret: l.pret })),
  };
}

/* ------------------------------------------------------ verificarile */

/** „DM 26110457”, „dm26110457” si seria scrisa in numar sunt aceeasi factura; la fel zerourile din fata. */
function cheiNumar(d: Pick<DocumentIntrare, "serie" | "numar">): { intreg: string; cifre: string; cuSerie: boolean } {
  const m = /^([A-Z]*)0*(.*)$/.exec(`${d.serie ?? ""}${d.numar}`.toUpperCase().replace(/[^A-Z0-9]/g, ""))!;
  return { intreg: m[1]! + m[2]!, cifre: m[2]!, cuSerie: m[1] !== "" };
}

/**
 * Factura e deja in stoc, pe orice comanda: acelasi furnizor, aceeasi serie si
 * acelasi numar. Cand una din ele n-are serie scrisa, ajunge numarul: acelasi
 * furnizor nu da de doua ori acelasi numar. Intoarce intrarea gasita.
 */
export function facturaDejaTrecuta(
  miscari: readonly Miscare[], furnizor: string, d: Pick<DocumentIntrare, "serie" | "numar">,
): Miscare | null {
  const al = furnizorCitit(furnizor).toUpperCase();
  const k = cheiNumar(d);
  return miscari.find((m) => {
    if (m.tip !== "intrare" || m.anuleaza || m.document?.tip !== "factura" || furnizorCitit(m.furnizor ?? "").toUpperCase() !== al) return false;
    const x = cheiNumar(m.document);
    const aceeasi = x.intreg === k.intreg || (x.cifre === k.cifre && !(x.cuSerie && k.cuSerie));
    return aceeasi && !esteAnulata(m, miscari);
  }) ?? null;
}

/**
 * Comenzile la care furnizorul mai are ceva de adus sau de facturat. Factura
 * uneia din ele, trecuta aici, ar pune marfa a doua oara in stoc: omul e
 * intrebat inainte, dar nu e oprit (poate fi o cumparare in plus).
 */
export function comenziInAsteptare(comenzi: readonly Comanda[], miscari: readonly Miscare[], furnizor: string): Comanda[] {
  const al = furnizorCitit(furnizor).toUpperCase();
  if (!al) return [];
  return comenzi.filter((c) => {
    if (furnizorCitit(c.furnizor).toUpperCase() !== al) return false;
    const s = stareComanda(c, miscari);
    if (s === "trimisa" || s === "partial") return true;
    const avize = new Set(miscari.filter((m) => m.comanda?.id === c.id && m.document?.tip === "aviz").map((m) => m.document!.numar));
    return [...avize].some((a) => intrariPeAviz(c, miscari, a).length > 0);
  });
}

/** De ce nu se poate trece factura; null = se poate. */
export function valideazaFactura(f: FacturaDirecta, miscari: readonly Miscare[]): string | null {
  if (!f.furnizor.trim()) return "Scrie furnizorul de pe factură.";
  if (!f.document.numar.trim()) return "Scrie numărul facturii.";
  if (!/^\d{4}-\d{2}-\d{2}/.test(f.document.data)) return "Scrie data de pe factură.";
  if (f.santier && f.santier !== f.spre) return "Marfa unui șantier intră în depozitul lui.";
  if (f.linii.length === 0) return "Pune cel puțin un material de pe factură.";
  for (const l of f.linii) {
    if (!(Number.isFinite(l.cantitate) && l.cantitate > 0)) return `Scrie cantitatea la ${denumireComanda(l.articol)}.`;
    if (!(Number.isFinite(l.pret.valoare) && l.pret.valoare >= 0)) return `Scrie prețul la ${denumireComanda(l.articol)}.`;
  }
  const r = receptieDinFactura(f);
  // O cantitate care se rotunjeste la zero in stoc (0,001 kg de tabla) n-ar trece de baza.
  if (r.comanda.linii.some((l) => !(l.cantitate > 0))) return "O cantitate e prea mică pentru stoc.";
  const gresit = valideazaReceptie(r);
  if (gresit) return gresit;
  const deja = facturaDejaTrecuta(miscari, f.furnizor, f.document);
  if (deja) {
    return `Factura ${numarDocument(f.document)} de la ${furnizorCitit(f.furnizor)} e deja trecută, pe ${
      new Date(deja.data).toLocaleDateString("ro-RO", { timeZone: "Europe/Bucharest" })}. Nu am trecut-o a doua oară.`;
  }
  return null;
}
