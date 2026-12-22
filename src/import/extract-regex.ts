import { TOLI_DN, esteConversiaDN } from "../pricing/dn-table.js";
import type { LinieExtrasa } from "./schema.js";

/**
 * Stratul determinist de extragere. Prinde ~55% din liniile reale masurate pe
 * cele 7 fisiere de client din attachments/.
 *
 * Nu exista din motive de cost — la ~350 de linii pe proiect si 20 de proiecte
 * pe luna, trecerea tuturor liniilor prin model ar costa cativa euro. Exista
 * pentru ca ce se poate rezolva determinist trebuie sa aiba teste care pica
 * atunci cand cineva strica regula.
 */
/** Tabla cu materialul ei numit (aluminiu, zincata) sau jacheta numita ca atare. */
// „alumniu”, „aluminu”: o literă lipsă din cererile scrise de mână (auditul din 15
// noiembrie, exemplul 1) lăsa rândul fără tablă. „tb. Al”, „tablă Al”: prescurtările
// confirmate de firmă (23 noiembrie 2026).
const TABLA_CU_MATERIAL =
  /tabl[aă]\s+(?:de\s*)?(?:al(?:u|o)?m\w*|zincat)|tabl[aă]\s+al\b|\btb\.?\s*al\b|jachet|jacket|\bblech\b/i;
/**
 * „protectie cu tabla", „protejata cu tabla", fara material dupa ea. Nu „tabla
 * de inox" (alt sistem) si nu „protectie la foc ... din tabla" (tubulatura):
 * cere tabla imediat dupa protectie.
 */
const TABLA_FARA_MATERIAL =
  // „Caseta ... din tabla si vata” (exemplul 1, r20): caseta e din tabla, dar nu scrie care.
  /(?:protec[țt]i\w*\s+(?:cu\s+)?|protejat\w*\s+(?:la\s+exterior\s+)?cu\s+|caset\w*[^|]{0,60}?\bdin\s+)tabl[aă]?(?![a-zăâîșț])(?!\s*(?:de\s*)?inox)/i;

/**
 * Randul cere tabla, dar nu spune ce tabla: aluminiu presupus, de verificat.
 */
export function tablaFaraMaterial(text: string): boolean {
  return TABLA_FARA_MATERIAL.test(text) && !TABLA_CU_MATERIAL.test(text);
}

const SISTEM: [LinieExtrasa["sistem"], RegExp][] = [
  // „cauciuc” e elastomer când e izolația (confirmat de firmă, 23 noiembrie 2026):
  // „izolații cu cauciuc”, „cauciuc sintetic”. Nu „garnitură / tamburi de cauciuc”
  // (spitalul, SRU, Book15: suporții tubulaturii) și nici „izolatoare antivibrații din cauciuc”. „elastmer”, „elastomr”: o literă lipsă.
  // Mărcile cu spațiu sau cratimă („K flex”, „Kai-flex”, „Arma flex”) ca scrise lipit (D9, 21 decembrie 2026).
  ["elastomer", /elastomer|elast(?:mer|omr)|arma[\s-]?flex|c?auciuc\s+sinte|(?:izola[țt]i[ie]?|izolare)\s+(?:[a-zăâîșț]+\s+){0,2}c?auciuc|k[aä]lteiso|k-?flex|\bk\s+flex|kai[\s-]?flex|kautschuk/i],
  // "mineral wool" lipsea, desi `cerere-de-oferta-book15.xlsx` e integral in engleza: acolo
  // pozitiile se recunosteau doar din coloana romana de descriere.
  // „vată min.”, „vată minrală”: prescurtarea și litera lipsă (auditul din 15 noiembrie).
  ["vata_minerala", /vat[aă]\s+min\w*|mineral\s+wool|rock\s?wool|mineralwolle|rockwool|isolshell|fiberglass|saltele\s+de\s+vat/i],
  // Tabla de INOX, alta lista de preturi decat tabla de aluminiu/zincata.
  // Verificata DUPA elastomer/vata: in cerere-de-oferta-transavia-inox.xlsx textul e mereu
  // "Izolatii cu vata minerala si protectie cu tabla de inox 304 ...", iar
  // sistemul PRINCIPAL trebuie sa ramana vata_minerala, nu inoxul din stratul
  // de protectie. Cand linia e DOAR jachetare de inox (fara semnal de
  // izolatie), vata_minerala nu matcheaza si asta ia locul ei.
  ["tabla_inox", /\binox\b|o[țt]el\s+inoxidabil|stainless|edelstahl/i],
  // Tabla de aluminiu/zincata, ca JACHETA. Verificata dupa inox, ca "tabla de
  // inox" sa nu cada aici. A lipsit mult timp dinadins, fiindca pe fisierele
  // reale prinde si randuri in care tabla e materialul TUBULATURII; fara ea
  // insa, o pozitie "vata + jacheta de tabla" iesea tarifata doar cu vata,
  // mai ieftin si tacut. Capcana de material e tratata separat, in
  // `sistemeDinText` — vezi `TABLA_E_TUBULATURA`.
  // „de" poate veni lipit: cererea TRANSAVIA are „tabla dealuminiu" pe un rand
  // (r71), care iesea fara jacheta, deci fara pret.
  // „protectie cu tabla" fara material (exemplul 1, r10: „... vata minerala si
  // protectie cu tabla Di76, g50 - ML") iesea doar cu vata, 16,00 € „Gata" in loc
  // de 38,51. E tabla de aluminiu (singura tabla din liste), dar nedovedit:
  // `tablaFaraMaterial` o marcheaza (`tabla_fara_material`, intrebarea 1).
  ["tabla", new RegExp(`${TABLA_CU_MATERIAL.source}|${TABLA_FARA_MATERIAL.source}`, "i")],
  ["pvc", /\bpvc\b/i],
  // Cere notiunea de GOL, nu doar mentiunea focului. "Protectie la foc EI 60
  // pentru tubulaturile din tabla zincata" din cerere-de-oferta-spital.xlsx e protectia
  // tubulaturii, alta lucrare, si nu are lista de preturi. Cu "rezistent la
  // foc" sau "EI 60" ca semnal, 28 de randuri de acolo intrau ca inchideri de
  // gol, iar dimensiunea tubulaturii rectangulare ("1000/500") era citita
  // drept dimensiune de gol. "Treceri prin pereti" e al doilea semnal, dar
  // numai langa foc — vezi `TRECERI_PRIN_PERETI`.
  ["goluri_foc", /inchideri?\s+goluri|goluri\s+la\s+foc|\bwrap\b|promastop/i],
];

/**
 * "Treceri prin pereti" e inchidere la foc DOAR langa foc.
 *
 * Antetele din oferta 118.1 scriu "Teceri prin pereti rezistenti la foc EI30"
 * ("Teceri" nu e greseala mea: asa scrie acolo). Caietele de instalatii scriu
 * insa aceleasi cuvinte la TEAVA: "Teava din otel zincata ... inclusiv
 * fitinguri, treceri prin pereti si plansee cu teava de protectie". Masurat pe
 * `cerere-de-oferta-spital.xlsx`: 58 de randuri de alta meserie intrau asa ca inchideri de gol
 * fara dimensiuni, deci ca munca de validat pentru omul de la tehnic.
 */
// „Treceri prin planșee rezistente la foc EI120” (exemplul 2 al lui Adrian, D07–D08):
// aceeași lucrare prin placă. Fără „planșee”, cele două rânduri de sub antet cădeau
// la „Lăsate afară”, deși au golul scris.
const TRECERI_PRIN_PERETI = /\b(?:t|tr)eceri\s+prin\s+(?:pere[tț]i|plan[sș]e)/i;
const CONTEXT_FOC = /\bfoc\b|\bEI\s*\d{2,3}\b/i;

