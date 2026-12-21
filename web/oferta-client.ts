/**
 * Oferta în fișierul clientului (Etapa 5, `docs/plan-dupa-demo.md`, N9–N10;
 * plan v2, Faza 3, D12 și D13): firma vrea să trimită oferta „în formatul în
 * care a venit cererea”, cu foile clientului neschimbate și prețurile noastre
 * în coloanele lor.
 *
 * Se scrie direct în XML-ul foii, cu JSZip, nu prin ExcelJS: ExcelJS rescrie
 * tot registrul și pierde ce nu înțelege (formatări condiționale, imagini,
 * validări, foi ascunse). Aici, fiecare fișier din arhivă rămâne octet cu octet
 * cum era, în afară de: foile cu poziții, `styles.xml` (stiluri noi la coada
 * listelor: indicii vechi nu se mută), `workbook.xml` (foaia „Calcul” și
 * `fullCalcOnLoad`), `workbook.xml.rels`, `[Content_Types].xml`, `calcChain.xml`
 * (scos) și părțile noi ale foii „Calcul” (foaia, desenul, logo-ul).
 *
 * Regulile scrierii (hotărâte de noi, D12):
 *
 * - **Prețul în coloana lor.** Foaia are coloană de preț unitar (din coloanele
 *   citite la import, `pret_unitar` / `pret_total`, sau din antet: „Pret
 *   unitar”, „P.U.”, „RATE”), deci prețul nostru stă acolo, nu după ultima
 *   coloană: așa a cerut clientul să-i vină oferta. Celula clientului își
 *   păstrează stilul (`s`), iar ce era în ea pleacă (Book15 avea în RATE
 *   formula SUPPLY + INSTALL; prețul nostru e unul singur, cu manoperă).
 * - **Valoarea.** O formulă a clientului care e exact preț unitar × altă celulă
 *   de pe rând, iar celula aceea are chiar cantitatea noastră, rămâne: dă
 *   aceeași valoare (Book15, `E17*H17`). I se pune doar valoarea ținută (`<v>`),
 *   ca să arate bine și în programele care nu recalculează. Orice altă formulă
 *   se înlocuiește cu valoarea: pe Flower City `E*H` înmulțește „Cantitate /
 *   unitate” (E), nu „Cantitate TOTAL” (G) din care am făcut oferta, deci ar fi
 *   dat alt total decât oferta salvată.
 * - **Formulele partajate** (`<f t="shared">`, Excel scrie o formulă o dată și
 *   pe celelalte celule doar trimiterea la ea) care ating o celulă scrisă de noi
 *   se desfac: fiecare celulă din grup primește formula ei întreagă, cu
 *   trimiterile mutate. Altfel, scriind peste formula-mamă (Book15 H16, mama lui
 *   H16:H79), toate celelalte ar fi rămas fără formulă. Grupurile neatinse rămân
 *   octet cu octet.
 * - **Recalcularea la deschidere.** Subtotalurile lor (`SUBTOTAL(9,I13:I135)` în
 *   Book15) au valoarea veche ținută în fișier; `calcChain.xml` pleacă (ordinea
 *   de calcul a celulelor de dinainte) și `fullCalcOnLoad="1"` cere Excel-ului
 *   să le socotească din nou când se deschide.
 * - **Coloane noi** doar pe o foaie fără nicio coloană de preț (spitalul,
 *   TRANSAVIA, SRU) sau cu prețul împărțit pe material și manoperă (LISTA BOQ):
 *   după ultima coloană folosită, cu etichetele pe rândul de antet.
 * - **Fără totaluri în foile lor.** Totalul, adaosul de foc, discountul și
 *   totalul general stau pe foaia nouă „Calcul” (D13), cu subtotalul fiecărei
 *   foi și tabelele de echivalență ale pieselor.
 *
 * Liniile vin deja în moneda ofertei (`imparte(cuMoneda(cuAjustare(…), antet)).oferta`):
 * aici doar se scriu. Sumele sunt cele ale ofertei noastre (`web/oferta.ts`):
 * valoarea exactă pe linie, totalul rotunjit o dată, deci totalul general e
 * `valoareInMoneda` a aceleiași cereri.
 *
 * Fără DOM, ca `web/oferta.ts`: se testează în Node pe fișierele clienților.
 */
import JSZip from "jszip";
import { bani } from "../src/pricing/engine.js";
import { ADAOS_FOC_INDUSTRIAL } from "../src/pricing/goluri-foc.js";
import type { Destinatie } from "../src/pricing/lists.js";
import type { LinieProcesata } from "../src/import/nucleu.js";
import type { FoaieBruta, RandBrut } from "../src/import/parse-workbook.js";
import { amprentaFoaie, laColoana, type MapareFoaie } from "../src/import/mapare.js";
import { adaosFocIndustrial, inLei, totalOferta, valoareLinie, type AntetOferta } from "./oferta.js";
import { NOTA, elementeSpeciale, notaLei } from "./document-oferta.js";
import type { LogoRegistru } from "./registru-oferta.js";

export class FisierNeXlsx extends Error {
  constructor() {
    super("Fișierul clientului nu e un .xlsx (poate e .xls vechi): oferta se poate descărca doar în formatul nostru.");
    this.name = "FisierNeXlsx";
  }
}

/* ------------------------------------------------- coloanele de preț */

/** Coloanele Excel, de la 1 (A = 1). `valoare` null = foaia are coloană de preț unitar, dar nu și de valoare. */
export interface ColoanePret { unitar: number; valoare: number | null }

