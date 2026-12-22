import { liniile, type FoaieBruta, type LinieBruta } from "./rand.js";
import type { Destinatie } from "../pricing/lists.js";
import { amprentaFoaie, aplicaCantitateDinAntet, aplicaDimensiuneDinAntet, aplicaMapare } from "./mapare.js";
// Type-only: precedentul e in mapari-statice.ts. `cache-mapari.ts` scrie pe
// disc cu `node:fs` — importat ca valoare aici, ar trage Node in bundle-ul de
// browser. Ca tip, dispare la compilare si nu ramane nimic in JS emis.
import type { MapareSalvata } from "./cache-mapari.js";
import { adaugaSectiuni, type LinieCuSectiune } from "./sectiuni.js";
import { aplicaContinuare } from "./continuare.js";
import {
  areIntervalDeGrosime, esteProtectieLaFocTubulatura, esteTeavaDeInox, extrageDeterminist, formaElementDinText, RE_CASETA_ARMATURI,
  formaExplicitaDinText, grosimeProtectieFoc, materialNumit, tablaFaraMaterial, LIPSESTE_MATERIALUL, TABLA_DE_ALES, DEMONTARE, areMotiv, cuMotiv, faraMotiv, grosimeScrisa, scrieGrosime, sistemScris,
} from "./extract-regex.js";
import {
  diametruContrazisDeText, notatieContraziceMaterialul, valideazaExtragere,
  type Avertisment, type CodAvertisment,
} from "./valideaza.js";
import { grupeazaPeSablon, extindePeSablon, type LinieSursa } from "./sabloane.js";
import { aplicaMemorie, type StocSabloane } from "./memorie.js";
import type { LinieExtrasa, Sursa } from "./schema.js";
import { bani, tarifeaza, tarifeazaPeMp } from "../pricing/engine.js";
import { diametreDin, listaDe } from "../pricing/lists.js";
import { grosimePropusa } from "../pricing/grosimi-uzuale.js";
import { CONLIT_IMPLICIT, clasaEI, pretConlit, type ListaConlit } from "../pricing/conlit.js";
import { PIROROCK_IMPLICIT, estePirorock, grosimePirorock, pretPirorock, type ListaPirorock } from "../pricing/pirorock.js";
import { tarifeazaGolFoc } from "../pricing/goluri-foc.js";
import {
  PozitieNetarifata,
  type CodNetarifare, type MotivVerificare, type RezultatGolFoc, type RezultatTarifare, type StratTarifat,
} from "../pricing/types.js";

export { esteProtectieLaFocTubulatura } from "./extract-regex.js";
import { DN_TO_OD, DN_TO_OD_CUPRU, DiametruNecunoscut, TOLERANTA_SERIE_OTEL, toOuterDiameter } from "../pricing/dn-table.js";

/**
 * Nucleul comun de import, IZOMORF: fara `node:*`, fara DOM.
 *
 * `pipeline.ts` (CLI, Node) si `web/ecrane/import.ts` (browser) fac amandoua
 * L0 -> L4 peste acelasi registru, dar pana acum ecranul REIMPLEMENTA L2a-L4 in
 * loc sa treaca prin `pipeline.ts` — care oricum nu putea fi importat direct
 * din browser, fiindca traga dupa el clientul OpenAI (`extract-llm.ts`) intr-un
 * bundle care nu trebuie sa vada cheia API. Din driftul asta au iesit trei
 * bug-uri masurate (vezi comentariile de la fiecare pas mai jos): guardrails
 * care nu rulau pe ecran, `modelFaraRaspuns` care nu se numara acolo, si
 * plafonul de linii trimise la model aplicat per apel in loc de per import.
 *
 * `pipeline.ts` ramane invelisul de Node: citeste fisierul, cache-ul de mapari
 * de pe disc si cheama modelul prin `extract-llm.ts`. Ecranul e invelisul de
 * browser: citeste fisierul din `File`/`ArrayBuffer`, ia maparile din bundle-ul
 * static (`mapari-statice.ts`) si cheama modelul prin `fetch` catre
 * serverul de dezvoltare. Tot ce e determinist — sectiuni, continuare, regex,
 * memorie, dedup pe sablon, guardrails, tarifare — sta o singura data aici.
 */

/**
 * Re-export pentru `web/`: `tests/structura.test.ts` interzice ecranelor sa
 * importe direct `valideaza.js` sau `extract-regex.js` — bariera care spune ca
 * ecranul nu mai reimplementeaza L2a-L4 pe cont propriu. Ecranul are insa
 * nevoie de TIPURILE avertismentelor ca sa le grupeze pe cauza, iar regex-ul
 * barierei se uita la calea importului, nu la `import type`. Nucleul e usa
 * legitima catre stratul de import, deci tipurile trec pe aici.
 */
export type { Avertisment, CodAvertisment } from "./valideaza.js";
export type { CodNetarifare } from "../pricing/types.js";

/** In ce faza a dedupului pe sablon se afla liniile trimise unui `Extractor`. */
export interface ContextExtragere {
  faza: "reprezentanti" | "ramase";
  /** A câta citire a acelorași linii (`douaCitiri`): ecranul o spune pe bara de progres. */
  citire?: 1 | 2;
}

/**
 * Stratul cu model, ca functie. CLI-ul o implementeaza cu `extrageCuModel`
 * direct; ecranul, cu loturi paralele peste `fetch("/api/extrage")`. Nucleul nu
 * stie si nu-i pasa care e — de-aia poate ramane izomorf.
 */
export type Extractor = (linii: LinieSursa[], ctx: ContextExtragere) => Promise<LinieExtrasa[]>;

export interface OptiuniNucleu {
  /** Lista Conlit a firmei (`src/pricing/conlit.ts`); lipsa = cea de pornire, EI60 = 48 €/m². */
  conlit?: ListaConlit;
  /** Lista Pirorock (Techrock) a firmei (`src/pricing/pirorock.ts`); lipsa = cea de pornire, goala. */
  pirorock?: ListaPirorock;
  /** Memoria de sabloane. CLI-ul da `stocPeDisc()`, ecranul `stocLocal()`. */
  stoc: StocSabloane;
  /** Maparile de coloane (L1), indexate pe amprenta de layout. Lipsa = fara L1. */
  mapari?: Map<string, MapareSalvata>;
  /** Prag de incredere sub care o linie merge obligatoriu la validare umana. */
  prag?: number;
  /** Stratul cu model. Lipsa = fara el (`--fara-model`, sau build fara server). */
  extrage?: Extractor;
  /** Plafon de linii trimise la model, COMUN celor doua treceri ale dedupului. */
  maxLiniiModel?: number;
  /**
   * Segmentul ofertei. Implicit rezidential — asa se tarifa pana sa existe
   * listele industriale, deci CLI-ul si testele nu-si schimba rezultatul.
   */
  destinatie?: Destinatie;
  /**
   * Grosimile uzuale ale firmei (`grosimi-uzuale.ts`) pe care omul a cerut sa
   * fie puse, pe indexul liniei. Se aplica DOAR liniilor fara grosime extrasa
   * si NU le confirma: o grosime propusa decide pretul, dar n-a scris-o
   * clientul, deci linia ramane de validat pana o confirma omul.
   *
   * Sta separat de `rezolvate` fiindca `reevalueaza` re-extrage de la zero
   * liniile care nu sunt "om", iar grosimea propusa nu vine din textul lor.
   * Pana acum butonul punea `sursa: "om"`, adica o confirmare in masa ascunsa:
   * 24 de casete de pe cererea Abur plecau direct in oferta, fara validare.
   */
  grosimiPropuse?: ReadonlyMap<number, number>;
  /**
   * Liniile a caror descriere s-a schimbat dupa ce le verificase omul sau le
   * citise modelul. `reevalueaza` le reciteste din textul nou si le ADAUGA aici;
   * raman „de verificat" pana le confirma omul din nou, cand ies din set.
   *
   * E al apelantului, ca `grosimiPropuse`, si din acelasi motiv: dupa recitire
   * linia nu mai e nici `om`, nici `model`, deci recalculul urmator n-ar mai
   * avea de unde sti ca fusese verificata. Ecranul il salveaza in istoric.
   */
  descrieriSchimbate?: Set<number>;
  /**
   * Preturile unitare puse de om, pe indexul liniei, in EUR. Pentru pozitiile
   * pe care listele nu le acopera: distribuitorul de abur din Oferta 284
   * (2.296,70, echipament la comanda), livrarea tevii cu izolatia inclusa,
   * protectia la foc a tubulaturii. Fara ele, registrul ramanea sub oferta
   * semnata cu exact acele pozitii — n-aveau niciun drum spre foaia `Ofertă`.
   *
   * Bate tarifarea, dar nu o ascunde: nota spune ce dadea lista. E al
   * apelantului, ca `grosimiPropuse`, si se salveaza in istoric.
   */
  preturiManuale?: ReadonlyMap<number, number>;
  /**
   * Liniile pentru model se citesc de două ori (planul UX, Faza 6, punctul 4,
   * 15 noiembrie 2026); implicit da. Unde cele două citiri diferă la un câmp
   * care intră în preț, rândul merge la om, oricât de sigur s-ar spune modelul:
   * pe TRANSAVIA încrederea a oscilat pe prag de la o rulare la alta.
   */
  douaCitiri?: boolean;
  /**
   * Rândurile trimise la model care nu s-au întors citite: lotul a căzut
   * (rețea, 502, plafonul zilnic) sau modelul a sărit linia (NISAL: 43 trimise,
   * 35 întoarse), ori, cu două citiri, una dintre ele lipsește. Planul UX, Faza
   * 6, punctul 7: până se citesc, nu au voie să fie „Gata” și nici să dispară;
   * „Încearcă din nou” (`recitesteNecitite`) trimite doar rândurile astea.
   *
   * E al apelantului, ca `descrieriSchimbate`, și din același motiv: după
   * `proceseazaRegistru` cine reface rezultatul (`reevalueaza`, redeschiderea
   * unei cereri salvate) n-ar mai ști care rânduri n-au răspuns. Se umple aici;
   * o corectură a omului pe rând îl scoate (omul l-a citit).
   */
  necitite?: Set<number>;
  laProgres?: (p: Progres) => void;
}

/**
 * Diametrele scrise pe rând, pentru propoziția de la „De verificat” din ecran
 * (`web/import/explica.ts`): ecranul nu atinge `extract-regex.js` direct
 * (`tests/structura.test.ts`), deci trece pe aici, cu aceeași regulă.
 */
export { diametreNotate, diametreScrise } from "./extract-regex.js";

/** Începutul motivului pe o linie citită diferit de două ori; `construiesteLinii` îl face avertisment. */
export const CITIT_DIFERIT = "citit de două ori, diferit";

/** Câmpurile care intră în preț, ca text comparabil. */
function campuriDePret(e: LinieExtrasa): Record<string, string> {
  return {
    sistem: String(e.sistem), diametru: `${e.diametru_tip}|${e.diametru_valoare}`, grosime: String(e.grosime_mm),
    forma: String(e.forma), gol: `${e.gol_latime_mm}|${e.gol_inaltime_mm}`,
    straturi: e.straturi_extra.map((x) => `${x.sistem}:${x.grosime_mm}`).sort().join(","),
  };
}

/** Ce câmpuri de preț diferă între două citiri ale aceleiași linii (gol = la fel). */
export function diferenteCitiri(a: LinieExtrasa, b: LinieExtrasa | undefined): string[] {
  if (!b) return ["a doua citire lipsește"];
  const x = campuriDePret(a);
  const y = campuriDePret(b);
  return Object.keys(x).filter((k) => x[k] !== y[k]);
}

/**
 * Cheamă modelul pe aceleași linii de două ori (în paralel) și marchează
 * liniile citite diferit: încredere 0 și motivul `CITIT_DIFERIT`. Rezultatul
 * e prima citire. Proiecțiile pe șablon moștenesc motivul (`proiecteaza`).
 */
async function citesteDeDouaOri(
  extrage: Extractor, linii: LinieSursa[], faza: ContextExtragere["faza"], douaCitiri: boolean,
): Promise<LinieExtrasa[]> {
  if (!douaCitiri) return doarLiniileTrimise(await extrage(linii, { faza }), linii);
  const [prima, adoua] = await Promise.all([extrage(linii, { faza, citire: 1 }), extrage(linii, { faza, citire: 2 })]);
  const p = doarLiniileTrimise(prima, linii);
  const a = new Map(doarLiniileTrimise(adoua, linii).map((e) => [e.index, e]));
  // O singură citire întoarsă (lotul celeilalte a căzut) nu e „două citiri la
  // fel”: rândul rămâne necitit, iar „Încearcă din nou” îl citește iar de două ori.
  return p.filter((e) => a.has(e.index)).map((e) => {
    const dif = diferenteCitiri(e, a.get(e.index));
    return dif.length === 0 ? e
      : { ...e, incredere: 0, motiv: `${CITIT_DIFERIT} (${descrieDiferente(e, a.get(e.index)!, dif)}); ${e.motiv}` };
  });
}

/** Ce s-a citit pe un câmp de preț, scurt și cum îl scrie clientul: „DN80”, „50 mm”, „cot”. */
function valoareCamp(e: LinieExtrasa, camp: string): string {
  switch (camp) {
    case "diametru":
      if (e.diametru_valoare === null) return "fără diametru";
      return `${e.diametru_tip === "DN" ? "DN" : e.diametru_tip === "interior" ? "Di" : "Ø"}${String(e.diametru_valoare).replace(".", ",")}`;
    case "grosime": return e.grosime_mm === null ? "fără grosime" : `${String(e.grosime_mm).replace(".", ",")} mm`;
    case "sistem": return e.sistem ?? "nimic";
    case "forma": return e.forma ?? "ml";
    case "gol": return e.gol_latime_mm === null ? "fără gol" : `${e.gol_latime_mm}/${e.gol_inaltime_mm}`;
    case "straturi": return e.straturi_extra.map((x) => x.sistem).join("+") || "fără";
    default: return "";
  }
}

/** „diametru: DN80 ≠ DN100, grosime: 50 mm ≠ 40 mm”, citit înapoi de `diferenteDinMotiv`. */
function descrieDiferente(a: LinieExtrasa, b: LinieExtrasa, dif: string[]): string {
  return dif.map((c) => `${c}: ${valoareCamp(a, c)} ≠ ${valoareCamp(b, c)}`).join(", ");
}

/**
 * Câmpurile citite diferit, cu cele două valori, din motivul unei linii
 * `CITIT_DIFERIT` (ecranul spune „o dată DN80, o dată DN100”). Motivele
 * salvate înainte de 15 noiembrie 2026 aveau doar numele câmpului: valorile
 * lipsesc, câmpul rămâne.
 */
