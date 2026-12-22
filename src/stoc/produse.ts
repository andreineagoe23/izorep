/**
 * Produsele furnizorilor, in ambele sensuri: cum se scrie un articol pe
 * comanda si cum se citeste denumirea de pe aviz, factura sau evidenta.
 *
 * Denumirile sunt cele din evidenta firmei (`../attachments/achizitii/`,
 * 2017–2026) si din lista K-Flex de la Banda Tech:
 *
 *   COCHILTECH AL. 140 X 50          cochilie de vata, ø140, 50 mm
 *   ARMAFLEX ACE PLUS TUBES 09 X 60   tub de elastomer, 9 mm, ø60 (grosimea intai)
 *   TUBURI K-FLEX 25X89 · ST 9x22     idem
 *   ARMAFLEX ACE PLACA 25 MM          placa de elastomer, 25 mm
 *   LM ECO ALU M 50X1000X5000         saltea de vata lamelara, 50 mm, rola de 5 m²
 *   TABLA AL. 0,8*1000 (KG)           tabla de aluminiu, 0,8 mm, la kg
 *   CONLIT PLUS 120 ALS 60mm          placa Conlit EI120, 60 mm (`placi-foc.ts`)
 *   TECHROCK 80 ALS 040/01000/0600    placa Pirorock (Techrock), 40 mm
 *
 * La cochilii ø e al tevii, scris cum il vinde producatorul (116 pentru DN100):
 * se trece pe randul cel mai apropiat din lista de vata, ca articolul sa fie
 * acelasi cu cel din necesar (TRANSAVIA: necesarul ø114, cumparat 116).
 *
 * Pur, fara I/O.
 */
import { diametreDin, lista } from "../pricing/lists.js";
import { KG_PE_MP_PE_MM, type Categorie } from "./necesar.js";
import { numePlacaFoc, sistemConlit, SISTEM_PIROROCK } from "./placi-foc.js";
import { denumireAccesoriu, esteAccesoriu, formaArticol, type Articol } from "./registru.js";

export interface ArticolCitit {
  sistem: string;
  forma: Categorie;
  grosime_mm: number | null;
  rand: number | null;
  marca?: string;
  /** Tabla vine la kg: cantitatea de pe document e in kg, nu in m². */
  laKg?: true;
}

const nr = (s: string): number => Number(s.replace(",", "."));

/** Randul din lista cel mai apropiat, daca e la cel mult 3 mm; altfel ø-ul scris. */
function peRand(sistem: "vata_minerala" | "elastomer", d: number): number {
  const randuri = diametreDin(lista(sistem));
  const cel = randuri.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a), randuri[0]!);
  return Math.abs(cel - d) <= 3 ? cel : d;
}

const MARCA: [RegExp, string][] = [
  [/ARMAFLEX/i, "Armaflex"], [/K-?FLEX|\bST\s+\d/i, "K-Flex"], [/\bNMC\b/i, "NMC"], [/KAIFLEX/i, "Kaiflex"],
  [/COCHILTECH/i, "Cochiltech"], [/LM\s+ECO/i, "LM Eco"],
  [/LAROCK|KLIMAMAT|CONLIT|TECHROCK|PROROX|ROCKWOOL/i, "Rockwool"], [/POWER-?TEK/i, "Power-teK"],
];
const marca = (t: string): string | undefined => MARCA.find(([re]) => re.test(t))?.[1];

