/**
 * Lucrarea (planul UX, Faza 2, 14 noiembrie 2026): o cerere de la client plus,
 * când există, oferta salvată din ea și șantierul făcut din ofertă. Înainte
 * stăteau în cinci locuri din meniu și omul trebuia să știe singur ce urmează.
 *
 * Aici, fără DOM: cum se leagă cele trei, în ce stadiu e lucrarea și ce
 * urmează (o propoziție și un buton). Aceeași funcție scrie rândul „Urmează”
 * de pe pagina lucrării și ce urmează din lista „Lucrări”, deci nu pot spune
 * lucruri diferite.
 */
import type { IntrareIstoric } from "./istoric.js";
import type { OfertaEmisa } from "./oferte-local.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import { FIRME, firmaDupa, type IdFirma } from "./date/firme.js";

export interface Lucrare {
  /** Id-ul cererii; fără cerere (șantierele vechi), id-ul șantierului. */
  id: string;
  cerere?: IntrareIstoric;
  oferta?: OfertaEmisa;
  plan?: PlanSantier;
}

/**
 * Cererile, ofertele și șantierele, legate în lucrări. Șantierul e al cererii
 * după `plan.cerere`; planurile de dinainte de 9 octombrie 2026 n-au legătura și
 * se leagă după numele fișierului, de cea mai nouă cerere cu acel nume (ca
 * `creeazaSantier` din import). Un șantier fără cerere e o lucrare singur.
 */
export function lucrariDin(
  cereri: readonly IntrareIstoric[], oferte: Readonly<Record<string, OfertaEmisa>>, planuri: readonly PlanSantier[],
): Lucrare[] {
  const folosite = new Set<string>();
  const noi = [...cereri].sort((a, b) => b.cand.localeCompare(a.cand));
  const dinCereri: Lucrare[] = noi.map((c) => {
    const plan = planuri.find((p) => !folosite.has(p.id) && p.cerere === c.id)
      ?? planuri.find((p) => !folosite.has(p.id) && p.cerere === undefined && p.fisier === c.nume);
    if (plan) folosite.add(plan.id);
    const o = oferte[c.id];
    return { id: c.id, cerere: c, ...(o ? { oferta: o } : {}), ...(plan ? { plan } : {}) };
  });
  const singure: Lucrare[] = planuri.filter((p) => !folosite.has(p.id)).map((p) => ({ id: p.id, plan: p }));
  return [...dinCereri, ...singure];
}

/** Lucrarea cu id-ul dat: al cererii, sau al șantierului (adresele vechi `#/lucrari/<santier>`). */
export function gasesteLucrarea(toate: readonly Lucrare[], id: string): Lucrare | undefined {
  return toate.find((l) => l.id === id) ?? toate.find((l) => l.plan?.id === id);
}

/** Numele lucrării: obiectivul; altfel clientul; altfel fișierul. */
export function titluLucrare(l: Lucrare): string {
  return l.oferta?.obiectiv || l.plan?.denumire || l.cerere?.antet?.obiectiv
    || l.oferta?.client || l.plan?.client || l.cerere?.antet?.client
    || l.cerere?.nume || l.plan?.fisier || l.id;
}

export const clientLucrare = (l: Lucrare): string => l.oferta?.client || l.plan?.client || l.cerere?.antet?.client || "";

/**
 * Firma lucrării (Etapa 2, 26 noiembrie 2026: firma vrea lucrările „pe două
 * foldere”, RADOIA și ISORAD). Întâi șantierul (emite situațiile, nu se mai
 * schimbă), apoi cererea (alegerea de acum, de pe fila Ofertă), apoi seria
 * ofertei salvate. Fără nimic scris, prima firmă: aceeași pe care o pune
 * formularul ofertei, deci lista spune ce ar ieși pe antet.
 */
export function firmaLucrare(l: Lucrare): IdFirma {
  return firmaDupa(l.plan?.firma)?.id
    ?? firmaDupa(l.cerere?.antet?.firma)?.id
    ?? FIRME.find((f) => l.oferta?.numar.startsWith(f.serieOferta))?.id
    ?? FIRME[0].id;
}