/**
 * Tabla care e MATERIALUL tubulaturii, nu jacheta pusa de noi peste izolatie.
 *
 * Masurat pe cele 10 fisiere de client, doua tipare:
 *   - `cerere-de-oferta-book15.xlsx`, 9 randuri: "tubulatura circulara tip SPIRO ... izolat cu
 *     vata minerala de 30 mm ... realizat din tabla zincata la cald". Citit ca
 *     vata + jacheta de aluminiu, pretul urca de la 16,17 la 30,77-56,08 €/ml,
 *     fara nicio marca;
 *   - `cerere-de-oferta-spital.xlsx`, 3 randuri: "Protectie la foc EI 60 pentru tubulaturile din
 *     tabla zincata - torcret" — protectie la foc a tubulaturii, alta lucrare.
 *
 * Singur, "din tabla" nu ajunge ca semnal: "Caseta izolatie armaturi cu flanse
 * DN100 din tabla aluminiu" e chiar jacheta. De-aia cere verbul de fabricatie
 * sau tubulatura ca subiect, iar `TABLA_E_JACHETA` bate oricum.
 */
const TABLA_E_TUBULATURA =
  // „Tubulatura rectangulara din tabla zincata” (SRU Craiova): adjectivul
  // tubulaturii sta intre ea si material. Fara el, elastomerul de 13 mm al
  // tubulaturii primea si jacheta: 80,06 €/m² in loc de pretul elastomerului.
  // „Tubulatura rectangulara pentru ventilatie, din tabla zincata, - VATA MINERALA
  // 30 mm” (cererea arătată la demo, 16 noiembrie): trei cuvinte și o virgulă până
  // la „din tablă”. Firma: tabla e a tubulaturii, noi facem doar ce e după virgulă.
  // Un cuvânt de izolație sau de protecție între ele ține tabla jachetă.
  /(?:realizat|executat|confec[țt]ionat)\w*\s+din\s+tabl|made\s+of\s+(?:[\w-]+\s+){0,3}sheet|tubulatur\w*(?:[\s,]+(?!protec|protej|izol|manta|jachet|imbrac|îmbrac)[a-zăâîșț]+){0,4}[\s,]+din\s+tabl/i;
/**
 * Semnalele de jacheta care raman jacheta chiar langa tabla tubulaturii:
 * "protectie mecanica a izolatiilor ... din tabla zincata", "protejata la
 * exterior cu tabla zincata", "caseta ... din tabla aluminiu", "jacketing".
 */
const TABLA_E_JACHETA =
  /jachet|jacket|cladding|caset[aăe]|protec[țt]i\w*\s+(?:cu\s+tabl|mecanic)|protejat\w*\s+(?:la\s+exterior\s+)?cu\s+tabl/i;

/**
 * Inoxul e TEAVA, nu jacheta: „izolatie ... pe teava din inox DN15". Fara
 * regula asta, `tabla_inox` intra ca strat peste izolatie si pozitia ramanea
 * fara pret (grosimea jachetei de inox e intrebarea 15) — pentru o jacheta pe
 * care clientul n-a cerut-o. Ramane jacheta cand randul o spune si pe ea.
 */
const INOX_E_TEAVA =
  /\b(?:teav[aă]|țeav[aă]|tevi|țevi|conduct\w*)\s+(?:din\s+|de\s+)?inox|stainless\s+steel\s+(?:pipe|tube)|edelstahlrohr/i;
const INOX_E_JACHETA =
  /tabl[aă]\s+(?:de\s*)?inox|inox\s+sheet|stainless\s+steel\s+(?:sheet|cladding|jacket)|edelstahl(?:blech|mantel)|jachet|jacket|cladding|caset[aăe]/i;

/** True daca randul vorbeste de teava de inox (materialul tevii, nu jacheta). */
export function esteTeavaDeInox(text: string): boolean {
  return INOX_E_TEAVA.test(text);
}

/**
 * Randul spune ca e izolatie (sau caseta de armaturi), dar nu numeste
 * materialul. Doar cuvantul romanesc al lucrarii, la inceputul descrierii
 * (sau al unei celule): „Izolare conducta DN65", „Caseta armaturi DN80". Codul
 * de rand singur („IZOLATII | Robinet cu sertar DN50") nu ajunge: cere text
 * dupa cuvant, in aceeasi celula. „insulated" din caietele in engleza
 * (Book15) e de obicei despre tubulatura livrata izolata, deci nu intra.
 */
const IZOLATIE_FARA_MATERIAL = /(?:^|\|)\s*(?:izola[țt]i[ae]?|izola[țt]ii|izolare|caset[aăe])\s+[a-zăâîșț]/i;
/** „vine izolat", „preizolat": de la producator, nu lucrarea noastra. */
const estePreizolatText = (text: string): boolean => /preizolat|pre-?insulated|vine\s+izolat/i.test(text);
/** Motivul liniei citite fara material: `nucleu.ts` o lasa fara pret. */
export const LIPSESTE_MATERIALUL = "izolatie fara material numit: lipseste materialul";
/**
 * „protectie cu tabla”, fara material: de intrebat clientul (firma, 23 noiembrie
 * 2026: „depinde de lucrare”). `nucleu.ts` scoate tabla presupusa si lasa
 * pozitia „Fara pret” pana alege omul protectia.
 */
export const TABLA_DE_ALES = "protectie cu tabla fara material: de intrebat clientul";
/** Demontarea izolatiei vechi: fara pret standard, „dupa beneficiar” (firma, 23 noiembrie 2026). */
export const DEMONTARE = "demontarea izolatiei: pret dupa beneficiar, pus de mana";

/**
 * `motiv` poate purta mai multe marcaje, despartite de „ | ”: asa trec si prin
 * schema extragerii (Zod) si prin importul salvat, fara un camp nou.
 */
const SEP_MOTIV = " | ";
export const areMotiv = (motiv: string, marcaj: string): boolean => motiv.split(SEP_MOTIV).includes(marcaj);
export const cuMotiv = (motiv: string, marcaj: string): string =>
  areMotiv(motiv, marcaj) ? motiv : motiv ? `${motiv}${SEP_MOTIV}${marcaj}` : marcaj;
export const faraMotiv = (motiv: string, marcaj: string): string =>
  motiv.split(SEP_MOTIV).filter((m) => m !== marcaj).join(SEP_MOTIV);

/** „Demontare izolatie existenta”, „dismantling of existing insulation”: lucrarea noastra, fara pret standard. */
const DEMONTARE_IZOLATIE = /(?:demont|dismant|desfacere)\w*(?:\s+\S+){0,4}?\s+(?:a\s+)?(?:izola|insulat)/i;

/** Alte meserii din caietul de sarcini: se resping explicit, nu se ghicesc. */
const ALTE_MESERII =
  /gril[aă]|difuzor|clapet[aă]|demont|dismant|relocare|relocation|ventilator|cazan|boiler|chiller|\bAHU\b|centrala de tratare|vas de expansiune|swirl|anemostat|plenum|recuperator|air\s+conditioning\s+unit/i;

/**
 * Grunduirea e alta meserie doar cand randul nu numeste izolatia. SRU Craiova:
 * „Teava din otel neagra ... prevazuta cu izolatie elastomerica cu grosimea de
 * 19mm ... (material marunt, ... vopsire, grunduire etc)” — „grunduire” e in
 * lista costurilor incluse, nu lucrarea randului; respinse, ieseau 0 din 45 de
 * randuri de teava izolata. Doar grunduirea: o lista mai larga lasa sa treaca
 * aparatele de aer conditionat din Book15 (r274–275, „insulated with
 * elastomeric tube”), „Gata” la pretul tubului pe bucata de aparat.
 */