/** Citeste o denumire de furnizor. Null = nu e un material pe care il tinem in stoc. */
export function articolDinDenumire(denumire: string): ArticolCitit | null {
  const t = denumire.toUpperCase().replace(/\s+/g, " ").trim();
  const cu = (a: Omit<ArticolCitit, "marca">): ArticolCitit => {
    const m = marca(t);
    return m ? { ...a, marca: m } : a;
  };
  let m: RegExpMatchArray | null;

  if ((m = t.match(/COCHILTECH(?:\s+AL\.?)?\s*(\d{2,3})\s*X\s*(\d{2,3})/))) {
    return cu({ sistem: "vata_minerala", forma: "tub", rand: peRand("vata_minerala", nr(m[1]!)), grosime_mm: nr(m[2]!) });
  }
  // Tubul de elastomer: grosimea intai, apoi ø („TUBES 19 X 48", „ST 9x22").
  if ((m = t.match(/(?:TUBES?|TUBURI(?:\s+(?:K-?FLEX|KFLEX|CAUCIUC))?|^ST)\s*(\d{1,2})\s*X\s*(\d{1,3})(?!\d)/))) {
    return cu({ sistem: "elastomer", forma: "tub", grosime_mm: nr(m[1]!), rand: peRand("elastomer", nr(m[2]!)) });
  }
  if (/(ARMAFLEX|K-?FLEX|NMC|KAIFLEX)/.test(t) && /PLAC|ROLA/.test(t) && (m = t.match(/(\d{1,2})\s*(?:-\d+\/E|MM)/))) {
    return cu({ sistem: "elastomer", forma: "placa", grosime_mm: nr(m[1]!), rand: null });
  }
  // Saltelele lamelare: LM ECO ALU M 50X1000X5000, POWER-TEK … 50X1000X4000.
  if ((m = t.match(/(?:LM\s+ECO\s+ALU\s+M|POWER-?TEK[\w\s]*?M)\s*(\d{2,3})\s*X\s*\d/))) {
    return cu({ sistem: "vata_minerala", forma: "saltea", grosime_mm: nr(m[1]!), rand: null });
  }
  if (/LAROCK|KLIMAMAT|LAMEL|PROROX\s+WM/.test(t)) {
    const g = t.match(/ALS\s+0?(\d{2,3})\//) ?? t.match(/(\d{2,3})\s*MM/) ?? t.match(/X(\d{2,3})$/);
    if (g) return cu({ sistem: "vata_minerala", forma: "saltea", grosime_mm: nr(g[1]!), rand: null });
  }
  // Placile de foc, separate de vata (`placi-foc.ts`). Adezivul Conlit („ADEZIV CONLIT”, „CONLIT GLUE”) e accesoriu.
  if (/CONLIT/.test(t) && !/ADEZIV|GLUE|LIPICI/.test(t)) {
    const c = conlitDin(t);
    if (c) return cu({ sistem: sistemConlit(c.clasa), forma: "placa", grosime_mm: c.grosime, rand: null });
  }
  if (/TECHROCK|P[IY]ROROCK/.test(t) && !/ADEZIV|GLUE|LIPICI/.test(t)) {
    const g = grosimePlaca(t);
    if (g !== null) return cu({ sistem: SISTEM_PIROROCK, forma: "placa", grosime_mm: g, rand: null });
  }
  if (/PROROX\s+SL/.test(t)) {
    const g = t.match(/ALS\s+0?(\d{2,3})\//) ?? t.match(/(\d{2,3})\s*MM/);
    if (g) return cu({ sistem: "vata_minerala", forma: "placa", grosime_mm: nr(g[1]!), rand: null });
  }
  if ((m = t.match(/(?:TABLA\s+AL\.?(?:\s+STUCCO)?|BANDA\s+ALUMINIU)\D*?(\d[.,]\d{1,2})\s*(?:\*|X)/))) {
    return { sistem: "tabla", forma: "tabla", grosime_mm: nr(m[1]!), rand: null, laKg: true };
  }
  if ((m = t.match(/TABLA\s+INOX\D*?(\d[.,]\d{1,2})/))) {
    return { sistem: "tabla_inox", forma: "tabla", grosime_mm: nr(m[1]!), rand: null, laKg: true };
  }
  // Jacheta de PVC („Folie PVC 350 MY”, Banda Tech, pe m²): lista de vânzare n-are grosimi, deci nici articolul (C-12).
  if (/^FOLIE\s+PVC\b/.test(t)) return { sistem: "pvc", forma: "tabla", grosime_mm: null, rand: null };
  return null;
}

/**
 * Grosimea unei placi, in mm: „60mm”, „40 MM”, „gros 4 cm”, sau numarul sub
 * 200 din dimensiuni („040/01000/0600” → 40, „2000*1000*60” → 60; lungimea si
 * latimea sunt de la 600 in sus). Null cand nu se poate citi una singura.
 */
function grosimePlaca(t: string): number | null {
  const mm = t.match(/(?<![\d.,])(\d{2,3})\s*MM\b/);
  if (mm) return nr(mm[1]!);
  const cm = t.match(/GROS\.?\s*(\d{1,2}(?:[.,]\d)?)\s*CM\b/);
  if (cm) return Math.round(nr(cm[1]!) * 10);
  const d = t.match(/(?<![\d.,])(\d{2,5})\s*[*\/X]\s*(\d{2,5})\s*[*\/X]\s*(\d{2,5})(?![\d])/);
  if (!d) return null;
  const mici = [d[1]!, d[2]!, d[3]!].map(Number).filter((n) => n > 0 && n < 200);
  return mici.length === 1 ? mici[0]! : null;
}

/**
 * Clasa si grosimea unei placi Conlit de pe factura. Clasa se ia doar unde e
 * scrisa ca atare:
 *
 *   „Rockwool CONLIT PLUS 120 ALS 60mm”   numarul din fata lui ALS: EI120, 60 mm
 *   „CONLIT PLUS ALU120 60/1200/1000”     numarul lipit de ALU, apoi dimensiunile: EI120, 60 mm
 *   „… EI 60 …”                           scris EI
 *   „CONLIT PLUS ALU 120*1200*1000”       EI120, 60 mm (mai jos)
 *   „CONLIT PLUS ALU 60/1200/1000”        clasa nescrisa, 60 mm (60 e grosimea)
 *   „ROCKWOOL placi Conlit 2000*1000*50”  clasa nescrisa, 50 mm
 *
 * „ALU 120*1200*1000” (Ravago, Isopartner, 2024) are un singur numar mic, pe
 * locul grosimii. Il citim drept clasa: firma n-a cumparat niciodata Conlit
 * mai gros de 60 mm, iar pretul (169–178 lei/m² in 2024, fata de 124 la „ALU
 * 60*1200*1000” in aceeasi luna) e raportul EI120 / EI60 din 2026 (210 / 144).
 * Grosimea e atunci 60 mm, ca a lui „ALU120 60/1200/1000”. La „ALU 60*…” 60 nu
 * se poate deosebi de grosime: clasa ramane nescrisa, de ales de om.
 */
function conlitDin(t: string): { clasa: string | null; grosime: number } | null {
  const ei = t.match(/\bEI\s*-?\s*(\d{2,3})(?!\d)/)?.[1];
  const inainteDeAls = t.match(/CONLIT\s+(?:PLUS\s+)?(?:ALU\s*)?(\d{2,3})\s*ALS\b/)?.[1];
  const lipitDeAlu = t.match(/ALU\s*(\d{2,3})\s+\d{2,3}\s*[*\/X]/)?.[1];
  // „CONLIT PLUS ALU 60/1200/1000”, „ALU 120*1200*1000”: numarul din fata dimensiunilor e clasa, placa e de 60 mm
  // (Adrian, 22 decembrie 2026: „ALU 60 e EI60”; firma n-a cumparat Conlit mai gros de 60).
  const peLoculGrosimii = t.match(/ALU\s*(60|120|180)\s*[*\/X]\s*\d{3,4}\s*[*\/X]\s*\d{3,4}/)?.[1];
  const clasa = ei ?? inainteDeAls ?? lipitDeAlu ?? peLoculGrosimii ?? null;
  const g = peLoculGrosimii && !ei && !inainteDeAls && !lipitDeAlu ? 60 : grosimePlaca(t);
  return g !== null ? { clasa, grosime: g } : null;
}

const ROTUND = (n: number): string => n.toLocaleString("ro-RO", { maximumFractionDigits: 2 });

/**
 * Cum se scrie articolul pe comanda. Forma e cea din comanda reala TRANSAVIA
 * (13 iulie 2026): „Cochilii caserate Ø140 x 50 mm = 350 m".
 */
export function denumireComanda(
  a: Pick<Articol, "sistem" | "grosime_mm" | "rand" | "forma" | "marca"> & { cheie?: string; denumire?: string },
): string {
  // Accesoriul se cere cum il scrie furnizorul, din lista de produse a firmei.
  if (esteAccesoriu(a)) return a.cheie || a.denumire ? denumireAccesoriu({ cheie: a.cheie ?? "", ...(a.denumire ? { denumire: a.denumire } : {}) }) : "Accesoriu";
  const g = a.grosime_mm !== null ? ROTUND(a.grosime_mm) : "";
  const forma = formaArticol(a);
  const brand = a.marca ? ` (${a.marca})` : "";
  if (forma === "tub") {
    const ce = a.sistem === "vata_minerala" ? "Cochilii caserate" : "Tuburi elastomer";
    return `${ce} Ø${a.rand} x ${g} mm${brand}`;
  }
  // „Conlit EI60 60 mm (Rockwool)”, „Pirorock (Techrock) 40 mm”.
  const foc = numePlacaFoc(a.sistem, a.grosime_mm);
  if (foc) return `${foc}${brand}`;
  if (a.sistem === "vata_minerala") {
    return `${forma === "saltea" ? "Saltea vată minerală lamelară caserată Al" : "Placă vată minerală"} ${g} mm${brand}`;
  }
  if (a.sistem === "elastomer") return `Placă elastomer ${g} mm${brand}`;
  if (a.sistem === "tabla") return `Tablă aluminiu ${g} mm${brand}`;
  if (a.sistem === "tabla_inox") return `Tablă inox ${g} mm${brand}`;
  if (a.sistem === "pvc") return `Folie PVC${brand}`;
  return `${a.sistem} ${g} mm${brand}`;
}

/** kg pe m² pentru tabla (densitate × grosime); null la restul. */
export function kgPeMp(a: Pick<Articol, "sistem" | "grosime_mm">): number | null {
  const d = KG_PE_MP_PE_MM[a.sistem];
  return d !== undefined && a.grosime_mm !== null ? Math.round(d * a.grosime_mm * 10000) / 10000 : null;
}
