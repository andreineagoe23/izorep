/**
 * Paginile carnetului puse in ordine, cu locul dus de la o pagina la alta.
 *
 * Regula lui Adrian (22 decembrie 2026): o pagina are locul, tipul si grosimea
 * izolatiei si numarul paginii („PROMENADA AMERO / PARTER (VT 30)”, ③). Pagina
 * fara antet continua locul si izolatia paginii de dinainte (②, ④, ⑤ pe pozele
 * lui). Un loc nou scris fara izolatie o ia de la locul de dinainte („izolația
 * luată de la Parter”), fara sa opreasca randul. Un loc care reapare mai tarziu
 * („etaj 1” pe pagina 8, cand omul si-a adus aminte) se uneste cu cel de la inceput.
 *
 * Totul e aici, in cod, nu in model: modelul spune doar ce scrie pe pagina
 * (numarul, anteturile, termenii fara antet cu zona null). Ordinea e cifra
 * incercuita; fara ea, ordinea in care au fost incarcate pozele. Se poate rula
 * oricand din nou (omul schimba numarul unei pagini): randurile continuate si
 * straturile mostenite sunt marcate pe rand si se socotesc din nou.
 */
import { FARA_ZONA, cheieElement, type RandSantier } from "./agrega.js";
import { cheieLoc, numeLoc } from "./loc.js";
import type { AntetPagina, Izolatie, Jacheta } from "./schema.js";

export interface PaginaCuLoc {
  id: string;
  /** Cifra incercuita, citita sau scrisa de om; null sau lipsa = nu se stie. */
  numar?: number | null;
  /** Anteturile citite de model; lipsesc pe paginile de dinainte de 22 decembrie 2026. */
  antete?: AntetPagina[];
  randuri: RandSantier[];
}

interface Straturi { izolatie: Izolatie | null; grosime_mm: number | null; jacheta: Jacheta | null }

const areStraturi = (s: Straturi): boolean => s.izolatie !== null || s.jacheta !== null;
const faraStraturi = (r: Straturi): boolean => r.izolatie === null && r.jacheta === null && r.grosime_mm === null;
const cheieStraturi = (s: Straturi): string => `${s.izolatie ?? "-"}|${s.grosime_mm ?? "-"}|${s.jacheta ?? "-"}`;

/**
 * Paginile in ordinea carnetului, fara sa schimbe lista primita. Cu numar: dupa
 * numar. Fara numar: imediat dupa pagina incarcata inaintea ei, deci un teanc
 * fara numere ramane in ordinea incarcarii.
 */
export function inOrdine<T extends PaginaCuLoc>(pagini: readonly T[]): T[] {
  let ultima = 0;
  const chei = pagini.map((p, i) => {
    const k = p.numar != null && p.numar > 0 ? p.numar : ultima + 0.001 * (i + 1);
    ultima = k;
    return { p, k, i };
  });
  return chei.sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.p);
}

/** Ce s-a legat pe o pagina, pentru ecran: „Pagina 2 · Etaj 1 (continuat de pe pagina 1)”. */
export interface LegaturaPagina {
  id: string;
  /** Locurile paginii, in ordinea in care apar pe ea. */
  locuri: string[];
  /** Locul dus de pe pagina de dinainte, pe randurile fara antet; null cand pagina incepe cu antet. */
  continuat: { loc: string; dePe: PaginaCuLoc } | null;
  /** Locurile de la care s-au luat straturi pentru un loc scris fara izolatie. */
  straturiDeLa: { loc: string; de: string }[];
  /** Randurile paginii s-au schimbat acum (loc sau straturi): pagina trebuie verificata din nou. */
  schimbata: boolean;
}

/**
 * Leaga locurile peste pagini si pune straturile lipsa. Schimba randurile pe
 * loc (zona, straturile, marcajele) si spune, pe pagina, ce a facut.
 */