export function diferenteDinMotiv(motiv: string): { camp: string; prima?: string; adoua?: string }[] {
  if (!motiv.startsWith(CITIT_DIFERIT)) return [];
  const m = /^[^(]*\((.*?)\);/.exec(motiv) ?? /^[^(]*\((.*)\)/.exec(motiv);
  if (!m) return [];
  return m[1]!.split(", ").flatMap((parte) => {
    const k = parte.indexOf(": ");
    if (k < 0) return [{ camp: parte.trim() }];
    const [prima, adoua] = parte.slice(k + 2).split(" ≠ ");
    return [{ camp: parte.slice(0, k).trim(), ...(prima ? { prima } : {}), ...(adoua ? { adoua } : {}) }];
  });
}

export interface Progres { faza: "mapare" | "determinist" | "memorie" | "model" | "tarifare"; gata: number; total: number }

/**
 * O linie de pozitie dupa L0-L4: bruta, extrasa, sursa extragerii si rezultatul
 * tarifarii sau motivul pentru care n-a mers.
 *
 * Mutata aici din `pipeline.ts`: era acolo doar pentru ca pipeline-ul era
 * singurul loc care parcurgea L0-L4 cap-coada. `tests/golden.test.ts` importa
 * `tarifeazaExtras` din `pipeline.ts` — ramane asa, `pipeline.ts` re-exporta.
 */
export interface LinieProcesata {
  bruta: LinieBruta;
  extras: LinieExtrasa;
  sursa: Sursa;
  /**
   * Cele doua forme de rezultat au altceva inauntru — straturi la matrice,
   * componente la inchiderile la foc — dar impart pret_unitar, cantitate si
   * total, singurele campuri de care are nevoie raportul.
   */
  pret?: RezultatTarifare | RezultatGolFoc;
  /** Motivul pentru care linia nu s-a putut tarifa, ca text citit de om. */
  eroare?: string;
  /**
   * Aceeasi cauza, ca valoare stabila pe care se poate GRUPA.
   *
   * Sta LANGA `eroare`, nu in locul lui: `eroare` e afisat azi si in CLI, si in
   * `web/ecrane/import.ts`, iar inlocuirea lui ar rupe cod care merge fara sa
   * castige nimic. Textul ramane pentru citit, codul pentru numarat — ecranul
   * poate spune "64 de pozitii sunt blocate de acelasi lucru", ceea ce dintr-un
   * camp de text liber nu se poate deduce.
   */
  codEroare?: CodNetarifare;
  /** Rândul omului, schimbat după „E bine”, care cere iar ochi (D5). */
  dupaConfirmare?: true;
  /** Câmpurile păstrate de dinainte la o descriere schimbată (D9): rândul cere ochi. */
  pastrate?: CampPastrat[];
  /**
   * Ce n-a trecut de validarea de plauzibilitate. Se recalculeaza aici, desi
   * un `Extractor` poate sa fi aplicat deja aceleasi reguli (`extrageCuModel`
   * o face): acolo efectul e coborarea increderii, ca sa nu poata fi sarita de
   * niciun apelant; aici e nevoie de lista in forma structurata, pentru raport
   * si pentru ecranul de validare. Functia e pura, deci a doua trecere nu
   * costa nimic — si e singura garantie ca guardrails-urile chiar ruleaza
   * indiferent CE `Extractor` e conectat (un `Extractor` de test, sau liniile
   * deduse pe sablon, care nu trec niciodata prin `extrageCuModel`).
   */
  avertismente?: Avertisment[];
  /** true daca linia trebuie sa treaca prin ecranul de validare umana. */
  necesitaValidare: boolean;
  /**
   * Randul descrie ceva care vine izolat de la producator (`estePreizolat`):
   * nu e pozitie de ofertat. `extras.sistem` e pus pe null, deci randul iese
   * din oferta; campul spune de ce, ca sa nu para un rand pierdut.
   */
  preizolat?: true;
}

/**
 * Contoarele unui import. Exact ce tinea `RaportImport` de azi, minus `fisier`
 * si `linii` — alea sunt treaba invelisului (Node stie calea, ecranul n-are
 * fisier de disc), nu a nucleului.
 */
export interface Statistici {
  foi: number;
  foiMapate: number;
  total: number;
  liniiIzolatie: number;
  prinRegex: number;
  prinModel: number;
  prinSablon: number;
  prinMemorie: number;
  /** Linii confirmate sau corectate direct de om, in ecranul de import. */
  prinOm: number;
  faraMasura: number;
  trimiseLaModel: number;
  reziduale: number;
  modelFaraRaspuns: number;
  /** Linii care n-au mai plecat la model din cauza plafonului `maxLiniiModel`. */
  trunchiat: number;
  tarifate: number;
  deValidat: number;
  cuAvertisment: number;
  netarifate: number;
  /** Randuri care vin izolate de la producator, scoase din oferta (`estePreizolat`). */
  preizolate: number;
  valoareTotala: number;
  /**
   * Randuri care spun ca fisierul e o lista de MANOPERA, nu de material +
   * manopera.
   *
   * Nu e un detaliu de afisare, e o capcana de pret masurata. `Anexa 1 la
   * contract - Oferta 06.12.2024.xlsx` e o oferta de manopera pura: sectiunile
   * ei scriu "1. Izolatii conducte PPR cu Armaflex gr. 9 mm - manopera :", iar
   * preturile semnate sunt 2,20 / 2,30 / 3,00 EUR/ml — tariful plat de
   * manopera din `.claude/liste-preturi.md`. Listele pe care le are motorul
   * sunt material + manopera, deci aceleasi pozitii ies la 5,79-8,84 EUR/ml,
   * adica **de 2,5 pana la 3,8 ori** pretul semnat.
   *
   * Fisierul iese azi cu 0 pozitii, fiindca randurile lui de date n-au text
   * (descrierea sta in antetul de sectiune, randul are doar cifre). Rezultatul
   * e CORECT — ce ar fi gresit e sa fortam acoperirea pana cand pozitiile se
   * tarifeaza din matricea nepotrivita. Contorul asta exista ca ecranul sa
   * poata spune "n-avem lista" in loc sa arate o foaie goala.
   */
  randuriManopera: number;
}

/**
 * O linie rezolvata: extragerea, de unde vine, si textul din care a iesit.
 *
 * `text` e textul randului in momentul in care extragerea i-a fost data —
 * citita de model, confirmata sau corectata de om. Fara el, o descriere
 * schimbata dupa aceea nu se vedea: linia `om` nu se re-extragea, iar a
 * modelului se pastra, deci pretul ramanea pe textul vechi, marcat „Gata".
 * Verificat in browser pe 15 septembrie 2026: dupa „Modifică", scoasa tabla din
 * descriere, pozitia ramanea la 45,24 €/ml. Lipsa lui inseamna „textul de acum",
 * pe care nucleul il completeaza la prima trecere (`stampileazaText`).
 */
/**
 * Rândul pus la ofertă de om din „Lăsate afară” (`src/import/lasate-afara.ts`,
 * 14 noiembrie 2026). E o citire nesigură (`sursa: "model"`, încredere 0):
 * trece la „De verificat” până o confirmă sau o corectează omul. Spre
 * deosebire de citirea modelului, regulile nu-l mai scot (nu e altă meserie,
 * nu vine izolat): omul a spus că e izolație.
 */
export const PUS_DE_OM = "pus la ofertă de om, din „Lăsate afară”";
const pusDeOm = (r: Rezolvare | undefined): boolean => r?.sursa === "model" && r.extras.motiv === PUS_DE_OM;

export interface Rezolvare {
  extras: LinieExtrasa;
  sursa: Sursa;
  text?: string;
  /**
   * Doar pe `sursa: "om"` (D5, 21 decembrie 2026). `false` = omul a schimbat
   * rândul (o casetă, „Pune grosimea”, editorul), dar nu l-a confirmat cu
   * „E bine” după: schimbarea rămâne a lui (nu se recitește din text), dar
   * regulile îl judecă iar, deci un motiv de verificat îl ține „De verificat”.
   * Lipsă = confirmat: ce pune `confirma` și rândurile omului salvate înainte.
   */
  confirmat?: boolean;
  /** Rândul fusese confirmat („E bine”), apoi schimbat: propoziția o spune. */
  dupaConfirmare?: boolean;
  /**
   * Descrierea s-a schimbat, iar recitirea n-a spus aceste câmpuri: au rămas
   * cele de dinainte (D9). Rândul e „De verificat” până la „E bine” sau o corectură.
   */
  pastrate?: CampPastrat[];
}

/** Câmpurile pe care recitirea le poate păstra de dinainte (D9). */
export type CampPastrat = "sistem" | "diametru" | "grosime" | "forma" | "gol" | "protectie";

/**
 * Recitirea unei descrieri schimbate **completează**, nu înlocuiește (D9, 21
 * decembrie 2026). Până atunci rândul se recitea de la zero, doar cu regulile:
 * ce citise modelul sau scrisese omul și regulile nu știu citi (diametrul,
 * materialul) dispărea, cu tot cu preț („material K flex” adăugat în descriere).
 * Acum un câmp pe care textul nou îl spune se ia din text; unul pe care nu-l
 * spune rămâne cel de dinainte. Protecția e excepția: dacă textul vechi o
 * numea, iar cel nou nu, omul a scos-o din descriere (ca până acum).
 */
export function intregesteRecitirea(
  vechi: LinieExtrasa, nou: LinieExtrasa | undefined, textVechi: string,
): { extras: LinieExtrasa; pastrate: CampPastrat[] } {
  if (!nou || nou.sistem === null) {
    const pastrate: CampPastrat[] = vechi.sistem === null ? [] : ["sistem"];
    if (vechi.diametru_valoare !== null) pastrate.push("diametru");
    if (vechi.grosime_mm !== null) pastrate.push("grosime");
    if (vechi.gol_latime_mm !== null) pastrate.push("gol");
    if (vechi.straturi_extra.some((x) => JACHETE.has(x.sistem))) pastrate.push("protectie");
    return { extras: { ...vechi, incredere: 0 }, pastrate };
  }
  const pastrate: CampPastrat[] = [];
  const e: LinieExtrasa = { ...nou, incredere: 0 };
  if (nou.diametru_valoare === null && vechi.diametru_valoare !== null && nou.gol_latime_mm === null) {
    e.diametru_valoare = vechi.diametru_valoare; e.diametru_tip = vechi.diametru_tip; pastrate.push("diametru");
  }
  if (nou.grosime_mm === null && vechi.grosime_mm !== null && nou.sistem !== "goluri_foc") {
    e.grosime_mm = vechi.grosime_mm; pastrate.push("grosime");
  }
  if (nou.forma === null && vechi.forma !== null) { e.forma = vechi.forma; pastrate.push("forma"); }
  if (nou.gol_latime_mm === null && vechi.gol_latime_mm !== null && nou.sistem === "goluri_foc") {
    e.gol_latime_mm = vechi.gol_latime_mm; e.gol_inaltime_mm = vechi.gol_inaltime_mm; pastrate.push("gol");
  }
  const jachete = vechi.straturi_extra.filter((x) => JACHETE.has(x.sistem)
    && !sistemScris(textVechi, x.sistem) && !nou.straturi_extra.some((y) => JACHETE.has(y.sistem)));
  if (jachete.length) { e.straturi_extra = [...nou.straturi_extra, ...jachete]; pastrate.push("protectie"); }
  return { extras: e, pastrate };
}

/** Rândul omului pe care l-a confirmat cu „E bine” (sau salvat înainte de 21 decembrie 2026). */
export const omConfirmat = (r: Rezolvare | undefined): boolean => r?.sursa === "om" && r.confirmat !== false;

export interface Rezultat {
  foi: FoaieBruta[];
  brute: LinieCuSectiune[];
  rezolvate: Map<number, Rezolvare>;
  linii: LinieProcesata[];
  statistici: Statistici;
}

/**
 * Ce citeste stratul determinist dintr-un text dat. Pentru editorul de pozitie,
 * care arata campurile recitite dintr-o descriere inainte ca omul s-o salveze.
 *
 * Trece pe aici, nu direct prin `extract-regex.js`: e aceeasi regula ca la
 * import, iar `tests/structura.test.ts` nu lasa ecranul sa aiba alta.
 */
export function citesteText(
  index: number, text: string, um?: string, sectiune?: string, cantitate?: number,
): LinieExtrasa {
  return extrageDeterminist(index, text, um, sectiune, cantitate).linie;
}

const JACHETE = new Set<string>(["tabla", "tabla_inox", "pvc"]);

/**
 * Jacheta (tabla, inox, PVC) sta mereu PESTE izolatie, oricum ar fi fost
 * scrisa ordinea in extragere.
 *
 * Motorul pune primul strat pe teava si creste geometria de acolo, deci o
 * jacheta pusa prima muta toate randurile. Modelul face exact greseala asta,
 * si nu constant: pe „Caseta izolatie armaturi ... din tabla inox 304 si vata
 * minerala" (Izolatii Transavia), la `temperature 0`, o rulare a dat 14 linii
 * cu `tabla_inox` ca sistem principal, urmatoarea niciuna. E fizica, nu
 * interpretare, deci se repara aici, stabil — ordinea dintre izolatii si
 * dintre jachete ramane cea scrisa.
 */
function jachetaLaExterior<T extends { sistem: string }>(straturi: T[]): T[] {
  return [...straturi.filter((s) => !JACHETE.has(s.sistem)), ...straturi.filter((s) => JACHETE.has(s.sistem))];
}

/**
 * Livrarea unei TEVI, cu izolatia doar „inclusiv": clientul cumpara teava.
 *
 * `oferta-118-nisal.xlsx`, randul 83: „Edelstahlrohr für Abgas von
 * Dieselpumpen | Teava de inox pentru evacuarea gazelor arse ...; inclusiv
 * izolatie termica avand grosimea de vata minerala 50 mm ...; inclusiv
 * confectionare pipa ... vopsire". Semnat 20,09 €/m; vata 50 pe ø125 da 14,68,
 * si nicio combinatie din liste nu da 20,09 — pretul e al tevii, al pipei si
 * al vopsirii, facut de om. Ca la protectia la foc a tubulaturii: alta lucrare,
 * fara lista.
 *
 * La fel `cerere-de-oferta-spital.xlsx`, foile „teava olzn canelata +
 * izolatie", „teava prev can + izolatie", „teava PEX+izolatie": „Teava din
 * otel zincata serie medie, imbinata prin cuplaje rapide, inclusiv fitinguri,
 * treceri prin pereti ..., sistem complet de sustinere ..., izolatie in
 * grosime de 20 mm". Pe calea cu model ieseau „Gata", cu vata si tabla.
 *
 * Cere AMBELE: randul incepe cu teava (sau o coloana a lui incepe cu ea) si
 * spune ca e livrarea ei — izolatia „inclusiv", sau imbinari, fitinguri,
 * sustineri, seria tevii. „Izolatie ... pe teava DN50" nu intra aici.
 */
const RE_TEAVA_LIVRATA = /(?:^|\|)\s*(?:[a-zäöü]*rohr\b|teav[aă]\b|țeav[aă]\b|tevi\b|țevi\b|pipe\b)/i;
const RE_IZOLATIE_INCLUSA = /inclusiv\s+izola|including\s+(?:thermal\s+)?insulation|inkl\.?\s+(?:w[aä]rme)?d[aä]mm/i;
const RE_LIVRARE_TEAVA =
  /[îi]mbinat|fitinguri|cuplaj|sus[țt]inere|serie\s+(?:medie|u[șs]oar[aă]|grea)|manson\s+alunecator/i;

export function esteLivrareDeTeava(text: string): boolean {
  return RE_TEAVA_LIVRATA.test(text) && (RE_IZOLATIE_INCLUSA.test(text) || RE_LIVRARE_TEAVA.test(text));
}

/**
 * Izolarea unui ECHIPAMENT, nu a unei tevi: listele sunt pe metru de teava.
 *
 * Cererea TRANSAVIA (abur), randul 25: „Izolare echipament DISTRIBUITOR ABUR
 * cu vata minerala si protectie cu tabla de aluminiu, g100 D=500, L=4500, 10
 * racorduri". Oferta 284 are 2.296,70 €/buc. Determinist iesea „fara
 * diametru"; modelul citea D=500 ca teava si dadea 191,83 € prin formula pe mp
 * (−92%). Nicio regula din liste nu da 2.296,70: 17,5 × pretul pe ml la ø500
 * g100, iar 17,5 nu iese nici din L, nici din coeficientul de distribuitor
 * (4,5), nici din racorduri. Pretul e al omului.
 *
 * Doar pe cuvantul „echipament": „distribuitor" singur e si o FORMA din liste
 * (coloana „pompa, filtru, distribuitor", multiplicator pe pretul tevii).
 */
const RE_ECHIPAMENT = /\bechipament|\bequipment\b/i;

export function esteIzolareDeEchipament(text: string): boolean {
  return RE_ECHIPAMENT.test(text);
}

/**
 * Ce vine deja izolat de la producator: nu e lucrarea firmei, deci nu e
 * pozitie de ofertat. Firma, la intalnirea din 5 octombrie 2026: „de obicei nu
 * se face izolatia pe tevile preizolate".
 *
 * `cerere-de-oferta-book15.xlsx`: „insulated flexible circular duct ... with
 * 25 mm fiberglass insulation" (12 randuri) si „Storage tank ... with 20 mm
 * closed polyethylene cells insulation, with PVC outer protection" — tubulatura
 * flexibila si rezervorul se cumpara izolate. Iesea „fara pret" (vata 25 mm nu
 * exista, PVC peste lista).
 */
const RE_PREIZOLAT =
  /insulated\s+flexible|flexibil[aă],?\s+(?:izolat|insulat)|pre-?izolat|pre-?insulated|storage\s+tank|rezervor\s+de\s+acumulare/i;

export function estePreizolat(text: string): boolean {
  return RE_PREIZOLAT.test(text);
}

/**
 * Protectia la foc a tubulaturii, din lista Conlit (`src/pricing/conlit.ts`, N7):
 * pretul pe m² al clasei EI scrise pe rand × suprafata. Clasa cu pret in lista:
 * „Gata” (motivul `protectie_foc` e dovedit). Clasa fara pret: „Fara pret”, cu
 * pretul de mana. Fara clasa scrisa: intrebare pentru client.
 *
 * Pana pe 30 noiembrie 2026: 48 €/m² pe orice clasa, mereu „De verificat”.
 * EI60 iese tot 48 (Oferta 27.04.2026, NISAL), acum din lista.
 */
function tarifeazaProtectieFoc(
  extras: LinieExtrasa, cantitate: number, text: string, conlit: ListaConlit,
): RezultatTarifare | { eroare: string; codEroare: CodNetarifare } {
  const clasa = clasaEI(text);
  if (!clasa) {
    return { eroare: "Protecția la foc a tubulaturii fără clasa EI: prețul Conlit e pe clasă.", codEroare: "protectie_foc_fara_clasa" };
  }
  const pe_mp = pretConlit(conlit, clasa);
  if (pe_mp === null) {
    return {
      eroare: `Lista Conlit n-are preț pentru EI${clasa}: scrie-l în Setări › Liste de prețuri, sau pune prețul de mână.`,
      codEroare: "protectie_foc_fara_pret",
    };
  }
  // Conlit fara grosime pe rand: 60 mm, pe orice clasa (firma, 23 noiembrie; noi, 30 noiembrie 2026).
  const grosime = grosimeProtectieFoc(text) ?? extras.grosime_mm ?? 60;
  const { mpPeMl, od } = suprafataPeMetru(extras, text, grosime);
  const unitar = bani(pe_mp * mpPeMl);
  const n = `protectie la foc a tubulaturii EI${clasa}: ${pe_mp} €/m² din lista Conlit` +
    `${conlit.implicita ? " de pornire (EI60 din Oferta 27.04.2026)" : ` din ${conlit.valabil}`}` +
    (od ? `; pe ø${od}: ${mpPeMl} m²/ml` : mpPeMl !== 1 ? `; ${mpPeMl} m²/ml` : "");
  return {
    straturi: [{
      sistem: "vata_minerala", grosime_mm: grosime, diametru_geometric: od, rand_lista: 0,
      pret_unitar: pe_mp, multiplicator: mpPeMl, inclus: true,
    }],
    pret_unitar: unitar, multiplicator: mpPeMl, cantitate, total: bani(unitar * cantitate), moneda: "EUR",
    note: [n], noteDeVerificat: [n], motiveDeVerificat: ["protectie_foc"],
  };
}

/**
 * Suprafata de tubulatura pe metru, pentru pretul pe m² al protectiei la foc:
 * 1 cand randul e in m²; pe ml, din diametru sau din A × B (regula firmei).
 * Aceeasi la Conlit si la Pirorock.
 */
function suprafataPeMetru(extras: LinieExtrasa, text: string, grosime: number): { mpPeMl: number; od: number } {
  let mpPeMl = 1;
  let od = 0;
  // Pe metru doar cand randul e chiar in metri si are diametru: o „inchidere de
  // gol" citita gresit de model poarta diametrul tevii, nu al tubulaturii.
  if (extras.diametru_valoare !== null && extras.diametru_tip && extras.forma === "ml"
      && extras.sistem !== "goluri_foc") {
    od = toOuterDiameter(extras.diametru_valoare, extras.diametru_tip);
    mpPeMl = bani((od + 2 * grosime) / 1000 * PI_FIRMA);
  } else if (extras.forma === "ml" || extras.forma === null) {
    // Tubulatura rectangulara de desfumare in metri: pretul e pe m², deci se
    // inmulteste cu suprafata pe metru (regula firmei), nu cu 1.
    const r = mpPeMlRectangular(text, grosime);
    if (r) mpPeMl = r.mp;
  }
  return { mpPeMl, od };
}

/**
 * Placa de foc a unui rand cu pret pus de mana, cand lista n-are pret pe el:
 * stratul (geometria, fara pret) si motivul, ca la randul tarifat din lista.
 */
function placaFocDeMana(
  extras: LinieExtrasa, text: string, cod: CodNetarifare | undefined,
): { straturi: StratTarifat[]; motiv: "protectie_foc" | "protectie_foc_pirorock" } | null {
  const pirorock = cod === "pirorock_fara_pret";
  if (!pirorock && cod !== "protectie_foc_fara_pret") return null;
  const grosime = (pirorock ? grosimePirorock(text) : null) ?? extras.grosime_mm ?? 60;
  const { mpPeMl, od } = suprafataPeMetru(extras, text, grosime);
  return {
    straturi: [{ sistem: "vata_minerala", grosime_mm: grosime, diametru_geometric: od, rand_lista: 0, pret_unitar: 0, multiplicator: mpPeMl, inclus: true }],
    motiv: pirorock ? "protectie_foc_pirorock" : "protectie_foc",
  };
}

/**
 * Protectia la foc cu placi Pirorock (Techrock), din lista Pirorock
 * (`src/pricing/pirorock.ts`): pretul pe m² al GROSIMII placii × suprafata,
 * ca la Conlit. Grosime cu pret in lista: „Gata” (`protectie_foc_pirorock`,
 * dovedit). Lista goala pe grosimea aia: „Fara pret”, cu pretul de mana.
 *
 * Alta grosime decat 40 sau 60 mm: tot „Fara pret”, nu cea mai apropiata. Placa
 * de 50 mm costa altceva decat cea de 60, iar pretul e oricum scris de firma de
 * mana; o grosime apropiata „De verificat” ar fi un pret inventat de noi.
 * Fara grosime scrisa: intrebare pentru client, ca la Conlit fara clasa.
 */
function tarifeazaPirorock(
  extras: LinieExtrasa, cantitate: number, text: string, lista: ListaPirorock,
): RezultatTarifare | { eroare: string; codEroare: CodNetarifare } {
  const grosime = grosimePirorock(text) ?? extras.grosime_mm;
  if (grosime === null) {
    return { eroare: "Protecția la foc cu Pirorock fără grosimea plăcii: prețul Pirorock e pe grosime (40 sau 60 mm).", codEroare: "pirorock_fara_grosime" };
  }
  const pe_mp = pretPirorock(lista, grosime);
  if (pe_mp === null) {
    return {
      eroare: grosime === 40 || grosime === 60
        ? `Lista Pirorock n-are preț pentru ${grosime} mm: scrie-l în Setări › Liste de prețuri, sau pune prețul de mână.`
        : `Lista Pirorock are prețuri doar pe 40 și 60 mm, iar rândul cere ${grosime} mm: pune prețul de mână.`,
      codEroare: "pirorock_fara_pret",
    };
  }
  const { mpPeMl, od } = suprafataPeMetru(extras, text, grosime);
  const unitar = bani(pe_mp * mpPeMl);
  const n = `protectie la foc cu placi Pirorock ${grosime} mm: ${pe_mp} €/m² din lista Pirorock din ${lista.valabil}` +
    (od ? `; pe ø${od}: ${mpPeMl} m²/ml` : mpPeMl !== 1 ? `; ${mpPeMl} m²/ml` : "");
  return {
    straturi: [{
      sistem: "vata_minerala", grosime_mm: grosime, diametru_geometric: od, rand_lista: 0,
      pret_unitar: pe_mp, multiplicator: mpPeMl, inclus: true,
    }],
    pret_unitar: unitar, multiplicator: mpPeMl, cantitate, total: bani(unitar * cantitate), moneda: "EUR",
    note: [n], noteDeVerificat: [n], motiveDeVerificat: ["protectie_foc_pirorock"],
  };
}

/**
 * Tubulatura rectangulara data in metri: suprafata pe metru, cu regula firmei
 * (23 noiembrie 2026): 2 × (A + g + B + g) / 1000, adica 2 × (A + B + 2g). Noi
 * propuseseram 4g (perimetrul exterior al izolatiei, din registrul de
 * conversie); firma a corectat: 400 × 300 cu vata 50 → 1,6 m²/ml.
 */
const RE_RECTANGULAR = /rectangular|dreptunghi|eckig|tubulatur|\bcanal\b|\bduct\b|kanal/i;
const RE_A_X_B = /(?<![\d.,])(\d{2,4})\s*[x×X*]\s*(\d{2,4})(?![\d.,]|\s*[x×X*]\s*\d)/;
export function mpPeMlRectangular(text: string, grosime: number): { a: number; b: number; mp: number } | null {
  if (!RE_RECTANGULAR.test(text)) return null;
  const m = text.match(RE_A_X_B);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return { a, b, mp: bani(2 * (a + b + 2 * grosime) / 1000) };
}

/**
 * Cotul de tubulatura rectangulara cu „R=1,8” (carnetul, Adrian, 22 decembrie
 * 2026): R e lungimea cotului, in metri, iar cotul se socoteste ca R metri din
 * aceeasi tubulatura. Fara unitate, peste 10 e in mm (nimeni nu scrie un cot de
 * 15 m). Doar pe rand rectangular cu A × B: altundeva „R” poate fi orice.
 */
const RE_R_COT = /(?<![\p{L}\d])R\s*=\s*(\d+(?:[.,]\d+)?)\s*(mm|m)?(?![\p{L}\d])/iu;
export function lungimeCot(text: string): number | null {
  const m = text.match(RE_R_COT);
  if (!m) return null;
  const v = Number(m[1]!.replace(",", "."));
  if (!(v > 0)) return null;
  const mm = m[2]?.toLowerCase() === "mm" || (m[2] === undefined && v > 10);
  return mm ? v / 1000 : v;
}

/**
 * Cutia plenum si schimbatorul de caldura paralelipipedic (Adrian, 22 decembrie
 * 2026): „500/300/200”, „500x300x200” sau „500/300 h=200”, langa cuvantul care
 * spune ce e. Fara cuvant, trei numere pot fi orice (un gol, o tava).
 */
const RE_CUTIE = /plenum|schimb[aă]t[oa]r|heat\s*exchanger|w[aä]rme(?:ü|ue|u)?bertrager|w[aä]rmetauscher/i;
const RE_A_B_C = /(?<![\d.,])(\d{2,4})\s*[x×X*/]\s*(\d{2,4})\s*(?:[x×X*/]|,?\s*h\s*=)\s*(\d{2,4})(?![\d.,])/;
export function dimensiuniCutie(text: string): [number, number, number] | null {
  if (!RE_CUTIE.test(text)) return null;
  const m = text.match(RE_A_B_C);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * Suprafata izolata a unei cutii, formula data de Adrian: fiecare latura creste
 * cu grosimea izolatiei O DATA (500 + 30 = 530), nu cu 2g:
 * 2 × [(a+g)(b+g) + (a+g)(c+g) + (b+g)(c+g)], in m². 500/300/200 cu vata 30:
 * 0,53 × 0,33 × 2 + 0,53 × 0,23 × 2 + 0,33 × 0,23 × 2 = 0,7454 m². Patru
 * zecimale, ca in exemplul lui; banii se rotunjesc dupa, pe strat.
 */
export function suprafataCutie([a, b, c]: readonly [number, number, number], g: number): number {
  const [x, y, z] = [a + g, b + g, c + g];
  return Math.round(2 * (x * y + x * z + y * z) / 1e6 * 1e4) / 1e4;
}

/**
 * Tubulatură rectangulară fără diametru (D7, 21 decembrie 2026): rândul pe care
 * verificarea arată „A × B” în coloana Diametru. Dimensiunile scrise de om stau
 * în câmpurile golului (`gol_latime_mm`, `gol_inaltime_mm`), care pe altceva
 * decât o închidere de gol nu se folosesc; altfel, cele din text.
 */
export function dimensiuniRectangulare(
  e: Pick<LinieExtrasa, "sistem" | "diametru_valoare" | "gol_latime_mm" | "gol_inaltime_mm">, text: string,
): { a: number | null; b: number | null } | null {
  if (e.sistem === null || e.sistem === "goluri_foc" || e.diametru_valoare !== null || !RE_RECTANGULAR.test(text)) return null;
  const din = mpPeMlRectangular(text, 0);
  return { a: e.gol_latime_mm ?? din?.a ?? null, b: e.gol_inaltime_mm ?? din?.b ?? null };
}

/** Unitatea scrisa in descriere, cand coloana UM e goala: „Di60, g40 - ML”, „m.l.”, „m²”. */
// „Tubulatura spiro [m]” (Sun Plaza): unitatea între paranteze, după denumire.
const RE_UM_IN_TEXT = /\bml\b|\bm\.l\.|\bmetr[iu]\b|\bm²|\bmp\b|\bbuc\b|[[(]\s*m\s*[\])]/i;
/** Pat de cabluri, jgheab, tava de cabluri. */
const RE_PAT_CABLURI = /pat\w*\s+(?:de\s+)?cabl|jgheab|cable\s+tray|kabeltrass|tav[aă]\s+(?:de\s+)?cabl/i;

/** π al firmei, din regula ei pentru suprafete („3,14"). */
const PI_FIRMA = 3.14;

/**
 * Izolarea unui echipament, pe suprafata lui: manta + doua capace, cu regula
 * firmei pentru suprafete, × pretul pe mp al straturilor × `K_ECHIPAMENT`.
 *
 * Singurul echipament cu pret semnat e distribuitorul de abur din Oferta 284:
 * g100, D=500, L=4500, 10 racorduri, 2.296,70 €. Suprafata cu vata 100 e
 * 10,66 m², iar vata 100 + tabla 0,8 pe mp fac 87,13 €: 928,83 €. Restul pana
 * la pretul semnat (×2,47) sunt racordurile, capacele si manopera pe un corp
 * care nu e teava. Factorul e dintr-o singura oferta, deci pozitia merge la om.
 */
const K_ECHIPAMENT = 2296.70 / 928.8318;

const RE_DIAMETRU_ECHIPAMENT = /(?:\bD\s*=|[Øø∅Ф])\s*(\d{3,4})/i;
const RE_LUNGIME_ECHIPAMENT = /\b[LH]\s*=\s*(\d{3,5})/i;

function tarifeazaEchipament(
  extras: LinieExtrasa, cantitate: number, destinatie: Destinatie, text: string,
): RezultatTarifare | null {
  const d = Number(text.match(RE_DIAMETRU_ECHIPAMENT)?.[1]);
  const l = Number(text.match(RE_LUNGIME_ECHIPAMENT)?.[1]);
  if (!d || !l || extras.sistem === null || extras.sistem === "goluri_foc") return null;
  const straturi = jachetaLaExterior([
    { sistem: extras.sistem, ...(extras.grosime_mm !== null ? { grosime_mm: extras.grosime_mm } : {}) },
    ...extras.straturi_extra.map((s) => ({ sistem: s.sistem, ...(s.grosime_mm !== null ? { grosime_mm: s.grosime_mm } : {}) })),
  ]);
  const peMp = tarifeazaPeMp({ straturi, cantitate: 1, destinatie });
  const izolatie = peMp.straturi.filter((s) => !JACHETE.has(s.sistem)).reduce((s, t) => s + (t.grosime_mm ?? 0), 0);
  const exterior = (d + 2 * izolatie) / 1000;
  const suprafata = PI_FIRMA * exterior * (l / 1000) + 2 * PI_FIRMA * (exterior / 2) ** 2;
  const unitar = bani(suprafata * peMp.pret_unitar * K_ECHIPAMENT);
  const n = `izolarea unui echipament: suprafata ${bani(suprafata)} m² (D=${d}, L=${l}, cu capace) × ` +
    `${peMp.pret_unitar} €/m² × ${K_ECHIPAMENT.toFixed(2)}, factorul distribuitorului din Oferta 284 (2.296,70 €). ` +
    "O singura valoare semnata: de verificat";
  return {
    straturi: peMp.straturi, pret_unitar: unitar, multiplicator: 1, cantitate,
    total: bani(unitar * cantitate), moneda: "EUR", suprafata_mp: bani(suprafata),
    note: [...(peMp.note ?? []), n], noteDeVerificat: [...(peMp.noteDeVerificat ?? []), n],
    motiveDeVerificat: [...(peMp.motiveDeVerificat ?? []), "echipament_suprafata"],
  };
}

/** Banda autoadeziva pe armaturi: un rand fara diametru, in metri. */
const RE_BANDA_ARMATURI = /band[aă]\s+autoadeziv/i;

/** Adauga o nota care cere ochi, cu motivul ei. */
function marcheaza(r: RezultatTarifare, n: string, motiv: MotivVerificare): void {
  r.note = [...(r.note ?? []), n];
  r.noteDeVerificat = [...(r.noteDeVerificat ?? []), n];
  r.motiveDeVerificat = [...(r.motiveDeVerificat ?? []), motiv];
}

/**
 * Grosimi scrise de client care inseamna, in practica firmei, alta grosime din
 * lista. Elastomerul nu se face in 20 mm (9 / 13 / 19 / 25 / 32), iar „S=20mm"
 * din Oferta 27.04.2026 e tarifat de firma cu pretul de 19 mm: DN100 15,71,
 * DN150 17,66, DN200 19,44 — 3 din 3, exact. Se aplica doar perechilor dovedite;
 * restul (vata g48) raman netarifate, decizia omului.
 */
const ECHIVALENTE: Partial<Record<string, Record<number, number>>> = {
  elastomer: { 20: 19 },
};

function cuEchivalente<T extends { sistem: string; grosime_mm?: number }>(
  straturi: T[], destinatie: Destinatie, forma: LinieExtrasa["forma"],
): { straturi: T[]; note: string[]; deVerificat: string[]; pesteLista: boolean } {
  const note: string[] = [];
  const deVerificat: string[] = [];
  let pesteLista = false;
  const out = straturi.map((s) => {
    if (s.grosime_mm === undefined) return s;
    const g = ECHIVALENTE[s.sistem]?.[s.grosime_mm];
    if (g !== undefined) {
      note.push(`${s.sistem} ${s.grosime_mm} mm nu exista in lista; tarifat ca ${g} mm, ca in Oferta 27.04.2026 (3 din 3)`);
      return { ...s, grosime_mm: g };
    }
    // Orice alta grosime scrisa care nu e in lista: cea mai apropiata, la
    // egalitate cea mai groasa, marcata. Transavia inox, „Di60, g48 - COT":
    // 48 nu e grosime de vata (20 / 30 / 40 / 50 …), iar regula 20 → 19 a
    // elastomerului e tot „cea mai apropiata". Peste ultima grosime, pe mp,
    // pretul se extrapoleaza in motor (`pretPeMp`), nu se coboara.
    if (s.sistem !== "vata_minerala" && s.sistem !== "elastomer") return s;
    const grosimi = listaDe(s.sistem, destinatie).lista.grosimi_mm;
    if (grosimi.length === 0 || grosimi.includes(s.grosime_mm)) return s;
    if (forma === "mp" && s.grosime_mm > Math.max(...grosimi)) return s;
    const scrisa = s.grosime_mm;
    const aproape = [...grosimi].sort((a, b) => Math.abs(a - scrisa) - Math.abs(b - scrisa) || b - a)[0]!;
    // Peste cea mai groasa din lista nu e o rotunjire (20 → 19), e alta
    // lucrare: doua straturi sau alt material. Pretul e propus, nu dovedit.
    const peste = scrisa > Math.max(...grosimi);
    pesteLista ||= peste;
    const n = peste
      ? `${s.sistem} ${scrisa} mm e peste cea mai groasa din lista (${Math.max(...grosimi)} mm); tarifat ca ${aproape} mm`
      : `${s.sistem} ${scrisa} mm nu exista in lista; tarifat ca ${aproape} mm, cea mai apropiata grosime`;
    note.push(n);
    deVerificat.push(n);
    return { ...s, grosime_mm: aproape };
  });
  return { straturi: out, note, deVerificat, pesteLista };
}

/**
 * L3 pe o singura linie extrasa.
 *
 * Sta separat de bucla pentru ca acelasi drum e parcurs si de testul de golden
 * files, pe iesirea inregistrata a modelului. Daca ar fi ramas inline, testul
 * ala ar fi verificat o COPIE a regulii, nu regula.
 *
 * Pozitia fara pret se MARCHEAZA, nu se ghiceste.
 */
export function tarifeazaExtras(
  extras: LinieExtrasa,
  cantitate: number,
  destinatie: Destinatie = "rezidential",
  /** Textul randului, pentru regulile care depind de el; lipsa = nu se aplica. */
  text?: string,
  /**
   * Textul pentru regulile care spun CE LUCRARE e randul (protectia la foc a
   * tubulaturii, echipamentul, livrarea de teava). Implicit `text`. Pe linia
   * confirmata de om, `text` lipseste (forma si straturile sunt ale lui), dar
   * lucrarea ramane cea scrisa de client: fara asta, distribuitorul TRANSAVIA
   * confirmat ramanea fara pret, iar torcretul confirmat cadea pe lista de vata.
   */
  textLucrare: string | undefined = text,
  /** Lista Conlit a firmei (protectia la foc a tubulaturii); lipsa = cea de pornire. */
  conlit: ListaConlit = CONLIT_IMPLICIT,
  /** Lista Pirorock a firmei (placile Techrock, pe grosime); lipsa = cea de pornire, goala. */
  pirorock: ListaPirorock = PIROROCK_IMPLICIT,
): { pret?: RezultatTarifare | RezultatGolFoc; eroare?: string; codEroare?: CodNetarifare } {
  // Protectia la foc a tubulaturii: si cand modelul a citit-o „inchidere de
  // gol" (spitalul, „Protectie la foc EI 60 pentru tubulaturile ... torcret"),
  // atata timp cat randul n-are dimensiunile unui gol.
  const golCuDimensiuni = extras.sistem === "goluri_foc"
    && extras.gol_latime_mm !== null && extras.gol_inaltime_mm !== null;
  if (textLucrare !== undefined && extras.sistem !== null && !golCuDimensiuni && esteProtectieLaFocTubulatura(textLucrare)) {
    try {
      const r = estePirorock(textLucrare)
        ? tarifeazaPirorock(extras, cantitate, textLucrare, pirorock)
        : tarifeazaProtectieFoc(extras, cantitate, textLucrare, conlit);
      return "eroare" in r ? r : { pret: r };
    } catch (e) {
      if (e instanceof DiametruNecunoscut) return { eroare: e.message, codEroare: "dn_necunoscut" };
      throw e;
    }
  }
  const material = textLucrare !== undefined && extras.sistem !== null && extras.sistem !== "goluri_foc";
  if (material && esteIzolareDeEchipament(textLucrare)) {
    const r = tarifeazaEchipament(extras, cantitate, destinatie, textLucrare);
    if (r) return { pret: r };
    return {
      eroare: "izolarea unui echipament fara D si L pe rand: suprafata nu se poate calcula",
      codEroare: "echipament",
    };
  }
  const t = tarifeazaIzolatie(extras, cantitate, destinatie, text, textLucrare);
  // Livrarea tevii cu izolatia „inclusiv": firma face izolatia, teava o livreaza
  // instalatorul. Se tarifeaza izolatia din liste; NISAL r83 a fost semnat
  // 20,09 €/m fata de 14,68 din liste, deci pozitia merge la om.
  if (material && t.pret && "straturi" in t.pret && esteLivrareDeTeava(textLucrare)) {
    marcheaza(t.pret, "livrare de teava cu izolatia inclusa: s-a tarifat doar izolatia din liste; teava, "
      + "fitingurile si sustinerile nu sunt in pret", "doar_izolatia");
  }
  return t;
}

function tarifeazaIzolatie(
  extras: LinieExtrasa,
  cantitate: number,
  destinatie: Destinatie,
  text?: string,
  /** Ce lucrare e rândul (banda pe armături): și pe linia omului. Vezi `tarifeazaExtras`. */
  textLucrare: string | undefined = text,
): { pret?: RezultatTarifare | RezultatGolFoc; eroare?: string; codEroare?: CodNetarifare } {
  try {
    if (extras.sistem === "goluri_foc") {
      if (extras.gol_latime_mm === null || extras.gol_inaltime_mm === null) {
        throw new PozitieNetarifata(
          "gol_fara_dimensiuni",
          "inchidere gol la foc fara dimensiunea golului; pretul vine din suprafata lui",
          { index: extras.index },
        );
      }
      return {
        pret: tarifeazaGolFoc({
          gol: { latime_mm: extras.gol_latime_mm, inaltime_mm: extras.gol_inaltime_mm },
          cantitate,
          destinatie,
        }),
      };
    }
    // Fara sistem linia nu e pozitie de izolatie: nimic de tarifat, nicio cauza.
    if (extras.sistem === null) return {};
    const { straturi, note: echivalente, deVerificat: apropiate, pesteLista } = cuEchivalente(jachetaLaExterior([
      { sistem: extras.sistem, ...(extras.grosime_mm !== null ? { grosime_mm: extras.grosime_mm } : {}) },
      ...extras.straturi_extra.map((s) => ({
        sistem: s.sistem, ...(s.grosime_mm !== null ? { grosime_mm: s.grosime_mm } : {}),
      })),
    ]), destinatie, extras.forma);
    const cuNote = <R extends RezultatTarifare>(r: R): R => {
      const out: R = echivalente.length ? { ...r, note: [...echivalente, ...(r.note ?? [])] } : r;
      if (apropiate.length) {
        out.noteDeVerificat = [...(out.noteDeVerificat ?? []), ...apropiate];
        out.motiveDeVerificat = [...(out.motiveDeVerificat ?? []), pesteLista ? "grosime_peste_lista" : "grosime_apropiata"];
      }
      return out;
    };
    if (extras.sistem && extras.diametru_valoare !== null && extras.diametru_tip) {
      const pret = cuNote(tarifeaza({
        diametru: { valoare: extras.diametru_valoare, tip: extras.diametru_tip },
        straturi,
        forma: extras.forma ?? "ml",
        cantitate,
        destinatie,
      }));
      return { pret };
    }

    // Sistemul e cunoscut, dar diametrul nu — deci nu se poate cauta NICIUN
    // rand: listele sunt indexate doar pe o. Pana acum aici se intorcea `{}`,
    // adica pozitia ramanea fara pret, fara eroare, fara cod si — daca modelul
    // raportase incredere peste prag — fara sa fie nici macar marcata. Se vedea
    // exclusiv ca diferenta intre doua contoare.
    //
    // Masurat pe golden files: doua pozitii din `oferta-118-nisal.xlsx`,
    // amandoua tubulatura RECTANGULARA (`Luftleitg. eckig`,
    // `Entrauchungskanal`, UM `m²`) — care chiar n-are diametru, ci A x B.
    // Conversia perimetrului e in `.claude/tevi.md` si nu e implementata.
    // Pana atunci pozitia se MARCHEAZA, ca oricare alta fara pret.
    // Fara diametru, dar pe suprafata: tubulatura rectangulara in m² se
    // tarifeaza din coloana `per_mp` a listei (Oferta 27.04.2026, 79,73 exact).
    if (extras.sistem !== null && extras.forma === "mp") {
      return { pret: cuNote(tarifeazaPeMp({ straturi, cantitate, destinatie })) };
    }
    // Tubulatura rectangulara in metri, cu A × B pe rand: suprafata pe metru
    // dupa regula firmei, × pretul pe m² al straturilor (`mpPeMlRectangular`).
    // Inaintea „doar jachetei fara diametru”: tubulatura doar cu tabla (carnetul,
    // „500/300 (doar Al)”, 22 decembrie 2026) lua altfel metrii drept m².
    const izolatie = straturi.filter((x) => !JACHETE.has(x.sistem));
    const g = izolatie.reduce((sum, x) => sum + (x.grosime_mm ?? 0), 0);
    // A × B scrise de om în verificare (D7, în câmpurile golului) bat cele din text.
    const cuGrosimi = izolatie.every((x) => x.grosime_mm !== undefined);
    // Cutia plenum / schimbatorul: suprafata cutiei pe bucata, × pretul pe m² al straturilor.
    const cutie = textLucrare !== undefined && cuGrosimi ? dimensiuniCutie(textLucrare) : null;
    if (cutie) {
      const sup = suprafataCutie(cutie, g);
      const peMp = tarifeazaPeMp({ straturi, cantitate: 1, destinatie });
      const pe = peMp.straturi.map((x) => ({ ...x, multiplicator: sup }));
      const unitar = bani(pe.reduce((sum, x) => sum + bani(x.pret_unitar * sup), 0));
      const [a, b, c] = cutie;
      const r = cuNote({
        ...peMp, straturi: pe, pret_unitar: unitar, multiplicator: sup, cantitate, total: bani(unitar * cantitate),
        suprafata_mp: sup, note: (peMp.note ?? []).slice(1),
      });
      const m = (n: number): string => String(Math.round((n + g) / 10) / 100).replace(".", ",");
      marcheaza(r, `cutie ${a} × ${b} × ${c}, izolatie ${g} mm: ${m(a)} × ${m(b)} × 2 + ${m(a)} × ${m(c)} × 2 + ${m(b)} × ${m(c)} × 2 = `
        + `${String(sup).replace(".", ",")} m² pe bucata, × pretul pe m²`, "cutie_paralelipiped");
      return { pret: r };
    }
    // Cotul rectangular cu R: R metri din aceeasi tubulatura (pretul pe metru × R).
    const cotR = extras.forma === "cot" && textLucrare !== undefined ? lungimeCot(textLucrare) : null;
    const dim = textLucrare !== undefined && (extras.forma === "ml" || extras.forma === null || cotR !== null)
      && cuGrosimi ? dimensiuniRectangulare(extras, textLucrare) : null;
    const rect = dim?.a && dim.b ? { a: dim.a, b: dim.b, mp: bani(2 * (dim.a + dim.b + 2 * g) / 1000) } : null;
    if (rect && cotR !== null) {
      const peMp = tarifeazaPeMp({ straturi, cantitate: 1, destinatie });
      const peMl = bani(peMp.straturi.reduce((sum, x) => sum + bani(x.pret_unitar * rect.mp), 0));
      const unitar = bani(peMl * cotR);
      const sup = Math.round(rect.mp * cotR * 1e4) / 1e4;
      const pe = peMp.straturi.map((x) => ({ ...x, multiplicator: sup }));
      const r = cuNote({
        ...peMp, straturi: pe, pret_unitar: unitar, multiplicator: sup, cantitate, total: bani(unitar * cantitate),
        suprafata_mp: sup, note: (peMp.note ?? []).slice(1),
      });
      const R = String(cotR).replace(".", ",");
      marcheaza(r, `cot de tubulatura rectangulara ${rect.a} × ${rect.b}, R=${R} m = ${R} ml: `
        + `${String(peMl).replace(".", ",")} €/ml (2 × (${rect.a} + ${rect.b} + 2 × ${g}) / 1000 = ${String(rect.mp).replace(".", ",")} m²/ml) × ${R}`,
        "rectangular_pe_ml");
      return { pret: r };
    }
    if (rect && extras.forma !== "cot") {
      const peMp = tarifeazaPeMp({ straturi, cantitate: 1, destinatie });
      const pe = peMp.straturi.map((x) => ({ ...x, multiplicator: rect.mp }));
      const unitar = bani(pe.reduce((sum, x) => sum + bani(x.pret_unitar * rect.mp), 0));
      // `suprafata_mp`: necesarul comandă din ea (testul complet, 26 noiembrie 2026). Fără ea vedea un
      // strat fără diametru și socotea ca la o țeavă de ø0: 500×400, vată 40, 30 ml → 8,25 m² în loc de 64,68.
      const r = cuNote({
        ...peMp, straturi: pe, pret_unitar: unitar, multiplicator: rect.mp, cantitate, total: bani(unitar * cantitate),
        suprafata_mp: rect.mp, note: (peMp.note ?? []).slice(1),
      });
      marcheaza(r, `tubulatura rectangulara ${rect.a} × ${rect.b} in metri: 2 × (${rect.a} + ${rect.b} + 2 × ${g}) / 1000 = `
        + `${String(rect.mp).replace(".", ",")} m²/ml (regula firmei), × pretul pe m²`, "rectangular_pe_ml");
      return { pret: r };
    }
    // Doar jacheta, fara diametru si fara m² pe UM: spitalul, „Sistem complet de
    // protectie mecanica a izolatiilor ... din tabla zincata", 56 si 22 „buc."
    // in doua sectiuni unde celelalte scriu mp. Tabla se masoara pe suprafata.
    // O piesa (cotul) de tubulatura rectangulara A × B nu e o suprafata de tabla:
    // lista n-are coeficient de cot pe rectangular, deci ramane „Fara pret” mai jos.
    const piesaRect = extras.forma !== null && extras.forma !== "ml" && textLucrare !== undefined
      && !!dimensiuniRectangulare(extras, textLucrare)?.b;
    if (straturi.every((s) => JACHETE.has(s.sistem)) && !piesaRect) {
      const r = cuNote(tarifeazaPeMp({ straturi, cantitate, destinatie }));
      marcheaza(r, "protectie cu tabla fara diametru: tarifata pe mp, cantitatea luata ca m²", "um_bucata");
      return { pret: r };
    }
    // Banda autoadeziva pe armaturi (spitalul, „Izolatii armaturi banda
    // autoadeziva", 45 m): cea mai subtire izolatie de elastomer, pe primul rand.
    // Spune ce lucrare e rândul, deci citește `textLucrare`: confirmată, poziția
    // (fără diametru, deci tot pe regula benzii) își păstrează prețul (14 noiembrie 2026).
    if (extras.sistem === "elastomer" && textLucrare !== undefined && RE_BANDA_ARMATURI.test(textLucrare)) {
      const rand = diametreDin(listaDe("elastomer", destinatie).lista)[0]!;
      const r = cuNote(tarifeaza({
        diametru: { valoare: rand, tip: "exterior" }, straturi: [{ sistem: "elastomer", grosime_mm: 9 }],
        forma: "ml", cantitate, destinatie,
      }));
      marcheaza(r, `banda autoadeziva pe armaturi: pretul elastomerului de 9 mm pe randul ${rand}, pe metru`, "banda_armaturi");
      return { pret: r };
    }
    if (extras.sistem !== null) {
      throw new PozitieNetarifata(
        "fara_diametru",
        "pozitia n-are diametru, iar listele de preturi se cauta doar pe diametru exterior; "
        + "tubulatura rectangulara se masoara A x B si nu are inca regula de conversie",
        { index: extras.index, sistem: extras.sistem, forma: extras.forma },
      );
    }
    return {};
  } catch (e) {
    // `DiametruNecunoscut` nu e `PozitieNetarifata` — vine din `dn-table.ts`,
    // care nu stie nimic despre tarifare — dar pentru omul care se uita la
    // ecran e exact acelasi fel de blocaj: o pozitie fara pret, cu o cauza.
    // Se mapeaza aici, la granita, ca sa nu se imprastie doua ierarhii de
    // erori mai departe in cod.
    if (e instanceof DiametruNecunoscut) {
      return { eroare: e.message, codEroare: "dn_necunoscut" };
    }
    if (e instanceof PozitieNetarifata) {
      return { eroare: e.message, codEroare: e.cod };
    }
    return { eroare: String(e) };
  }
}

/**
 * Plasa de siguranta: ce a vazut determinismul pe o linie pe care n-a
 * rezolvat-o nimeni altcineva.
 *
 * Pana acum extragerea partiala se arunca. Masurat pe cererea reala TRANSAVIA:
 * "Caseta izolatie armaturi cu flanse DN100 din tabla aluminiu si vata
 * minerala" da sistem + diametru + forma, dar clientul nu scrie grosimea —
 * deci `complet: false`, deci linia pleca la model si, fara model, disparea cu
 * totul. Nu aparea nici macar ca pozitie: omul vedea un rand gol, fara sa afle
 * CE lipseste.
 *
 * Acum ramane pozitie, cu increderea ei mica (0,3), deci marcata pentru
 * validare. Nu concureaza cu nimic: se aplica DOAR pe indecsii pe care nici
 * memoria, nici sablonul, nici modelul nu i-au rezolvat.
 */
/**
 * Regulile întâi, modelul doar pe ce rămâne (16 octombrie 2026). Un rând pe
 * care regulile nu-l citesc complet, dar pe care o regulă dovedită îl
 * completează („Gata” fără model: distribuitorul de abur pe suprafața lui,
 * golul de la aceeași țeavă), nu mai pleacă la model. Altfel se întorcea cu
 * sursa „model”, iar regula dovedită nu mai conta: pe Render, cererea
 * TRANSAVIA ieșea 98 „Gata” în loc de 99, cu același preț.
 *
 * Se tarifează întâi totul ca fără model (aceleași reguli de context:
 * grosimea de la conductă, golul de la aceeași țeavă) și se păstrează ce iese
 * „Gata”. Deci cu model ies cel puțin atâtea „Gata” câte fără model.
 */
function ramanDupaReguli(
  brute: LinieCuSectiune[],
  rezolvate: Map<number, Rezolvare>,
  partiale: ReadonlyMap<number, LinieExtrasa>,
  deLucrat: LinieSursa[],
  prag: number,
  o: OptiuniNucleu,
): LinieSursa[] {
  const caFaraModel = new Map(rezolvate);
  for (const [index, extras] of partiale) if (!caFaraModel.has(index)) caFaraModel.set(index, { extras, sursa: "regex" });
  stampileazaText(brute, caFaraModel);
  const gata = new Set(construiesteLinii(
    brute, caFaraModel, prag, o.destinatie ?? "rezidential", o.grosimiPropuse, o.descrieriSchimbate, o.preturiManuale,
    undefined, o.conlit, o.pirorock,
  ).filter((l) => l.pret && !l.necesitaValidare && l.eroare === undefined && l.extras.sistem !== null)
    .map((l) => l.bruta.index));
  return deLucrat.filter((l) => {
    const extras = partiale.get(l.index);
    if (!extras || !gata.has(l.index)) return true;
    rezolvate.set(l.index, { extras, sursa: "regex" });
    return false;
  });
}

function completeazaCuPartiale(
  rezolvate: Map<number, Rezolvare>,
  partiale: Map<number, LinieExtrasa>,
): void {
  for (const [index, extras] of partiale) {
    if (!rezolvate.has(index)) rezolvate.set(index, { extras, sursa: "regex" });
  }
}

/**
 * Raspunsurile modelului, doar pe indecsii care i s-au trimis in apelul ASTA.
 *
 * Indexul e singura legatura dintre raspuns si rand, iar modelul il scrie
 * singur. Un index strain ar suprascrie o linie rezolvata deja de reguli; unul
 * intors de doua ori inseamna ca raspunsurile s-au decalat, deci nu stim care
 * obiect e al liniei — amandoua se arunca, linia ramane fara raspuns
 * (`modelFaraRaspuns`) si cade pe ce a citit determinismul, marcata.
 */
function doarLiniileTrimise(extrase: LinieExtrasa[], trimise: LinieSursa[]): LinieExtrasa[] {
  const permise = new Set(trimise.map((l) => l.index));
  const aparitii = new Map<number, number>();
  for (const e of extrase) aparitii.set(e.index, (aparitii.get(e.index) ?? 0) + 1);
  return extrase.filter((e) => permise.has(e.index) && aparitii.get(e.index) === 1);
}

/**
 * Pune raspunsul modelului (sau proiectia lui pe sablon), cu o exceptie: un
 * `sistem: null` nu sterge ce stia deja determinismul.
 *
 * `null` inseamna „nu e pozitie de izolatie", iar o linie asa dispare din
 * lista. Dar regulile vad si antetul de sectiune, iar modelul vede doar randul:
 * pe Oferta Matari, 12 randuri `Teava OL/OLZN DN15` isi iau sistemul numai din
 * „Treceri prin pereti rezistenti la foc EI120" de deasupra. Un model care
 * raspunde `null` le-ar fi scos din „Netarifate" fara nicio cauza. Ramane
 * citirea partiala, cu increderea ei mica, deci la validare.
 */
function puneDinModel(
  rezolvate: Map<number, Rezolvare>,
  partiale: ReadonlyMap<number, LinieExtrasa>,
  e: LinieExtrasa,
  sursa: "model" | "sablon",
): void {
  if (e.sistem === null && partiale.get(e.index)?.sistem != null) return;
  rezolvate.set(e.index, { extras: e, sursa });
}

/**
 * Textul din care a iesit fiecare extragere care inca nu-l are — vezi
 * `Rezolvare.text`. Obiect nou, nu mutatie: ecranul tine instantanee ale
 * intrarilor vechi pentru „Anulează".
 */
function stampileazaText(brute: LinieCuSectiune[], rezolvate: Map<number, Rezolvare>): void {
  for (const b of brute) {
    const r = rezolvate.get(b.index);
    if (r && r.text === undefined) rezolvate.set(b.index, { ...r, text: b.text });
  }
}

/** Diametrul exterior al unei extrageri, ca sa se poata compara intre linii scrise diferit. */
function diametruExterior(e: LinieExtrasa): number | null {
  if (e.diametru_valoare === null || e.diametru_tip === null) return null;
  try {
    return toOuterDiameter(e.diametru_valoare, e.diametru_tip);
  } catch {
    return null;
  }
}

interface GrosimeDeLaConducta {
  grosime: number; rand: number; foaie: string;
  /** Conductele de acelasi diametru au mai multe grosimi; s-a luat cea mai mare. */
  alternative?: number[];
  /** Nicio conducta de acelasi diametru: diametrul exterior al celei mai apropiate. */
  vecina?: number;
  /**
   * Nicio conducta de acelasi diametru, dar tabelul de grosimi uzuale al firmei
   * are diametrul, iar vecina are alta grosime: s-a pus grosimea din tabel.
   * Cand vecina are chiar grosimea din tabel, linia nu primeste nimic de aici
   * si ia grosimea uzuala obisnuita (`grosime_propusa`, dovedita).
   */
  uzuala?: boolean;
}

/**
 * Teava de cupru, numita explicit. NU „Cu": in romana e prepozitia din „cu
 * vata minerala".
 */
const RE_CUPRU = /\bcupru\b|\bcopper\b|kupfer/i;

interface SeriePeMaterial {
  extras: LinieExtrasa;
  nota: string;
  motiv: "serie_cupru" | "serie_inox";
}

/**
 * Diametrul unei tevi date in DN, dupa materialul ei.
 *
 * `DN_TO_OD` e seria de OTEL, iar firma a spus-o scris: cuprul si inoxul „se
 * dau in DN, dar nu se convertesc pe coloana ISO". Pentru cupru seria e in
 * registrul ei de conversie (`DN_TO_OD_CUPRU`): DN15 → ø18, nu ø21,3. Pozitia
 * se tarifeaza pe ø-ul de cupru, rotunjit in sus ca orice ø, dar merge la om —
 * nicio oferta semnata n-are inca teava de cupru.
 *
 * Pentru inox nu exista serie in datele firmei (inoxul presat merge pe seria
 * cuprului, cel sudat pe ISO), deci pretul ramane pe ISO si pozitia e marcata.
 * Un Ø scris pe rand bate oricum DN-ul, din `extract-regex.ts`; aici ajung
 * doar DN-urile singure.
 */
function serieDupaMaterial(e: LinieExtrasa, text: string): SeriePeMaterial | null {
  if (e.diametru_tip !== "DN" || e.diametru_valoare === null || e.sistem === "goluri_foc") return null;
  const dn = e.diametru_valoare;
  if (RE_CUPRU.test(text)) {
    const od = DN_TO_OD_CUPRU[dn];
    if (od === undefined || od === DN_TO_OD[dn]) return null;
    return {
      extras: { ...e, diametru_valoare: od, diametru_tip: "exterior" },
      nota: `teava de cupru: DN${dn} = ø${String(od).replace(".", ",")} pe seria cuprului `
        + `(registrul de conversie al firmei), nu ø${String(DN_TO_OD[dn] ?? "?").replace(".", ",")} ca la otel`,
      motiv: "serie_cupru",
    };
  }
  if (esteTeavaDeInox(text)) {
    return {
      extras: e,
      nota: `teava de inox: DN${dn} tarifat pe seria de otel (ISO); la inoxul presat seria e alta `
        + "(DN15 = ø18), iar lista firmei n-o spune",
      motiv: "serie_inox",
    };
  }
  return null;
}

/** Unitati de masura care numara bucati: „buc", „buc.", „pcs", „Stk". */
const RE_UM_BUCATA = /^(buc|bucati|bucăți|pcs|pc|stk|st)\.?$/i;

/**
 * Grosimea pe care clientul n-a scris-o, luata de la conducta de ACELASI
 * diametru si ACELASI material din aceeasi lista.
 *
 * Cererea TRANSAVIA (abur) scrie „Caseta izolatie armaturi cu flanse DN100 din
 * tabla aluminiu si vata minerala" fara grosime, dar aceeasi lista are
 * conducta „Di114, g50". Oferta semnata a dat casetei exact grosimea conductei
 * ei, la toate cele 11 diametre (DN15…DN250, 24 de casete): armatura se
 * izoleaza ca teava pe care sta. E o citire din fisierul clientului, nu o
 * presupunere a noastra — de-aia bate grosimea uzuala a firmei.
 *
 * Doar cand pe acel diametru lista are O SINGURA grosime pentru material: doua
 * conducte DN100 cu 50 si 80 mm (tur si retur, alt agent) nu spun care e a
 * armaturii, deci pozitia ramane fara grosime, ca inainte. Se compara
 * diametrul exterior, cu toleranta seriei de otel: DN100 (ø114,3) si Di114
 * sunt aceeasi teava.
 *
 * Nu si cand randul SCRIE o grosime pe care extragerea a respins-o: pe
 * `cerere-de-oferta-transavia-inox.xlsx`, „Di76, g48 - COT" (48 nu e grosime
 * de vata) primea 50 mm de la conducta „Di76, g50 - ML", cu incredere 0,99.
 * Clientul a scris ceva; ce a vrut sa scrie e al omului, nu al conductei.
 *
 * Grosimea pusa de om pe o piesa (caseta, cot) e doar a randului ei, nu sursa
 * pentru celelalte piese: pe TRANSAVIA, caseta DN100 trecuta la 60 mm muta si
 * celelalte casete DN100 pe 60, peste conducta lor de 50 (21 octombrie 2026).
 * Pusa de om pe conducta, ramane sursa: armatura se izoleaza ca teava.
 */
function grosimiDeLaConducte(
  brute: LinieCuSectiune[], rezolvate: Map<number, Rezolvare>,
): Map<number, GrosimeDeLaConducta> {
  const surse: { sistem: string; od: number; grosime: number; rand: number; foaie: string }[] = [];
  for (const b of brute) {
    const r = rezolvate.get(b.index);
    const e = r?.extras;
    if (!e || e.sistem === null || e.grosime_mm === null) continue;
    if (r.sursa === "om" && e.forma !== null && e.forma !== "ml" && !scrieGrosime(b.text)) continue;
    const od = diametruExterior(e);
    if (od !== null) surse.push({ sistem: e.sistem, od, grosime: e.grosime_mm, rand: b.rand, foaie: b.foaie });
  }
  const out = new Map<number, GrosimeDeLaConducta>();
  for (const b of brute) {
    const e = rezolvate.get(b.index)?.extras;
    if (!e || e.grosime_mm !== null || (e.sistem !== "vata_minerala" && e.sistem !== "elastomer")) continue;
    // Fara material scris, n-are de la ce conducta lua grosimea; si asa ramane
    // al modelului (`completeazaDinConducte` l-ar fi oprit de la el).
    if (areMotiv(e.motiv, LIPSESTE_MATERIALUL)) continue;
    if (scrieGrosime(b.text)) continue;
    const od = diametruExterior(e);
    if (od === null) continue;
    const acelasi = surse.filter((s) => s.sistem === e.sistem);
    let potrivite = acelasi.filter((s) => Math.abs(s.od - od) <= TOLERANTA_SERIE_OTEL);
    // Nicio conducta de acelasi diametru (Transavia inox: caseta DN150, iar
    // conductele se opresc la Di140): conducta cu diametrul cel mai apropiat.
    const vecina = potrivite.length === 0 && acelasi.length > 0;
    if (vecina) {
      const cel = Math.min(...acelasi.map((s) => Math.abs(s.od - od)));
      potrivite = acelasi.filter((s) => Math.abs(s.od - od) === cel);
    }
    const grosimi = [...new Set(potrivite.map((s) => s.grosime))].sort((a, b) => a - b);
    if (grosimi.length === 0) continue;
    // Fara conducta de ACELASI diametru, dovada casetelor din Oferta 284 (24
    // din 24, acelasi ø) nu mai tine. Pana pe 23 noiembrie 2026 se lua grosimea
    // de la conducta cea mai apropiata sau din tabelul de grosimi uzuale; firma:
    // „intrebam clientul”, iar „nu exista grosimi uzuale”. Pozitia ramane fara
    // grosime, deci „Fara pret”, cu intrebarea pentru client.
    if (vecina) continue;
    // Doua conducte de acelasi diametru cu grosimi diferite (Transavia inox:
    // Di114 g40 si g50): armatura primeste grosimea mai mare, marcata — ea
    // acopera oricare dintre conducte.
    const max = grosimi.at(-1)!;
    const sursa = potrivite.find((s) => s.grosime === max)!;
    out.set(b.index, {
      grosime: max, rand: sursa.rand, foaie: sursa.foaie,
      ...(grosimi.length > 1 ? { alternative: grosimi } : {}),
      ...(vecina ? { vecina: Math.round(sursa.od * 10) / 10 } : {}),
    });
  }
  return out;
}

/**
 * Liniile carora determinismul le-a citit tot in afara de grosime, iar
 * grosimea o da conducta de acelasi diametru (`grosimiDeLaConducte`): raman
 * ale regulilor, nu mai pleaca la model. Intoarce restul, care pleaca.
 *
 * Cererea TRANSAVIA (abur): cele 24 de casete „… cu flanse DN100 din tabla
 * aluminiu si vata minerala" plecau la model doar pentru grosime, care nu e in
 * text. Modelul intorcea grosimea null si o incredere de 0,85 intr-o rulare,
 * mai mica in alta; grosimea de la conducta le completa, dar increderea
 * ramanea a modelului. La 0,85 ieseau „Gata", sub 0,85 toate 24 „De verificat"
 * fara motiv („citit nesigur") — acelasi fisier, alta stare de la o rulare la
 * alta, pe preturi exacte fata de Oferta 284. Fara model, aceleasi linii ieseau
 * „Gata" cu 0,99: calea cu model o facea mai proasta.
 *
 * Dupa memorie, nu inainte: ce a corectat omul pe tiparul asta castiga.
 */
function completeazaDinConducte(
  brute: LinieCuSectiune[],
  rezolvate: Map<number, Rezolvare>,
  partiale: Map<number, LinieExtrasa>,
  ramase: LinieSursa[],
): LinieSursa[] {
  const cuPartiale = new Map(rezolvate);
  for (const [index, extras] of partiale) {
    if (!cuPartiale.has(index)) cuPartiale.set(index, { extras, sursa: "regex" });
  }
  const deLaConducte = grosimiDeLaConducte(brute, cuPartiale);
  return ramase.filter((l) => {
    const partiala = partiale.get(l.index);
    if (!partiala || !deLaConducte.has(l.index)) return true;
    rezolvate.set(l.index, { extras: partiala, sursa: "regex" });
    return false;
  });
}

/**
 * L3 + guardrails, pentru toata lista de linii brute rezolvate.
 *
 * Comun lui `proceseazaRegistru` si `reevalueaza`, ca sa nu poata drifta unul
 * fata de celalalt exact cum a driftat ecranul fata de pipeline.
 */
function construiesteLinii(
  brute: LinieCuSectiune[],
  rezolvate: Map<number, Rezolvare>,
  prag: number,
  destinatie: Destinatie,
  grosimiPropuse?: ReadonlyMap<number, number>,
  descrieriSchimbate?: ReadonlySet<number>,
  preturiManuale?: ReadonlyMap<number, number>,
  necitite?: ReadonlySet<number>,
  conlit?: ListaConlit,
  pirorock?: ListaPirorock,
): LinieProcesata[] {
  const linii: LinieProcesata[] = [];
  const deLaConducte = grosimiDeLaConducte(brute, rezolvate);
  for (const b of brute) {
    const r = rezolvate.get(b.index);
    if (!r) continue;
    const { sursa } = r;
    // Rândul omului confirmat („E bine”): regulile nu-l mai marchează. Schimbat
    // după (sau doar scris, fără „E bine”), motivele lor se aprind iar (D5).
    const confirmat = omConfirmat(r);

    if (sursa !== "om" && !pusDeOm(r) && r.extras.sistem !== null && estePreizolat(b.text)) {
      linii.push({
        bruta: b, sursa, preizolat: true, necesitaValidare: false,
        extras: { ...r.extras, sistem: null, motiv: "vine izolat de la producator: nu se izoleaza, nu se oferteaza" },
      });
      continue;
    }

    // Guardrails (bugul 1): nu pe regex — citeste direct din text, are teste
    // proprii — si nu pe corectia omului: validatorul exista ca sa verifice
    // MODELUL, nu omul care se uita la fisierul sursa.
    //
    // `notatieContraziceMaterialul` e insa APELATA SEPARAT, si pe regex: nu e
    // o verificare a increderii in model, e o verificare a TEXTULUI SURSA, care
    // spune ca notatia minte. SPIRO e prins chiar de `RE_DN` din
    // `extract-regex.ts`, deci pe calea determinista nu trecea pe la niciun
    // validator — si tocmai acolo `DN125` se tarifa tacut pe seria de otel,
    // cu +21%. Singura sursa exceptata ramane "om": el s-a uitat la fisier.
    // Păstrate de dinainte (D9): valorile nu sunt în textul nou, iar asta rândul o spune deja.
    const avertismente = sursa === "om" || r.pastrate?.length ? [] : [
      ...(sursa === "regex"
        ? []
        : valideazaExtragere(r.extras, { text: b.text, ...(b.um ? { um: b.um } : {}) })),
      ...((sursa === "model" || sursa === "sablon") && r.extras.motiv.startsWith(CITIT_DIFERIT)
        ? [{ cod: "citit_diferit" as const, mesaj: r.extras.motiv.split(";")[0]! }] : []),
      ...notatieContraziceMaterialul(r.extras, b.text),
      ...diametruContrazisDeText(r.extras, b.text),
      // Plecat la model și neîntors: ce se vede e doar citirea parțială a regulilor.
      ...(necitite?.has(b.index) ? [{ cod: "necitit" as const, mesaj: "randul n-a fost citit automat; se poate incerca din nou" }] : []),
    ];

    // Increderea coboara la 0 cand ceva nu se verifica in text, la fel ca in
    // `aplicaValidarea` — dar AICI, nu doar in `extrageCuModel`. Un `Extractor`
    // conectat la nucleu (de test, sau chiar liniile deduse pe sablon, care nu
    // trec niciodata prin `extrageCuModel`) poate sa nu fi validat nimic:
    // fara pasul asta, o linie sablon cu un numar necitat ar ajunge pe ecran
    // cu increderea reprezentantului ei, nesuspecta. Idempotent pentru CLI:
    // acolo `extrageCuModel` a zerorizat-o deja, deci a doua zerorizare nu
    // schimba nimic.
    // Grosimea de la conducta de acelasi diametru completeaza o citire careia ii
    // lipsea DOAR grosimea: pe o linie citita de reguli, linia devine completa.
    const conducta = r.extras.grosime_mm === null ? deLaConducte.get(b.index) : undefined;
    // Grosimea scrisa, dar respinsa la extragere fiindca nu e in lista („g48"):
    // se pune inapoi, iar tarifarea o duce la cea mai apropiata, marcat.
    const scrisa = r.extras.grosime_mm === null && sursa !== "om"
      && (r.extras.sistem === "vata_minerala" || r.extras.sistem === "elastomer")
      ? grosimeScrisa(b.text) : null;
    const completat = conducta
      ? { ...r.extras, grosime_mm: conducta.grosime, ...(sursa === "regex" ? { incredere: 0.99 } : {}) }
      : scrisa !== null ? { ...r.extras, grosime_mm: scrisa } : r.extras;
    // Golul nescris nu se mai ia de la aceeasi teava din fisier (23 noiembrie
    // 2026): firma, „poate sa fie teava DN15 si sa aiba golul 500/500 sau
    // 100/100”. Fara dimensiuni, „Fara pret”, cu intrebarea pentru client.
    const cuGol = completat;
    const extras = avertismente.length > 0 ? { ...cuGol, incredere: 0 } : cuGol;

    // Grosimea propusa intra DUPA guardrails: nu vine din text, deci
    // `grosime_necitata` s-ar aprinde pe o valoare pe care chiar omul a cerut-o.
    // Fara grosime de nicaieri (nici scrisa, nici de la o conducta din lista):
    // grosimea uzuala a firmei dupa diametru, propusa si marcata, ca la butonul
    // „Pune grosimea uzuala". Nicio pozitie nu ramane fara pret doar pentru ca
    // lista clientului n-a scris grosimea.
    // Pana pe 23 noiembrie 2026, fara grosime de nicaieri se punea singura
    // grosimea uzuala a firmei. Firma: „nu exista grosimi uzuale”, se intreaba
    // clientul. Ramane doar propunerea ceruta de om („Pune grosimea uzuala”),
    // care iese „De verificat”.
    const propusa = grosimiPropuse?.get(b.index);
    const cuPropunere = propusa !== undefined && extras.grosime_mm === null
      && extras.sistem !== null && extras.sistem !== "goluri_foc";
    const cuGrosime = cuPropunere ? { ...extras, grosime_mm: propusa } : extras;
    // Seria tevii dupa material (cupru, inox), doar cand textul o spune. Nu si
    // pe "om": acolo diametrul e cel pe care l-a pus omul.
    const serie = sursa === "om" ? null : serieDupaMaterial(cuGrosime, b.text);
    const cuSerie = serie?.extras ?? cuGrosime;
    // O jacheta pe care textul n-o numeste (`strat_necitat`) nu intra in pret.
    // Spitalul, „izolatie in grosime de 20 mm protejata cu folie" pe 50 de
    // randuri: modelul punea tabla (fata vatei caserate), 23,31 €/ml in loc de
    // 6,23. Avertismentul ramane, deci pozitia merge oricum la om.
    const necitate = avertismente.some((a) => a.cod === "strat_necitat")
      ? cuSerie.straturi_extra.filter((x) => JACHETE.has(x.sistem) && !sistemScris(b.text, x.sistem)) : [];
    const faraNecitate = necitate.length
      ? { ...cuSerie, straturi_extra: cuSerie.straturi_extra.filter((x) => !necitate.includes(x)) }
      : cuSerie;
    // „protectie cu tabla”, fara material: firma intreaba clientul (23
    // noiembrie 2026), deci tabla presupusa (aluminiu) iese din extragere, iar
    // pozitia e „Fara pret” pana alege omul protectia (`patchDinCamp` scoate
    // marcajul). Pe orice sursa, ca un model care pune tabla sa nu treaca.
    const tablaDeAles = sursa !== "om" && tablaFaraMaterial(b.text)
      && faraNecitate.straturi_extra.some((x) => x.sistem === "tabla");
    const deTarifat0 = tablaDeAles
      ? { ...faraNecitate, straturi_extra: faraNecitate.straturi_extra.filter((x) => x.sistem !== "tabla"),
        motiv: cuMotiv(faraNecitate.motiv, TABLA_DE_ALES) }
      : faraNecitate;
    // Materialul presupus de model, nescris pe rând: „Fără preț”, întrebare, ca pe drumul
    // regulilor (exemplul 1, r29, „apă răcită DN65, 19 mm” ieșea „Gata” cu elastomer).
    // Nu pe rândul pus de om din „Lăsate afară” (`PUS_DE_OM`): acolo materialul e propunerea lui.
    const deTarifat = (sursa === "model" || sursa === "sablon") && deTarifat0.sistem !== null && !pusDeOm(r)
      && !materialNumit(b.text, deTarifat0.sistem, b.sectiune ?? "")
      ? { ...deTarifat0, motiv: cuMotiv(deTarifat0.motiv, LIPSESTE_MATERIALUL) }
      : deTarifat0;

    // Descrierea schimbata dupa verificare: linia a fost recitita din textul
    // nou, deci ce a vazut omul nu mai e ce se tarifeaza. Nu si pe "om": o noua
    // confirmare e chiar raspunsul.
    const schimbata = sursa !== "om" && (descrieriSchimbate?.has(b.index) ?? false);

    const proc: LinieProcesata = {
      bruta: b, extras: deTarifat, sursa,
      ...(avertismente.length ? { avertismente } : {}),
      necesitaValidare: sursa !== "om" && extras.sistem !== null
        && (extras.incredere < prag || avertismente.length > 0 || schimbata),
    };

    // Textul intra in regulile de forma si straturi doar cand nu e linia
    // omului: acolo el a decis. Ce lucrare e randul ramane insa cea scrisa de client.
    // Izolatie fara material (`LIPSESTE_MATERIALUL`): pozitie „Fara pret”, cu
    // cauza ei. Materialul din extragere e doar locul in care il alege omul.
    // Ce trebuie intrebat clientul (firma, 23 noiembrie 2026: „fara rand in
    // oferta, pana raspunde clientul”) ramane „Fara pret” si pe linia omului,
    // cat timp n-a ales chiar campul lipsa: marcajul pleaca doar cand omul
    // schimba materialul, respectiv protectia (`patchDinCamp`). Pana atunci, o
    // grosime scrisa singura nu mai tarifeaza vata pusa doar ca loc.
    const deIntrebat: ReturnType<typeof tarifeazaExtras> | undefined =
      areMotiv(deTarifat.motiv, LIPSESTE_MATERIALUL)
        ? { eroare: "Lipsește materialul izolației: rândul nu-l scrie.", codEroare: "lipseste_materialul" }
        : areMotiv(deTarifat.motiv, TABLA_DE_ALES)
          ? { eroare: "Rândul spune protecție cu tablă, dar nu din ce.", codEroare: "tabla_fara_material" }
          : areMotiv(deTarifat.motiv, DEMONTARE)
            ? { eroare: "Demontarea izolației: prețul se pune după beneficiar.", codEroare: "demontare" }
            : undefined;
    const t: ReturnType<typeof tarifeazaExtras> = deIntrebat
      ?? tarifeazaExtras(deTarifat, b.cantitate ?? 1, destinatie, sursa === "om" ? undefined : b.text, b.text, conlit, pirorock);
    if (t.pret && conducta?.uzuala) {
      const n = `nicio conducta de acelasi diametru in lista (cea mai apropiata, ø${conducta.vecina}, are alta grosime): `
        + `grosime ${conducta.grosime} mm din tabelul de grosimi uzuale al firmei`;
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "grosime_fara_conducta"];
    } else if (t.pret && conducta) {
      t.pret.note = [...(t.pret.note ?? []),
        `grosime ${conducta.grosime} mm luata de la conducta de acelasi diametru din lista (randul ${conducta.rand}); `
        + "clientul n-a scris-o pe randul asta"];
      if (conducta.vecina !== undefined) {
        // Nedovedit: dovada (Oferta 284) e doar pentru acelasi diametru.
        const n = `nicio conducta de acelasi diametru in lista: grosimea e de la conducta cea mai apropiata, ø${conducta.vecina}`;
        t.pret.note.push(n);
        t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
        t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "grosime_conducta_vecina"];
      }
      if (conducta.alternative) {
        const n = `conductele de acelasi diametru au ${conducta.alternative.join(" si ")} mm: s-a luat ${conducta.grosime} mm`;
        t.pret.note.push(n);
        t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
        t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "grosime_propusa"];
      }
    }
    // Forma scrisa explicit in text („- COT") a batut UM-ul: se spune pe pozitie.
    if (t.pret && b.um && /^(ml|m|lm)$/i.test(b.um.trim()) && deTarifat.forma !== null
        && deTarifat.forma === formaExplicitaDinText(b.text)) {
      t.pret.note = [...(t.pret.note ?? []),
        `UM-ul e "${b.um}", dar textul spune "${deTarifat.forma}": tarifat ca ${deTarifat.forma}, ca in Oferta 284`];
    }
    if (t.pret && serie) {
      t.pret.note = [...(t.pret.note ?? []), serie.nota];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), serie.nota];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), serie.motiv];
    }
    if (t.pret && cuPropunere) {
      const n = `grosime ${propusa} mm propusa dupa diametru (grosimea uzuala a firmei), nu scrisa de client`;
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "grosime_propusa"];
    }
    if (t.pret && necitate.length) {
      const n = `${necitate.map((x) => x.sistem).join(", ")}: nu e numit in text, scos din pret`;
      t.pret.note = [...(t.pret.note ?? []), n];
    }
    // Grosimea data ca interval („20 to 50mm", „0.6 – 0.8 mm"): s-a luat capatul
    // de sus (extragerea determinista, `capatulDeSus`). Pe model, avertismentul
    // `grosime_interval` o trimite deja la om.
    if (t.pret && "straturi" in t.pret && sursa !== "om" && sursa !== "model" && areIntervalDeGrosime(b.text)) {
      const n = "clientul a dat grosimea ca interval: s-a luat capatul de sus";
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "grosime_interval"];
    }
    if (t.pret && schimbata) {
      const n = "descrierea s-a schimbat dupa ce pozitia fusese verificata; e recitita din textul nou";
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "descriere_schimbata"];
    }
    // Forma a venit din UM (ml/mp), dar textul numeste un element: Oferta 284,
    // „Di169, g50 - COT" cu UM `ml` iesea 51,44 € „Gata", oferta semnata are
    // cotul, 102,88 €. Nu stim care greseste, deci se pastreaza UM-ul si se
    // marcheaza — dar numai daca cele doua forme chiar dau alt pret: la Di76
    // cotul de vata are coeficient 1, iar un semnal fara efect nu mai e citit.
    if (t.pret && !confirmat && b.um && deTarifat.sistem !== "goluri_foc"
        && (deTarifat.forma === "ml" || deTarifat.forma === "mp")) {
      const dinText = formaElementDinText(b.text);
      if (dinText) {
        const alt = tarifeazaExtras({ ...deTarifat, forma: dinText }, b.cantitate ?? 1, destinatie, undefined, undefined, conlit, pirorock);
        if (alt.pret?.pret_unitar !== t.pret.pret_unitar) {
          const n = `UM-ul "${b.um}" da ${t.pret.pret_unitar} €, dar textul spune "${dinText}", care `
            + (alt.pret ? `da ${alt.pret.pret_unitar} €` : "nu se poate tarifa") + "; s-a pastrat UM-ul";
          t.pret.note = [...(t.pret.note ?? []), n];
          t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
          t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "forma_contrazisa"];
        }
      }
    }
    // UM-ul e bucata, dar textul nu numeste nicio piesa (cot, teu, flansa ...):
    // forma cade pe ml, deci cantitatea in bucati se inmulteste cu un pret pe
    // metru. Pe `cerere-de-oferta-spital.xlsx`, randurile 26–28 („Izolatie din
    // spuma elastomerica ... Dn 100", 750 buc.) ieseau „Gata". Daca bucata e
    // tubul de 2 m, pretul e jumatate. Nicio oferta semnata n-are izolatie
    // dreapta in bucati, deci nu exista regula de dedus: pretul ramane pe ml,
    // dar pozitia merge la om.
    // Echipamentul se tarifeaza chiar pe bucata (suprafata lui), deci nu intra aici.
    if (t.pret && !confirmat && extras.forma === null && deTarifat.sistem !== "goluri_foc"
        && b.um && RE_UM_BUCATA.test(b.um.trim()) && !("suprafata_mp" in t.pret)) {
      const n = `UM-ul e "${b.um.trim()}", dar textul nu numeste nicio piesa: pretul e pe metru liniar`;
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "um_bucata"];
    }
    // Fara UM pe rand: firma „isi da seama din denumire” (23 noiembrie 2026).
    // O piesa numita sau „ML” in text spun unitatea; altfel pretul ramane pe
    // metru, dar pozitia merge la om (exemplul 1, r17, era „Gata”).
    if (t.pret && !confirmat && !b.um?.trim() && deTarifat.sistem !== "goluri_foc"
        && (deTarifat.forma === "ml" || deTarifat.forma === null) && formaElementDinText(b.text) === null
        && !RE_UM_IN_TEXT.test(b.text) && "straturi" in t.pret) {
      marcheaza(t.pret, "randul n-are unitate de masura: pretul e pe metru liniar", "um_lipsa");
    }
    // Inchiderea de gol pe un pat de cabluri: firma, „se ia in functie de ce
    // trece prin perete si de dimensiunea golului” — 300x100 poate fi patul,
    // nu golul (exemplul 2, D08, iesea „Gata”).
    if (t.pret && !confirmat && deTarifat.sistem === "goluri_foc" && RE_PAT_CABLURI.test(b.text)) {
      const n = "pe rand e un pat de cabluri: dimensiunea scrisa poate fi a patului, nu a golului";
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "pat_cabluri"];
    }
    // Caseta de armaturi fara „cu flanse” (C-24): forma e flansa, ca in Oferta
    // 284, dar firma n-a confirmat ca e aceeasi piesa (intrebarea 52).
    if (t.pret && !confirmat && deTarifat.forma === "flansa" && RE_CASETA_ARMATURI.test(b.text) && !/flan[sșş]/i.test(b.text)) {
      const n = "caseta de armaturi fara „cu flanse”: tarifata ca flansa";
      t.pret.note = [...(t.pret.note ?? []), n];
      t.pret.noteDeVerificat = [...(t.pret.noteDeVerificat ?? []), n];
      t.pret.motiveDeVerificat = [...(t.pret.motiveDeVerificat ?? []), "caseta_armaturi"];
    }
    if (t.pret) proc.pret = t.pret;
    // Doar notele care CER ochi opresc linia la validare: pretul venit din
    // lista altui segment, rotunjirea neconfirmata, grosimea propusa. Regula
    // "cot/teu de vata sub o60 nu intra in pret" era si ea aici pana cand
    // firma a confirmat-o (11 sep 2026): nota ramane, dar nu mai cheama omul.
    //
    // Nu si pe randul confirmat de om: confirmarea ESTE raspunsul la nota. Fara exceptia asta, o
    // pozitie confirmata ramanea marcata la nesfarsit si nu ajungea niciodata
    // pe foaia `Ofertă` — butonul de confirmare n-avea niciun efect pe ea.
    if (!confirmat && t.pret?.noteDeVerificat?.length && cereOchi(t.pret.motiveDeVerificat)) {
      proc.necesitaValidare = true;
    }
    // Schimbat după „E bine” și iar de verificat: propoziția spune de ce (D5).
    if (sursa === "om" && r.dupaConfirmare && proc.necesitaValidare) proc.dupaConfirmare = true;
    // Descrierea schimbată, câmpuri păstrate de dinainte (D9): omul se uită.
    if (r.pastrate?.length) { proc.pastrate = r.pastrate; proc.necesitaValidare = true; }
    // Regulile de citire au lasat randul incomplet, dar o regula dovedita l-a
    // completat (golul de la aceeasi teava, grosimea cea mai apropiata, D si L
    // la echipament): pretul e al regulii, deci nu mai cere ochi.
    if (sursa === "regex" && t.pret && !avertismente.length && !schimbata
        && t.pret.motiveDeVerificat?.length && !cereOchi(t.pret.motiveDeVerificat)) {
      proc.necesitaValidare = false;
    }
    if (t.eroare !== undefined) {
      proc.eroare = t.eroare;
      if (t.codEroare !== undefined) proc.codEroare = t.codEroare;
      // Nu si pe "om": omul s-a uitat la fisierul sursa, nu la o propunere a
      // modelului. Ramane netarifata si vizibila prin `eroare`/absenta lui
      // `pret`, dar nu intra la coada de validare de plauzibilitate.
      if (sursa !== "om") proc.necesitaValidare = true;
    }
    const manual = extras.sistem !== null ? preturiManuale?.get(b.index) : undefined;
    if (manual !== undefined) {
      const cantitate = b.cantitate ?? 1;
      const dinListe = t.pret ? `din liste iesea ${t.pret.pret_unitar} €` : `din liste: ${t.eroare ?? "fara pret"}`;
      // Straturile din liste raman: pretul e al omului, dar materialul e tot
      // cel din liste, iar necesarul il comanda (16 octombrie 2026: pe
      // TRANSAVIA, un pret schimbat scotea 8.899 € de material din necesar).
      const dinLista = t.pret && "straturi" in t.pret ? t.pret : undefined;
      // Protectia la foc fara pret in lista (Pirorock porneste goala, Conlit EI180): placa ramane, pe
      // suprafata ei, ca necesarul s-o comande (22 decembrie 2026, Adrian: Pirorock iesea fara material).
      const foc = !dinLista ? placaFocDeMana(extras, b.text, proc.codEroare ?? t.codEroare) : null;
      proc.pret = {
        straturi: dinLista?.straturi ?? foc?.straturi ?? [], pret_unitar: bani(manual), multiplicator: 1, cantitate,
        ...(foc ? { motiveDeVerificat: [foc.motiv] } : {}),
        ...(dinLista?.suprafata_mp !== undefined ? { suprafata_mp: dinLista.suprafata_mp } : {}),
        total: bani(manual * cantitate), moneda: "EUR", manual: true,
        note: [`pret unitar pus de om: ${bani(manual)} €; ${dinListe}`],
      };
      delete proc.eroare;
      delete proc.codEroare;
      proc.necesitaValidare = false;
    }
    linii.push(proc);
  }
  return linii;
}