/**
 * Eticheta prețului unitar: „Pret unitar [EUR]” (Flower City), „P.U. euro/elem”
 * (NISAL), „P.U. / elem” (Matari), „RATE” (Book15), „Price Unit (lei)” (CET),
 * „Pret euro / buc”. „P.U.” cere să nu urmeze o literă: „pump” nu e preț.
 */
const RE_UNITAR = /pre[tț]\s*unitar|\bp\.?\s*u\.?(?![a-zăâîșț])|\brate\b|price\s*unit|unit\s*price|pre[tț]\s*(?:euro|eur|lei|ron)?\s*\/\s*(?:buc|ml|m|mp|m2|elem|unit)/i;
/** Eticheta valorii: „Valoare”, „Value (lei)”, „TOTAL (EURO)”, „pret total”. */
const RE_VALOARE = /valoare|value|\btotal\b|amount/i;
/** … dar nu o cantitate: Sun Plaza are „TOTAL” pe cantitate, Oferta 284 „TOTAL CANTITATE”. */
const RE_CANTITATE = /cant|qty|quant/i;
/**
 * Prețul împărțit pe material și manoperă (LISTA BOQ: „Material, Material,
 * Manopera, Manopera”): prețul nostru le cuprinde pe amândouă, deci n-are o
 * singură coloană în care să stea. „SUPPLY / INSTALL” din Book15 nu intră aici:
 * acolo „RATE” e chiar suma lor.
 */
const RE_MANOPERA = /manopera|manoperă|labou?r/i;

const textCelula = (v: string | number | null): string => (v === null ? "" : String(v).replace(/\s+/g, " ").trim());

/**
 * Coloanele de preț ale unei foi, sau null când prețul nostru nu are unde sta
 * (atunci se fac coloane noi). Întâi coloanele citite la import (rolurile
 * `pret_unitar` / `pret_total`), apoi etichetele din antet. Moneda din antet
 * („lei”, „EUR”) nu contează: moneda e cea aleasă pe ofertă.
 *
 * Măsurat pe fișierele clienților (testul o ține): Book15 H, I; Flower City H, I
 * (pe ambele foi); Matari G, H; NISAL G, H; Oferta 284 E, F; CET N/M, O/N (fără
 * poziții); Sun Plaza, spitalul, SRU, TRANSAVIA, exemplele: niciuna.
 */
export function coloanePretFoaie(foaie: FoaieBruta, mapare?: MapareFoaie): ColoanePret | null {
  if (mapare) {
    const unitare = mapare.roluri.flatMap((r, i) => (r === "pret_unitar" ? [i] : []));
    const totale = mapare.roluri.flatMap((r, i) => (r === "pret_total" ? [i] : []));
    if (unitare.length > 1) return null;
    if (unitare.length === 1) {
      const u = unitare[0]!;
      const v = totale.find((i) => i > u);
      if (v !== undefined) return { unitar: u + 1, valoare: v + 1 };
      const antet = mapare.rand_antet !== null ? foaie.randuri[mapare.rand_antet] : foaie.antet;
      return { unitar: u + 1, valoare: antet ? valoareDinAntet(antet, foaie.coloane, u) : null };
    }
    // Doar valoare, fără preț unitar: n-avem unde pune prețul.
    if (totale.length > 0) return null;
    const antet = mapare.rand_antet !== null ? foaie.randuri[mapare.rand_antet] : foaie.antet;
    return antet ? dinAntet(antet, foaie.coloane) : null;
  }
  return foaie.antet ? dinAntet(foaie.antet, foaie.coloane) : null;
}

function dinAntet(antet: RandBrut, coloane: number): ColoanePret | null {
  const etichete = Array.from({ length: coloane }, (_, i) => textCelula(laColoana(antet.celule, i)));
  if (etichete.some((t) => RE_MANOPERA.test(t))) return null;
  const unitare = etichete.flatMap((t, i) => (RE_UNITAR.test(t) ? [i] : []));
  // Două coloane de preț unitar (sau una îmbinată peste două): nu ghicim care e.
  if (unitare.length !== 1) return null;
  const u = unitare[0]!;
  return { unitar: u + 1, valoare: valoareDinAntet(antet, coloane, u) };
}

function valoareDinAntet(antet: RandBrut, coloane: number, unitar: number): number | null {
  for (let i = unitar + 1; i < coloane; i++) {
    const t = textCelula(laColoana(antet.celule, i));
    if (RE_VALOARE.test(t) && !RE_CANTITATE.test(t) && !RE_UNITAR.test(t)) return i + 1;
  }
  return null;
}

/** Pe tot registrul, după numele foii; `mapari` după `amprentaFoaie` (ca `mapariFolosite`). */
export function coloanePretRegistru(foi: readonly FoaieBruta[], mapari: ReadonlyMap<string, MapareFoaie>): Map<string, ColoanePret | null> {
  return new Map(foi.map((f) => [f.nume, coloanePretFoaie(f, mapari.get(amprentaFoaie(f)))]));
}

/* ---------------------------------------------------------- opțiunile */