const GRUNDUIRE = /grundu|priming/i;
const MATERIAL_IZOLATIE = /elastomer|arma[\s-]?flex|k-?flex|\bk\s+flex|kai[\s-]?flex|c?auciuc\s+sinte|vat[aă]\s+min|mineral\s+wool|cochil/i;

/**
 * Randul spune ca NU se izoleaza: SRU Craiova, „Tubulatura rectangulara din
 * tabla zincata ... fara izolatie”, „... neizolata”, „piese speciale ...
 * neizolate”. Erau 4 pozitii de tabla la 59,51 €/m² pe 45.643 m², adica
 * 2,7 milioane € pentru o lucrare pe care n-o facem.
 */
const FARA_IZOLATIE = /f[aă]r[aă]\s+izola|neizolat|uninsulated|without\s+insulation|ohne\s+d[aä]mmung/i;

/** Cuvintele unei jachete, cand materialul ei e numit fara izolatie (inox, PVC). */
const SEMN_JACHETA = /tabl|jachet|jacket|cladding|mantel|blech|caset|protec[țt]i|protejat|manta|sheet|folie/i;

/**
 * Livrarea tubulaturii in sine, nu izolarea ei.
 *
 * Caietele de sarcini descriu tubulatura prin MATERIALUL din care e facuta —
 * "Made of hot-dip galvanized sheet", "tabla zincata la cald" — iar asta
 * prinde regula de `tabla`, desi rândul e o pozitie de alta meserie: clientul
 * cumpara tubulatura, nu jachetarea ei. Masurat pe `cerere-de-oferta-book15.xlsx`: 21 de
 * randuri intrau asa, cu grosimea citita din "Ø100 mm" si forma din "275 g/m2".
 *
 * Semnalele sunt de LIVRARE (sistem de tubulatura, piese speciale, standarde
 * si certificari de tubulatura), nu de material — tabla apare si intr-o
 * jachetare adevarata, deci ea singura n-ar putea decide.
 */
const LIVRARE_TUBULATURA =
  /duct\s+system|sistem\s+de\s+tubulatur|piese\s+speciale|special\s+parts|\bEUROVENT\b|\bEPDM\b|SR-?EN\s*1506/i;

/**
 * Ce face dintr-un rand o pozitie de IZOLATIE, nu o livrare.
 *
 * Pazeste regula de mai sus sa nu taie pozitii reale: "Sistem complet de
 * protectie mecanica a izolatiilor ... din tabla zincata" e jachetare, chiar
 * daca spune "sistem", iar "Supply and installation of aluminum sheet
 * jacketing" e tot a noastra.
 */
const SEMN_IZOLATIE = /izola[țt]|izolatii|insulat|d[aä]mmung|jachet|jacket|arma[\s-]?flex|k-?flex|\bk\s+flex|kai[\s-]?flex|elastomer|vat[aă]\s+mineral|mineral\s+wool|protec[țt]i\w*\s+mecanic/i;

/**
 * Numarul se termina la prima non-cifra, nu la granita de cuvant: "flanse
 * DN150din tabla inox 304" (`cerere-de-oferta-transavia-inox.xlsx`, randul 70)
 * n-are granita intre 150 si "din", deci pozitia iesea fara diametru. La fel
 * `RE_OD` pe "Dimensiuni: Ø20mm" (`oferta-118-nisal.xlsx`, randurile 44–47).
 */
const RE_DN = /\b(?:DN|Dn|dn)\s*\.?\s*(\d{1,3})(?!\d)/;
/** Tubulatura spiro: acolo "DN" inseamna diametru exterior. */
const RE_SPIRO = /\bspiro\b|wickelfalzrohr/i;
const RE_DI = /\bDi\s*(\d{1,3})\b/;
const RE_OD = /[øØ]\s*(\d{1,3})(?!\d)/;

/**
 * Toate diametrele scrise cu Ø pe rand, in mm. Fara toli (`Ø1/2"`, `Ø1 1/4"`)
 * si fara fractii (`Ø 130/130` e dimensiunea golului, nu un diametru).
 */
