import type { ListaFolosita } from "./preturi-oferta.js";
import type { LinieProcesata } from "../src/import/nucleu.js";
import { bani } from "../src/pricing/engine.js";
import { ADAOS_FOC_INDUSTRIAL } from "../src/pricing/goluri-foc.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import { amprenta } from "../src/lucrari/amprenta.js";

/**
 * Oferta: antetul, împărțirea pozițiilor, totalurile și planul de șantier.
 *
 * Pur, fără DOM, ca motorul: se testează în Node. Documentul ofertei (capitole,
 * numerotare, specificație) e în `web/document-oferta.ts`, Excelul pentru
 * client în `web/registru-oferta.ts`; `Blob` și `<a download>` stau singure în
 * `web/descarca.ts`.
 */

/** Antetul ofertei: ce completează omul înainte de descărcare. */
export interface AntetOferta {
  /** Seria firmei emitente (`RAD`, `ISO`) — din `FIRME`, `web/date/firme.ts`. */
  serie: string;
  numar: string;
  /** Data ofertei, scrisă cum apare în document: `27.05.2026`. */
  data: string;
  /**
   * Persoana de contact, cu formula („d-lui Vlad Emil”, „d-nei Alina Maties”): se
   * scrie în ofertă exact așa, după „In atentia”. Până pe 21 octombrie 2026
   * „d-lui” era fix, iar 118 are „d-nei”; din nume nu se poate ghici.
   */
  persoana: string;
  client: string;
  obiectiv: string;
  /** Denumirea firmei emitente, cea din colțul de jos-dreapta. */
  firma: string;
  localitate: string;
  /**
   * +20 % pe închiderile la foc, pe o ofertă industrială (Etapa 4, C2, 26
   * noiembrie 2026): regula din apelul din 29 septembrie, de care firma nu mai
   * știe. Bifă în cardul „Prețul”. Lipsă = da, ca ofertele de dinainte să iasă
   * la fel; o cerere nouă o pune oprită.
   */
  adaosFoc?: boolean;
  /**
   * Discountul comercial, în procente. Lipsă sau 0 = fără discount, iar atunci
   * registrul are un singur rând de total, ca înainte.
   *
   * Ofertele reale îl poartă: oferta 284 are `TOTAL LUCRARI = 94.575,063`,
   * `DISCOUNT 3 % = 2.837,25189` și `TOTAL GENERAL = 91.737,81111`. Fără el,
   * registrul nostru nu e trimisibil ca atare pe nicio lucrare negociată cu
   * discount — omul ar trebui să adauge rândurile de mână în Excel, adică
   * exact munca pe care exportul o scutește.
   *
   * Zecimalele de mai sus sunt din fișierul semnat și arată de ce trece totul
   * prin `bani()`: firma scrie azi cinci zecimale într-un document semnat.
   */
  discountProcent?: number;
  /** Condiția discountului, scrisă în paranteză după procent. */
  discountConditie?: string;
  /**
   * Ajustarea tehnicului, în procente, pe TOATE prețurile unitare: 10 = „crește
   * tot cu 10 %”, −5 = scade. Lipsă sau 0 = prețurile din liste, neatinse.
   * Spre deosebire de discount, clientul nu vede un rând separat: vede
   * prețurile unitare deja ajustate (`cuAjustare`).
   */
  ajustareProcent?: number;
  /**
   * Moneda ofertei (plan v2, Faza 3, D11): firma vrea și oferte în lei. Lipsă =
   * euro, ca ofertele de dinainte. În lei, fiecare preț unitar e prețul în euro
   * × `curs`, rotunjit la ban, iar totalurile se fac din el, ca în Excelul firmei.
   */
  moneda?: Moneda;
  /** Lei pentru un euro: cursul BNR al zilei sau cel scris de tehnic. Ținut în ofertă, nu luat din nou. */
  curs?: number;
  /** Ziua cursului, cum apare în document: `21.12.2026`. */
  dataCurs?: string;
}

export type Moneda = "EUR" | "RON";