/**
 * Motivele care NU mai opresc pozitia la „De verificat” (10 octombrie 2026,
 * Andrei: scopul e sa nu verifice omul linie cu linie). Pretul iese dintr-o
 * regula dovedita; nota ramane pe pozitie, ca sa se vada de unde vine.
 *
 * Opresc in continuare doar: ce firma a spus ca decide omul (protectia la foc,
 * Conlit / Techrock), ce e ambiguu in textul clientului (interval de grosime,
 * bucati fara piesa numita, DN contrazis), ce contrazice o oferta semnata
 * (livrarea tevii NISAL; golurile EI180 fara dimensiuni de la Matari, lasate
 * fara pret in oferta semnata; formula peste lista, cu 0,13 € sub SPIRO ø250 /
 * ø315 si PEHD D250 din NISAL), extrapolarile fara dovada si citirile nesigure
 * ale modelului. Un motiv intra aici doar cu dovada scrisa langa el: fiecare
 * pozitie „Gata” din ofertele semnate iese exact ca semnat (sau pe regula
 * spusa de firma, unde semnatul s-a abatut de la ea: ø90 / ø160, randul de sus).
 */
/** Marcajele de pe `motiv` pe care le scoate ecranul cand omul alege campul lipsa (`patchDinCamp`). */
export { LIPSESTE_MATERIALUL, TABLA_DE_ALES, faraMotiv };