export interface OptiuniOfertaClient {
  /** Liniile care intră în ofertă, cu prețurile finale, în moneda ofertei: `imparte(cuMoneda(cuAjustare(…), antet)).oferta`. */
  oferta: LinieProcesata[];
  destinatie: string;
  /** Lipsă: cel din `antet`. */
  discountProcent?: number;
  /** +20 % pe închiderile la foc pe industrial; lipsă = din `antet`, apoi da, ca `AntetOferta.adaosFoc`. */
  adaosFoc?: boolean;
  /** Rândul de antet al fiecărei foi (1-based, ca în Excel), dacă s-a găsit: etichetele coloanelor noi stau acolo. */
  randAntet?: ReadonlyMap<string, number>;
  /**
   * Ultimul rând cu o poziție de izolație pe fiecare foaie, cu preț sau fără:
   * pe o foaie fără antet, etichetele coloanelor noi stau sub el.
   */
  ultimulRand?: ReadonlyMap<string, number>;
  /** Coloanele de preț pe foaie (`coloanePretRegistru`); lipsă sau null = coloane noi. */
  coloane?: ReadonlyMap<string, ColoanePret | null>;
  /** Antetul ofertei: firma, numărul, clientul, moneda și cursul, pe foaia „Calcul”. */
  antet?: AntetOferta;
  logo?: LogoRegistru;
  /** Notele ofertei, pe foaia „Calcul”, după moneda ei. */
  note?: string[];
  /** Câte poziții din fișier nu sunt în ofertă (fără preț, de verificat): spus pe „Calcul”. */
  lasateAfara?: number;
}

/** Ce s-a scris, pentru ecran și pentru teste. */
export interface RezultatOfertaClient {
  fisier: ArrayBuffer;
  /** Foile cu poziții, cu coloanele în care am scris (`["H", "I"]`) și dacă sunt coloane noi. */
  foi: { nume: string; coloane: [string, string]; pozitii: number; noi: boolean }[];
  total: number;
  adaos: number;
  discount: number;
  totalGeneral: number;
  /** Numele foii adăugate: „Calcul”, sau „Calcul 2” dacă clientul avea deja una. */
  foaieCalcul: string;
}

/* --------------------------------------------------------------- XML mic */

const escXml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unescXml = (s: string): string =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** „A” = 1, „AA” = 27. */
export const indexColoana = (litere: string): number =>
  [...litere.toUpperCase()].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0);
export const literaColoana = (n: number): string => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

const atribut = (tag: string, nume: string): string | undefined =>
  new RegExp(`\\s${nume}="([^"]*)"`).exec(tag)?.[1];

/** Calea foii în arhivă, după numele ei din registru. */
function caiFoi(workbook: string, rels: string): Map<string, string> {
  const tinte = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = atribut(m[0], "Id");
    const tinta = atribut(m[0], "Target");
    if (!id || !tinta) continue;
    tinte.set(id, tinta.startsWith("/") ? tinta.slice(1) : `xl/${tinta.replace(/^\.\//, "")}`);
  }
  const out = new Map<string, string>();
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const nume = atribut(m[0], "name");
    const id = atribut(m[0], "r:id") ?? /\s[\w]+:id="([^"]*)"/.exec(m[0])?.[1];
    const cale = id ? tinte.get(id) : undefined;
    if (nume !== undefined && cale) out.set(unescXml(nume), cale);
  }
  return out;
}

/* --------------------------------------------------------------- stiluri */

interface Stiluri { numar: number; numarBold: number; textBold: number; titlu: number; antetTabel: number }

/**
 * Stiluri noi, la coada listelor: număr cu două zecimale (formatul încorporat
 * 4, „#,##0.00”), același îngroșat, text îngroșat, titlul (îngroșat, 14) și
 * capul de tabel (îngroșat, rupt pe rânduri). Indicii existenți nu se schimbă,
 * deci celulele clientului arată la fel.
 */
function adaugaStiluri(styles: string): { xml: string; s: Stiluri } | null {
  const fonts = /<fonts\b[^>]*>([\s\S]*?)<\/fonts>/.exec(styles);
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles);
  if (!fonts || !xfs) return null;
  const nrFonturi = (fonts[1]!.match(/<font\b/g) ?? []).length;
  const nrXf = (xfs[1]!.match(/<xf\b/g) ?? []).length;
  const bold = nrFonturi;
  const mare = nrFonturi + 1;
  const fonturiNoi = `<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>`
    + `<font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font>`;
  const xfNoi = `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
    + `<xf numFmtId="4" fontId="${bold}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`
    + `<xf numFmtId="0" fontId="${bold}" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
    + `<xf numFmtId="0" fontId="${mare}" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
    + `<xf numFmtId="0" fontId="${bold}" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`;
  const cuNumar = (tag: string, n: number): string =>
    /\scount="\d+"/.test(tag) ? tag.replace(/\scount="\d+"/, ` count="${n}"`) : tag.replace(/>$/, ` count="${n}">`);
  let xml = styles.replace(fonts[0], cuNumar(/<fonts\b[^>]*>/.exec(fonts[0])![0], nrFonturi + 2) + fonts[1] + fonturiNoi + "</fonts>");
  const xfs2 = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)!;
  xml = xml.replace(xfs2[0], cuNumar(/<cellXfs\b[^>]*>/.exec(xfs2[0])![0], nrXf + 5) + xfs2[1] + xfNoi + "</cellXfs>");
  return { xml, s: { numar: nrXf, numarBold: nrXf + 1, textBold: nrXf + 2, titlu: nrXf + 3, antetTabel: nrXf + 4 } };
}

/* ------------------------------------------------------------- celulele */

const stilAttr = (s: number | string | undefined): string => (s !== undefined ? ` s="${s}"` : "");
const celulaNumar = (ref: string, v: number, stil?: number | string): string => `<c r="${ref}"${stilAttr(stil)}><v>${v}</v></c>`;
const celulaText = (ref: string, t: string, stil?: number | string): string =>
  `<c r="${ref}"${stilAttr(stil)} t="inlineStr"><is><t xml:space="preserve">${escXml(t)}</t></is></c>`;

