/**
 * Planul de santier si situatiile de lucrari.
 *
 * Fluxul firmei (apelul din 29 septembrie 2026): cererea se importa, preturile
 * se verifica, oferta pleaca la client, apoi **din oferta se face santierul**.
 * Planul e oferta inghetata: pozitiile, cantitatile si preturile unitare
 * trimise clientului, copiate (regula 3 din `arhitectura.md`), nu referentiate
 * — o lista de preturi schimbata dupa semnare nu muta nimic pe santier.
 *
 * O situatie de lucrari spune cat s-a executat intr-o perioada, pe fiecare
 * pozitie. Valoarea e cantitatea × pretul unitar din oferta, cu aceleasi
 * reguli de total ca oferta: adaosul de foc pe industrial si discountul.
 * Istoricul e lista situatiilor, in ordine; cumulatul unei situatii e suma
 * celor de pana la ea. O situatie salvata nu se modifica: se sterge doar
 * ultima, ca istoricul sa nu se rescrie pe la mijloc.
 *
 * Pur, fara I/O: ruleaza la fel in browser si in teste.
 */
import { bani } from "../pricing/engine.js";

export interface PozitiePlan {
  /** Numarul pozitiei in plan, de la 1. */
  nr: number;
  denumire: string;
  um: string;
  /** Cantitatea din oferta. */
  cantitate: number;
  /** Pretul unitar trimis clientului (dupa ajustarea tehnicului), EUR. */
  pretUnitar: number;
  /** Inchidere de gol la foc: pe industrial primeste adaosul pe total. */
  foc: boolean;
  /**
   * Ce lucrare e, indiferent de notatie (`amprenta` din `potrivire.ts`): pe ea
   * se pun masuratorile din timpul lucrarii. Lipseste pe planurile facute
   * inainte de 2 octombrie 2026.
   */
  amprenta?: string;
  /** Sectiunea din cerere (zona, etajul): alege intre pozitii cu aceeasi amprenta. */
  zona?: string;
  /**
   * Lucrare in plus fata de oferta, adaugata pe santier (N11, 30 noiembrie
   * 2026): ofertat 0, pretul pus de om. Nu intra in progresul fata de oferta.
   */
  peste?: true;
}

/**
 * Drumul unei situatii (demo-ul din 16 noiembrie 2026, N2): intai pleaca FARA
 * BANI la seful de lucrari al clientului, care o aproba (uneori taind din
 * cantitati), apoi din ea se face RECEPTIA, cu bani. Cat nu e aprobata,
 * cantitatile se schimba; aprobata, nu mai. Consumul de material se scrie la
 * aprobare: o ciorna nu misca stocul.
 */
export type StareSituatie = "de_trimis" | "trimisa" | "aprobata";

export interface Situatie {
  id: string;
  /** 1, 2, 3 … in ordinea emiterii. */
  nr: number;
  /** ISO. */
  data: string;
  /** Cantitatea executata IN PERIOADA, pe numarul pozitiei. Lipsa = 0. */
  cantitati: Record<number, number>;
  /** Unde s-a executat, pe numarul pozitiei (D16, `locuri.ts`). Lipsa = nescris. */
  locuri?: Record<number, string>;
  nota?: string;
  /** Lipsa = aprobata: situatiile de dinainte de 30 noiembrie 2026 erau deja facturabile. */
  stare?: StareSituatie;
  /** ISO, cand a plecat spre aprobare. */
  trimisa?: string;
  /** ISO, cand a aprobat-o clientul. */
  aprobata?: string;
}

export const stareSituatie = (s: Situatie): StareSituatie => s.stare ?? "aprobata";
export const eAprobata = (s: Situatie): boolean => stareSituatie(s) === "aprobata";

/**
 * Situatia care asteapta (de trimis sau trimisa), daca exista. Una singura:
 * urmatoarea se face dupa ce asta e aprobata, altfel cumulatul situatiei noi
 * ar sta pe cantitati care se mai pot taia.
 */