/** În lei doar cu un curs bun; altfel oferta rămâne în euro (nu ghicim cursul). */
export const inLei = (a: Pick<AntetOferta, "moneda" | "curs">): boolean =>
  a.moneda === "RON" && typeof a.curs === "number" && Number.isFinite(a.curs) && a.curs > 0;

/** „€” sau „lei”, după sumă: „94.575,06 €”, „470.511,93 lei”. */
export const simbolMoneda = (a: Pick<AntetOferta, "moneda" | "curs">): string => (inLei(a) ? "lei" : "€");
/** „Euro” sau „Lei”, în capetele de coloană ale ofertei („Pret unitar Euro”). */
export const numeMoneda = (a: Pick<AntetOferta, "moneda" | "curs">): string => (inLei(a) ? "Lei" : "Euro");

/**
 * Liniile cu prețurile în moneda ofertei. Euro: aceleași obiecte. Lei: prețul
 * unitar × curs, rotunjit la ban (ca un preț din listă, regula 4 din
 * arhitectură), iar valoarea liniei se face apoi din el. Se aplică DUPĂ
 * ajustare: ajustarea și procentul pe rând mută prețul în euro.
 */
export function cuMoneda(linii: LinieProcesata[], a: Pick<AntetOferta, "moneda" | "curs">): LinieProcesata[] {
  if (!inLei(a)) return linii;
  const curs = a.curs!;
  return linii.map((l) => {
    if (!l.pret) return l;
    const unitar = bani(l.pret.pret_unitar * curs);
    return { ...l, pret: { ...l.pret, pret_unitar: unitar, total: bani(unitar * l.pret.cantitate), moneda: "RON" } } as unknown as LinieProcesata;
  });
}

/**
 * Proveniența, copiată în document — nu referențiată.
 *
 * Regula 3 din `.claude/arhitectura.md`: prețul se **copiază** în document,
 * altfel o ofertă de acum doi ani nu mai e reproductibilă. Aici e versiunea
 * minimă a aceleiași idei: peste un an, listele se vor fi schimbat, modelul va
 * fi altul, iar întrebarea „de unde a ieșit 13,74 pe rândul ăla?" trebuie să
 * aibă răspuns în fișierul însuși, nu într-o bază la care nimeni nu mai are
 * acces.
 */
export interface Provenienta {
  /** Momentul generării, ISO. */
  generatLa: string;
  /** Segmentul ales la import: listele din care s-au calculat chiar prețurile din registru. */
  destinatie: string;
  /** Snapshot-ul de model folosit la import, sau `null` pe calea deterministă. */
  model: string | null;
  /** `SesiuneImport.id` din `web/istoric.ts`: legătura cu importul care a produs oferta. */
  sesiune: string;
  fisierSursa: string;
  /** Versiunile listelor din care vin prețurile (plan v2, Faza 8); lipsă la ofertele de dinainte. */
  liste?: ListaFolosita[];
}

export interface CerereOferta {
  linii: LinieProcesata[];
  antet: AntetOferta;
  provenienta: Provenienta;
}

/** Cele trei grămezi în care se împarte un import la ieșire. */
export interface ImpartireOferta {
  /** Au preț ȘI nu cer validare: doar astea intră în ofertă și în total. */
  oferta: LinieProcesata[];
  /** Au preț, dar sunt marcate. Prețul e o propunere, nu o ofertă. */
  deValidat: LinieProcesata[];
  /** N-au preț deloc. */
  netarifate: LinieProcesata[];
}

/**
 * Împarte pozițiile pe cele trei foi.
 *
 * Funcție separată și exportată pentru că e **regula**, nu formatare: ce are
 * voie să plece la client. Un rând marcat care s-ar strecura în foaia `Ofertă`
 * ar fi un preț nevalidat semnat de firmă.
 *
 * Rândurile care nu sunt poziții de izolație (antete, note, totaluri) nu intră
 * nicăieri: în oferta trimisă clientului n-au ce căuta, iar la „netarifate" ar
 * fi zgomot, nu o problemă de rezolvat — aceeași regulă ca la lentila
 * `netarifate` din `web/validare.ts`.
 */
