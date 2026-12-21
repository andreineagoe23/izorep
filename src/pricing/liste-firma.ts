/**
 * Listele de prețuri ale firmei, scrise de mână (plan v2, Faza 8, D24, D25):
 * forma de pe fir, verificarea, numărarea schimbărilor și catalogul motorului
 * făcut din ele. Le folosesc serverul (`src/server/liste.ts`), pagina
 * (`web/date.ts`, `web/liste-vizual.ts`) și testele.
 *
 * Pur, fără I/O. Nicio listă nu se inventează aici: una nouă pornește goală sau
 * de la copia alteia, iar prețurile le scrie omul.
 */
import {
  DESTINATII, catalogDePornire,
  type BandaMultiplicator, type CatalogActiv, type Destinatie, type IntrareBandaWrap, type ListaGoluriFoc,
  type ListaPreturi, type ListePeDestinatie, type VersiuneLista,
} from "./lists.js";
import type { MaterialConducta, Sistem, SistemMatrice } from "./types.js";

/** Materialele tarifate din matrice, în ordinea din inventar. */
export const SISTEME_MATRICE: readonly SistemMatrice[] = ["elastomer", "vata_minerala", "tabla", "tabla_inox", "pvc"];
/** Listele care se schimbă pe drumul ăsta. Conlit are drumul lui (`conlit.ts`). */
export const SISTEME_LISTE: readonly Sistem[] = [...SISTEME_MATRICE, "goluri_foc"];

export type ContinutLista = ListaPreturi | ListaGoluriFoc;

/** O listă activă a firmei, cu versiunea ei. */
export interface ListaFirma extends VersiuneLista {
  continut: ContinutLista;
}

/** Răspunsul la `GET /api/liste`. `semn` se schimbă odată cu orice listă (și e în `/api/date`). */
export interface ListeFirma {
  semn: string;
  liste: ListaFirma[];
}

/** O versiune din „Versiunile”: fără conținut, doar câte prețuri are altfel decât cea de dinainte. */
export interface VersiuneVeche {
  /** Null = lista de pornire, care nu e încă în bază. */
  id: string | null;
  cand: string | null;
  cine: string | null;
  activa: boolean;
  /** Pusă la loc dintr-o versiune mai veche. */
  pusaLaLoc: boolean;
  /** Prețuri diferite de versiunea de dinainte; null la prima. */
  schimbate: number | null;
}

/** Ce trimite pagina la salvare: prețurile scrise, sau versiunea de pus la loc. */
export type ListaDeScris =
  /** `id`: al versiunii noi, din pagină. `baza`: versiunea pe care a pornit omul (null = lista de pornire). */
  { id: string; baza: string | null } & ({ continut: ContinutLista } | { versiune: string });

export const esteGoluri = (c: ContinutLista): c is ListaGoluriFoc => c.sistem === "goluri_foc";

/** Lista de pornire (din fișiere) pe un material și un tip de ofertă; lipsă = firma n-a dat-o. */
export function listaDePornire(sistem: Sistem, d: Destinatie): ContinutLista | undefined {
  const c = catalogDePornire();
  if (sistem === "goluri_foc") return d === "rezidential" ? c.goluriFoc : undefined;
  return c.peDestinatie[d][sistem];
}

/** Toate listele de pornire: linkul demo și o firmă care n-a scris încă nimic. */
export function listeDePornire(): ListaFirma[] {
  return DESTINATII.flatMap((destinatie) => SISTEME_LISTE.flatMap((sistem) => {
    const continut = listaDePornire(sistem, destinatie);
    return continut ? [{ sistem, destinatie, versiune: null, cand: null, cine: null, continut }] : [];
  }));
}

/**
 * Catalogul motorului din listele firmei. O listă care lipsește din ele rămâne
 * cea de pornire: motorul nu rămâne niciodată fără un material pe care îl știe.
 */
export function catalogDin(liste: readonly ListaFirma[]): CatalogActiv {
  const pornire = catalogDePornire();
  const gasita = (s: Sistem, d: Destinatie): ContinutLista | undefined =>
    liste.find((l) => l.sistem === s && l.destinatie === d)?.continut ?? listaDePornire(s, d);
  const peDestinatie: ListePeDestinatie = { rezidential: {}, industrial: {}, rafinarie: {} };
  for (const d of DESTINATII) {
    for (const s of SISTEME_MATRICE) {
      const l = gasita(s, d);
      if (l && !esteGoluri(l)) peDestinatie[d][s] = l;
    }
  }
  const goluri = gasita("goluri_foc", "rezidential");
  return {
    peDestinatie,
    goluriFoc: goluri && esteGoluri(goluri) ? goluri : pornire.goluriFoc,
    versiuni: liste.map(({ sistem, destinatie, versiune, cand, cine }) => ({ sistem, destinatie, versiune, cand, cine })),
  };
}

