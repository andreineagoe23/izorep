import elastomer from "../../data/price-lists/elastomer.json" with { type: "json" };
import vata_minerala from "../../data/price-lists/vata_minerala.json" with { type: "json" };
import tabla from "../../data/price-lists/tabla.json" with { type: "json" };
import pvc from "../../data/price-lists/pvc.json" with { type: "json" };
import goluri_foc from "../../data/price-lists/goluri_foc.json" with { type: "json" };
// Tabla de inox n-are lista rezidentiala (vezi SistemRezidential): singura
// care exista e cea industriala, importata static aici la fel ca celelalte —
// modulul trebuie sa ruleze identic in Node si in browser, deci nu se citeste
// cu fs. Nu intra in `catalogDinFisiere()`/`Catalog.matrice`, care raman pe
// destinatia rezidentiala.
import tabla_inox from "../../data/price-lists/industrial/tabla_inox.json" with { type: "json" };
// Celelalte trei liste industriale. `tarifeaza` le aplica atunci cand oferta e
// industriala — segmentul il alege omul la import — prin `listaDe`. Vezi
// `CatalogActiv`.
import elastomer_industrial from "../../data/price-lists/industrial/elastomer.json" with { type: "json" };
import vata_minerala_industrial from "../../data/price-lists/industrial/vata_minerala.json" with { type: "json" };
import tabla_industrial from "../../data/price-lists/industrial/tabla.json" with { type: "json" };
import type { MaterialConducta, Sistem, SistemMatrice, SistemRezidential } from "./types.js";

export interface BandaMultiplicator {
  band: [number, number];
  ml: number;
  manseta?: number | null;
  cot_teu_reductie?: number | null;
  robinet_vana_flansa_contor?: number | null;
  pompa_filtru_distribuitor?: number | null;
  flansa_robinet_contor_distribuitor?: number | null;
  pompa_filtru_vana23?: number | null;
}

export interface ListaPreturi {
  sistem: SistemMatrice;
  denumire: string;
  contine: string;
  moneda: "EUR";
  grosimi_mm: number[];
  /** Cheie "diametru|grosime". Matricea e RARA: lipsa = nu se oferteaza. */
  cells: Record<string, number>;
  per_mp: Record<string, number>;
  multiplicatori: BandaMultiplicator[];
}

/**
 * Lista unui sistem tarifat din matrice ø × grosime.
 *
 * `goluri_foc` NU e printre ele si nici nu poate fi cerut aici: lista lui are
 * alta forma (praguri de suprafata + doua tabele de banda + coliere), iar
 * tipul trebuie sa spuna asta. Pentru ea exista `listaGoluriFoc`.
 *
 * `tabla_inox` merge prin acelasi accesor ca restul, desi lista lui e
 * industriala: cine cheama `lista()` cere un pret pe sistem, nu pe destinatie.
 * Tarifarea NU trece pe aici, ci prin `listaDe`, care stie de segment si spune
 * cand a cazut pe alta lista decat cea ceruta.
 */
export function lista(sistem: SistemMatrice): ListaPreturi {
  return listaDe(sistem, "rezidential").lista;
}

export interface PragGol {
  /** Limita SUPERIOARA a pragului, inclusiva: "Goluri pana la 0,05 mp". */
  pana_la_mp: number;
  pret_buc: number;
}

export interface IntrareBandaWrap {
  diametru: number;
  pret: number;
  /** Textul din coloana "Observatii": "3 infasurari/conducta". */
  obs: string;
}

export interface IntrareColier {
  diametru: number;
  pret_urcare_1colier: number;
  pret_orizontal_2coliere: number;
}

export interface ListaGoluriFoc {
  sistem: "goluri_foc";
  denumire: string;
  contine: string;
  moneda: "EUR";
  regula: string;
  praguri_suprafata: PragGol[];
  /** "Goluri mai mari de 1,00 mp": 134,43 EUR / mp. */
  peste_1mp_pret_pe_mp: number;
  /** Doua tabele distincte, dupa materialul conductei. Vezi MaterialConducta. */
  banda_wrap: Record<MaterialConducta, IntrareBandaWrap[]>;
  colier_promastop: IntrareColier[];
}

/** Lista de inchideri goluri la foc. Alta structura, deci alt accesor. */
export const listaGoluriFoc = (): ListaGoluriFoc => activ.goluriFoc;

export type Destinatie = "rezidential" | "industrial" | "rafinarie";