export const situatieInAsteptare = (plan: PlanSantier): Situatie | undefined =>
  plan.situatii.find((s) => !eAprobata(s));

/** De ce nu se poate face o situatie noua; null = se poate. */
export function opresteSituatiaNoua(plan: PlanSantier): string | null {
  if (plan.inchis) return "Șantierul e închis: nu mai primește situații de lucrări.";
  const a = situatieInAsteptare(plan);
  if (!a) return null;
  return stareSituatie(a) === "de_trimis"
    ? `Situația nr. ${a.nr} nu e trimisă încă la client. Trimite-o și așteaptă aprobarea înainte de una nouă.`
    : `Situația nr. ${a.nr} așteaptă aprobarea clientului. Situația următoare se face după ce o aprobă.`;
}

/**
 * Situatia cu cantitatile aprobate de client. Doar cea care asteapta; cantitatile
 * trec prin aceleasi verificari ca la salvare.
 */
export function aprobaSituatia(plan: PlanSantier, id: string, cantitati: Record<number, number>, cand: string): Situatie | string {
  const s = plan.situatii.find((x) => x.id === id);
  if (!s) return "Situația nu mai există.";
  if (eAprobata(s)) return `Situația nr. ${s.nr} e deja aprobată.`;
  const noua: Situatie = { ...s, cantitati, stare: "aprobata", aprobata: cand, ...(s.trimisa ? {} : { trimisa: cand }) };
  return valideazaSituatie(plan, noua) ?? noua;
}

/**
 * „Nu am trimis-o încă” (Faza 9): situatia trimisa din greseala revine la „de
 * trimis”, fara data trimiterii. Doar cea trimisa si neaprobata; pe santierul
 * inchis, nimic (trigger-ul o refuza oricum).
 */
export function inapoiLaDeTrimis(plan: PlanSantier, id: string): Situatie | string {
  if (plan.inchis) return "Șantierul e închis: situațiile lui nu se mai schimbă.";
  const s = plan.situatii.find((x) => x.id === id);
  if (!s) return "Situația nu mai există.";
  if (stareSituatie(s) !== "trimisa") {
    return eAprobata(s) ? `Situația nr. ${s.nr} e aprobată.` : `Situația nr. ${s.nr} nu e trimisă.`;
  }
  const { trimisa: _t, ...rest } = s;
  return { ...rest, stare: "de_trimis" };
}

/**
 * „Anulează aprobarea” (Faza 9): situatia aprobata revine la „trimisa”, cu
 * cantitatile aprobate pastrate (eventual taiate de client): la reaprobare,
 * formularul porneste de la ele. Doar pe ultima situatie, cu santierul deschis:
 * dupa ea, cumulatul altei situatii sta pe cantitatile ei. Consumul scris la
 * aprobare se storneaza separat (`anuleazaConsumSituatie`).
 */
export function faraAprobare(plan: PlanSantier, id: string): Situatie | string {
  if (plan.inchis) return "Șantierul e închis: redeschide-l întâi, apoi anulează aprobarea.";
  const s = plan.situatii.find((x) => x.id === id);
  if (!s) return "Situația nu mai există.";
  if (!eAprobata(s)) return `Situația nr. ${s.nr} nu e aprobată.`;
  if (plan.situatii.some((x) => x.nr > s.nr)) {
    return `După situația nr. ${s.nr} mai e una: aprobarea se anulează doar pe ultima situație.`;
  }
  const { aprobata: _a, ...rest } = s;
  return { ...rest, stare: "trimisa", trimisa: s.trimisa ?? s.aprobata ?? s.data };
}