/** Ziua refuzului, ISO; doar pe lucrările fără șantier. */
export const refuzata = (l: Lucrare): string | undefined => (l.plan ? undefined : l.cerere?.antet?.refuzat || undefined);

export type Stadiu = "de-ofertat" | "trimise" | "in-lucru" | "inchise";

export const STADII: { id: Stadiu; eticheta: string }[] = [
  { id: "de-ofertat", eticheta: "De ofertat" },
  { id: "trimise", eticheta: "Oferte trimise" },
  { id: "in-lucru", eticheta: "În lucru" },
  { id: "inchise", eticheta: "Închise" },
];

export function stadiu(l: Lucrare): Stadiu {
  if (l.plan) return l.plan.inchis ? "inchise" : "in-lucru";
  if (refuzata(l)) return "inchise";
  return l.oferta ? "trimise" : "de-ofertat";
}

/** Câte poziții cer ochi: socotit la salvare; la cererile de dinainte, cele fără preț. */
export const deVerificatCerere = (c: IntrareIstoric): number => c.deVerificat ?? Math.max(0, c.pozitii - c.tarifate);

/* ------------------------------------------------------------- urmează */

export type FilaLucrare = "cerere" | "oferta" | "materiale" | "situatii" | "inchidere";

export const FILE_LUCRARE: { id: FilaLucrare; eticheta: string }[] = [
  { id: "cerere", eticheta: "Cerere" },
  { id: "oferta", eticheta: "Ofertă" },
  { id: "materiale", eticheta: "Materiale" },
  { id: "situatii", eticheta: "Situații" },
  { id: "inchidere", eticheta: "Închidere" },
];

/** Ce știe pagina despre lucrare, cât trebuie ca să spună ce urmează. */
export interface StareLucrare {
  /** Pozițiile de verificat și cele fără preț, din cerere. */
  deVerificat: number;
  /**
   * Câte dintre ele sunt de întrebat clientul (Etapa 6): când sunt toate,
   * lucrarea așteaptă răspunsul lui. Lipsă la cererile salvate înainte.
   */
  intrebari?: number | undefined;
  areCerere: boolean;
  /** `cand`: ISO, când s-a salvat oferta (de acolo „aștepți de N zile”). */
  oferta?: { numar: string; data: string; cand?: string | undefined } | undefined;
  /** ISO. */
  refuzat?: string | undefined;
  santier?: {
    /** ISO, când s-a închis. */
    inchis?: string | undefined;
    /** Câte materiale mai sunt de comandat. */
    deComandat: number;
    /**
     * Câte materiale nu sunt încă toate pe șantier (lipsesc, sunt în ciornă sau
     * comandate și nevenite). Fără el, se socotește `deComandat`.
     */
    neadus?: number | undefined;
    /**
     * Câte materiale nu mai sunt de comandat doar pentru că stau pe o ciornă
     * netrimisă: fără pasul ăsta, după „Comandă ce lipsește” lucrarea trecea la
     * „Situație nouă” și ciornele rămâneau uitate în Comenzi (15 noiembrie 2026).
     */
    deTrimis?: number | undefined;
    /** ISO: ultima situație; fără situații, pornirea șantierului (pentru „Fă situația”). */
    ultimaSituatie?: string | undefined;
    /**
     * Câte materiale sunt în registrul șantierului cu minus: s-au pus mai mult
     * decât a venit, iar închiderea cere întâi recepția sau mutarea lipsă (C-30).
     */
    cuMinus?: number | undefined;
    /** Cât s-a executat, în procente din ofertă. */
    progres: number;
    /** O situație începută și nesalvată (în acest browser): numărul ei și ultima schimbare, ISO. */
    inceputa?: { nr: number; cand: string } | undefined;
    /** Situația care nu e aprobată încă (0020): de trimis (fără `trimisa`) sau trimisă, ISO. */
    asteapta?: { nr: number; trimisa?: string | undefined } | undefined;
  } | undefined;
}