export function continuaLocurile(pagini: readonly PaginaCuLoc[]): LegaturaPagina[] {
  const ordonate = inOrdine(pagini);
  // 1. Straturile fiecarui loc: din antet, altfel cele mai dese pe randurile lui care si le scriu.
  const dinAntet = new Map<string, Straturi>();
  const numarate = new Map<string, Map<string, { s: Straturi; n: number }>>();
  for (const p of ordonate) {
    for (const a of p.antete ?? []) {
      const k = cheieLoc(a.zona);
      if (k && areStraturi(a) && !dinAntet.has(k)) dinAntet.set(k, { izolatie: a.izolatie, grosime_mm: a.grosime_mm, jacheta: a.jacheta });
    }
    for (const r of p.randuri) {
      if (r.zona_continuata || r.straturi_de_la !== undefined || !areStraturi(r) || r.zona === FARA_ZONA) continue;
      const k = cheieLoc(r.zona);
      const m = numarate.get(k) ?? new Map<string, { s: Straturi; n: number }>();
      const c = cheieStraturi(r);
      m.set(c, { s: { izolatie: r.izolatie, grosime_mm: r.grosime_mm, jacheta: r.jacheta }, n: (m.get(c)?.n ?? 0) + 1 });
      numarate.set(k, m);
    }
  }
  /** Straturile locului si de unde vin: locul insusi sau altul (mostenit). */
  const straturiLoc = new Map<string, { s: Straturi; de: string }>();
  const propriiAle = (k: string, nume: string): { s: Straturi; de: string } | undefined => {
    const a = dinAntet.get(k);
    if (a) return { s: a, de: nume };
    const m = numarate.get(k);
    if (!m) return undefined;
    const cel = [...m.values()].sort((x, y) => y.n - x.n)[0]!;
    return { s: cel.s, de: nume };
  };

  // 2. In ordinea paginilor: locul curent, cel de dinainte, straturile locurilor noi.
  let curent: { k: string; nume: string } | null = null;
  let paginaCurenta: PaginaCuLoc | null = null;
  const out: LegaturaPagina[] = [];
  const intraIn = (nume: string): void => {
    const k = cheieLoc(nume);
    if (!k) return;
    if (!straturiLoc.has(k)) {
      const proprii = propriiAle(k, nume);
      // Loc nou fara izolatie scrisa: a locului de dinainte (Adrian: „de dinainte, de la parter”).
      const deLa = proprii ?? (curent ? straturiLoc.get(curent.k) : undefined);
      if (deLa) straturiLoc.set(k, deLa);
    }
    curent = { k, nume: numeLoc(nume) };
  };

  for (const p of ordonate) {
    const inainte = JSON.stringify(p.randuri.map((r) => [r.zona, r.izolatie, r.grosime_mm, r.jacheta]));
    const leg: LegaturaPagina = { id: p.id, locuri: [], continuat: null, straturiDeLa: [], schimbata: false };
    const deContinuat = p.randuri.filter((r) => r.zona_continuata || r.zona === FARA_ZONA);
    if (deContinuat.length > 0) {
      const c = curent as { k: string; nume: string } | null;
      for (const r of deContinuat) { r.zona = c ? c.nume : FARA_ZONA; r.zona_continuata = true; }
      if (c && paginaCurenta) leg.continuat = { loc: c.nume, dePe: paginaCurenta };
      if (c) leg.locuri.push(c.nume);
    }
    // Locurile scrise pe pagina, in ordinea lor: anteturile, apoi ce au randurile (paginile vechi n-au anteturi).
    const scrise = [...(p.antete ?? []).map((a) => numeLoc(a.zona)),
      ...p.randuri.filter((r) => !r.zona_continuata && r.zona !== FARA_ZONA).map((r) => r.zona)].filter(Boolean);
    for (const nume of scrise) {
      if (!leg.locuri.some((x) => cheieLoc(x) === cheieLoc(nume))) leg.locuri.push(numeLoc(nume));
      intraIn(nume);
    }
    // 3. Straturile randurilor care nu si le scriu.
    for (const r of p.randuri) {
      if (r.zona === FARA_ZONA) continue;
      if (r.straturi_de_la === undefined && !faraStraturi(r)) continue;
      const loc = straturiLoc.get(cheieLoc(r.zona));
      if (!loc) {
        if (r.straturi_de_la !== undefined) { r.izolatie = null; r.grosime_mm = null; r.jacheta = null; delete r.straturi_de_la; }
        continue;
      }
      r.izolatie = loc.s.izolatie;
      r.grosime_mm = loc.s.izolatie ? loc.s.grosime_mm : null;
      r.jacheta = loc.s.jacheta;
      r.straturi_de_la = loc.de;
      if (cheieLoc(loc.de) !== cheieLoc(r.zona) && !leg.straturiDeLa.some((x) => cheieLoc(x.loc) === cheieLoc(r.zona))) {
        leg.straturiDeLa.push({ loc: r.zona, de: loc.de });
      }
    }
    leg.schimbata = JSON.stringify(p.randuri.map((r) => [r.zona, r.izolatie, r.grosime_mm, r.jacheta])) !== inainte;
    if (p.randuri.length > 0 || (p.antete ?? []).length > 0) paginaCurenta = p;
    out.push(leg);
  }
  // Ordinea primita, ca ecranul sa le gaseasca dupa id.
  return pagini.map((p) => out.find((x) => x.id === p.id)!);
}

