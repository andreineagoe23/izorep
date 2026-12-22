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
  const b = cheie.split(" ");
  const numere = b.filter(eNumar).join(" ");
  const cuvinte = b.filter((x) => !eNumar(x) && x !== "X");
  if (!numere && cuvinte.length < 2) return null;
  let cel: { p: ProdusCatalog; s: number } | null = null;
  let alDoilea = 0;
  const vazute = new Set<string>();
  for (const p of c.produse) {
    if (vazute.has(p.cheie)) continue;
    vazute.add(p.cheie);
    const pb = p.cheie.split(" ");
    if (pb.filter(eNumar).join(" ") !== numere) continue;
    const s = asemanare(cuvinte, pb.filter((x) => !eNumar(x) && x !== "X"));
    if (s < PRAG) continue;
    if (!cel || s > cel.s) { alDoilea = cel?.s ?? 0; cel = { p, s }; } else if (s > alDoilea) alDoilea = s;
  }
  // Doua candidate la fel de aproape: nu alegem noi intre ele.
  return cel && cel.s > alDoilea ? { produs: cel.p, potrivire: "aproximativa" } : null;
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