export interface PlanSantier {
  id: string;
  /** ISO. */
  creat: string;
  /** Obiectivul; santierul se cheama ca el. */
  denumire: string;
  client: string;
  /** Firma emitenta a ofertei; ea emite si situatiile. */
  firma: string;
  /** „RAD284 / 27.05.2026", sau gol daca oferta n-a primit numar. */
  oferta: string;
  /** Fisierul importat din care a iesit oferta. */
  fisier: string;
  /**
   * Id-ul importului (`SesiuneImport.id`): pe el baza leaga santierul de oferta
   * salvata. Lipseste pe planurile de dinainte de 9 octombrie 2026.
   */
  cerere?: string;
  destinatie: string;
  ajustareProcent: number;
  discountProcent: number;
  /** Adaosul pe totalul inchiderilor la foc: 20 pe industrial, 0 altfel. */
  adaosFocProcent: number;
  /**
   * Oferta in lei (plan v2, Faza 3): moneda si cursul ofertei. Pozitiile raman
   * in euro (costul materialului e in euro); situatiile si receptia ies in lei
   * la cursul asta (`inMonedaPlanului`), nu la cursul zilei. Lipsa = euro.
   */
  moneda?: "EUR" | "RON";
  curs?: number;
  dataCurs?: string;
  pozitii: PozitiePlan[];
  situatii: Situatie[];
  /**
   * ISO, cand s-a inchis santierul (Faza 7, `src/lucrari/inchidere.ts`): cu
   * stocul la zero. Inchis, nu mai primeste situatii si nici miscari.
   */
  inchis?: string;
}

export interface Totaluri {
  /** Suma valorilor pozitiilor. */
  lucrari: number;
  adaosFoc: number;
  discount: number;
  /** Ce se factureaza: lucrari + adaos − discount. */
  total: number;
}

/** Valoarea exacta, ca in oferta: rotunjita o singura data, la final. */
const exact = (n: number): number => Math.round(n * 10000) / 10000;

/** Totalurile unei liste de (pozitie, cantitate), cu regulile ofertei. */
export function totaluri(plan: PlanSantier, cantitati: { poz: PozitiePlan; cantitate: number }[]): Totaluri {
  let lucrari = 0;
  let foc = 0;
  for (const { poz, cantitate } of cantitati) {
    const v = exact(poz.pretUnitar * cantitate);
    lucrari += v;
    if (poz.foc) foc += v;
  }
  // Aceeasi ordine de rotunjire ca registrul ofertei (`web/oferta.ts`), ca
  // situatia cu tot executat sa dea exact totalul ofertei.
  const adaosFoc = bani(bani(foc) * plan.adaosFocProcent / 100);
  const brut = bani(bani(lucrari) + adaosFoc);
  const discount = bani(brut * plan.discountProcent / 100);
  return { lucrari: bani(lucrari), adaosFoc, discount, total: bani(brut - discount) };
}

/**
 * Planul cu preturile in moneda ofertei: in lei, fiecare pret unitar × cursul
 * ofertei, rotunjit la ban, exact ca in oferta (`cuMoneda` din `web/oferta.ts`),
 * deci situatia cu tot executat da totalul ofertei in lei. In euro, acelasi plan.
 */
export function inMonedaPlanului(plan: PlanSantier): PlanSantier {
  if (plan.moneda !== "RON" || !plan.curs || !(plan.curs > 0)) return plan;
  const curs = plan.curs;
  return { ...plan, pozitii: plan.pozitii.map((p) => ({ ...p, pretUnitar: bani(p.pretUnitar * curs) })) };
}

/** „€” sau „lei”, dupa moneda ofertei din care s-a facut planul. */
export const simbolPlan = (plan: Pick<PlanSantier, "moneda" | "curs">): string =>
  plan.moneda === "RON" && plan.curs && plan.curs > 0 ? "lei" : "€";

/** Valoarea ofertei din care s-a facut planul. */
export const valoareOferta = (plan: PlanSantier): Totaluri =>
  totaluri(plan, plan.pozitii.map((poz) => ({ poz, cantitate: poz.cantitate })));

export interface RandSituatie {
  poz: PozitiePlan;
  /** Executat in situatiile de dinainte. */
  anterior: number;
  /** Executat in situatia asta. */
  curent: number;
  cumulat: number;
  /** Cat mai e din cantitatea ofertata; negativ = s-a executat peste oferta. */
  rest: number;
  pesteOferta: boolean;
}