export const MOTIVE_DOVEDITE: ReadonlySet<MotivVerificare> = new Set<MotivVerificare>([
  // Oferta 284: 7,90 € dedus, exact ca semnat.
  "celula_dedusa",
  // `echipament_suprafata` (distribuitorul din Oferta 284, 2.296,70 € exact) a
  // iesit pe 23 noiembrie 2026: factorul 2,47 e dintr-o singura oferta, iar
  // firma n-a inteles intrebarea. Pretul ramane, „De verificat”.
  // `grosime_propusa` a iesit pe 23 noiembrie 2026: firma, „nu exista grosimi
  // uzuale”, iar doua grosimi pe acelasi ø sunt o alegere. Grosimea conductei de
  // acelasi diametru (casetele din Oferta 284, 24 din 24) nu poarta motiv: ramane „Gata”.
  // Grosimea cea mai apropiata din lista (20 → 19 la elastomer, 3 din 3 in ofertele
  // semnate; „min 0,5 mm” → 0,6, cea mai subtire care o acopera).
  "grosime_apropiata",
  "grosime_jacheta_apropiata",
  // Tabla pe mp: 0,8 e identic in ambele liste, deci pretul pe mp nu depinde de segment.
  "mp_din_celalalt_segment",
  // Seria de cupru din registrul de conversie al firmei.
  "serie_cupru",
  // Tubulatura rectangulara in metri: regula scrisa de firma pe 23 noiembrie 2026.
  "rectangular_pe_ml",
  // Cotul rectangular cu R (lungimea lui, ca metri de tubulatura) si cutia
  // paralelipipedica: regulile date de Adrian pe 22 decembrie 2026.
  "cutie_paralelipiped",
  // Protectia la foc a tubulaturii din lista Conlit a firmei (30 noiembrie 2026, N7):
  // clasa fara pret in lista nu mai ajunge aici, iese „Fara pret”.
  "protectie_foc",
  // La fel placile Pirorock (Techrock), din lista lor, pe grosime (22 decembrie 2026).
  "protectie_foc_pirorock",
]);