export function imparte(linii: LinieProcesata[]): ImpartireOferta {
  const izo = linii.filter((l) => l.extras.sistem !== null);
  return {
    oferta: izo.filter((l) => l.pret && !l.necesitaValidare),
    deValidat: izo.filter((l) => l.pret && l.necesitaValidare),
    netarifate: izo.filter((l) => !l.pret),
  };
}

/**
 * Valoarea unei linii ca în ofertele firmei: preț unitar × cantitate, EXACT,
 * nerotunjit la bani. Oferta 284 are 5,6 ml × 25,68 = `143.808` în celulă,
 * afișat 143,81 — iar totalul documentului e suma valorilor exacte.
 *
 * Plafonat la 4 zecimale: produsul unui preț cu 2 zecimale și al unei
 * cantități cu cel mult 2 e exact acolo, iar restul e zgomot de float
 * (`2323.0899999999997` din aceeași ofertă).
 */
export const valoareLinie = (l: LinieProcesata): number =>
  l.pret ? Math.round(l.pret.pret_unitar * l.pret.cantitate * 10000) / 10000 : 0;

/**
 * Totalul ofertei, calculat cum îl calculează Excel-ul firmei: suma valorilor
 * exacte ale liniilor, rotunjită O SINGURĂ DATĂ, la final.
 *
 * Rotunjit pe fiecare linie și apoi adunat, Oferta 284 ieșea 94.575,07 în loc
 * de 94.575,06 semnat: șase linii au cantități cu zecimale (5,6 · 1,1 · 29,1 ·
 * 15,3 · 28,4 · 2,8 ml), iar fiecare rotunjire mută un sfert de ban.
 */
export const totalOferta = (linii: LinieProcesata[]): number =>
  bani(linii.reduce((s, l) => s + valoareLinie(l), 0));

/**
 * Ajustarea tehnicului pe toate prețurile: fiecare preț unitar × (1 + p/100),
 * rotunjit la bani, ca un preț din listă. Liniile se copiază; sesiunea de
 * import rămâne pe prețurile din liste, deci ajustarea se poate schimba oricând.
 */
/**
 * Linia cu denumirea scrisă de om pe ecranul ofertei (15 octombrie 2026).
 * Înlocuiește textul clientului în ofertă, în Excel și pe planul de șantier;
 * nu schimbă ce s-a citit din rând, deci nici prețul.
 */
export type LinieCuDenumire = LinieProcesata & {
  denumireOferta?: string;
  /**
   * Discount sau adaos pe rând, în procente (Etapa 4, N8, 26 noiembrie 2026).
   * Înlocuiește ajustarea pe toată oferta pentru rândul ăsta, ca prețul pus de
   * mână; discountul de la final se aplică peste tot. Stă pe linie, deci
   * ajunge cu ea în oferta salvată, pe server, în plan și în fișierul clientului.
   */
  procentRand?: number;
};

export const procentRand = (l: LinieProcesata): number | undefined => (l as LinieCuDenumire).procentRand;

/** Liniile cu procentul pe rând pus pe ele; restul rămân aceleași obiecte. */
export function cuProcente(linii: LinieProcesata[], procente: ReadonlyMap<number, number>): LinieProcesata[] {
  if (procente.size === 0) return linii;
  return linii.map((l) => {
    const p = procente.get(l.extras.index);
    return p !== undefined && p !== 0 ? ({ ...l, procentRand: p } as LinieCuDenumire) : l;
  });
}

export const denumireScrisa = (l: LinieProcesata): string | undefined =>
  (l as LinieCuDenumire).denumireOferta?.trim() || undefined;

/** Liniile cu denumirile scrise de om puse pe ele; restul rămân aceleași obiecte. */
export function cuDenumiri(linii: LinieProcesata[], denumiri: ReadonlyMap<number, string>): LinieProcesata[] {
  if (denumiri.size === 0) return linii;
  return linii.map((l) => {
    const d = denumiri.get(l.extras.index);
    return d ? ({ ...l, denumireOferta: d } as LinieCuDenumire) : l;
  });
}