/**
 * Inventarul: ce lista EXISTA pe fiecare destinatie.
 *
 * E si drumul de tarifare: `tarifeaza` cauta aici, prin `listaDe`, pe
 * segmentul primit in `CerereTarifare.destinatie` (implicit rezidential).
 * Motorul NU alege singur segmentul — il alege omul la import (intrebarea 12
 * din `.claude/stare.md` ramane: regula dupa care s-ar putea deduce). Un motor
 * care l-ar ghici ar oferta cu preturi de industrial o lucrare rezidentiala,
 * fara ca nimeni sa fi cerut asta.
 *
 * Rafinaria e listata anume, goala: absenta ei e o informatie — s-a cerut si
 * nu a venit — nu un rand care lipseste din tabel.
 */
export type ListePeDestinatie = Record<Destinatie, Partial<Record<SistemMatrice, ListaPreturi>>>;

const DIN_FISIERE = {
  rezidential: { elastomer, vata_minerala, tabla, pvc },
  industrial: {
    elastomer: elastomer_industrial,
    vata_minerala: vata_minerala_industrial,
    tabla: tabla_industrial,
    tabla_inox,
  },
  rafinarie: {},
} as unknown as ListePeDestinatie;

/** Ce versiune e o lista din catalog; `cand` null = lista de pornire, din fisiere. */
export interface VersiuneLista {
  sistem: Sistem;
  destinatie: Destinatie;
  /** `lista_preturi.id`; null cat lista nu e in baza. */
  versiune: string | null;
  /** Cand a scris-o omul (ISO) si cine. */
  cand: string | null;
  cine: string | null;
}

/**
 * Catalogul activ (plan v2, Faza 8): listele dupa care tarifeaza motorul ACUM.
 *
 * Implicit sunt cele din fisiere — testele, CLI-ul, linkul demo — importate
 * static, ca modulul sa ruleze identic in Node si in browser. Pagina instaleaza
 * peste ele listele firmei, din baza (`web/date.ts`), la pornire si dupa fiecare
 * schimbare; de aceea nimeni nu tine o lista in afara unei functii, altfel ar
 * ramane pe cea veche.
 *
 * E o stare a MODULULUI, deci buna doar unde ruleaza o singura firma: in pagina.
 * Serverul nu instaleaza niciodata nimic (`tests/catalog-activ.test.ts`): ar
 * amesteca firmele intre ele.
 */
export interface CatalogActiv {
  peDestinatie: ListePeDestinatie;
  goluriFoc: ListaGoluriFoc;
  /** Versiunile listelor; o lista care nu e aici e cea de pornire. */
  versiuni: readonly VersiuneLista[];
}

const CATALOG_FISIERE: CatalogActiv = {
  peDestinatie: DIN_FISIERE, goluriFoc: goluri_foc as unknown as ListaGoluriFoc, versiuni: [],
};
let activ: CatalogActiv = CATALOG_FISIERE;

export const catalogActiv = (): CatalogActiv => activ;
/** Inlocuieste catalogul intreg; cel vechi ramane neatins, pentru cine il mai tine. */
export const instaleazaCatalog = (c: CatalogActiv): void => { activ = c; };
/** Inapoi la listele din fisiere. */
export const scoateCatalogul = (): void => { activ = CATALOG_FISIERE; };
/** Listele din fisiere, oricare ar fi catalogul activ: punctul de pornire al firmei. */
export const catalogDePornire = (): CatalogActiv => CATALOG_FISIERE;

export const DESTINATII: readonly Destinatie[] = ["rezidential", "industrial", "rafinarie"];

/**
 * Sistemele pentru care firma are o SINGURA lista, pe orice tip de oferta.
 * Inoxul: firma n-are lista rezidentiala de inox (nu una care lipseste), iar pe
 * 5 octombrie 2026 a raspuns la grosimea celor 72 de pozitii Transavia inox
 * („se merge pe 0,4”), deci le ofera din lista asta. Pretul de aici nu e o
 * alegere de segment de verificat; ramane doar nota cu proveniena.
 * PVC-ul pe industrial NU e aici: acolo lista firmei lipseste (planul de
 * implementare, decizia PVC), deci pozitia ramane de verificat.
 */
export const LISTA_UNICA: ReadonlySet<SistemMatrice> = new Set<SistemMatrice>(["tabla_inox"]);

/** Sistemele care au lista pe destinatia data, in ordinea din inventar. */
export const sistemePe = (d: Destinatie): SistemMatrice[] =>
  Object.keys(activ.peDestinatie[d]) as SistemMatrice[];

/**
 * Inventarul complet al unei destinatii, inclusiv ce nu e matrice ø × grosime.
 *
 * Inchiderile goluri la foc au pret aditiv si accesor propriu
 * (`listaGoluriFoc`), deci nu incap in `peDestinatie`, care tine liste de
 * matrice. Dar pentru cine intreaba „ce liste am pe rezidential?" sunt o lista
 * ca oricare alta — si lipsa lor din raspuns ar fi un fals.
 */