/** Pozitia cere ochi daca are macar un motiv nedovedit (sau o nota fara motiv). */
export const cereOchi = (motive: readonly MotivVerificare[] | undefined): boolean =>
  !motive?.length || motive.some((m) => !MOTIVE_DOVEDITE.has(m));

/** Partea de `Statistici` care se recalculeaza intotdeauna din `linii`. */
/** „- manopera :" din antetele de sectiune ale ofertelor de manopera. */
const RE_MANOPERA = /manoper/i;

function statisticiDeterministe(
  foi: FoaieBruta[], foiMapate: number, brute: LinieCuSectiune[], linii: LinieProcesata[],
): Omit<Statistici, "trimiseLaModel" | "reziduale" | "modelFaraRaspuns" | "trunchiat"> {
  const izolatie = linii.filter((l) => l.extras.sistem !== null);
  const faraMasura = brute.filter((b) => b.um === undefined && b.cantitate === undefined).length;
  return {
    foi: foi.length,
    foiMapate,
    total: brute.length,
    liniiIzolatie: izolatie.length,
    prinRegex: izolatie.filter((l) => l.sursa === "regex").length,
    prinModel: izolatie.filter((l) => l.sursa === "model").length,
    prinSablon: izolatie.filter((l) => l.sursa === "sablon").length,
    prinMemorie: izolatie.filter((l) => l.sursa === "memorie").length,
    prinOm: izolatie.filter((l) => l.sursa === "om").length,
    faraMasura,
    tarifate: izolatie.filter((l) => l.pret).length,
    deValidat: izolatie.filter((l) => l.necesitaValidare).length,
    cuAvertisment: izolatie.filter((l) => l.avertismente?.length).length,
    netarifate: izolatie.filter((l) => !l.pret).length,
    preizolate: linii.filter((l) => l.preizolat).length,
    // Se numara pe RANDURILE BRUTE, nu pe pozitii: intr-o oferta de manopera
    // marcajul sta in antetele de sectiune, iar alea nu sunt pozitii — daca
    // s-ar cauta doar in pozitii, exact fisierul care are nevoie de semnal ar
    // iesi cu zero.
    randuriManopera: brute.filter((b) => RE_MANOPERA.test(b.text)).length,
    // Ca in ofertele firmei: suma valorilor exacte, rotunjita o data (vezi
    // `totalOferta` din web/oferta.ts).
    valoareTotala: Math.round(izolatie.reduce(
      (s, l) => s + (l.pret ? l.pret.pret_unitar * l.pret.cantitate : 0), 0) * 100) / 100,
  };
}