/** Ce face butonul: duce pe o filă, sau face ceva pe loc (pagina știe ce). */
/** `comenzi`: duce la Materiale › Comenzi, unde se trimit ciornele. */
export type ActUrmeaza = "fila" | "situatie-noua" | "accepta" | "refuza" | "accepta-tarziu" | "comenzi";

export interface ButonUrmeaza { eticheta: string; act: ActUrmeaza; fila?: FilaLucrare }

export interface Urmeaza {
  text: string;
  /** Butonul albastru al pasului de acum. */
  primar?: ButonUrmeaza;
  /** Un al doilea drum, alb. */
  alb?: ButonUrmeaza;
  /** Fila pe care se deschide pagina. */
  fila: FilaLucrare;
}

/** „27.05.2026”, din ISO. */
export const ziRo = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Bucharest" });
};

const pozitiiText = (n: number): string => (n === 1 ? "O poziție cere" : `${n}${n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : ""} poziții cer`);
const materialeText = (n: number): string => (n === 1 ? "Un material" : `${n}${n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : ""} materiale`);
const ciorneText = (n: number): string => (n === 1 ? "Un material e pe o comandă netrimisă." : `${materialeText(n)} sunt pe comenzi netrimise.`);

const inceputaText = (nr: number): string => `Situația nr. ${nr} e începută și nesalvată.`;
const intrebariText = (n: number): string => (n === 1 ? "o întrebare" : `${n}${n % 100 >= 20 || n % 100 === 0 ? " de" : ""} întrebări`);

/**
 * Pasul de acum, în ordinea fluxului. Cu șantier pornit, pozițiile cererii nu
 * mai sunt pasul de acum: oferta a plecat, iar ce s-a executat se scrie în
 * situații. De aceea „cer să te uiți” vine doar înainte de șantier.
 */
export function urmeaza(s: StareLucrare): Urmeaza {
  const st = s.santier;
  if (st?.inchis) return { text: `Lucrare închisă pe ${ziRo(st.inchis)}.`, fila: "inchidere" };
  // Situația neaprobată e pasul: ține și situația următoare, și închiderea (0020).
  if (st?.asteapta) {
    const { nr, trimisa } = st.asteapta;
    return trimisa
      ? { text: `Situația nr. ${nr} așteaptă aprobarea clientului (trimisă pe ${ziRo(trimisa)}).`, fila: "situatii",
        primar: { eticheta: "Notează aprobarea", act: "fila", fila: "situatii" } }
      : { text: `Situația nr. ${nr} e de trimis la client, spre aprobare.`, fila: "situatii",
        primar: { eticheta: "Trimite situația", act: "fila", fila: "situatii" } };
  }
  if (st) {
    // Totul executat: ce n-a fost comandat nu mai e de comandat, iar pasul e
    // inventarul de la închidere (Andrei, 14 noiembrie 2026). Înainte lucrarea
    // spunea „12 materiale de comandat”, iar Acasă că se poate închide.
    if (st.progres >= 100 && (st.cuMinus ?? 0) > 0) {
      // C-30: „Închide șantierul” ducea la o închidere care cerea întâi intrările lipsă.
      return {
        text: `Totul e executat, dar ${st.cuMinus === 1 ? "un material e pus" : `${st.cuMinus} materiale sunt puse`} fără să fi venit pe șantier. `
          + "Trece întâi recepția sau mutarea lipsă, apoi închide.",
        fila: "materiale", primar: { eticheta: "Vezi materialele", act: "fila", fila: "materiale" },
      };
    }
    if (st.progres >= 100) {
      return { text: "Totul e executat.", fila: "inchidere", primar: { eticheta: "Închide șantierul", act: "fila", fila: "inchidere" } };
    }
    if (st.deComandat > 0) {
      return {
        text: `${materialeText(st.deComandat)} de comandat.`, fila: "materiale",
        primar: { eticheta: "Comandă ce lipsește", act: "fila", fila: "materiale" },
      };
    }
    if ((st.deTrimis ?? 0) > 0) {
      return { text: ciorneText(st.deTrimis!), fila: "materiale", primar: { eticheta: "Trimite comenzile", act: "comenzi" } };
    }
    if (st.inceputa) {
      return {
        text: inceputaText(st.inceputa.nr), fila: "situatii",
        primar: { eticheta: "Continuă situația", act: "situatie-noua", fila: "situatii" },
      };
    }
    return {
      text: `Șantierul e în lucru: ${st.progres} % executat.`, fila: "situatii",
      primar: { eticheta: "Situație nouă", act: "situatie-noua", fila: "situatii" },
    };
  }
  if (s.refuzat) {
    return {
      text: `Clientul a refuzat pe ${ziRo(s.refuzat)}.`, fila: "oferta",
      alb: { eticheta: "A acceptat până la urmă", act: "accepta-tarziu" },
    };
  }
  // Oferta e salvată: pasul e răspunsul clientului, chiar dacă au rămas rânduri afară din ea
  // (testul complet, 26 noiembrie 2026: rândurile „întreabă clientul” țineau lucrarea pe „Verifică”,
  // iar „Clientul a acceptat” nu mai apărea niciodată). Rândurile rămase se spun în propoziție.
  if (s.oferta) return raspunsOferta(s);
  if (s.areCerere && s.deVerificat > 0) {
    const q = s.intrebari ?? 0;
    // Tot ce a rămas e de întrebat clientul: pasul e al lui, iar oferta poate pleca fără rândurile acelea.
    if (q > 0 && q >= s.deVerificat) {
      return {
        text: `Așteaptă răspunsul clientului la ${intrebariText(q)}.`, fila: "cerere",
        primar: { eticheta: "Scrie întrebările", act: "fila", fila: "cerere" },
        ...(s.oferta ? {} : { alb: { eticheta: "Mergi la ofertă", act: "fila" as const, fila: "oferta" as const } }),
      };
    }
    return {
      text: `${pozitiiText(s.deVerificat)} să te uiți${q > 0 ? ` (${q === 1 ? "una e o întrebare" : `${q} sunt întrebări`} pentru client)` : ""}.`,
      fila: "cerere",
      primar: { eticheta: "Verifică", act: "fila", fila: "cerere" },
    };
  }
  if (!s.oferta) {
    return {
      text: "Completează datele ofertei și descarc-o.", fila: "oferta",
      primar: { eticheta: "Mergi la ofertă", act: "fila", fila: "oferta" },
    };
  }
  return raspunsOferta(s);
}