/**
 * Ajustarea tehnicului („crește tot cu 10 %”), pe prețul din liste. Prețul pus
 * de mână e prețul final din ofertă și nu se mai ajustează (21 octombrie 2026,
 * audit 16 octombrie): ținut împărțit la ajustare și înmulțit la loc ieșea cu
 * ±0,01 €, iar o ajustare schimbată după îl muta.
 */
export function cuAjustare(linii: LinieProcesata[], procent = 0): LinieProcesata[] {
  if (!procent && !linii.some((l) => procentRand(l) !== undefined)) return linii;
  return linii.map((l) => {
    if (!l.pret || (l.pret as { manual?: boolean }).manual) return l;
    // Procentul rândului bate ajustarea pe toată oferta (Etapa 4).
    const p = procentRand(l) ?? procent;
    if (!p) return l;
    const unitar = bani(l.pret.pret_unitar * (1 + p / 100));
    return { ...l, pret: { ...l.pret, pret_unitar: unitar, total: bani(unitar * l.pret.cantitate) } } as LinieProcesata;
  });
}

/**
 * Adaosul închiderilor la foc pe o ofertă industrială: 20 % pe TOTALUL lor,
 * nu pe fiecare produs (regula firmei, 29 septembrie 2026). Pozițiile rămân
 * pe prețul din lista rezidențială; adaosul e un rând separat în ofertă.
 */
export function adaosFocIndustrial(oferta: LinieProcesata[], destinatie: string, aplica = true): number {
  if (destinatie !== "industrial" || !aplica) return 0;
  const foc = oferta.filter((l) => l.extras.sistem === "goluri_foc");
  return foc.length === 0 ? 0 : bani(totalOferta(foc) * ADAOS_FOC_INDUSTRIAL);
}

/** Totalul lucrărilor așa cum apare în ofertă: pozițiile plus adaosul de foc industrial. */
export const totalCuAdaos = (oferta: LinieProcesata[], destinatie: string, aplica = true): number =>
  bani(totalOferta(oferta) + adaosFocIndustrial(oferta, destinatie, aplica));

/**
 * Ce plătește clientul: după ajustarea tehnicului, adaosul de foc și discount.
 * Aceeași socoteală în pasul „Oferta” și pe server, care o refuză pe cea
 * trimisă dacă nu iese din liniile salvate.
 */
export function valoareOferta(c: CerereOferta): { valoare: number; pozitii: number } {
  const { oferta } = imparte(cuAjustare(c.linii, c.antet.ajustareProcent ?? 0));
  const brut = totalCuAdaos(oferta, c.provenienta.destinatie, c.antet.adaosFoc !== false);
  return { valoare: bani(brut - bani(brut * (c.antet.discountProcent ?? 0) / 100)), pozitii: oferta.length };
}

/**
 * Ce plătește clientul, în moneda ofertei: aceeași socoteală ca
 * `valoareOferta`, pe prețurile în lei când oferta e în lei. `valoareOferta`
 * rămâne în euro: ea e valoarea din bază (listele, Acasă, verificarea serverului).
 */
export function valoareInMoneda(c: CerereOferta): { valoare: number; moneda: Moneda } {
  const { oferta } = imparte(cuMoneda(cuAjustare(c.linii, c.antet.ajustareProcent ?? 0), c.antet));
  const brut = totalCuAdaos(oferta, c.provenienta.destinatie, c.antet.adaosFoc !== false);
  return { valoare: bani(brut - bani(brut * (c.antet.discountProcent ?? 0) / 100)), moneda: inLei(c.antet) ? "RON" : "EUR" };
}

/**
 * UM-ul poziției: cel scris de client; fără el, din piesa citită (Etapa 7, 26
 * noiembrie 2026): „Di60, g40 - ML” fără coloană de UM ieșea cu UM gol în
 * ofertă, deși prețul era pe metru. Tubulatura pe suprafață e m², piesele sunt bucăți.
 */