/**
 * L1 pe fiecare foaie: maparea cunoscuta, altfel doar coloana de cantitate din
 * antet (`aplicaCantitateDinAntet`). Intoarce cate foi au avut mapare.
 */
function mapeazaFoi(foi: FoaieBruta[], o: OptiuniNucleu): number {
  let foiMapate = 0;
  for (const foaie of foi) {
    const m = o.mapari?.get(amprentaFoaie(foaie));
    if (m) { aplicaMapare(foaie, m.mapare); foiMapate++; }
    else { aplicaCantitateDinAntet(foaie); aplicaDimensiuneDinAntet(foaie); }
  }
  return foiMapate;
}

/**
 * L0-L4 peste un registru deja parsat (`FoaieBruta[]`), pana la tarifare.
 *
 * Ordinea e cea din pipeline-ul de CLI de dinainte de nucleu, plus randurile
 * de continuare (`aplicaContinuare`), care lipseau de peste tot:
 *
 *   L1 mapare -> sectiuni + continuare -> L2a regex -> L4 memorie ->
 *   L2b model (dedup pe sablon, buget comun) -> guardrails -> L3 tarifare
 *
 * Nu prinde exceptiile aruncate de `o.extrage`: toleranta la erori de
 * transport (un lot cazut, un timeout) e treaba apelantului — ecranul prinde
 * per lot si continua, CLI-ul lasa sa crape. Amestecarea celor doua politici
 * aici ar insemna sa aleaga nucleul in locul apelantului.
 */