export const inventarPe = (d: Destinatie): Sistem[] =>
  d === "rezidential" ? [...sistemePe(d), "goluri_foc"] : sistemePe(d);

/** Lista unui sistem pe o destinatie anume, sau `undefined` daca nu exista. */
export const listaPe = (sistem: SistemMatrice, d: Destinatie): ListaPreturi | undefined =>
  activ.peDestinatie[d][sistem];

/**
 * Lista pe care se TARIFEAZA un strat, pe segmentul cerut.
 *
 * Cand segmentul ales n-are lista sistemului, se cade pe singura care exista
 * si se spune care e — nu se refuza tarifarea si nu se tace. Cazurile reale
 * sunt asimetrice in ambele sensuri: tabla de inox exista doar industrial, PVC
 * si inchiderile la foc doar rezidential. O pozitie industriala cu jacheta de
 * PVC trebuie sa iasa cu pret, dar cu nota ca acel strat vine din alt segment;
 * altfel omul ar vedea "netarifat" pentru un material care are pret.
 */
export function listaDe(
  sistem: SistemMatrice,
  dest: Destinatie,
): { lista: ListaPreturi; folosita: Destinatie } {
  const ceruta = activ.peDestinatie[dest][sistem];
  if (ceruta) return { lista: ceruta, folosita: dest };
  for (const d of DESTINATII) {
    const alta = activ.peDestinatie[d][sistem];
    if (alta) return { lista: alta, folosita: d };
  }
  throw new Error(`lista de preturi lipseste: ${sistem}`);
}

/** Grosimile in care se oferteaza un material, pe oricare dintre listele active, crescator. */
export const grosimiOferite = (sistem: SistemMatrice): number[] =>
  [...new Set(DESTINATII.flatMap((d) => listaPe(sistem, d)?.grosimi_mm ?? []))].sort((a, b) => a - b);

/** Grosimile ofertate la un diametru dat, intr-o lista deja aleasa. */
export function grosimiLaDin(l: ListaPreturi, diametru: number): number[] {
  const out: number[] = [];
  for (const k of Object.keys(l.cells)) {
    const [d, g] = k.split("|");
    if (Number(d) === diametru && g !== "-") out.push(Number(g));
  }
  return out.sort((a, b) => a - b);
}

/** Diametrele dintr-o lista data, sortate crescator. */
export function diametreDin(l: ListaPreturi): number[] {
  const s = new Set<number>();
  for (const k of Object.keys(l.cells)) s.add(Number(k.split("|")[0]));
  return [...s].sort((a, b) => a - b);
}

/** Diametrele disponibile in lista, sortate crescator. */
export function diametre(sistem: SistemMatrice): number[] {
  return diametreDin(lista(sistem));
}

/** Grosimile ofertate la un diametru dat (tabla are una singura per diametru). */
export function grosimiLa(sistem: SistemMatrice, diametru: number): number[] {
  return grosimiLaDin(lista(sistem), diametru);
}

/**
 * Toate listele unui tarifator, la un moment dat.
 *
 * Exista doua surse care produc EXACT aceeasi forma:
 *   - `catalogDinFisiere()`, de aici — pentru teste, CLI si demo-ul static
 *   - `catalogDinBaza()`, din src/db/repo-preturi.ts — pentru server
 *
 * Echivalenta lor e verificata in tests/db.test.ts. Atat timp cat trece,
 * motorul nu are nevoie sa stie de unde vin preturile.
 */
export interface Catalog {
  /**
   * Ramane pe destinatia REZIDENTIALA, nu pe toate cele din SistemMatrice.
   *
   * `seed.ts` insereaza continutul lui `catalogDinFisiere()` cu
   * `destinatie: "rezidential"`; daca tabla_inox ar intra aici, baza ar minti
   * despre destinatia lui. Lista lui industriala intra separat, prin
   * `listeIndustriale()` din seed.ts.
   */
  matrice: Record<SistemRezidential, ListaPreturi>;
  goluriFoc: ListaGoluriFoc;
}

/**
 * Catalogul din fisierele commit-uite in data/price-lists/.
 *
 * Sursa asta ramane pentru teste, pentru CLI si pentru demo-ul care ruleaza
 * fara server. Un server multi-tenant NU o foloseste: acolo listele vin din
 * baza, per tenant. Intoarce exact aceleasi 4 liste ca inainte de tabla_inox —
 * vezi comentariul de pe `Catalog.matrice`.
 */
export const catalogDinFisiere = (): Catalog => ({
  matrice: { elastomer, vata_minerala, tabla, pvc } as unknown as Record<SistemRezidential, ListaPreturi>,
  goluriFoc: goluri_foc as unknown as ListaGoluriFoc,
});