/** Oferta e făcută: ce a răspuns clientul. Rândurile rămase în afara ei se spun, fără să oprească pasul. */
function raspunsOferta(s: StareLucrare): Urmeaza {
  const o = s.oferta!;
  const numar = o.numar ? `Oferta ${o.numar}` : "Oferta";
  const din = o.data ? ` din ${o.data}` : "";
  const afara = s.areCerere && s.deVerificat > 0
    ? ` ${s.deVerificat === 1 ? "O poziție nu e în ea" : `${s.deVerificat}${s.deVerificat % 100 >= 20 ? " de" : ""} poziții nu sunt în ea`}.`
    : "";
  return {
    text: `${numar} e făcută${din}.${afara} Ce a răspuns clientul?`, fila: "oferta",
    primar: { eticheta: "Clientul a acceptat", act: "accepta" },
    alb: { eticheta: "A refuzat", act: "refuza" },
  };
}

/** Ce e gata pe fiecare filă (✓) și de ce nu se poate folosi încă una. */
export function stareFile(s: StareLucrare): Record<FilaLucrare, { gata: boolean; inchisa?: string }> {
  const st = s.santier;
  const faraSantier = s.refuzat ? "Clientul a refuzat oferta." : s.oferta ? "După ce acceptă clientul." : "După ce faci oferta.";
  const faraCerere = "Lucrarea e de dinainte ca cererea să stea în aplicație.";
  return {
    // Cu șantierul pornit, cererea nu mai cere nimic (oferta a plecat): ✓, ca rândul „Urmează”.
    cerere: s.areCerere ? { gata: s.deVerificat === 0 || !!st } : { gata: true, inchisa: faraCerere },
    oferta: s.areCerere ? { gata: !!s.oferta } : { gata: true, inchisa: faraCerere },
    // ✓ când tot materialul e pe șantier, sau când totul e executat: atunci
    // „Urmează” zice „Închide șantierul”, iar ce n-a venit nu mai e de adus
    // (15 noiembrie 2026; înainte fila rămânea fără ✓, cu materiale necomandate).
    materiale: st ? { gata: (st.cuMinus ?? 0) === 0 && ((st.neadus ?? st.deComandat) === 0 || st.progres >= 100) } : { gata: false, inchisa: faraSantier },
    situatii: st ? { gata: st.progres >= 100 } : { gata: false, inchisa: faraSantier },
    inchidere: st ? { gata: !!st.inchis } : { gata: false, inchisa: faraSantier },
  };
}

