/**
 * Lista de produse a firmei (22 decembrie 2026): denumirile din
 * `Denumiri_produse_RADOIA_ISORAD_2025.xlsx`, adica tot ce a cumparat firma,
 * cu denumirea furnizorului. Pe factura, langa izolatie vin si accesoriile
 * („ADEZIV ARMAFLEX 520 2,5 L”, „BANDA ALU COROPLAST 912 SE 75 X 50”, „COTURI
 * PVC 90° S 30 X 60”), pe care `articolDinDenumire` nu le stie: se cauta aici.
 *
 * Potrivirea e pe denumirea normalizata (`cheieDenumire`): fara diacritice, cu
 * majuscule, numerele fara zerourile din fata si cu punct zecimal, „X”, „*” si
 * „×” acelasi separator, fara grade si punctuatie. Aceeasi cheie = acelasi
 * produs, ales singur. O denumire aproape la fel (aceleasi numere, aproape
 * aceleasi cuvinte) si o singura candidata: propusa, de verificat. Altfel,
 * alege omul.
 *
 * Variantele unite de firma (foaia „Variante unite”) trec pe denumirea pastrata.
 * Serviciile (transport, ambalaj, discount, palet) nu sunt de stoc.
 *
 * Regenerat cu `npx tsx scripts/denumiri-produse.ts`. Pur, fara I/O.
 */
import LISTA from "../../data/referinte/denumiri-produse.json" with { type: "json" };
import { articolDinDenumire } from "./produse.js";
import type { UmAccesoriu } from "./registru.js";

/* ------------------------------------------------------- normalizarea */

/** Cuvintele si numerele denumirii, normalizate. */
function bucati(s: string): string[] {
  // „30µ”: micro devine U inainte de majuscule (altfel ajunge Μ grecesc). „90⁰, 18/15”: gradul nu e zecimala.
  const t = s.replace(/[µμ]/g, "u").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
    .replace(/[⁰°º˚]/g, " ").replace(/³/g, "3").replace(/²/g, "2")
    .replace(/(\d),(?=\d)/g, "$1.").replace(/[×*]/g, " X ");
  const brute = t.match(/\d+(?:\.\d+)?|[A-Z]+/g) ?? [];
  const out: string[] = [];
  brute.forEach((b, i) => {
    if (/^\d/.test(b)) { out.push(String(Number(b))); return; }
    // „50MMX50M”: separatorul lipit de unitate, intre doua numere.
    if (b.length > 1 && b.endsWith("X") && /^\d/.test(brute[i - 1] ?? "") && /^\d/.test(brute[i + 1] ?? "")) {
      out.push(b.slice(0, -1), "X");
      return;
    }
    out.push(b);
  });
  return out;
}

/** „ARMAFLEX ACE Plus Tubes 06 X 22” si „ARMAFLEX ACE PLUS TUBES 06X22” au aceeasi cheie. */
export const cheieDenumire = (s: string): string => bucati(s).join(" ");

/* ------------------------------------------------------------ catalogul */

export type FelProdus = "produs" | "serviciu";

export interface ProdusCatalog {
  /** Cum scrie in lista firmei (denumirea pastrata). */
  denumire: string;
  cheie: string;
  /** Serviciul (transport, ambalaj, discount) nu intra in stoc. */
  fel: FelProdus;
  /** O citeste deja `articolDinDenumire`: e izolatie pe dimensiuni, nu accesoriu. */
  izolatie: boolean;
}

const SERVICIU = /^(ALTE SERVICII|SERVICII|AMBALAJ|DISCOUNT|SKONTO|PALET\b|REFACTURARE|TAXA|TRANSPORT)/;

interface Index {
  produse: ProdusCatalog[];
  dupaCheie: Map<string, ProdusCatalog>;
}