const cant = (s: Situatie, nr: number): number => s.cantitati[nr] ?? 0;
const rot = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * Randurile unei situatii. `situatie` poate fi una salvata (cumulatul e al
 * situatiilor cu numar mai mic) sau una in lucru (numarul urmator).
 */
export function randuriSituatie(plan: PlanSantier, situatie: Situatie): RandSituatie[] {
  const inainte = plan.situatii.filter((s) => s.nr < situatie.nr);
  return plan.pozitii.map((poz) => {
    const anterior = rot(inainte.reduce((t, s) => t + cant(s, poz.nr), 0));
    const curent = cant(situatie, poz.nr);
    const cumulat = rot(anterior + curent);
    return { poz, anterior, curent, cumulat, rest: rot(poz.cantitate - cumulat), pesteOferta: cumulat > poz.cantitate + 1e-9 };
  });
}

/** Totalul situatiei (perioada) si cumulatul pana la ea inclusiv. */
export function totalSituatie(plan: PlanSantier, situatie: Situatie): { curent: Totaluri; cumulat: Totaluri } {
  const r = randuriSituatie(plan, situatie);
  return {
    curent: totaluri(plan, r.map((x) => ({ poz: x.poz, cantitate: x.curent }))),
    cumulat: totaluri(plan, r.map((x) => ({ poz: x.poz, cantitate: x.cumulat }))),
  };
}

/** Situatia urmatoare, goala, de trimis spre aprobare. */
export const situatieNoua = (plan: PlanSantier, id: string, data: string): Situatie => ({
  id, nr: (plan.situatii.at(-1)?.nr ?? 0) + 1, data, cantitati: {}, stare: "de_trimis",
});

/** De ce nu se poate salva situatia; null = se poate. */
export function valideazaSituatie(plan: PlanSantier, s: Situatie): string | null {
  const valori = Object.entries(s.cantitati);
  if (valori.some(([, v]) => !Number.isFinite(v) || v < 0)) return "Cantitățile trebuie să fie numere pozitive.";
  if (!valori.some(([, v]) => v > 0)) return "Scrie cel puțin o cantitate executată.";
  if (valori.some(([nr]) => !plan.pozitii.some((p) => p.nr === Number(nr)))) return "O cantitate e pe o poziție care nu e în plan.";
  return null;
}

/** Cat din valoarea ofertei s-a executat, 0..100, dupa toate situatiile. Lucrarile in plus nu intra. */
export function progresPlan(plan: PlanSantier): number {
  const ultima = plan.situatii.at(-1);
  const doarOferta = { ...plan, pozitii: plan.pozitii.filter((p) => !p.peste) };
  const oferta = valoareOferta(doarOferta).lucrari;
  if (!ultima || oferta === 0) return 0;
  return Math.min(100, Math.round((totalSituatie(doarOferta, ultima).cumulat.lucrari / oferta) * 100));
}

/** Ce scrie omul pentru o lucrare care nu e în ofertă. */
export interface PozitieNoua {
  denumire: string;
  um: string;
  pretUnitar: number;
  /** Din poze: ce lucrare e, ca pozele de luna viitoare sa cada pe aceeasi pozitie, cu pretul ei. */
  amprenta?: string;
}

/**
 * Planul cu o lucrare în plus la sfârșit (N11): numărul următor, ofertat 0,
 * prețul omului. Pozițiile de dinainte nu se ating, ca situațiile lor să rămână
 * cum au fost aprobate (trigger-ul din 0020 lasă doar adăugarea la sfârșit).
 */
export function cuPozitiePeste(plan: PlanSantier, x: PozitieNoua): PlanSantier | string {
  if (plan.inchis) return "Șantierul e închis: nu mai primește poziții.";
  const denumire = x.denumire.trim();
  const um = x.um.trim();
  if (!denumire) return "Scrie ce lucrare e.";
  if (!um) return "Scrie unitatea de măsură (ml, buc, m²).";
  if (!Number.isFinite(x.pretUnitar) || x.pretUnitar < 0) return "Prețul unitar trebuie să fie un număr pozitiv.";
  const nr = Math.max(0, ...plan.pozitii.map((p) => p.nr)) + 1;
  return {
    ...plan,
    pozitii: [...plan.pozitii, {
      nr, denumire, um, cantitate: 0, pretUnitar: bani(x.pretUnitar), foc: false, peste: true,
      ...(x.amprenta ? { amprenta: x.amprenta } : {}),
    }],
  };
}