/* ---------------------------------------------------- Acasă, „De făcut” */

/**
 * O ofertă fără răspuns e pe Acasă din prima zi (15 noiembrie 2026: oamenii
 * firmei uitau ofertele trimise). După 14 zile rândul e marcat și spune să
 * întrebi clientul. Pragul e al nostru (planul UX, Faza 5).
 */
export const ZILE_RASPUNS = 14;

/**
 * Un șantier în lucru fără situație de 30 de zile cere una: situațiile se fac
 * lunar la firmă (decis 15 noiembrie 2026, „Decizii luate” în `docs/plan-ux.md`);
 * fără nicio situație, se numără de la pornirea șantierului.
 */
export const ZILE_SITUATIE = 30;

/** După atâtea zile fără aprobare, situația trimisă e marcată pe Acasă: banii stau până o aprobă. */
export const ZILE_APROBARE = 7;

const ZI_MS = 24 * 60 * 60 * 1000;
/** Zile întregi între două date ISO; o dată lipsă sau stricată dă 0. */
export const zileDe = (de: string | undefined, azi: string): number => {
  const t = de ? Date.parse(de) : NaN;
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((Date.parse(azi) - t) / ZI_MS));
};

const deZile = (n: number): string => (n === 1 ? "de o zi" : `de ${n}${n % 100 >= 20 || n % 100 === 0 ? " de" : ""} zile`);

/**
 * Grupurile de pe Acasă, în ordinea fluxului: ce e de terminat la birou,
 * ofertele care așteaptă clientul, șantierele în lucru, marfa.
 */
export type GrupAcasa = "birou" | "raspuns" | "santiere" | "marfa";

export const GRUPURI_ACASA: { id: GrupAcasa; titlu: string }[] = [
  { id: "birou", titlu: "De terminat la birou" },
  { id: "raspuns", titlu: "Așteaptă răspunsul clientului" },
  { id: "santiere", titlu: "Șantiere în lucru" },
  { id: "marfa", titlu: "Marfă și materiale" },
];

export interface LucruDeFacut {
  /** Pasul din „Urmează” care l-a dat. */
  fel: "verifica" | "intrebari" | "oferta" | "raspuns" | "inchide" | "comanda" | "trimite" | "situatie" | "situatie-inceputa"
    | "situatie-de-trimis" | "aprobare";
  grup: GrupAcasa;
  /** Propoziția din „Urmează”, cu vechimea unde contează. */
  text: string;
  /** Butonul de pe Acasă. */
  buton: string;
  /** Fila lucrării pe care duce butonul. */
  fila: FilaLucrare;
  /** Când butonul duce în afara lucrării (ciornele, la Comenzi). */
  href?: string;
  /** Așteaptă de prea mult: rândul e marcat, cu ce e de făcut. */
  intarziat?: string;
  /** Câte zile așteaptă (ofertele: cele mai vechi întâi). */
  zile?: number;
}

/**
 * Ce a rămas de făcut pe o lucrare, pe Acasă: un rând pe lucrare, din același
 * `urmeaza` ca rândul de pe pagina ei și ca lista Lucrări, deci cele trei spun
 * același lucru. Oferta fără răspuns apare din prima zi, cu vechimea; după
 * `ZILE_RASPUNS` e marcată. Șantierul fără nimic de făcut apare doar când n-a
 * avut situație de `ZILE_SITUATIE`; lucrarea refuzată sau închisă, nimic.
 */