export async function proceseazaRegistru(foi: FoaieBruta[], o: OptiuniNucleu): Promise<Rezultat> {
  const prag = o.prag ?? 0.85;

  // L1 - maparea de coloane, daca layoutul foii e deja cunoscut. Muta datele
  // PE LOC (`aplicaMapare`), inainte de contextul de sectiune si de extragere.
  const foiMapate = mapeazaFoi(foi, o);
  o.laProgres?.({ faza: "mapare", gata: foiMapate, total: foi.length });

  // L0b + randurile de continuare ("Same - O125 mm" din cerere-de-oferta-book15.xlsx): fara ele,
  // 19 din cele 24 de pozitii ale fisierului ies neclasificate.
  const brute = aplicaContinuare(adaugaSectiuni(liniile(foi)));

  // L2a - determinist
  const rezolvate = new Map<number, Rezolvare>();
  const reziduale: LinieSursa[] = [];
  const partiale = new Map<number, LinieExtrasa>();
  for (const b of brute) {
    const r = extrageDeterminist(b.index, b.text, b.um, b.sectiune, b.cantitate);
    if (r.complet) rezolvate.set(b.index, { extras: r.linie, sursa: "regex" });
    else {
      reziduale.push({
        index: b.index, text: b.text, ...(b.um ? { um: b.um } : {}), ...(b.sectiune ? { sectiune: b.sectiune } : {}),
      });
      if (r.linie.sistem !== null) partiale.set(b.index, r.linie);
    }
  }
  o.laProgres?.({ faza: "determinist", gata: rezolvate.size, total: brute.length });

  // L4 - memoria de sabloane: ce a corectat omul deja nu se mai intreaba.
  const dinMemorie = aplicaMemorie(reziduale, o.stoc);
  for (const e of dinMemorie.rezolvate) rezolvate.set(e.index, { extras: e, sursa: "memorie" });
  const dinConducte = completeazaDinConducte(brute, rezolvate, partiale, dinMemorie.ramase);
  const deLucrat = o.extrage ? ramanDupaReguli(brute, rezolvate, partiale, dinConducte, prag, o) : dinConducte;
  o.laProgres?.({ faza: "memorie", gata: rezolvate.size, total: brute.length });

  // L2b - model, doar pe rest, cate un reprezentant per sablon, cu un buget
  // COMUN celor doua treceri (bugul 3: ecranul il taia separat pe fiecare
  // trecere, deci putea trimite pana la 2x plafonul, iar a doua taiere nici nu
  // se aduna in `trunchiat`).
  const maxModel = o.maxLiniiModel ?? 400;
  let trimise = 0;
  let trunchiat = 0;
  let faraRaspuns = 0;
  if (o.extrage && deLucrat.length > 0) {
    let buget = maxModel;
    const grupuri = grupeazaPeSablon(deLucrat);
    const reprezentanti = grupuri.map((g) => g.reprezentant);

    const deTrimis1 = reprezentanti.slice(0, buget);
    trunchiat += reprezentanti.length - deTrimis1.length;
    buget -= deTrimis1.length;

    const raspunse = new Set<number>();
    const douaCitiri = o.douaCitiri ?? true;
    const extrase = deTrimis1.length > 0 ? await citesteDeDouaOri(o.extrage, deTrimis1, "reprezentanti", douaCitiri) : [];
    for (const e of extrase) {
      raspunse.add(e.index);
      puneDinModel(rezolvate, partiale, e, "model");
    }

    const { proiectate, ramase } = extindePeSablon(grupuri, extrase);
    for (const p of proiectate) puneDinModel(rezolvate, partiale, p, "sablon");

    // Ce n-a putut fi proiectat merge la model ca orice alta linie, sub
    // ACELASI buget — nu unul nou.
    const deTrimis2 = ramase.slice(0, buget);
    trunchiat += ramase.length - deTrimis2.length;

    const extrase2 = deTrimis2.length > 0 ? await citesteDeDouaOri(o.extrage, deTrimis2, "ramase", douaCitiri) : [];
    for (const e of extrase2) {
      raspunse.add(e.index);
      puneDinModel(rezolvate, partiale, e, "model");
    }

    trimise = deTrimis1.length + deTrimis2.length;
    // Contractul e "cate un obiect per linie, cu acelasi index". Modelul il
    // incalca in tacere (bugul 2): masurat pe `oferta-118-nisal.xlsx`, 43 de
    // linii trimise, 35 intoarse — si disparitia lor nu se vedea nicaieri pe
    // ecran, doar in CLI. Se numara doar ce s-a TRIMIS efectiv, nu tot
    // reziduul: liniile netrimise din cauza plafonului sunt `trunchiat`, nu
    // "fara raspuns". Se numara pe ce a RASPUNS modelul, nu pe `rezolvate`:
    // un `null` refuzat de `puneDinModel` e tot un raspuns.
    const trimiseToate = [...deTrimis1, ...deTrimis2];
    const neintoarse = trimiseToate.filter((r) => !raspunse.has(r.index));
    faraRaspuns = neintoarse.length;
    for (const r of neintoarse) o.necitite?.add(r.index);

    o.laProgres?.({ faza: "model", gata: trimise, total: trimise + trunchiat });
  }

  // Guardrails + L3
  completeazaCuPartiale(rezolvate, partiale);
  stampileazaText(brute, rezolvate);
  const linii = construiesteLinii(
    brute, rezolvate, prag, o.destinatie ?? "rezidential", o.grosimiPropuse, o.descrieriSchimbate, o.preturiManuale,
    o.necitite, o.conlit, o.pirorock,
  );
  o.laProgres?.({ faza: "tarifare", gata: linii.length, total: brute.length });

  const statistici: Statistici = {
    ...statisticiDeterministe(foi, foiMapate, brute, linii),
    trimiseLaModel: trimise,
    reziduale: reziduale.length,
    modelFaraRaspuns: faraRaspuns,
    trunchiat,
  };

  return { foi, brute, rezolvate, linii, statistici };
}