const CELULA = /<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
const refCelulei = (xml: string): { col: number; rand: number } => {
  const m = /\sr="([A-Z]+)(\d+)"/.exec(/<c\b[^>]*>/.exec(xml)![0]);
  return { col: indexColoana(m?.[1] ?? ""), rand: Number(m?.[2]) };
};
const areContinut = (xml: string): boolean => /<(?:v|is|f)\b/.test(xml);

/** Valoarea numerică ținută în celulă (și la o formulă, rezultatul ei), sau NaN la text, eroare, gol. */
function numarCelula(xml: string): number {
  const t = atribut(/<c\b[^>]*>/.exec(xml)![0], "t");
  if (t !== undefined && t !== "n") return Number.NaN;
  const v = /<v>([^<]*)<\/v>/.exec(xml)?.[1];
  return v === undefined || v.trim() === "" ? Number.NaN : Number(v);
}

/** O celulă scrisă: primește celula veche (sau nimic) și adresa, întoarce XML-ul nou. */
type Scriere = (vechi: string | undefined, ref: string, rand: Map<number, string>) => string;

/**
 * Pune celulele pe rândurile lor, în ordinea coloanelor (Excel o cere);
 * celelalte celule ale rândului rămân octet cu octet. Rândurile care lipsesc
 * se fac, în ordine. Pe rândurile atinse pleacă doar `spans`, care e un indiciu
 * de citire, nu conținut.
 */
function scrieCelule(foaie: string, pe: Map<number, Map<number, Scriere>>): string {
  const sd = /<sheetData\s*\/>|<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(foaie);
  if (!sd) throw new Error("Foaia n-are <sheetData>.");
  const continut = sd[1] ?? "";
  const randuri: { r: number; xml: string }[] = [];
  for (const m of continut.matchAll(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)) {
    const r = Number(atribut(/<row\b[^>]*>/.exec(m[0])![0], "r"));
    // Rânduri sau celule fără adresă (voie în format, rar, de la alte programe): nu ghicim unde suntem.
    if (!Number.isInteger(r) || [...m[0].matchAll(/<c\b[^>]*>/g)].some((c) => !/\sr="[A-Z]+\d+"/.test(c[0]))) {
      throw new Error("Foaia are rânduri fără adresă: nu se poate scrie sigur în ea.");
    }
    randuri.push({ r, xml: m[0] });
  }
  const dupaRand = new Map(randuri.map((x) => [x.r, x]));
  for (const [r, scrieri] of pe) {
    let ex = dupaRand.get(r);
    if (!ex) { ex = { r, xml: `<row r="${r}"/>` }; randuri.push(ex); dupaRand.set(r, ex); }
    const deschis = /<row\b[^>]*?\/?>/.exec(ex.xml)![0];
    const inceput = deschis.replace(/\sspans="[^"]*"/, "").replace(/\s*\/>$/, ">");
    const interior = deschis.endsWith("/>") ? "" : ex.xml.slice(deschis.length, -"</row>".length);
    const vechi = [...interior.matchAll(CELULA)].map((m) => ({ col: refCelulei(m[0]).col, xml: m[0] }));
    const peCol = new Map(vechi.map((c) => [c.col, c.xml]));
    const noi = [...scrieri].map(([col, f]) => ({ col, xml: f(peCol.get(col), `${literaColoana(col)}${r}`, peCol) }));
    const ale = new Set(noi.map((c) => c.col));
    const rest = interior.replace(CELULA, "");
    const toate = [...vechi.filter((c) => !ale.has(c.col)), ...noi].sort((a, b) => a.col - b.col);
    ex.xml = `${inceput}${toate.map((c) => c.xml).join("")}${rest}</row>`;
  }
  randuri.sort((a, b) => a.r - b.r);
  return foaie.replace(sd[0], `<sheetData>${randuri.map((x) => x.xml).join("")}</sheetData>`);
}

/**
 * Ultima coloană folosită pe foaie: celulele cu conținut (valoare, text,
 * formulă) și îmbinările. O celulă goală doar formatată (chenar, fundal) nu
 * contează: unele foi au stil până la coloana Z și coloanele noastre ar fi
 * ajuns departe de tabel.
 */
function ultimaColoana(foaie: string): number {
  let max = 0;
  for (const m of foaie.matchAll(CELULA)) {
    if (!areContinut(m[0])) continue;
    max = Math.max(max, refCelulei(m[0]).col);
  }
  for (const m of foaie.matchAll(/<mergeCell\b[^>]*\sref="[A-Z]+\d+:([A-Z]+)\d+"/g)) max = Math.max(max, indexColoana(m[1]!));
  return max;
}

function latimiColoane(foaie: string, de: number, pana: number): string {
  const col = `<col min="${de}" max="${pana}" width="16" customWidth="1"/>`;
  const cols = /<cols>([\s\S]*?)<\/cols>/.exec(foaie);
  if (cols) {
    // O coloană a clientului întinsă peste ale noastre (max="16384") le dă lățimea ei: nu se suprapune nimic.
    const acopera = [...cols[1]!.matchAll(/<col\b[^>]*>/g)].some((m) => Number(atribut(m[0], "max")) >= de);
    return acopera ? foaie : foaie.replace(cols[0], `<cols>${cols[1]}${col}</cols>`);
  }
  return foaie.replace(/<sheetData\b/, `<cols>${col}</cols><sheetData`);
}

function dimensiune(foaie: string, col: number, rand: number): string {
  return foaie.replace(/(<dimension\b[^>]*\sref=")([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?(")/, (_t, a, c1, r1, c2, r2, z) => {
    const cMax = Math.max(indexColoana(c2 ?? c1), col);
    const rMax = Math.max(Number(r2 ?? r1), rand);
    return `${a}${c1}${r1}:${literaColoana(cMax)}${rMax}${z}`;
  });
}