export function diametreScrise(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/[øØΦФ]\s*(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)/g)) {
    const dupa = text.slice(m.index! + m[0].length).trimStart();
    if (/^(?:\/|\d\s*\/\s*\d|"|”|“|''|′|″)/.test(dupa)) continue;
    out.push(Number(m[1]!.replace(",", ".")));
  }
  return out;
}
/**
 * True daca materialul `sistem` e NUMIT pe rand, dupa aceleasi reguli ca
 * extragerea (fara excluderile de tubulatura). Validatorul o foloseste ca sa
 * prinda un strat pe care modelul l-a adaugat fara sa fie scris.
 */
/**
 * Materialul e scris pe rând (sau în antetul secțiunii)? Pentru citirea modelului:
 * firma (16 noiembrie 2026) vrea ca lipsa materialului să fie întrebare pentru client
 * de fiecare dată, iar modelul presupunea („apă răcită” → elastomer, exemplul 1, r29).
 */
export function materialNumit(text: string, sistem: Exclude<LinieExtrasa["sistem"], null>, sectiune = ""): boolean {
  if (sistem === "goluri_foc" || esteProtectieLaFocTubulatura(text)) return true;
  if (sistemeDinText(text).includes(sistem) || (sectiune !== "" && sistemeDinText(sectiune).includes(sistem))) return true;
  // Mărcile pe care regulile nu le citesc singure, dar care spun materialul.
  return sistem === "elastomer" && /armacell|tubolit|aeroflex|insul-?tube|nmc/i.test(text);
}

export function sistemScris(text: string, sistem: Exclude<LinieExtrasa["sistem"], null>): boolean {
  return SISTEM.some(([s, re]) => s === sistem && re.test(text));
}

/** Diametrele scrise pe rand CU notatia lor, separat pe DN si pe diametru. */
export interface DiametreNotate { dn: number[]; exterior: number[] }

/**
 * Toate numerele de pe rand care sunt scrise CA DIAMETRU: dupa DN, Di, Ø,
 * dupa tipul tevii de plastic, in toli, sau ca „114,3 x 4,5" (exterior ×
 * perete). Validatorul le foloseste ca sa deosebeasca diametrul de un alt
 * numar de pe acelasi rand — „inox 304 Di89", „EN 14304 ... Dn 100".
 */
export function diametreNotate(text: string): DiametreNotate {
  const dn: number[] = [];
  const exterior: number[] = [...diametreScrise(text)];
  for (const m of text.matchAll(new RegExp(RE_DN.source, "g"))) dn.push(Number(m[1]));
  for (const m of text.matchAll(new RegExp(RE_TOLI.source, "g"))) {
    const v = TOLI_DN[m[1]!.replace(/\s+/g, " ")];
    if (v !== undefined) dn.push(v);
  }
  for (const m of text.matchAll(/\bDi\s*(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)/g)) exterior.push(Number(m[1]!.replace(",", ".")));
  for (const m of text.matchAll(new RegExp(RE_PLASTIC.source, "g"))) exterior.push(Number(m[1]));
  for (const m of text.matchAll(/(?<![\d.,])(\d{2,3}[.,]\d)\s*x\s*\d/g)) exterior.push(Number(m[1]!.replace(",", ".")));
  return { dn, exterior };
}

/**
 * Teava de plastic: `PPR 20`, `PEHD 110`, `PEHD D40x3.0`.
 *
 * Forma cu grosimea peretelui lipita (`D40x3.0`) nu se citea: dupa `40` vine
 * `x`, deci nu e granita de cuvant. Masurat pe `oferta-118-nisal.xlsx`: 11
 * pozitii de elastomer pe PEHD ieseau "fara diametru", desi sunt exact
 * cazurile de plastic din `tests/pricing.test.ts`.
 */
const RE_PLASTIC = /\b(?:PPR|PP|PEHD|PEX)\s*[D]?\s*(\d{1,3})(?:\b|(?=x\d))/;
/**
 * Diametru in toli, legat de notatia lui: `Ø1/2"`, `Ø1 1/4"`, `Dn 2 1/2"`.
 *
 * Fara el, `RE_OD` citea `Ø1/2"` ca diametru exterior 1 si `RE_DN` citea
 * `Dn 1 1/4"` ca DN1. Masurat pe `oferta-118-nisal.xlsx`: sase pozitii de
 * elastomer, de la 1/2" la 2", ieseau toate pe primul rand al listei
 * (5,70 €/ml), fata de 5,79 ... 8,88 in oferta semnata.
 *
 * Ghilimeaua si prefixul (ø sau DN) sunt obligatorii: fara ghilimea, "1/2"
 * dintr-un "130/130" ar deveni DN15; fara prefix, un `2"` oarecare dintr-o
 * descriere de robinet ar deveni DN50. `Dn 25 (1'')` ramane DN25 — tolii din
 * paranteza sunt notatie secundara.
 */
const RE_TOLI = /(?:\b(?:DN|Dn|dn)\s*\.?\s*|[øØФ]\s*)(\d{1,2}\s+\d\/\d|\d\/\d|\d{1,2})\s*(?:"|”|“|''|′′|″)/;
const RE_GROSIME = /(?:g\s*[=.]?\s*|gr\.?\s*|S\s*=\s*|grosime[a]?\s+de\s+|[-–]\s*)(\d{1,3})\s*mm/i;
const RE_GROSIME_COMPACT = /\bg\s?(\d{2,3})\b/;
/**
 * „gr 19", „gr. 19", „gr19", fara „mm" (exemplul 2, r27: „... DN80 cu
 * elastomer gr 19"). Necitit, randul lua 9 mm de la teava PEHD ø110 din
 * aceeasi lista: 10,57 € „Gata" in loc de 14,82. Numarul nu are voie sa fie
 * urmat de alta unitate („gr 2 kg") sau de zecimale; la extragere se ia doar
 * daca e o grosime a sistemului randului (`GROSIMI_SISTEM`).
 */
const RE_GROSIME_GR = /\bgr\.?\s?(\d{1,3})(?![\d.,])(?!\s*(?:kg|g\b|\/|x\s*\d|%))/i;
const grosimeGr = (text: string): number | null => {
  const m = text.match(RE_GROSIME_GR);
  return m && GROSIMI_PLAUZIBILE.has(Number(m[1])) ? Number(m[1]) : null;
};

/**
 * True daca randul scrie o grosime de izolatie („g48", „gr. 50 mm",
 * „grosimea de 30 mm"), chiar una pe care extragerea a respins-o fiindcă nu
 * e in lista. Deosebeste „n-a scris grosimea" de „a scris una pe care n-o
 * avem" — la a doua, nimic nu are voie sa completeze in locul clientului.
 */
export function scrieGrosime(text: string): boolean {
  return RE_GROSIME.test(text) || RE_GROSIME_COMPACT.test(text) || RE_GROSIME_DUPA_MATERIAL.test(text)
    || grosimeGr(text) !== null;
}

/**
 * „vata minerala 110 mm”: grosimea lipita de material, chiar peste lista.
 * Fara ea, CET Constanta (specificatia cere 110 mm la ø168) ieșea „Gata” la
 * 100 mm, cu grosimea luata de la conducta (11 octombrie 2026).
 */
const RE_GROSIME_DUPA_MATERIAL = /(?:vat[aă]\s+mineral[aă]|elastomer\w*|mineral\s+wool)\s+(?:de\s+)?(\d{2,3})\s*mm/i;

/** Grosimea de izolatie scrisa pe rand, chiar una care nu e in lista („g48"). */
export function grosimeScrisa(text: string): number | null {
  const m = text.match(RE_GROSIME) ?? text.match(RE_GROSIME_COMPACT) ?? text.match(RE_GROSIME_DUPA_MATERIAL);
  return m ? Number(m[1]) : grosimeGr(text);
}
const RE_MM = /(\d{1,3})\s*mm\b/g;
/**
 * Dimensiunea golului la inchiderile goluri la foc: "130/130", "1400/600".
 * Cere minimum doua cifre de fiecare parte, ca sa nu inghita tolii ("1/2").
 */
const RE_GOL = /\b(\d{2,4})\s*\/\s*(\d{2,4})\b/;
/** Ce sta inaintea unui numar si il face diametru, nu grosime. */
const ESTE_DIAMETRU = /[øØ]\s*$|diametr\w*\s*:?\s*$|diameter\s*:?\s*$/i;

const GROSIMI_PLAUZIBILE = new Set([9, 13, 19, 25, 32, 20, 30, 40, 50, 60, 80, 100]);

/** Caseta de armaturi fara piesa numita: „Casetă armături DN80”, „caseta izolatie armaturi”. */
export const RE_CASETA_ARMATURI = /caset[\wă]*[^|]{0,40}?\barm[aă]tur/i;

const FORMA: [LinieExtrasa["forma"], RegExp][] = [
  ["cot", /\bCOT\b|\bcot\b|coturi/], ["teu", /\bTEU\b|\bteu\b/],
  ["manseta", /manset/i], ["reductie", /reductie/i], ["flansa", /flans/i],
  // „Casetă armături DN80”, fără „cu flanșe” (exemplul 1, r21; C-24): aceeași
  // piesă ca „Caseta izolatie armaturi cu flanse” din Oferta 284, tarifată ca
  // flanșă. Fără regula asta forma cădea pe metru (39,26 în loc de 78,52 €).
  // Nedovedit pe o ofertă semnată: `nucleu.ts` o trimite la om (`caseta_armaturi`).
  ["flansa", RE_CASETA_ARMATURI],
  ["contor", /contor/i], ["filtru", /filtru\s*Y|filtru/i], ["pompa", /pomp[aă]/i],
  ["robinet", /robinet|van[aă]/i],
  // `mp` NU se citeste dupa un slash: "275 g/m2" e densitatea zincului din
  // caietul de sarcini, nu unitatea pozitiei. Masurat pe `cerere-de-oferta-book15.xlsx`, de
  // acolo veneau forme `mp` pe randuri cu UM `lm`.
  // „m²" nu are granita de cuvant dupa „²" (nu e litera), deci `\bm²\b` nu
  // prindea niciodata, iar UM-ul „m²" cadea pe `\bm\b` de mai jos: tubulatura
  // de pe Oferta 27.04.2026 (460 m²) iesea „ml".
  ["mp", /(?<!\/)\bmp\b|(?<!\/)\bm²|(?<!\/)\bm2\b/i],
  // `lm` = metru liniar, scris asa in `cerere-de-oferta-book15.xlsx`. Lipsea, desi parserul il
  // accepta deja ca unitate de masura, deci randul cadea pe textul liniei.
  ["ml", /\bML\b|\bml\b|\blm\b|\bm\b/i],
];

/** „20 to 50mm", „20-50 mm", „20 – 50 mm", „20 pana la 50 mm", „20/50mm" nu. */
const RE_INTERVAL_MM = /\b(\d{1,3})\s*(?:mm\s*)?(?:to|-|–|—|pana\s+la|până\s+la)\s*(\d{1,3})\s*mm/gi;

/** „0.6 – 0.8 mm", „0,6-0,8 mm": interval de grosime a tablei. */
const RE_INTERVAL_ZECIMAL = /\d[.,]\d\s*(?:mm\s*)?(?:to|-|–|—|pana\s+la|până\s+la)\s*\d[.,]\d\s*mm/i;

/** True daca randul da grosimea ca INTERVAL („20 to 50mm", „0.6 – 0.8 mm"). */
export function areIntervalDeGrosime(text: string): boolean {
  RE_INTERVAL_MM.lastIndex = 0;
  const intreg = [...text.matchAll(RE_INTERVAL_MM)].some((m) => Number(m[1]) < Number(m[2]));
  return intreg || RE_INTERVAL_ZECIMAL.test(text);
}

/** Capatul de sus al intervalului din care face parte `g`, sau `null`. */
function capatulDeSus(text: string, g: number): number | null {
  for (const m of text.matchAll(RE_INTERVAL_MM)) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a < b && (g === a || g === b)) return b;
  }
  return null;
}