/* ---------------------------------------------------------- verificarea */

/** Peste atât nu e un preț pe metru, pe m² sau pe bucată, ci o virgulă uitată. */
export const PRET_MAXIM = 10_000;
/** Un cot sau o pompă nu costă de o sută de ori prețul pe metru. */
export const FACTOR_MAXIM = 100;

export const FACTORI = [
  "manseta", "cot_teu_reductie", "robinet_vana_flansa_contor", "flansa_robinet_contor_distribuitor",
  "pompa_filtru_distribuitor", "pompa_filtru_vana23",
] as const satisfies readonly Exclude<keyof BandaMultiplicator, "band" | "ml">[];

class Gresit extends Error {}
const cere = (bine: boolean, mesaj: string): void => { if (!bine) throw new Gresit(mesaj); };
const obiect = (x: unknown, mesaj: string): Record<string, unknown> => {
  cere(typeof x === "object" && x !== null && !Array.isArray(x), mesaj);
  return x as Record<string, unknown>;
};
const lista = (x: unknown, maxim: number, mesaj: string): unknown[] => {
  cere(Array.isArray(x) && x.length <= maxim, mesaj);
  return x as unknown[];
};
const cifra = (n: number): string => String(n).replace(".", ",");
const pret = (v: unknown, unde: string): number => {
  cere(typeof v === "number" && Number.isFinite(v) && v > 0 && v <= PRET_MAXIM,
    `Prețul la ${unde} trebuie să fie un număr mai mare ca 0 și cel mult ${PRET_MAXIM}. Lasă gol ce nu se ofertează.`);
  return v as number;
};
const marime = (v: unknown, maxim: number, ce: string): number => {
  cere(typeof v === "number" && Number.isFinite(v) && v > 0 && v <= maxim, `${ce} trebuie să fie un număr între 0 și ${maxim}.`);
  return v as number;
};
const text = (v: unknown, ce: string): string => {
  cere(typeof v === "string" && v.trim() !== "" && v.length <= 500, `Lipsește ${ce}.`);
  return v as string;
};
const crescator = (v: readonly number[]): boolean => v.every((x, i) => i === 0 || x > v[i - 1]!);

const CHEIE = /^(\d{1,4}(?:\.\d{1,3})?)\|(-|\d{1,3}(?:\.\d{1,3})?)$/;