export function umLinie(l: LinieProcesata): string {
  const scris = l.bruta.um?.trim();
  if (scris) return scris;
  if (!l.pret) return "";
  const f = l.extras.forma;
  if (f === "mp" || (f === null && l.extras.diametru_valoare === null && l.extras.sistem !== "goluri_foc")) return "m²";
  if (l.extras.sistem === "goluri_foc") return "buc";
  return f === null || f === "ml" ? "ml" : "buc";
}

/** Cantitatea de pe rând. Lipsa ei înseamnă „o bucată", ca la tarifare. */
const cantitatea = (l: LinieProcesata): number => l.bruta.cantitate ?? 1;

/** Textul poziției, pe un singur rând: descrierile din fișiere sunt multi-linie. */
/** Textele de pe rând, în ordinea coloanelor (`LinieBruta.text` le leagă cu „ | "). */
export const segmente = (l: LinieProcesata): string[] =>
  l.bruta.text.split(" | ").map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);

/**
 * Codul sau categoria clientului, când rândul începe cu una: „IZOLATII” în
 * cererea TRANSAVIA, „01.82.02.01A” în Oferta 27.04.2026. Doar majuscule,
 * cifre și punctuație de cod, scurt, fără diametru — „Teava OL/OLZN DN15”
 * (Matari) e descriere, nu cod.
 */
export function codRand(l: LinieProcesata): string | null {
  const s = segmente(l);
  if (s.length < 2) return null;
  const primul = s[0]!;
  return primul.length <= 20 && /^[A-ZĂÂÎȘȚŞŢ0-9][A-ZĂÂÎȘȚŞŢ0-9 .\-_/]*$/.test(primul) && !/\bDN\s*\d|[øØ]/.test(primul)
    ? primul : null;
}

/**
 * Coloana „Denumire”: textul rândului, fără codul care a plecat în
 * Identificare_Norma. Altfel, pe cererea TRANSAVIA, fiecare denumire ieșea
 * „IZOLATII | Caseta izolatie…”, iar oferta semnată are doar „Caseta izolatie…”.
 */
const denumirea = (l: LinieProcesata): string => {
  const scrisa = denumireScrisa(l);
  if (scrisa) return scrisa;
  // Segmentele identice o singură dată, ca în `textClient`: o celulă unită peste trei
  // coloane (Sun Plaza, foaia Spiro) se citește de trei ori și ieșea „X | X | X | Ø100”.
  const text = [...new Set(codRand(l) ? segmente(l).slice(1) : segmente(l))].join(" | ");
  const g = l.extras.grosime_mm;
  // Grosimea pe care clientul n-a scris-o (luată de la conductă, sau cea uzuală
  // confirmată de om) trebuie să apară în ofertă: e ce se vinde. Oferta 284 a
  // rescris exact așa denumirile casetelor — „… DN100 vata minerala gr. 50 mm …”.
  if (g === null || l.extras.sistem === "goluri_foc" || scrieGrosimea(l.bruta.text, g)) return text;
  return `${text}, gr. ${String(g).replace(".", ",")} mm`;
};

/** Grosimea apare deja în textul clientului: „g50”, „gr. 50 mm”, „50 mm”, „50mm”. */
function scrieGrosimea(text: string, g: number): boolean {
  const n = String(g).replace(".", "[.,]");
  return new RegExp(`(?:\\bg|gr\\.?|grosime)\\s*${n}\\b|\\b${n}\\s*mm\\b`, "i").test(text);
}

/** `{ [cheie]: valoare }` doar când valoarea există (exactOptionalPropertyTypes). */
const optional = <K extends string, V>(cheie: K, v: V | null | undefined): { [P in K]?: V } =>
  (v === null || v === undefined || v === "" ? {} : { [cheie]: v }) as { [P in K]?: V };

/**
 * Planul de șantier din ofertă: exact pozițiile, cantitățile și prețurile care
 * pleacă în registrul `Ofertă` (aceeași împărțire, aceeași ajustare, aceeași
 * denumire), copiate. Situațiile de lucrări se fac pe el.
 */