/**
 * Protectia la foc a TUBULATURII: o tubulatura plus un semnal de clasa la foc.
 * Alta lucrare decat izolatia termica din liste; pretul are regula lui
 * (`tarifeazaProtectieFoc` din `nucleu.ts`).
 *
 * Cere AMBELE: o tubulatura (nu o teava) si un semnal de clasa la foc. O teava
 * izolata „rezistenta la temperatura" sau o inchidere de gol nu intra aici.
 */
const RE_TUBULATURA = /tubulatur|\bduct\b|luftleit|kanal\b|entrauchung/i;
// „desfumare”, „Conlit”, „Techrock”: Sun Plaza (demo-ul din 16 noiembrie 2026), „Tubulatura
// rectangulara desfumare, - Conlit 60 min”: tubulatura de desfumare protejată cu Conlit.
// „Pirorock” / „Pyrorock”: numele comercial al placilor Techrock (Adrian, 22 decembrie 2026).
const RE_CLASA_FOC = /\bEI\s?\d{2,3}\b|\bE\d{3}\b|fire[- ]?resist|rezistent\w*\s+la\s+foc|izolare\s+(?:termica\s+)?la\s+foc|brandschutz|desfum|smoke\s+extract|conlit|techrock|p[iy]rorock/i;

export function esteProtectieLaFocTubulatura(text: string): boolean {
  return RE_TUBULATURA.test(text) && RE_CLASA_FOC.test(text);
}

/**
 * Randul spune cu ce se protejeaza tubulatura la foc. Fara asta, „Tubulatura
 * rectangulara ... EI 60" e livrarea tubulaturii, nu lucrarea firmei.
 *
 * `cerere-de-oferta-spital.xlsx`, foile „izolatie - torcret" si „tublt RF +
 * torcret": „Protectie la foc EI 60 pentru tubulaturile din tabla zincata -
 * torcret Parafoc 20 mm", 1.177 mp. Fara material numit, randul nu avea sistem
 * si disparea din import fara urma; cu model, iesea „inchidere de gol, lipsesc
 * dimensiunile".
 */
const RE_PROTECTIE_FOC = /torcret|parafoc|conlit|techrock|p[iy]rorock|protec[țt]i[ae]\s+la\s+foc|protejat\w*\s+(?:la\s+foc|cu\s+torcret)/i;

/** Grosimea protectiei la foc: „Parafoc 20 mm", „torcret 25 mm". */
const RE_GROSIME_PROTECTIE = /(?:parafoc|torcret)\D{0,12}?(\d{2,3})\s*mm/i;

/** Grosimea protectiei la foc scrisa pe rand, sau `null`. */
export function grosimeProtectieFoc(text: string): number | null {
  const m = text.match(RE_GROSIME_PROTECTIE);
  return m ? Number(m[1]) : null;
}

/**
 * Forma de ELEMENT (cot, teu, flansa...) scrisa in text, ignorand UM-ul.
 *
 * La extragere UM-ul bate textul, si de obicei are dreptate. Dar Oferta 284
 * scrie „Di169, g50 - COT" cu UM `ml`: forma din UM da pretul pe metru
 * (51,44 €), oferta semnata a tarifat cotul (102,88 €). Cand textul numeste un
 * element si UM-ul spune altceva, nu stim care greseste — deci nu se alege
 * tacut. `nucleu.ts` tarifeaza ambele si marcheaza pozitia daca difera.
 */
export function formaElementDinText(text: string): LinieExtrasa["forma"] {
  const f = FORMA.find(([forma, re]) => forma !== "ml" && forma !== "mp" && re.test(text));
  return f?.[0] ?? null;
}

/**
 * Forma scrisa EXPLICIT ca eticheta a pozitiei: „Di169, g50 - COT".
 *
 * Aici textul bate UM-ul. Oferta 284 (TRANSAVIA, semnata) are doua randuri
 * „Di169, g50 - COT" cu UM `ml` si le-a tarifat ca cot, 102,88 €, nu pe metru,
 * 51,44 € — 2 din 2. Forma e ceruta dupa liniuta, ca o mentiune de trecere
 * („inclusiv coturi", „de la pompa diesel") sa nu schimbe forma pozitiei;
 * acolo ramane UM-ul si, daca pretul difera, `forma_contrazisa` din nucleu.
 */
const FORMA_EXPLICITA: [LinieExtrasa["forma"], RegExp][] = [
  ["cot", /\s[-–]\s*cot\b/i], ["teu", /\s[-–]\s*teu\b/i], ["reductie", /\s[-–]\s*reductie\b/i],
  ["manseta", /\s[-–]\s*manseta\b/i], ["flansa", /\s[-–]\s*flansa\b/i],
  // Doar ca eticheta, la capatul randului: asa il scriu masuratorile din carnet
  // (`spre-cerere.ts`). „Distribuitor” in text ramane ca inainte (echipament, camera).
  ["distribuitor", /\s[-–]\s*distribuitor(?:\s*\(pret dublu\))?\s*$/i],
];

export function formaExplicitaDinText(text: string): LinieExtrasa["forma"] {
  return FORMA_EXPLICITA.find(([, re]) => re.test(text))?.[0] ?? null;
}

export interface RezultatRegex {
  linie: LinieExtrasa;
  /** true daca sistem + diametru + grosime au fost toate determinate. */
  complet: boolean;
}

/**
 * Un rand fara unitate de masura SI fara cantitate nu e o pozitie.
 *
 * Ofertele se termina cu note, semnaturi si titluri, iar textul lor contine
 * exact cuvintele dupa care se recunoaste sistemul:
 *
 *   "Preturile se refera la inchideri goluri la foc EI60 si EI90 …"
 *   "In pretul inchiderilor golurilor la foc nu sunt incluse colierele si banda wrap"
 *   "1. Izolatii conducte PPR cu Armaflex gr. 9 mm - manopera :"
 *
 * Toate trei ies `goluri_foc` sau `elastomer` si intra in raport ca pozitii
 * netarifate, pe langa ca pleaca la model degeaba. Masurat pe cele 9 fisiere de
 * client: regula scoate 35 de randuri si NICIUNUL nu era tarifat.
 *
 * Semnalul e fizic, nu semantic — nu se uita la ce scrie in rand, ci la faptul
 * ca o pozitie ofertabila are intotdeauna o cantitate sau o unitate. Cuvintele
 * dintr-o nota sunt aceleasi cu ale unei pozitii; masura nu e.
 *
 * Randurile astea NU dispar din fisier: raman in grila si raman antete de
 * sectiune. Se opresc doar din a fi pozitii — si se numara, `faraMasura` din
 * raport, ca sa se vada daca vreodata cade ceva real in ele.
 */