export function deFacutLucrare(s: StareLucrare, azi: string): LucruDeFacut | null {
  const u = urmeaza(s);
  const st = s.santier;
  if (st?.inchis) return null;
  if (st) {
    const g = "santiere" as const;
    if (st.asteapta && !st.asteapta.trimisa) {
      return { fel: "situatie-de-trimis", grup: "birou", text: u.text, buton: "Trimite situația", fila: "situatii" };
    }
    if (st.asteapta?.trimisa) {
      const zile = zileDe(st.asteapta.trimisa, azi);
      return {
        fel: "aprobare", grup: "raspuns", buton: "Notează aprobarea", fila: "situatii", zile,
        text: `Situația nr. ${st.asteapta.nr} așteaptă aprobarea clientului ${zile === 0 ? "de azi" : deZile(zile)}.`,
        ...(zile >= ZILE_APROBARE ? { intarziat: "Întreabă clientul" } : {}),
      };
    }
    if (st.progres >= 100 && (st.cuMinus ?? 0) > 0) return { fel: "comanda", grup: g, text: u.text, buton: "Vezi materialele", fila: "materiale" };
    if (st.progres >= 100) return { fel: "inchide", grup: g, text: u.text, buton: "Închide șantierul", fila: "inchidere" };
    if (st.deComandat > 0) return { fel: "comanda", grup: g, text: u.text, buton: "Comandă ce lipsește", fila: "materiale" };
    if ((st.deTrimis ?? 0) > 0) return { fel: "trimite", grup: g, text: u.text, buton: "Trimite comenzile", fila: "materiale", href: "#/comenzi" };
    if (st.inceputa) return { fel: "situatie-inceputa", grup: g, text: u.text, buton: "Continuă situația", fila: "situatii" };
    const zile = zileDe(st.ultimaSituatie, azi);
    if (zile < ZILE_SITUATIE) return null;
    return {
      fel: "situatie", grup: g, buton: "Fă situația", fila: "situatii", zile,
      text: `${u.text} ${st.ultimaSituatie ? `Nicio situație nouă ${deZile(zile)}.` : ""}`.trim(),
    };
  }
  if (s.refuzat) return null;
  if (!s.oferta && s.areCerere && s.deVerificat > 0 && (s.intrebari ?? 0) >= s.deVerificat) {
    return { fel: "intrebari", grup: "raspuns", text: u.text, buton: "Vezi întrebările", fila: "cerere" };
  }
  if (!s.oferta && s.areCerere && s.deVerificat > 0) {
    return { fel: "verifica", grup: "birou", text: u.text, buton: `Verifică ${s.deVerificat === 1 ? "o poziție" : `${s.deVerificat}${s.deVerificat % 100 >= 20 ? " de" : ""} poziții`}`, fila: "cerere" };
  }
  if (!s.oferta) return { fel: "oferta", grup: "birou", text: u.text, buton: "Termină oferta", fila: "oferta" };
  const zile = zileDe(s.oferta.cand, azi);
  const vechime = zile === 0 ? "Făcută azi." : `Aștepți răspunsul ${deZile(zile)}.`;
  return {
    fel: "raspuns", grup: "raspuns", text: `${u.text} ${vechime}`, buton: "Notează răspunsul", fila: "oferta", zile,
    ...(zile >= ZILE_RASPUNS ? { intarziat: "Întreabă clientul" } : {}),
  };
}

/**
 * Toate rândurile unei lucrări pe Acasă: pasul din „Urmează” și, când pasul e
 * altul (de comandat, de închis), situația începută și nesalvată, care altfel
 * s-ar pierde din vedere.
 */
export function deFacutLucrareToate(s: StareLucrare, azi: string): LucruDeFacut[] {
  const d = deFacutLucrare(s, azi);
  const inc = s.santier && !s.santier.inchis ? s.santier.inceputa : undefined;
  const out = d ? [d] : [];
  if (inc && d?.fel !== "situatie-inceputa") {
    out.push({ fel: "situatie-inceputa", grup: "santiere", text: inceputaText(inc.nr), buton: "Continuă situația", fila: "situatii" });
  }
  return out;
}