let index: Index | null = null;
function catalog(): Index {
  if (index) return index;
  const lista = LISTA as { produse: string[]; variante: Record<string, string> };
  const produse = lista.produse.map((denumire): ProdusCatalog => {
    const cheie = cheieDenumire(denumire);
    return { denumire, cheie, fel: SERVICIU.test(cheie) ? "serviciu" : "produs", izolatie: articolDinDenumire(denumire) !== null };
  });
  const dupaCheie = new Map<string, ProdusCatalog>();
  for (const p of produse) if (!dupaCheie.has(p.cheie)) dupaCheie.set(p.cheie, p);
  for (const [dublura, pastrata] of Object.entries(lista.variante)) {
    const p = dupaCheie.get(cheieDenumire(pastrata));
    const k = cheieDenumire(dublura);
    if (p && !dupaCheie.has(k)) dupaCheie.set(k, p);
  }
  index = { produse, dupaCheie };
  return index;
}

/** Produsele de ales de mana: fara izolatia citita pe dimensiuni (aceea are articolul ei) si fara servicii. */
export const produseDeAles = (): readonly ProdusCatalog[] => catalog().produse.filter((p) => !p.izolatie && p.fel === "produs");

/** Toate denumirile din lista, cu serviciile. */
export const produseCatalog = (): readonly ProdusCatalog[] => catalog().produse;

/* -------------------------------------------------------------- potrivirea */

export interface PotrivireProdus {
  produs: ProdusCatalog;
  /** Exacta = aceeasi denumire normalizata (sau o varianta unita de firma). */
  potrivire: "exacta" | "aproximativa";
}

const eNumar = (b: string): boolean => /^\d/.test(b);