function matrice(sistem: SistemMatrice, x: Record<string, unknown>): ListaPreturi {
  const grosimi = lista(x["grosimi_mm"], 40, "Grosimile listei nu sunt scrise bine.")
    .map((g) => marime(g, 1000, "Grosimea"));
  cere(crescator(grosimi), "Grosimile trebuie să fie diferite, în ordine crescătoare.");
  cere(sistem === "pvc" ? grosimi.length === 0 : grosimi.length > 0,
    sistem === "pvc" ? "PVC-ul nu are grosimi." : "Lista nu are nicio grosime.");

  const brute = Object.entries(obiect(x["cells"], "Lista nu are prețuri."));
  cere(brute.length > 0, "Scrie cel puțin un preț în listă.");
  cere(brute.length <= 5000, "Lista are prea multe prețuri.");
  const cells: Record<string, number> = {};
  for (const [k, v] of brute) {
    const m = CHEIE.exec(k);
    cere(m !== null, `„${k.slice(0, 30)}” nu e un diametru cu o grosime.`);
    const d = marime(Number(m![1]), 5000, "Diametrul");
    const g = m![2] === "-" ? null : Number(m![2]);
    cere(sistem === "pvc" ? g === null : g !== null && grosimi.includes(g), `Grosimea de la ø${cifra(d)} nu e printre grosimile listei.`);
    // Cheia așa cum o caută motorul: „600|1”, nu „600|1.0”, cum o au fișierele tablei la
    // ø600–710. Scrisă altfel, prețul s-ar vedea în tabel și nu s-ar aplica.
    const cheie = `${d}|${g ?? "-"}`;
    cere(cells[cheie] === undefined, `ø${cifra(d)} apare de două ori la aceeași grosime.`);
    cells[cheie] = pret(v, `ø${cifra(d)}${g === null ? "" : `, ${cifra(g)} mm`}`);
  }

  const per_mp: Record<string, number> = {};
  for (const [k, v] of Object.entries(obiect(x["per_mp"], "Prețurile pe m² nu sunt scrise bine."))) {
    const g = Number(k);
    cere(k.trim() !== "" && grosimi.includes(g) && per_mp[String(g)] === undefined, "Prețul pe m² e la o grosime care nu e în listă.");
    per_mp[String(g)] = pret(v, `m², ${cifra(g)} mm`);
  }

  let sus = 0;
  const multiplicatori = lista(x["multiplicatori"], 30, "Tabelul pentru coturi și robineți nu e scris bine.").map((b) => {
    const r = obiect(b, "Tabelul pentru coturi și robineți nu e scris bine.");
    const [de, pana] = lista(r["band"], 2, "Diametrele din tabelul pentru coturi nu sunt scrise bine.") as [number, number];
    cere(Number.isFinite(de) && Number.isFinite(pana) && de > sus && pana >= de,
      "Diametrele din tabelul pentru coturi trebuie să crească și să nu se suprapună.");
    sus = pana;
    cere(r["ml"] === 1, "Prețul pe metru e întotdeauna o dată prețul din listă.");
    const out: BandaMultiplicator = { band: [de, pana], ml: 1 };
    for (const f of FACTORI) {
      const v = r[f];
      if (v === undefined) continue;
      cere(v === null || (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= FACTOR_MAXIM),
        `De câte ori prețul pe metru, la ø${cifra(de)}: un număr mai mare ca 0 și cel mult ${FACTOR_MAXIM}, sau gol.`);
      out[f] = v as number | null;
    }
    return out;
  });
  cere(multiplicatori.length > 0, "Lipsește tabelul pentru coturi și robineți.");

  return {
    sistem, denumire: text(x["denumire"], "denumirea listei"), contine: text(x["contine"], "ce conține prețul"),
    moneda: "EUR", grosimi_mm: grosimi, cells, per_mp, multiplicatori,
  };
}

function goluri(x: Record<string, unknown>): ListaGoluriFoc {
  const praguri = lista(x["praguri_suprafata"], 50, "Pragurile golurilor nu sunt scrise bine.").map((p) => {
    const r = obiect(p, "Pragurile golurilor nu sunt scrise bine.");
    const mp = marime(r["pana_la_mp"], 100, "Suprafața golului");
    return { pana_la_mp: mp, pret_buc: pret(r["pret_buc"], `golul până la ${cifra(mp)} m²`) };
  });
  cere(praguri.length > 0 && crescator(praguri.map((p) => p.pana_la_mp)), "Pragurile golurilor trebuie să crească.");

  const bandaBruta = obiect(x["banda_wrap"], "Tabelele benzii WRAP nu sunt scrise bine.");
  const banda = (m: MaterialConducta, conducta: string): IntrareBandaWrap[] => {
    const randuri = lista(bandaBruta[m], 200, "Tabelele benzii WRAP nu sunt scrise bine.").map((b) => {
      const r = obiect(b, "Tabelele benzii WRAP nu sunt scrise bine.");
      const d = marime(r["diametru"], 5000, "Diametrul");
      const obs = r["obs"] ?? "";
      cere(typeof obs === "string" && obs.length <= 300, "Observația e prea lungă.");
      return { diametru: d, pret: pret(r["pret"], `banda WRAP pe ${conducta}, ø${cifra(d)}`), obs: obs as string };
    });
    cere(crescator(randuri.map((b) => b.diametru)), "Diametrele benzii WRAP trebuie să fie diferite, în ordine crescătoare.");
    return randuri;
  };
  const colier = lista(x["colier_promastop"], 200, "Tabelul colierelor nu e scris bine.").map((c) => {
    const r = obiect(c, "Tabelul colierelor nu e scris bine.");
    const d = marime(r["diametru"], 5000, "Diametrul");
    return {
      diametru: d,
      pret_urcare_1colier: pret(r["pret_urcare_1colier"], `colierul ø${cifra(d)}, urcare`),
      pret_orizontal_2coliere: pret(r["pret_orizontal_2coliere"], `colierul ø${cifra(d)}, orizontal`),
    };
  });
  cere(crescator(colier.map((c) => c.diametru)), "Diametrele colierelor trebuie să fie diferite, în ordine crescătoare.");
  return {
    sistem: "goluri_foc", denumire: text(x["denumire"], "denumirea listei"), contine: text(x["contine"], "ce conține prețul"),
    moneda: "EUR", regula: text(x["regula"], "regula prețului"), praguri_suprafata: praguri,
    peste_1mp_pret_pe_mp: pret(x["peste_1mp_pret_pe_mp"], "golurile mai mari"),
    banda_wrap: { plastic: banda("plastic", "plastic"), otel: banda("otel", "oțel") }, colier_promastop: colier,
  };
}