/** Scoate ultima situatie; celelalte raman, ca istoricul sa nu se rescrie pe la mijloc. */
export const faraUltimaSituatie = (plan: PlanSantier): PlanSantier => ({ ...plan, situatii: plan.situatii.slice(0, -1) });

/* ------------------------------------------- situația nouă, doar ce mai e */

/** Pozițiile unei situații, pe capitolul (zona) ofertei; `titlu` null = fără nume. */
export interface GrupSituatie {
  titlu: string | null;
  randuri: RandSituatie[];
}

export interface VedereSituatie {
  grupuri: GrupSituatie[];
  /** Pozițiile executate tot în situațiile de dinainte, fără nimic scris acum. */
  terminate: number;
  /** Câte poziții de executat nu se potrivesc cu căutarea. */
  faraPotrivire: number;
}

/**
 * „Țeavă DN50” → „teava dn50”: fără diacritice (și cu sedilă), fără majuscule.
 * Diametrul exterior se scrie în multe feluri („ø60”, „Ø 60”, „Di60”, „D60”,
 * „φ60”): toate devin „ø60”, ca omul să-l găsească oricum l-a scris clientul
 * (pe TRANSAVIA, „ø60” nu găsea nimic: pozițiile scriu „Di60”). DN rămâne DN.
 */
export const normalizeazaCautarea = (t: string): string =>
  t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()
    .replace(/(^|[^a-z0-9])(?:ø|φ|di|d)\s?(?=\d)/g, "$1ø");

/**
 * Ce arată „Situație nouă” (planul UX, Faza 4, 15 noiembrie 2026): doar
 * pozițiile care mai au de executat, pe capitolele ofertei, în ordinea
 * planului. Pe TRANSAVIA formularul avea 99 de poziții, și cele terminate.
 *
 * - O poziție e terminată când situațiile de dinainte au acoperit cantitatea
 *   din ofertă. Rămâne la vedere dacă are ceva scris în situația asta (s-a
 *   executat peste ofertă), ca nimic scris să nu stea ascuns. `terminate: true`
 *   le arată pe toate.
 * - Căutarea: fiecare cuvânt trebuie să fie în numărul poziției, denumire sau
 *   capitol, fără diacritice și majuscule. Cifrele scrise rămân pe situație și
 *   când poziția nu se vede.
 */
export function vedereSituatie(
  plan: PlanSantier, s: Situatie, opt: { cauta?: string; terminate?: boolean } = {},
): VedereSituatie {
  const cuvinte = normalizeazaCautarea(opt.cauta ?? "").split(" ").filter(Boolean);
  const grupuri: GrupSituatie[] = [];
  let terminate = 0;
  let faraPotrivire = 0;
  for (const r of randuriSituatie(plan, s)) {
    // Lucrarea în plus n-are cantitate ofertată: nu se termină niciodată.
    const gata = !r.poz.peste && r.anterior >= r.poz.cantitate - 1e-9 && r.curent === 0;
    if (gata) terminate++;
    if (gata && !opt.terminate) continue;
    const text = normalizeazaCautarea(`${r.poz.nr} ${r.poz.denumire} ${r.poz.zona ?? ""}`);
    if (cuvinte.some((c) => !text.includes(c))) { if (!gata) faraPotrivire++; continue; }
    const titlu = r.poz.zona ?? null;
    const ultimul = grupuri.at(-1);
    if (ultimul && ultimul.titlu === titlu) ultimul.randuri.push(r);
    else grupuri.push({ titlu, randuri: [r] });
  }
  return { grupuri, terminate, faraPotrivire };
}