const faraMasura = (um?: string, cantitate?: number): boolean =>
  um === undefined && cantitate === undefined;

/** Ordinea montarii: izolatia sta pe teava, jacheta peste ea. */
const ORDINE_STRATURI: Exclude<LinieExtrasa["sistem"], null>[] =
  ["elastomer", "vata_minerala", "pvc", "tabla", "tabla_inox"];

/**
 * TOATE sistemele numite intr-un text, in ordinea montarii.
 *
 * Un rand poate cumpara mai multe materiale deodata — "Izolatii cu vata
 * minerala si protectie cu tabla de inox" sunt doua straturi, fiecare cu
 * pretul lui. Pana acum se lua doar primul care se potrivea, deci al doilea
 * material nu se tarifa niciodata.
 *
 * `goluri_foc` e EXCLUSIV: pretul lui e aditiv (gol + banda + colier), nu un
 * strat peste o teava, deci nu se combina cu nimic. Cand apare, e singur.
 */
/**
 * Grosimea scrisa LANGA numele unui material.
 *
 * "Elastomer 13mm + MW 40mm" cumpara doua straturi cu grosimi diferite, dar
 * euristica generala ia ultima masura de pe rand si o da primului sistem —
 * deci elastomerul primea 40 mm, grosime pe care nici nu o ofertam (are
 * 9/13/19/25/32), iar pozitia iesea netarifata. Aici fiecare material isi ia
 * numarul care il urmeaza, in aceeasi propozitie.
 *
 * Fereastra e scurta (40 de caractere) si NUMAI dupa nume: intr-o descriere
 * lunga, orice numar ar putea fi al oricui daca se cauta destul de departe.
 * Cand nu se gaseste nimic aproape, se intoarce `null` si decide euristica
 * generala — regula asta adauga precizie, nu inlocuieste nimic.
 */
const FEREASTRA_GROSIME = 40;

/**
 * Grosimea scrisa imediat INAINTEA numelui: "13mm+40mm vata minerala".
 *
 * Asa scrie randul real din `oferta-118-nisal.xlsx` (DN80 si DN100,
 * elastomer + vata + tabla, 44,35 si 57,82 €/ml semnat): vata n-are niciun
 * numar DUPA nume, deci iesea fara grosime, iar pozitia "grosime ambigua".
 * Fereastra e mica, iar numarul trebuie sa fie o grosime a ACELUI sistem —
 * elastomerul (9/13/19/25/32) si vata (20/30/40/50/60/80/100) nu au nicio
 * grosime comuna, deci "Elastomer 13mm vata minerala" nu da vatei 13.
 */
const FEREASTRA_INAINTE = 12;
const GROSIMI_SISTEM: Partial<Record<Exclude<LinieExtrasa["sistem"], null>, ReadonlySet<number>>> = {
  elastomer: new Set([9, 13, 19, 25, 32]),
  vata_minerala: new Set([20, 30, 40, 50, 60, 80, 100]),
};

/**
 * Grosimea JACHETEI, scrisa langa tabla: "protectie cu tabla de inox 0,5 mm".
 *
 * Zecimala si doar din lista materialului ei (aluminiu 0,6 / 0,8 / 1,0 · inox
 * 0,4 / 0,5 / 0,6). Pana acum nu se citea deloc: inoxul iesea mereu "grosime
 * ambigua" chiar cand clientul o scria, fiindca lista lui are toate trei
 * grosimile la fiecare rand (intrebarea 15). Un intreg de langa tabla
 * ("tabla ... 50 mm") e grosimea izolatiei, nu a jachetei, deci aici nu conteaza.
 */
const GROSIMI_JACHETA: Partial<Record<Exclude<LinieExtrasa["sistem"], null>, ReadonlySet<number>>> = {
  tabla: new Set([0.6, 0.8, 1]),
  tabla_inox: new Set([0.4, 0.5, 0.6]),
};
/**
 * Spatiul dupa virgula e tolerat: „tabla zincata de 0. 6 mm"
 * (`cerere-de-oferta-spital.xlsx`, randul 137) nu se citea, iar pozitia lua
 * singura grosime pe mp a listei (0,8), „Gata" — randul 136, identic dar cu
 * „0.6", era corect refuzat.
 */
const RE_MM_ZECIMAL = /(?<![\d.,])(\d(?:[.,] ?\d{1,2})?)\s*mm\b/g;

function grosimeLangaSistem(
  text: string, sistem: Exclude<LinieExtrasa["sistem"], null>,
): number | null {
  const re = SISTEM.find(([s]) => s === sistem)?.[1];
  if (!re) return null;
  const m = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  const gasite = [...text.matchAll(m)];
  const jacheta = GROSIMI_JACHETA[sistem];
  if (jacheta) {
    const zecimal = (s: string): number => Number(s.replace(",", ".").replace(" ", ""));
    for (const gasit of gasite) {
      const capat = gasit.index! + gasit[0].length;
      const fereastra = text.slice(capat, capat + FEREASTRA_GROSIME);
      for (const nr of fereastra.matchAll(RE_MM_ZECIMAL)) {
        // "a thickness of 0.6 – 0.8 mm" (`cerere-de-oferta-book15.xlsx`) e un
        // interval, nu o grosime: alegerea ramane a omului.
        if (/\d\s*[–-]\s*$/.test(fereastra.slice(0, nr.index))) continue;
        // Si o grosime care nu e in lista („min 0,5 mm", spitalul): motorul o
        // duce la cea mai subtire din lista care o acopera, marcat. Altfel calea
        // fara model lua 0,8 implicit, iar cea cu model 0,6 — alt pret.
        const v = zecimal(nr[1]!);
        if (jacheta.has(v) || (v >= 0.3 && v <= 1.5)) return v;
      }
      const inainte = /(?<![\d.,])(\d(?:[.,] ?\d{1,2})?)\s*mm\s*$/i
        .exec(text.slice(Math.max(0, gasit.index! - FEREASTRA_INAINTE), gasit.index!));
      if (inainte && jacheta.has(zecimal(inainte[1]!))) return zecimal(inainte[1]!);
    }
    return null;
  }
  for (const gasit of gasite) {
    const dupa = text.slice(gasit.index! + gasit[0].length, gasit.index! + gasit[0].length + FEREASTRA_GROSIME);
    for (const nr of dupa.matchAll(/(\d{1,3})\s*mm\b/g)) {
      const v = Number(nr[1]);
      if (GROSIMI_PLAUZIBILE.has(v)) return v;
    }
  }
  // A doua trecere, doar daca prima n-a gasit nimic: ce e scris dupa nume
  // ramane regula, ce e scris inainte e ultima sansa.
  const proprii = GROSIMI_SISTEM[sistem];
  if (!proprii) return null;
  for (const gasit of gasite) {
    const inainte = text.slice(Math.max(0, gasit.index! - FEREASTRA_INAINTE), gasit.index!);
    const nr = /(\d{1,3})\s*mm\s*$/i.exec(inainte);
    if (nr && proprii.has(Number(nr[1]))) return Number(nr[1]);
  }
  return null;
}

/**
 * Cuvintele scurte pentru vată, confirmate de firmă (23 noiembrie 2026): „vată”
 * singur, „cochilii”, „saltele”, „MW”. Doar când rândul nu numește alt material de
 * izolație: „cochilii de elastomer” rămâne elastomer.
 */