export function planDinOferta(c: CerereOferta, id: string, sectiuni?: ReadonlyMap<number, string>): PlanSantier {
  const ajustare = c.antet.ajustareProcent ?? 0;
  const { oferta } = imparte(cuAjustare(c.linii, ajustare));
  return {
    id, creat: c.provenienta.generatLa,
    denumire: c.antet.obiectiv || c.antet.client || c.provenienta.fisierSursa,
    client: c.antet.client,
    firma: c.antet.firma,
    oferta: c.antet.numar ? `${c.antet.serie}${c.antet.numar} / ${c.antet.data}` : "",
    fisier: c.provenienta.fisierSursa,
    cerere: c.provenienta.sesiune,
    destinatie: c.provenienta.destinatie,
    ajustareProcent: ajustare,
    discountProcent: c.antet.discountProcent ?? 0,
    adaosFocProcent: c.provenienta.destinatie === "industrial" && c.antet.adaosFoc !== false ? ADAOS_FOC_INDUSTRIAL * 100 : 0,
    // Pozițiile rămân în euro; situațiile și recepția le trec în lei la cursul ofertei (`inMonedaPlanului`).
    ...(inLei(c.antet) ? { moneda: "RON" as const, curs: c.antet.curs!, ...(c.antet.dataCurs ? { dataCurs: c.antet.dataCurs } : {}) } : {}),
    pozitii: oferta.map((l, i) => ({
      nr: i + 1, denumire: denumirea(l), um: umLinie(l), cantitate: cantitatea(l),
      pretUnitar: bani(l.pret!.pret_unitar), foc: l.extras.sistem === "goluri_foc",
      ...optional("amprenta", amprenta(l)),
      ...optional("zona", sectiuni?.get(l.bruta.index)),
    })),
    situatii: [],
  };
}

/**
 * Numele clientului, propus din numele fisierului importat.
 *
 * E o PROPUNERE, nu o deducere: campul ramane editabil, iar omul il corecteaza
 * intr-o secunda. Se scot extensia si zgomotul care apare in toate numele
 * reale — "Oferta", "Cerere oferta", data, si sufixele de copie `(1)` — pentru
 * ca `Oferta 27.04.2026 Matari.xlsx` sa propuna "Matari", nu tot sirul. Cand
 * nu ramane nimic, se propune numele intreg: mai bine ceva de sters decat un
 * camp gol pe care omul nu stie ce ar trebui sa contina.
 */
export function clientPropus(numeFisier: string): string {
  const fara = numeFisier
    .replace(/\.(xlsx|xls)$/i, "")
    // Numărul de ordine din fața numelui („1-cerere-de-oferta-fabrica-demo-abur”, exemplele lui
    // Adrian): titlul lucrării ieșea „1 Fabrica Demo Abur”. Doar urmat de separator și de litere.
    .replace(/^\d{1,3}[\s._-]+(?=\p{L})/u, "")
    // Fisierele facute de noi din lista de tevi sau din carnet: sufixul e al nostru, nu al clientului.
    .replace(/\s*-\s*(izolatie pe foaie|masuratori santier)\s*$/i, "")
    .replace(/\s*\(\d+\)\s*$/, "")
    .replace(/\b\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}\b/g, " ")
    .replace(/[_-]+/g, " ")
    // „cerere de oferta 2", „oferta 118 1": cuvantul si numarul documentului, nu clientul.
    .replace(/\b(cerere\s+(de\s+)?)?oferta(\s+nr\.?)?(\s+\d+){0,2}\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Numele scrise tot cu litere mici (`transavia-abur`) primesc majuscula la fiecare cuvant.
  if (fara && fara === fara.toLowerCase()) return fara.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
  return fara || numeFisier.replace(/\.(xlsx|xls)$/i, "");
}

/** Data de azi, in forma in care o scriu ofertele firmei: `27.05.2026`. */
export function dataAzi(acum = new Date()): string {
  const dd = String(acum.getDate()).padStart(2, "0");
  const mm = String(acum.getMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${acum.getFullYear()}`;
}