/** „1–3, 7”: numerele paginilor, cu intervalele strânse. */
export function intervalePagini(numere: readonly number[]): string {
  const n = [...new Set(numere)].sort((a, b) => a - b);
  const parti: string[] = [];
  for (let i = 0; i < n.length; i++) {
    let j = i;
    while (j + 1 < n.length && n[j + 1] === n[j]! + 1) j++;
    parti.push(j > i ? `${n[i]}–${n[j]}` : `${n[i]}`);
    i = j;
  }
  return parti.join(", ");
}

/** Un rand al rezumatului: acelasi element pe acelasi loc, de pe toate paginile. */
export interface RandRezumat {
  cheie: string;
  /** Un rand-model, pentru dimensiune, piesa si straturi. */
  rand: RandSantier;
  cantitate: number;
  /** Randurile de pe pagini care s-au adunat aici: valoarea se socoteste pe ele. */
  surse: RandSantier[];
}

export interface LocRezumat {
  loc: string;
  /** Numerele paginilor; paginile fara numar se numara separat. */
  pagini: number[];
  faraNumar: number;
  /** Straturile luate de la alt loc: „izolația luată de la Parter”. */
  straturiDeLa: string[];
  randuri: RandRezumat[];
}

/**
 * Ce s-a masurat, pe fiecare loc, peste toate paginile: locurile in ordinea in
 * care apar in carnet, randurile unite pe element. Fara bani: valoarea o pune
 * ecranul, din ce stie el (planul la situatie, listele la oferta).
 */
export function rezumatLocuri(pagini: readonly PaginaCuLoc[]): LocRezumat[] {
  const locuri = new Map<string, LocRezumat>();
  /** Paginile fara numar deja numarate pe fiecare loc. */
  const faraNumar = new Map<string, Set<string>>();
  for (const p of inOrdine(pagini)) {
    for (const r of p.randuri) {
      if (!(r.cantitate > 0)) continue;
      const k = r.zona === FARA_ZONA ? "" : cheieLoc(r.zona);
      const l = locuri.get(k) ?? { loc: r.zona, pagini: [], faraNumar: 0, straturiDeLa: [], randuri: [] };
      locuri.set(k, l);
      const cine = p.numar != null && p.numar > 0 ? p.numar : null;
      if (cine !== null) { if (!l.pagini.includes(cine)) l.pagini.push(cine); }
      else {
        const v = faraNumar.get(k) ?? new Set<string>();
        if (!v.has(p.id)) { v.add(p.id); l.faraNumar++; }
        faraNumar.set(k, v);
      }
      if (r.straturi_de_la && cheieLoc(r.straturi_de_la) !== k && !l.straturiDeLa.includes(r.straturi_de_la)) l.straturiDeLa.push(r.straturi_de_la);
      const ce = cheieElement(r);
      const x = l.randuri.find((y) => y.cheie === ce);
      if (x) { x.cantitate = Math.round((x.cantitate + r.cantitate) * 100) / 100; x.surse.push(r); }
      else l.randuri.push({ cheie: ce, rand: r, cantitate: r.cantitate, surse: [r] });
    }
  }
  return [...locuri.values()];
}