// „Izolatii cu minerala si protectie cu tabla” (exemplul 1, r9): „minerală” singur e tot vată minerală.
const VATA_SCURT = /\bvat[aă]\b|\bcochili|\bsaltel|\bmineral[aă]\b/i;
const VATA_MW = /\bMW\b/;

function sistemeDinText(text: string): Exclude<LinieExtrasa["sistem"], null>[] {
  const potrivite = SISTEM.filter(([, re]) => re.test(text)).map(([s]) => s!);
  if (!potrivite.includes("elastomer") && !potrivite.includes("vata_minerala")
      && (VATA_SCURT.test(text) || VATA_MW.test(text))) potrivite.push("vata_minerala");
  if (TRECERI_PRIN_PERETI.test(text) && CONTEXT_FOC.test(text)) potrivite.push("goluri_foc");
  if (potrivite.includes("goluri_foc")) return ["goluri_foc"];
  const faraTabla = TABLA_E_TUBULATURA.test(text) && !TABLA_E_JACHETA.test(text)
    ? potrivite.filter((s) => s !== "tabla")
    : potrivite;
  const straturi = INOX_E_TEAVA.test(text) && !INOX_E_JACHETA.test(text)
    ? faraTabla.filter((s) => s !== "tabla_inox")
    : faraTabla;
  return ORDINE_STRATURI.filter((s) => straturi.includes(s));
}