/**
 * Re-ruleaza tot ce e determinist, dupa o corectie facuta in grila
 * (`scrieCelula` + `reconstruieste`) sau in coloanele extrase (`sursa: "om"`).
 *
 * Reface TOT, nu peticeste chirurgical linia atinsa: o corectie poate schimba
 * un antet de sectiune sau descrierea-parinte a unui rand de continuare, deci
 * efectul ei nu e local la randul editat. Si o cale de recalcul separata de
 * `proceseazaRegistru` ar drifta de ea exact cum a driftat ecranul de
 * pipeline — motivul pentru care exista nucleul asta.
 *
 * NU cheama modelul: e sincrona si O(n) — pe un fisier de 400 de randuri costa
 * milisecunde, deci se poate rula dupa fiecare tasta, nu doar la salvare.
 *
 * O linie cu `sursa: "om"` nu se re-extrage aici cat timp textul ei e cel pe
 * care l-a vazut omul: corectia lui bate orice strat. Daca descrierea s-a
 * schimbat de atunci, corectia nu mai descrie randul — linia se reciteste ca
 * oricare alta si intra in `descrieriSchimbate`. La fel extragerea modelului:
 * pastrata doar pe textul pe care l-a citit.
 */
export function reevalueaza(rez: Rezultat, o: OptiuniNucleu): void {
  const prag = o.prag ?? 0.85;

  const foiMapate = mapeazaFoi(rez.foi, o);

  const brute = aplicaContinuare(adaugaSectiuni(liniile(rez.foi)));
  rez.brute = brute;

  const vechi = rez.rezolvate;
  const rezolvate = new Map<number, Rezolvare>();
  const schimbate = o.descrieriSchimbate ?? new Set<number>();
  const necitite = o.necitite;

  // Trecerea 1: liniile confirmate de om raman pe loc si nu intra in
  // candidatii pentru determinist/memorie de mai jos — cat timp textul lor e
  // cel pe care l-a vazut omul. Altfel corectia lui nu mai descrie randul:
  // linia se reciteste ca oricare alta si trece la „de verificat".
  const candidati: LinieCuSectiune[] = [];
  // Rândurile omului și ale modelului cu descrierea schimbată: recitirea le completează (D9).
  const deIntregit = new Map<number, Rezolvare>();
  for (const b of brute) {
    const existent = vechi.get(b.index);
    if (existent && existent.text !== undefined && existent.text !== b.text
        && (existent.sursa === "om" || existent.sursa === "model" || existent.sursa === "sablon")) {
      deIntregit.set(b.index, existent);
    }
    // Recitit cu câmpuri păstrate (D9): rămâne cum e cât textul nu se schimbă iar.
    if ((pusDeOm(existent) || (existent?.pastrate?.length ?? 0) > 0) && (existent!.text ?? b.text) === b.text) {
      rezolvate.set(b.index, { ...existent!, text: b.text });
      necitite?.delete(b.index);
      continue;
    }
    if (existent?.sursa === "om") {
      // Omul a scris rândul: nu mai e „necitit”, oricât ar fi căzut lotul lui.
      necitite?.delete(b.index);
      if ((existent.text ?? b.text) === b.text) {
        rezolvate.set(b.index, { ...existent, text: b.text });
        schimbate.delete(b.index);
        continue;
      }
      schimbate.add(b.index);
    }
    candidati.push(b);
  }

  // Trecerea 2: determinist, pe restul.
  const reziduale: LinieSursa[] = [];
  const partiale = new Map<number, LinieExtrasa>();
  for (const b of candidati) {
    const r = extrageDeterminist(b.index, b.text, b.um, b.sectiune, b.cantitate);
    if (r.complet) {
      rezolvate.set(b.index, { extras: r.linie, sursa: "regex" });
      // Descrierea schimbată se citește acum întreagă din reguli: modelul nu mai trebuie.
      necitite?.delete(b.index);
    } else {
      reziduale.push({
        index: b.index, text: b.text, ...(b.um ? { um: b.um } : {}), ...(b.sectiune ? { sectiune: b.sectiune } : {}),
      });
      if (r.linie.sistem !== null) partiale.set(b.index, r.linie);
    }
  }

  // Trecerea 3: memorie, pe ce a ramas dupa determinist.
  const dinMemorie = aplicaMemorie(reziduale, o.stoc);
  for (const e of dinMemorie.rezolvate) rezolvate.set(e.index, { extras: e, sursa: "memorie" });

  // Ce nici memoria n-a rezolvat pastreaza extragerea veche, DOAR daca venea
  // de la model sau de la sablon — nu exista de unde s-o recitim fara sa
  // rechemam modelul, iar `reevalueaza` n-are voie sa faca asta. Si doar pe
  // textul pe care l-a citit modelul: pe o descriere schimbata ar tarifa
  // descrierea veche, deci ramane ce se poate citi determinist, marcat.
  for (const l of completeazaDinConducte(brute, rezolvate, partiale, dinMemorie.ramase)) {
    const existent = vechi.get(l.index);
    if (existent && (existent.sursa === "model" || existent.sursa === "sablon")) {
      if ((existent.text ?? l.text) === l.text) rezolvate.set(l.index, existent);
      else schimbate.add(l.index);
    }
  }

  completeazaCuPartiale(rezolvate, partiale);
  for (const [index, v] of deIntregit) {
    const nou = rezolvate.get(index);
    // Citit întreg de memorie (învățat de la om) sau nimic de păstrat: recitirea simplă, ca până acum.
    if (nou?.sursa === "memorie") continue;
    const { extras, pastrate } = intregesteRecitirea(v.extras, nou?.extras, v.text ?? "");
    if (pastrate.length === 0) continue;
    rezolvate.set(index, v.sursa === "om"
      ? { extras, sursa: "om", confirmat: false, pastrate, ...(v.dupaConfirmare || v.confirmat !== false ? { dupaConfirmare: true } : {}) }
      : { extras, sursa: "model", pastrate });
    schimbate.delete(index);
  }
  stampileazaText(brute, rezolvate);
  rez.rezolvate = rezolvate;
  rez.linii = construiesteLinii(
    brute, rezolvate, prag, o.destinatie ?? "rezidential", o.grosimiPropuse, schimbate, o.preturiManuale, necitite, o.conlit, o.pirorock,
  );
  rez.statistici = {
    ...statisticiDeterministe(rez.foi, foiMapate, brute, rez.linii),
    // Astea descriu apelul la model care a produs starea INITIALA a lui `rez`;
    // `reevalueaza` nu cheama modelul, deci n-are ce sa recalculeze aici —
    // raman cele de dinainte de corectie.
    trimiseLaModel: rez.statistici.trimiseLaModel,
    reziduale: rez.statistici.reziduale,
    // Rândurile necitite se socotesc din ce a rămas necitit (după o corectură sau o reîncercare).
    modelFaraRaspuns: necitite ? necitite.size : rez.statistici.modelFaraRaspuns,
    trunchiat: rez.statistici.trunchiat,
  };
}

/**
 * „Încearcă din nou” (planul UX, Faza 6, punctul 7): trimite la model DOAR
 * rândurile rămase necitite (`OptiuniNucleu.necitite`), cu aceleași două
 * citiri, și pune răspunsurile peste rezultat fără să atingă restul: ce a
 * corectat omul, prețurile puse de mână, grosimile propuse rămân. Înainte, un
 * lot căzut cerea reîncărcarea fișierului, adică tot importul de la capăt.
 *
 * Un rând corectat între timp de om nu mai pleacă. Ce nu se întoarce nici
 * acum rămâne necitit. Erorile de transport le prinde apelantul, ca la
 * `proceseazaRegistru` (ecranul pe lot, cu plafonul zilnic).
 */
export async function recitesteNecitite(rez: Rezultat, o: OptiuniNucleu): Promise<{ trimise: number; citite: number }> {
  const necitite = o.necitite;
  if (!o.extrage || !necitite || necitite.size === 0) return { trimise: 0, citite: 0 };
  const linii: LinieSursa[] = rez.brute
    .filter((b) => necitite.has(b.index) && rez.rezolvate.get(b.index)?.sursa !== "om")
    .map((b) => ({
      index: b.index, text: b.text, ...(b.um ? { um: b.um } : {}), ...(b.sectiune ? { sectiune: b.sectiune } : {}),
    }));
  const partiale = new Map<number, LinieExtrasa>();
  for (const [i, r] of rez.rezolvate) if (r.sursa === "regex") partiale.set(i, r.extras);
  const extrase = linii.length ? await citesteDeDouaOri(o.extrage, linii, "ramase", o.douaCitiri ?? true) : [];
  for (const e of extrase) {
    necitite.delete(e.index);
    const b = rez.brute.find((x) => x.index === e.index)!;
    // Pe textul pe care l-a citit modelul acum: `reevalueaza` îl păstrează cât textul rămâne.
    if (e.sistem === null && partiale.get(e.index)?.sistem != null) continue;
    // D9: modelul vede doar textul nou. Ce se păstrase de dinainte (diametrul) și textul nu
    // spune rămâne și după citirea lui; altfel rândul își pierdea prețul la ieșirea din casetă.
    const vechi = rez.rezolvate.get(e.index);
    if (vechi?.pastrate?.length) {
      const { extras, pastrate } = intregesteRecitirea(vechi.extras, e, b.text);
      if (pastrate.length) {
        rez.rezolvate.set(e.index, { extras, sursa: "model", text: b.text, pastrate });
        continue;
      }
    }
    rez.rezolvate.set(e.index, { extras: e, sursa: "model", text: b.text });
  }
  reevalueaza(rez, o);
  return { trimise: linii.length, citite: extrase.length };
}