/* ------------------------------------------------- formulele partajate */

/**
 * Formula mutată cu `dr` rânduri și `dc` coloane, cum o vede Excel pe o celulă
 * din grupul partajat: trimiterile fără `$` se mută, cele cu `$` nu. Textul
 * dintre ghilimele și numele de foi între apostrofuri nu se ating; o funcție cu
 * cifre în nume (`LOG10(`) nu e trimitere (după ea vine paranteza), iar
 * `#REF!` n-are cifre, deci rămâne cum e.
 */
export function mutaFormula(f: string, dr: number, dc: number): string {
  const re = /"(?:[^"]|"")*"|'(?:[^']|'')*'|(?<![A-Za-z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!])/g;
  return f.replace(re, (tot, d1: string | undefined, col: string | undefined, d2: string | undefined, rand: string | undefined) => {
    if (col === undefined) return tot;
    const c = d1 ? indexColoana(col) : indexColoana(col) + dc;
    const r = d2 ? Number(rand) : Number(rand) + dr;
    if (c < 1 || r < 1 || c > 16384) return "#REF!";
    return `${d1}${literaColoana(c)}${d2}${r}`;
  });
}

/**
 * Desface grupurile partajate care ating celulele din `atinse`: fiecare celulă
 * a grupului primește `<f>` cu formula ei. Grupurile neatinse rămân octet cu octet.
 */
function desfaGrupuri(foaie: string, atinse: ReadonlySet<string>): string {
  const mame = new Map<string, { f: string; col: number; rand: number }>();
  const grupuriAtinse = new Set<string>();
  for (const m of foaie.matchAll(CELULA)) {
    const f = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(m[0]);
    if (!f || atribut(f[0], "t") !== "shared") continue;
    const si = atribut(f[0], "si");
    if (si === undefined) continue;
    const { col, rand } = refCelulei(m[0]);
    if (atribut(f[0], "ref") !== undefined && f[2] !== undefined) mame.set(si, { f: unescXml(f[2]), col, rand });
    if (atinse.has(`${col}:${rand}`)) grupuriAtinse.add(si);
  }
  if (grupuriAtinse.size === 0) return foaie;
  return foaie.replace(CELULA, (cel) => {
    const f = /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(cel);
    if (!f || atribut(f[0], "t") !== "shared") return cel;
    const si = atribut(f[0], "si")!;
    const mama = mame.get(si);
    if (!grupuriAtinse.has(si) || !mama) return cel;
    const { col, rand } = refCelulei(cel);
    return cel.replace(f[0], `<f>${escXml(mutaFormula(mama.f, rand - mama.rand, col - mama.col))}</f>`);
  });
}

/** Formula e exact „preț unitar × altă celulă de pe rând” (în orice ordine): celula cealaltă, sau null. */
function produsCuPretul(formula: string, rand: number, unitar: number): number | null {
  const m = /^=?\s*(\$?[A-Z]{1,3}\$?\d+)\s*\*\s*(\$?[A-Z]{1,3}\$?\d+)\s*$/.exec(formula);
  if (!m) return null;
  const ref = (s: string): { col: number; rand: number } => {
    const x = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(s)!;
    return { col: indexColoana(x[1]!), rand: Number(x[2]) };
  };
  const a = ref(m[1]!);
  const b = ref(m[2]!);
  if (a.rand !== rand || b.rand !== rand) return null;
  if (a.col === unitar && b.col !== unitar) return b.col;
  if (b.col === unitar && a.col !== unitar) return a.col;
  return null;
}

/* ---------------------------------------------------------- registrul */

const CT_FOAIE = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
const CT_DESEN = "application/vnd.openxmlformats-officedocument.drawing+xml";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL_FOAIE = `${REL}/worksheet`;
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

/** Elementele de după `calcPr` în `workbook`, în ordinea schemei: `calcPr` se pune înaintea primului găsit. */
const DUPA_CALC_PR = ["oleSize", "customWorkbookViews", "pivotCaches", "smartTagPr", "smartTagTypes", "webPublishing", "fileRecoveryPr", "webPublishObjects", "extLst"];

function cuRecalculare(wb: string): string {
  const calc = /<calcPr\b[^>]*?\/?>/.exec(wb);
  if (calc) {
    if (/\sfullCalcOnLoad="/.test(calc[0])) return wb.replace(calc[0], calc[0].replace(/\sfullCalcOnLoad="[^"]*"/, ' fullCalcOnLoad="1"'));
    return wb.replace(calc[0], calc[0].replace(/^<calcPr/, '<calcPr fullCalcOnLoad="1"'));
  }
  for (const nume of DUPA_CALC_PR) {
    const i = wb.search(new RegExp(`<${nume}\\b`));
    if (i >= 0) return `${wb.slice(0, i)}<calcPr fullCalcOnLoad="1"/>${wb.slice(i)}`;
  }
  return wb.replace(/<\/workbook>\s*$/, '<calcPr fullCalcOnLoad="1"/></workbook>');
}