export function extrageDeterminist(
  index: number, text: string, um?: string, sectiune?: string, cantitate?: number,
): RezultatRegex {
  const gol: LinieExtrasa = {
    index, sistem: null, diametru_valoare: null, diametru_tip: null,
    grosime_mm: null, forma: null, gol_latime_mm: null, gol_inaltime_mm: null,
    straturi_extra: [], incredere: 0, motiv: "",
  };

  if (DEMONTARE_IZOLATIE.test(text) && !faraMasura(um, cantitate)) {
    return {
      linie: { ...gol, sistem: sistemeDinText(text).find((x) => x !== "goluri_foc") ?? "vata_minerala", incredere: 0.95, motiv: DEMONTARE },
      complet: true,
    };
  }

  // „Izolatie plenum unitate duct VRV - vata 30 mm” (Sun Plaza): randul e izolarea plenumului,
  // nu livrarea lui. Doar cand incepe cu izolarea si numeste materialul.
  const izolareaLui = /^\s*(?:\d+[.)]?\s*)?(?:izola[tț]i[ae]|izolare|insulation)\b/i.test(text)
    && (MATERIAL_IZOLATIE.test(text) || VATA_SCURT.test(text));
  if ((ALTE_MESERII.test(text) && !izolareaLui) || (GRUNDUIRE.test(text) && !MATERIAL_IZOLATIE.test(text))) {
    return { linie: { ...gol, incredere: 0.95, motiv: "alta meserie, nu se oferteaza" }, complet: true };
  }

  if (FARA_IZOLATIE.test(text) && !MATERIAL_IZOLATIE.test(text)) {
    return { linie: { ...gol, incredere: 0.95, motiv: "fara izolatie: nu e lucrarea noastra" }, complet: true };
  }

  // Livrare de tubulatura, fara niciun cuvant de izolatie pe rand: materialul
  // descrie tubulatura, nu ce punem noi peste ea.
  if (LIVRARE_TUBULATURA.test(text) && !SEMN_IZOLATIE.test(text)) {
    return {
      linie: { ...gol, incredere: 0.95, motiv: "livrare de tubulatura, nu izolatie" },
      complet: true,
    };
  }

  if (faraMasura(um, cantitate)) {
    return {
      linie: { ...gol, incredere: 0.9, motiv: "rand fara unitate de masura si fara cantitate: nota, titlu sau total" },
      complet: true,
    };
  }

  // Sistemele se cauta intai in linie. Daca linia tace, se intreaba sectiunea:
  // "Teava OL/OLZN DN15" nu spune nimic, dar antetul de deasupra —
  // "Treceri prin pereti rezistenti la foc EI30" — spune tot. Sectiunea NU
  // se foloseste la diametru, grosime sau gol: alea trebuie sa fie pe rand,
  // altfel o pozitie ar mosteni valorile alteia.
  const gasite = sistemeDinText(text);
  const toate = gasite.length > 0
    ? gasite
    : (sectiune ? sistemeDinText(sectiune) : []);
  // Protectia la foc a tubulaturii fara material numit: vata minerala, ca
  // solutiile pe care le da firma (Conlit, Techrock); pretul nu vine din lista
  // de vata, ci din regula protectiei la foc.
  if (toate.length === 0 && esteProtectieLaFocTubulatura(text) && RE_PROTECTIE_FOC.test(text)) {
    const gp = text.match(RE_GROSIME_PROTECTIE);
    const dinUm = um ? FORMA.find(([, re]) => re.test(um))?.[0] : undefined;
    const forma = dinUm === "mp" || dinUm === "ml" ? dinUm : "mp";
    return {
      linie: {
        ...gol, sistem: "vata_minerala", grosime_mm: gp ? Number(gp[1]) : null, forma,
        incredere: 0.99, motiv: "protectie la foc a tubulaturii",
      },
      complet: true,
    };
  }
  // Lista de tevi a instalatorului: materialul e al tevii sau al piesei, nu
  // jacheta noastra. CET Constanta: „Hexagonal nipple EN 10241 … stainless”,
  // „Pipe PVC-C grey … 25x2.8”, „Manometer NG100 …”. Ieseau 31 de pozitii de
  // tabla de inox si PVC, la 29–79 € bucata. Fara niciun cuvant de izolatie
  // sau de jacheta pe rand, nu e lucrarea noastra.
  if (toate.length > 0 && toate.every((s) => s === "tabla_inox" || s === "pvc")
    && !SEMN_IZOLATIE.test(text) && !SEMN_JACHETA.test(text)) {
    return { linie: { ...gol, incredere: 0.95, motiv: "materialul tevii sau al piesei, nu izolatie" }, complet: true };
  }
  let sistem = toate[0] ?? null;
  // Ce mai e numit pe rand, peste primul strat. O descriere ca "Izolatii cu
  // vata minerala si protectie cu tabla de inox 304 Di21, g40" cumpara DOUA
  // materiale, si pana acum al doilea nu era vazut deloc: pozitia iesea
  // tarifata doar cu vata, mai ieftin decat e in realitate.
  //
  // Grosimea ramane `null`: textul are o singura grosime ("g40") si aia e a
  // izolatiei, nu a jachetei. Pentru tabla de aluminiu motorul o deduce
  // singur (lista e rara — o grosime per diametru); pentru inox nu poate,
  // fiindca lista e densa, si pozitia se marcheaza. Asta e comportamentul
  // dorit: vezi "care e grosimea implicita de tabla de inox?" din stare.md.
  const straturi_extra = toate.slice(1).map((s) => ({
    sistem: s!,
    grosime_mm: grosimeLangaSistem(text, s!),
  }));

  let diametru_valoare: number | null = null;
  let diametru_tip: LinieExtrasa["diametru_tip"] = null;
  let m: RegExpMatchArray | null;
  if ((m = text.match(RE_PLASTIC))) {
    // Plastic: dimensiunea nominala ESTE diametrul exterior.
    diametru_valoare = Number(m[1]); diametru_tip = "exterior";
  } else if ((m = text.match(RE_TOLI)) && TOLI_DN[m[1]!.replace(/\s+/g, " ")] !== undefined) {
    // Tolii sunt DN scris altfel: 1/2" = DN15, deci pe seria de otel.
    diametru_valoare = TOLI_DN[m[1]!.replace(/\s+/g, " ")]!; diametru_tip = "DN";
  } else if ((m = text.match(RE_DN))) {
    // La tubulatura SPIRO, "DN 160" e diametrul EXTERIOR, nu un DN de teava de
    // otel — confirmat de firma pe 11 septembrie 2026 ("la spiro este doar
    // diametru exterior"). Pana atunci linia iesea cu `DiametruNecunoscut` si
    // mergea la om: citita ca DN, pozitia dadea 14,37 EUR/ml (randul 169), dar
    // oferta semnata are 14,16 (randul 159).
    diametru_valoare = Number(m[1]);
    diametru_tip = RE_SPIRO.test(text) ? "exterior" : "DN";
  } else if ((m = text.match(RE_OD))) {
    diametru_valoare = Number(m[1]); diametru_tip = "exterior";
  } else if ((m = text.match(RE_DI))) {
    diametru_valoare = Number(m[1]); diametru_tip = "interior";
  }

  // Un DN (sau toli) langa un Ø care NU e conversia lui din tabel: Ø-ul e teava
  // reala, citita ca diametru exterior. Dovada, pe oferta semnata, la
  // `esteConversiaDN`. Cand macar un Ø de pe rand e chiar DN-ul ("Dn 80 (88,9 x 4)"),
  // ramane DN-ul.
  let notaDiametru = "";
  if (diametru_tip === "DN" && diametru_valoare !== null) {
    const dn = diametru_valoare;
    const scrise = diametreScrise(text);
    if (scrise.length > 0 && !scrise.some((v) => esteConversiaDN(dn, v))) {
      diametru_valoare = scrise[0]!;
      diametru_tip = "exterior";
      notaDiametru = `; scrie DN${dn}, dar Ø${String(scrise[0]).replace(".", ",")} nu e DN${dn} `
        + "in tabelul de conversie, deci se ia Ø";
    }
  }

  let grosime_mm: number | null = null;
  // Cand randul cumpara mai multe materiale, primul isi ia grosimea scrisa
  // langa NUMELE lui, nu ultima de pe rand: la "Elastomer 13mm + MW 40mm",
  // elastomerul are 13, nu 40. Pe un rand cu un singur material nu se schimba
  // nimic — acolo euristica generala e si mai buna, fiindca prinde si
  // formularile in care grosimea sta inaintea materialului. Tabla e exceptia:
  // grosimea ei e zecimala si se cauta doar langa ea (`GROSIMI_JACHETA`).
  const esteJacheta = sistem !== null && GROSIMI_JACHETA[sistem] !== undefined;
  if (sistem !== null && (toate.length > 1 || esteJacheta)) {
    grosime_mm = grosimeLangaSistem(text, sistem);
  }
  const g = grosime_mm !== null || esteJacheta ? null : (text.match(RE_GROSIME) ?? text.match(RE_GROSIME_COMPACT));
  if (grosime_mm !== null || esteJacheta) {
    // deja gasita langa numele materialului, sau tabla fara grosime scrisa
  } else if (g && GROSIMI_PLAUZIBILE.has(Number(g[1]))) {
    grosime_mm = Number(g[1]);
  } else if (sistem !== null && grosimeGr(text) !== null && GROSIMI_SISTEM[sistem]?.has(grosimeGr(text)!)) {
    grosime_mm = grosimeGr(text);
  } else {
    // Ultima masura in mm de pe rand, dar NU una care e vizibil un diametru:
    // "Diameter: Ø100 mm" da 100, care e o grosime plauzibila de vata si se
    // strecura ca atare. Un diametru marcat cu ø sau cu "diametru/diameter"
    // inaintea lui nu poate fi grosimea aceleiasi pozitii.
    const toate = [...text.matchAll(RE_MM)]
      .filter((m) => !ESTE_DIAMETRU.test(text.slice(Math.max(0, m.index! - 16), m.index!)))
      .map((x) => Number(x[1]))
      .filter((n) => GROSIMI_PLAUZIBILE.has(n));
    grosime_mm = toate.at(-1) ?? null;
  }
  // O grosime care e capatul unui INTERVAL nu e grosimea pozitiei: Book15,
  // „insulated with 20 to 50mm mineral wool", 4.148 m², iesea „Gata" pe 50 mm
  // (83.872 €). Intervalul e decizia omului, ca la „0.6 – 0.8 mm" de tabla.
  //
  // Din 8 octombrie 2026 se ia CAPATUL DE SUS, marcat (`grosime_interval` in
  // `nucleu.ts`): nicio pozitie de cerere nu ramane fara pret, iar grosimea mai
  // mare e cea care acopera cerinta oricum s-ar citi.
  if (grosime_mm !== null) grosime_mm = capatulDeSus(text, grosime_mm) ?? grosime_mm;

  const dinUm = um ? FORMA.find(([, re]) => re.test(um))?.[0] : undefined;
  const forma = formaExplicitaDinText(text) ?? dinUm ?? FORMA.find(([, re]) => re.test(text))?.[0] ?? null;

  // Izolatie fara material: „Caseta armaturi DN80", „Izolare conducta DN65"
  // (exemplele 1 r21 si 2 r25). Cuvantul de izolatie si un diametru spun ca e
  // lucrarea noastra; fara material nu exista pret. Pana acum ramaneau la
  // „Lasate afara", printre demontari si robineti. Acum sunt pozitii „Fara
  // pret" (`lipseste_materialul` in `nucleu.ts`); materialul de aici e doar
  // locul in care omul il alege, nu se tarifeaza.
  let lipsesteMaterialul = false;
  if (sistem === null && diametru_valoare !== null && IZOLATIE_FARA_MATERIAL.test(text)
    && !FARA_IZOLATIE.test(text) && !estePreizolatText(text)) {
    sistem = "vata_minerala";
    lipsesteMaterialul = true;
  }

  // Dimensiunea golului se citeste DOAR daca linia e deja identificata ca
  // inchidere la foc. "130/130" e un tipar prea comun ca sa fie semnal de
  // sistem in sine — ar prinde fractii, rapoarte si dimensiuni de tubulatura.
  let gol_latime_mm: number | null = null;
  let gol_inaltime_mm: number | null = null;
  if (sistem === "goluri_foc") {
    const d = text.match(RE_GOL);
    if (d) { gol_latime_mm = Number(d[1]); gol_inaltime_mm = Number(d[2]); }
  }

  // Inchiderile la foc se tarifeaza pe SUPRAFATA golului: diametrul si
  // grosimea nu le fac complete, dimensiunile golului da.
  // Pe m² nu trebuie diametru: pretul vine din `per_mp`, pe grosime
  // (tubulatura rectangulara, Oferta 27.04.2026: 79,73 exact).
  const complet = lipsesteMaterialul ? false : sistem === "goluri_foc"
    ? gol_latime_mm !== null && gol_inaltime_mm !== null
    : sistem !== null && grosime_mm !== null && (diametru_valoare !== null || forma === "mp");

  return {
    linie: {
      ...gol, sistem, diametru_valoare, diametru_tip, grosime_mm, forma,
      gol_latime_mm, gol_inaltime_mm, straturi_extra,
      incredere: lipsesteMaterialul ? 0 : complet ? 0.99 : 0.3,
      motiv: lipsesteMaterialul ? LIPSESTE_MATERIALUL : complet
        ? `extras determinist din text${straturi_extra.length ? ` (${toate.join(" + ")})` : ""}${notaDiametru}`
        : "extragere determinista incompleta",
    },
    complet,
  };
}