/** Distanta de editare, oprita peste 1: doar „ALUMINU” fata de „ALUMINIU”. */
function aproapeEgale(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Cat de aproape sunt cuvintele (0–1): cele comune, din cate are denumirea mai lunga. */
function asemanare(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  const ramase = [...b];
  let comune = 0;
  for (const x of a) {
    const j = ramase.findIndex((y) => aproapeEgale(x, y));
    if (j >= 0) { comune++; ramase.splice(j, 1); }
  }
  return comune / Math.max(a.length, b.length);
}

/** Pragul potrivirii aproximative: trei cuvinte din patru, cu toate numerele la fel. */
const PRAG = 0.75;

/** Unitatile lipite de un numar („75MM X 50M”, „2,5 L”): nu deosebesc doua produse, doar scrierea. */
const UNITATE = new Set(["MM", "CM", "M", "ML", "MP", "M2", "KG", "G", "GR", "L", "LT", "BUC", "BUCX", "ROLA", "RL", "ROL", "MY", "MIC", "U"]);
const SINONIM: Record<string, string> = { ALUMINIU: "ALU", ALUMINIUM: "ALU", ALUM: "ALU", AL: "ALU", RANF: "RANFORSATA" };

/**
 * Cheia de comparat (22 decembrie 2026, BANDA ALU.COROPLAST 930SE 75x50 de pe
 * Render): fara unitatea de dupa un numar, cu „aluminiu” = „alu”. Cheia
 * exacta ramane cea de mai sus; asta e doar pentru potrivirea de rezerva.
 */
function comparabile(cheie: string): string[] {
  const b = cheie.split(" ");
  return b.filter((x, i) => !(UNITATE.has(x) && i > 0 && (eNumar(b[i - 1]!) || b[i - 1] === "X" || UNITATE.has(b[i - 1]!))))
    .map((x) => SINONIM[x] ?? x);
}

/** `mic` apare in ordine in `mare` (numerele la fel, cuvintele cu o litera diferenta). */
function cuprins(mic: readonly string[], mare: readonly string[]): boolean {
  let j = 0;
  for (const x of mare) if (j < mic.length && (eNumar(x) ? x === mic[j] : !eNumar(mic[j]!) && aproapeEgale(x, mic[j]!))) j++;
  return j === mic.length;
}

/** Candidata cea mai buna, doar daca e singura cu scorul ei. */
function singura(candidate: readonly { p: ProdusCatalog; s: number }[]): ProdusCatalog | null {
  const max = Math.max(...candidate.map((c) => c.s));
  // Aceeasi cheie scrisa de doua ori in lista („Banda alu Coroplast 930SE 75x50” si „BANDA ALU.COROPLAST
  // 930SE 75X50”) e acelasi produs: se ia denumirea pastrata, ca la potrivirea exacta.
  const cele = new Map(candidate.filter((c) => c.s === max).map((c) => {
    const p = catalog().dupaCheie.get(c.p.cheie) ?? c.p;
    return [p.denumire, p] as const;
  }));
  return cele.size === 1 ? [...cele.values()][0]! : null;
}

/**
 * Produsul din lista firmei pentru o denumire de pe factura. Null = niciunul
 * sigur: alege omul. Aproximativa cere aceleasi numere, in aceeasi ordine,
 * macar un numar sau doua cuvinte, si o singura candidata peste prag.
 */
export function produsDinDenumire(text: string): PotrivireProdus | null {
  const c = catalog();
  const cheie = cheieDenumire(text);
  if (!cheie) return null;
  const exact = c.dupaCheie.get(cheie);
  if (exact) return { produs: exact, potrivire: "exacta" };
  // Aceeasi denumire, doar cu unitatile scrise altfel („75mm x 50m”, „aluminiu”): ca exacta.
  const comp = comparabile(cheie);
  const egale = singura(c.produse.filter((p) => comparabile(p.cheie).join(" ") === comp.join(" ")).map((p) => ({ p, s: 1 })));
  if (egale) return { produs: egale, potrivire: "exacta" };
  // Aceleasi numere, aproape aceleasi cuvinte, in orice ordine: o singura candidata (dublurile listei sunt una).
  const numere = comp.filter(eNumar).join(" ");
  const cuvinte = comp.filter((x) => !eNumar(x) && x !== "X");
  if (!numere && cuvinte.length < 2) return null;
  const apropiate = c.produse.flatMap((p) => {
    const pb = comparabile(p.cheie);
    if (pb.filter(eNumar).join(" ") !== numere) return [];
    const s = asemanare(cuvinte, pb.filter((x) => !eNumar(x) && x !== "X"));
    return s >= PRAG ? [{ p, s }] : [];
  });
  const apropiat = singura(apropiate);
  if (apropiat) return { produs: apropiat, potrivire: "aproximativa" };
  if (apropiate.length > 0) return null; // doua candidate la fel de aproape: nu alegem noi intre ele
  // Ultima: denumirea din lista intreaga in textul facturii, cu un cod sau cuvinte in plus
  // („100234 BANDA ALU.COROPLAST 930SE 75x50 (50m/rola)”): cea mai lunga, daca e singura.
  const incluse = c.produse.flatMap((p) => {
    const pc = comparabile(p.cheie);
    const nr = pc.filter(eNumar).length;
    return nr >= 1 && pc.length - nr >= 2 && cuprins(pc, comp) ? [{ p, s: pc.length }] : [];
  });
  const inclus = singura(incluse);
  return inclus ? { produs: inclus, potrivire: "aproximativa" } : null;
}

/* ------------------------------------------------------------- unitatea */

const UM_SCRIS: readonly [RegExp, UmAccesoriu][] = [
  [/^(BUC|BUCATA|BUCATI|BC|PCS|PC|ST|STK|BUCX?)$/, "buc"],
  [/^(KG|KGR|KILOGRAM)$/, "kg"],
  [/^(L|LT|LTR|LITRU|LITRI)$/, "l"],
  [/^(ROLA|ROLE|RL|ROL)$/, "rola"],
  [/^(SET|SETURI)$/, "set"],
  [/^(PACHET|PACHETE|PAC|PCH|PAK|PUNGA)$/, "pachet"],
  [/^(CUTIE|CUTII|CUT|CT|BOX)$/, "cutie"],
  [/^(SAC|SACI)$/, "sac"],
  [/^(ML|M|MTR|METRU|METRI)$/, "ml"],
  [/^(MP|M2|MPATRAT)$/, "m2"],
];

/** Unitatea de pe factura, ca unitate de accesoriu. Null = nescrisa sau necunoscuta. */
export function umAccesoriu(um: string | null | undefined): UmAccesoriu | null {
  const u = (um ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/²/g, "2").replace(/[^A-Z0-9]/g, "");
  if (!u) return null;
  return UM_SCRIS.find(([re]) => re.test(u))?.[1] ?? null;
}