/**
 * Lista scrisă de om, verificată și curățată: doar câmpurile știute, cheile în
 * forma pe care o caută motorul. Altfel, ce nu e bun, în cuvintele ecranului.
 */
export function verificaLista(sistem: Sistem, d: Destinatie, x: unknown): { lista: ContinutLista } | { problema: string } {
  try {
    const o = obiect(x, "Lista nu e scrisă.");
    cere(o["sistem"] === sistem, "Lista e a altui material.");
    cere(o["moneda"] === "EUR", "Prețurile din liste sunt în euro.");
    // Închiderile la foc au o singură listă; pe industrial oferta adaugă procentul firmei (`goluri-foc.ts`).
    cere(sistem !== "goluri_foc" || d === "rezidential", "Închiderile de goluri la foc au o singură listă, pentru toate tipurile de ofertă.");
    return { lista: sistem === "goluri_foc" ? goluri(o) : matrice(sistem, o) };
  } catch (e) {
    if (e instanceof Gresit) return { problema: e.message };
    throw e;
  }
}

/* ---------------------------------------------------- lista nouă, diferențe */

/** Denumirea fără tipul ofertei: „… (jachetare, industrial)” → „… (jachetare)”. */
const faraTip = (d: string): string => d.replace(/\s*\((?:rezidential|industrial|rafinarie)\)$/, "").replace(/, (?:rezidential|industrial|rafinarie)\)$/, ")");

/** O listă nouă, cu prețurile alteia, de schimbat de om. */
export function copiaListei(l: ListaPreturi, d: Destinatie): ListaPreturi {
  const c = structuredClone(l);
  return { ...c, denumire: d === "rezidential" ? faraTip(l.denumire) : `${faraTip(l.denumire)} (${d})` };
}

/**
 * O listă nouă, goală: aceleași diametre și grosimi ca lista dată (sunt țevile
 * și produsele, nu prețurile), dar niciun preț și niciun coeficient. Diametrele
 * le ține apelantul: o listă fără prețuri n-are unde să le scrie.
 */
export function listaGoala(l: ListaPreturi, d: Destinatie): ListaPreturi {
  const c = copiaListei(l, d);
  return {
    ...c, cells: {}, per_mp: {},
    multiplicatori: c.multiplicatori.map((b) => ({
      band: b.band, ml: 1, ...Object.fromEntries(FACTORI.filter((f) => f in b).map((f) => [f, null])),
    })),
  };
}

/** Fiecare preț și coeficient din listă, cu o cheie stabilă; golurile lipsesc. */
export function preturiDin(c: ContinutLista): Map<string, number> {
  const out = new Map<string, number>();
  if (esteGoluri(c)) {
    for (const p of c.praguri_suprafata) out.set(`gol|${p.pana_la_mp}`, p.pret_buc);
    out.set("gol|peste", c.peste_1mp_pret_pe_mp);
    for (const m of ["plastic", "otel"] as const) for (const b of c.banda_wrap[m]) out.set(`banda|${m}|${b.diametru}`, b.pret);
    for (const k of c.colier_promastop) {
      out.set(`colier|${k.diametru}|1`, k.pret_urcare_1colier);
      out.set(`colier|${k.diametru}|2`, k.pret_orizontal_2coliere);
    }
    return out;
  }
  for (const [k, v] of Object.entries(c.cells)) out.set(`ml|${k.split("|").map((x) => (x === "-" ? x : Number(x))).join("|")}`, v);
  for (const [k, v] of Object.entries(c.per_mp)) out.set(`mp|${Number(k)}`, v);
  for (const b of c.multiplicatori) for (const f of FACTORI) if (typeof b[f] === "number") out.set(`ori|${b.band[0]}|${f}`, b[f] as number);
  return out;
}

/** Câte prețuri diferă între două versiuni: schimbate, adăugate sau scoase. */
export function catePreturiSchimbate(a: ContinutLista, b: ContinutLista): number {
  const x = preturiDin(a);
  const y = preturiDin(b);
  return [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k)).length;
}