const idNou = (rels: string): string => {
  const ids = new Set([...rels.matchAll(/\sId="([^"]*)"/g)].map((m) => m[1]));
  let n = ids.size + 1;
  while (ids.has(`rId${n}`)) n++;
  return `rId${n}`;
};

/** Fără intrări de dosar („xl/”) în arhivă: registrele Excel nu le au, iar JSZip le-ar adăuga singur. */
const FARA_DOSARE = { createFolders: false } as const;

const caleLibera = (zip: JSZip, sablon: (n: number) => string): { cale: string; n: number } => {
  let n = 1;
  const existente = new Set(Object.keys(zip.files).map((k) => k.toLowerCase()));
  while (existente.has(sablon(n).toLowerCase())) n++;
  return { cale: sablon(n), n };
};

/* -------------------------------------------------------- foaia „Calcul” */

type CelCalcul = { text: string; s?: number | undefined } | { num: number; s?: number | undefined };
interface RandCalcul { celule: CelCalcul[]; inaltime?: number }

/** Lățimile coloanelor foii „Calcul”, în caractere. */
const LATIMI_CALCUL = [36, 14, 18, 22, 22, 28];

function foaieCalculXml(randuri: RandCalcul[], cuDesen: boolean): string {
  const coloane = Math.max(1, ...randuri.map((r) => r.celule.length));
  const sd = randuri.map((r, i) => {
    const nr = i + 1;
    const ht = r.inaltime !== undefined ? ` ht="${r.inaltime}" customHeight="1"` : "";
    const cel = r.celule.map((c, j) => {
      const ref = `${literaColoana(j + 1)}${nr}`;
      if ("num" in c) return celulaNumar(ref, c.num, c.s);
      return c.text === "" ? "" : celulaText(ref, c.text, c.s);
    }).join("");
    return cel === "" && ht === "" ? "" : `<row r="${nr}"${ht}>${cel}</row>`;
  }).join("");
  const cols = LATIMI_CALCUL.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<worksheet xmlns="${NS_MAIN}" xmlns:r="${REL}">`
    + `<dimension ref="A1:${literaColoana(Math.max(coloane, 1))}${Math.max(randuri.length, 1)}"/>`
    + `<sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>`
    + `<cols>${cols}</cols><sheetData>${sd}</sheetData>`
    + `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>`
    + (cuDesen ? `<drawing r:id="rId1"/>` : "")
    + `</worksheet>`;
}

/** Logo-ul pe rândurile 1–4, ancorat într-o celulă (se mută cu ea, nu se întinde). 1 px = 9.525 EMU. */
function desenLogo(logo: LogoRegistru): string {
  const cx = Math.round(logo.latime * 9525);
  const cy = Math.round(logo.inaltime * 9525);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`
    + `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`
    + `<xdr:ext cx="${cx}" cy="${cy}"/>`
    + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
    + `<xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
    + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`
    + `<xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
}

const relsXml = (id: string, tip: string, tinta: string): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
  + `<Relationship Id="${id}" Type="${REL}/${tip}" Target="${tinta}"/></Relationships>`;

const procentText = (p: number): string => String(p).replace(".", ",");

/** Înălțimea unui cap de tabel rupt pe rânduri: câte rânduri de 15 pt îi trebuie celei mai lungi celule. */
const inaltimeCap = (capete: string[]): number =>
  15 * Math.max(1, ...capete.map((t, i) => Math.ceil(t.length / ((LATIMI_CALCUL[i] ?? 16) * 1.1))));

/* ------------------------------------------------------------- oferta */

/**
 * Fișierul clientului, cu prețurile noastre în coloanele lui de preț (sau în
 * două coloane noi, pe foile care n-au) și foaia „Calcul” cu totalurile. Rândurile
 * care nu intră în ofertă rămân cum erau, ca în oferta noastră.
 */
export async function ofertaInFisierulClientului(fisier: ArrayBuffer, o: OptiuniOfertaClient): Promise<RezultatOfertaClient> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(fisier);
  } catch {
    throw new FisierNeXlsx();
  }
  let wb = await zip.file("xl/workbook.xml")?.async("string");
  let rels = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  if (!wb || !rels) throw new FisierNeXlsx();
  const cai = caiFoi(wb, rels);

  const stylesXml = await zip.file("xl/styles.xml")?.async("string");
  const st = stylesXml ? adaugaStiluri(stylesXml) : null;
  if (st) zip.file("xl/styles.xml", st.xml, FARA_DOSARE);
  const s: Partial<Stiluri> = st?.s ?? {};
  const moneda = o.antet && inLei(o.antet) ? "lei" : "€";

  // Foile în ordinea registrului, fiecare cu pozițiile ei.
  const peFoaie = new Map<string, LinieProcesata[]>();
  for (const l of o.oferta) {
    if (!cai.has(l.bruta.foaie)) throw new Error(`Foaia „${l.bruta.foaie}” nu mai e în fișier.`);
    peFoaie.set(l.bruta.foaie, [...(peFoaie.get(l.bruta.foaie) ?? []), l]);
  }
  const foi = [...cai.keys()].filter((n) => peFoaie.has(n));
  const total = totalOferta(o.oferta);
  const adaos = adaosFocIndustrial(o.oferta, o.destinatie, (o.adaosFoc ?? o.antet?.adaosFoc) !== false);
  const brut = bani(total + adaos);
  const procent = o.discountProcent ?? o.antet?.discountProcent ?? 0;
  const discount = procent > 0 ? bani(brut * procent / 100) : 0;
  const totalGeneral = bani(brut - discount);

  const scrise: RezultatOfertaClient["foi"] = [];
  for (const nume of foi) {
    const cale = cai.get(nume)!;
    let xml = (await zip.file(cale)?.async("string")) ?? "";
    if (!xml) throw new Error(`Foaia „${nume}” lipsește din arhivă.`);
    const linii = peFoaie.get(nume)!.slice().sort((a, b) => a.bruta.rand - b.bruta.rand);
    const cp = o.coloane?.get(nume) ?? null;
    const urmatoarea = ultimaColoana(xml) + 1;
    const cPret = cp ? cp.unitar : urmatoarea;
    const cVal = cp ? (cp.valoare ?? urmatoarea) : urmatoarea + 1;
    const noiCol = [...(cp ? [] : [cPret]), ...(cp?.valoare != null ? [] : [cVal])];

    // Întâi grupurile partajate pe care le atingem: după, fiecare celulă are formula ei.
    const atinse = new Set(linii.flatMap((l) => [`${cPret}:${l.bruta.rand}`, `${cVal}:${l.bruta.rand}`]));
    xml = desfaGrupuri(xml, atinse);

    const pe = new Map<number, Map<number, Scriere>>();
    const pune = (r: number, col: number, f: Scriere): void => {
      if (!pe.has(r)) pe.set(r, new Map());
      pe.get(r)!.set(col, f);
    };
    const stilVechi = (vechi: string | undefined): string | undefined => (vechi ? atribut(/<c\b[^>]*>/.exec(vechi)![0], "s") : undefined);
    const nou = (col: number): boolean => noiCol.includes(col);
    for (const l of linii) {
      const r = l.bruta.rand;
      const pret = l.pret!.pret_unitar;
      const valoare = valoareLinie(l);
      const cantitate = l.pret!.cantitate;
      pune(r, cPret, (vechi, ref) => {
        if (nou(cPret) && vechi && areContinut(vechi)) throw new Error(`Rândul ${r} are deja ceva în coloanele noi.`);
        return celulaNumar(ref, pret, stilVechi(vechi) ?? s.numar);
      });
      pune(r, cVal, (vechi, ref, rand) => {
        if (nou(cVal) && vechi && areContinut(vechi)) throw new Error(`Rândul ${r} are deja ceva în coloanele noi.`);
        const stil = stilVechi(vechi) ?? s.numar;
        const f = vechi ? /<f>([\s\S]*?)<\/f>/.exec(vechi)?.[1] : undefined;
        if (f !== undefined) {
          const formula = unescXml(f);
          const alta = produsCuPretul(formula, r, cPret);
          const celula = alta === null ? undefined : rand.get(alta);
          const q = celula ? numarCelula(celula) : Number.NaN;
          const potrivita = Math.abs(q - cantitate) < 1e-9
            && (l.bruta.cantitate === undefined || l.bruta.cantitate === null || Math.abs(q - l.bruta.cantitate) < 1e-9);
          if (potrivita) return `<c r="${ref}"${stilAttr(stil)}><f>${f}</f><v>${valoare}</v></c>`;
        }
        return celulaNumar(ref, valoare, stil);
      });
    }

    // Etichetele, doar pe coloanele noi: pe rândul de antet, altfel sub ultima poziție.
    let ultimRand = linii.at(-1)!.bruta.rand;
    if (noiCol.length > 0) {
      const prima = linii[0]!.bruta.rand;
      const antet = o.randAntet?.get(nume);
      // Fără antet deasupra pozițiilor (TRANSAVIA începe pe rândul 1): sub ultima poziție a foii.
      const randEtichete = antet !== undefined && antet < prima
        ? antet
        : Math.max(ultimRand, o.ultimulRand?.get(nume) ?? 0) + 1;
      const eticheta = (col: number, text: string): void => {
        if (nou(col)) pune(randEtichete, col, (vechi, ref) => {
          if (vechi && areContinut(vechi)) throw new Error(`Rândul ${randEtichete} are deja ceva în coloanele noi.`);
          return celulaText(ref, text, s.textBold);
        });
      };
      eticheta(cPret, `Preț unitar (${moneda})`);
      eticheta(cVal, `Valoare (${moneda})`);
      ultimRand = Math.max(ultimRand, randEtichete);
    }
    xml = scrieCelule(xml, pe);
    if (noiCol.length > 0) {
      xml = dimensiune(xml, Math.max(...noiCol), ultimRand);
      xml = latimiColoane(xml, Math.min(...noiCol), Math.max(...noiCol));
    }
    zip.file(cale, xml, FARA_DOSARE);
    scrise.push({ nume, coloane: [literaColoana(cPret), literaColoana(cVal)], pozitii: linii.length, noi: noiCol.length > 0 });
  }

  // Ordinea de calcul veche pleacă, iar Excel socotește totul la deschidere: subtotalurile lor iau prețurile noi.
  let ct = (await zip.file("[Content_Types].xml")?.async("string")) ?? "";
  if (zip.file("xl/calcChain.xml")) zip.remove("xl/calcChain.xml");
  rels = rels.replace(/<Relationship\b[^>]*Target="[^"]*calcChain\.xml"[^>]*\/>/g, "");
  ct = ct.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, "");
  wb = cuRecalculare(wb);

  /* Foaia „Calcul”. */
  const existente = new Set([...cai.keys()].map((n) => n.toLowerCase()));
  let foaieCalcul = "Calcul";
  for (let i = 2; existente.has(foaieCalcul.toLowerCase()); i++) foaieCalcul = `Calcul ${i}`;
  const randuri: RandCalcul[] = [];
  const rand = (...celule: CelCalcul[]): void => { randuri.push({ celule }); };
  const text = (t: string, st2?: number): CelCalcul => ({ text: t, s: st2 });
  const num = (n: number, st2?: number): CelCalcul => ({ num: n, s: st2 });
  if (o.logo) {
    const peRand = Math.max(15, Math.ceil((o.logo.inaltime * 0.75) / 4) + 1);
    for (let i = 0; i < 4; i++) randuri.push({ celule: [], inaltime: peRand });
  }
  const a = o.antet;
  if (a) {
    rand(text(a.firma, s.titlu));
    rand(text(`Oferta nr. ${a.serie}${a.numar} din ${a.data}`.replace(/\s+/g, " ").trim()));
    if (a.client) rand(text(`Beneficiar : ${a.client}`));
    if (a.obiectiv) rand(text(`Obiectiv : ${a.obiectiv}`));
    if (a.persoana) rand(text(`În atenția ${a.persoana}`));
  } else {
    rand(text("Calculul ofertei", s.titlu));
  }
  rand();
  rand(text("Foaia", s.antetTabel), text("Poziții", s.antetTabel), text("Coloanele", s.antetTabel), text(`Valoare (${moneda})`, s.antetTabel));
  for (const f of scrise) rand(text(f.nume), num(f.pozitii), text(f.coloane.join(", ")), num(totalOferta(peFoaie.get(f.nume)!), s.numar));
  rand(text("Total", s.textBold), text(""), text(""), num(total, s.numarBold));
  if (adaos) rand(text(`Adaos închideri la foc ${procentText(ADAOS_FOC_INDUSTRIAL * 100)} %`), text(""), text(""), num(adaos, s.numar));
  if (discount) {
    const conditie = a?.discountConditie?.trim();
    rand(text(`Discount ${procentText(procent)} %${conditie ? ` (${conditie})` : ""}`), text(""), text(""), num(-discount, s.numar));
  }
  rand(text("TOTAL GENERAL", s.textBold), text(""), text(""), num(totalGeneral, s.numarBold));
  rand();
  const notaMoneda = a && inLei(a) ? notaLei(a.curs!, a.dataCurs) : NOTA[0]!;
  rand(text(notaMoneda));
  if (o.lasateAfara && o.lasateAfara > 0) {
    rand(text(o.lasateAfara === 1
      ? "O poziție din fișier nu e în ofertă (fără preț sau încă de verificat)."
      : `${o.lasateAfara} poziții din fișier nu sunt în ofertă (fără preț sau încă de verificat).`));
  }
  // Notele ofertei încep cu aceeași notă de monedă: scrisă deja mai sus, nu de două ori.
  for (const n of o.note ?? []) if (n.trim() && n !== notaMoneda) rand(text(n));
  for (const t of elementeSpeciale(o.oferta, o.destinatie as Destinatie)) {
    rand();
    rand(text(t.titlu, s.textBold));
    randuri.push({ celule: t.capete.map((c) => text(c, s.antetTabel)), inaltime: inaltimeCap(t.capete) });
    for (const r of t.randuri) rand(...r.map((c) => text(c)));
  }

  const { cale: caleFoaie, n: nrFoaie } = caleLibera(zip, (n) => `xl/worksheets/sheet${n}.xml`);
  zip.file(caleFoaie, foaieCalculXml(randuri, !!o.logo), FARA_DOSARE);
  ct = ct.replace(/<\/Types>\s*$/, `<Override PartName="/${caleFoaie}" ContentType="${CT_FOAIE}"/></Types>`);
  if (o.logo) {
    const { cale: caleDesen, n: nrDesen } = caleLibera(zip, (n) => `xl/drawings/drawing${n}.xml`);
    const { cale: caleImg, n: nrImg } = caleLibera(zip, (n) => `xl/media/image${n}.jpeg`);
    zip.file(caleImg, o.logo.base64, { base64: true, createFolders: false });
    zip.file(caleDesen, desenLogo(o.logo), FARA_DOSARE);
    zip.file(`xl/drawings/_rels/drawing${nrDesen}.xml.rels`, relsXml("rId1", "image", `../media/image${nrImg}.jpeg`), FARA_DOSARE);
    zip.file(`xl/worksheets/_rels/sheet${nrFoaie}.xml.rels`, relsXml("rId1", "drawing", `../drawings/drawing${nrDesen}.xml`), FARA_DOSARE);
    ct = ct.replace(/<\/Types>\s*$/, `<Override PartName="/${caleDesen}" ContentType="${CT_DESEN}"/></Types>`);
    if (!/<Default\b[^>]*Extension="jpeg"/i.test(ct)) ct = ct.replace(/(<Types\b[^>]*>)/, `$1<Default Extension="jpeg" ContentType="image/jpeg"/>`);
  }
  const rId = idNou(rels);
  rels = rels.replace(/<\/Relationships>\s*$/, `<Relationship Id="${rId}" Type="${REL_FOAIE}" Target="${caleFoaie.slice("xl/".length)}"/></Relationships>`);
  // Același prefix ca foile clientului (`r:id` aproape mereu); e deja declarat în `workbook`.
  const prefix = /<sheet\b[^>]*\s(\w+):id="/.exec(wb)?.[1] ?? "r";
  const sheetId = Math.max(0, ...[...wb.matchAll(/<sheet\b[^>]*\ssheetId="(\d+)"/g)].map((m) => Number(m[1]))) + 1;
  wb = wb.replace(/<\/sheets>/, `<sheet name="${escXml(foaieCalcul)}" sheetId="${sheetId}" ${prefix}:id="${rId}"/></sheets>`);

  zip.file("xl/workbook.xml", wb, FARA_DOSARE);
  zip.file("xl/_rels/workbook.xml.rels", rels, FARA_DOSARE);
  zip.file("[Content_Types].xml", ct, FARA_DOSARE);
  const out = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
  return { fisier: out, foi: scrise, total, adaos, discount, totalGeneral, foaieCalcul };
}
