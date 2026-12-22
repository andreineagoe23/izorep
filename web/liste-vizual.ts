/**
 * Setări › Liste de prețuri (plan v2, Faza 8): o listă ca tabel ø × grosime, cu
 * prețurile scrise direct în celule, ca în Excel. Pur, fără DOM: îl desenează
 * `web/ecrane/preturi.ts` și îl țin testele.
 *
 * Cât scrie omul, prețurile stau într-o ciornă, pe cheile din `preturiDin`
 * (`ml|22|40`, `mp|40`, `ori|18|manseta`, `banda|otel|60`): o cheie care lipsește
 * e o căsuță goală, adică „nu se ofertează”, niciodată 0.
 */
import { DESTINATII, diametreDin, type Destinatie, type ListaGoluriFoc, type ListaPreturi } from "../src/pricing/lists.js";
import {
  FACTORI, PRET_MAXIM, SISTEME_LISTE, copiaListei, esteGoluri, listaGoala, preturiDin, verificaLista,
  type ContinutLista, type ListaFirma, type VersiuneVeche,
} from "../src/pricing/liste-firma.js";
import type { Sistem } from "../src/pricing/types.js";
import { celulaNumar, numarInCelula, numarScris } from "./celula.js";
import { cate, esc, nota, nr, stare, tabel } from "./ecrane/tip.js";
import { candScris } from "./preturi-oferta.js";

export const TIP: Record<Destinatie, string> = { rezidential: "Rezidențial", industrial: "Industrial", rafinarie: "Rafinărie" };
/** Filele de sus: listele pe material, apoi cele două liste de protecție la foc (`conlit-vizual.ts`). */
export type FilaPreturi = Sistem | "conlit" | "pirorock";
/** Listele de protecție la foc: un singur card, fără tip de ofertă. */
export const esteListaFoc = (f: FilaPreturi): f is "conlit" | "pirorock" => f === "conlit" || f === "pirorock";

export const NUME_LISTA: Record<FilaPreturi, string> = {
  elastomer: "Elastomer", vata_minerala: "Vată minerală", tabla: "Tablă aluminiu", tabla_inox: "Tablă inox", pvc: "PVC",
  goluri_foc: "Goluri la foc", conlit: "Conlit", pirorock: "Pirorock",
};

/** Tabelele în care se poate adăuga un diametru, și grosimile listei. */
export type Tabel = "ml" | "plastic" | "otel" | "colier" | "grosimi";

export interface Ciorna {
  /** Id-ul versiunii care iese din ea: retrimisă, nu se dublează. Altul la fiecare schimbare. */
  id: string;
  /** Versiunea de pe care a pornit omul; null = lista de pornire, sau una nouă. */
  baza: string | null;
  /** Lista e nouă: încă nu există nimic pe materialul și tipul ăsta. */
  noua: boolean;
  /** Lista de pe care s-a pornit: denumirile, benzile, pragurile, observațiile. */
  schelet: ContinutLista;
  start: ReadonlyMap<string, number>;
  valori: Map<string, number>;
  /** Rândurile arătate, și cele golite de om: altfel ar dispărea de sub cursor. */
  randuri: Record<Tabel, number[]>;
}

const crescator = (v: Iterable<number>): number[] => [...new Set(v)].sort((a, b) => a - b);

function randuriDin(l: ContinutLista): Record<Tabel, number[]> {
  if (esteGoluri(l)) {
    return {
      ml: [], grosimi: [], plastic: l.banda_wrap.plastic.map((b) => b.diametru), otel: l.banda_wrap.otel.map((b) => b.diametru),
      colier: l.colier_promastop.map((c) => c.diametru),
    };
  }
  return { ml: diametreDin(l), grosimi: crescator(l.grosimi_mm), plastic: [], otel: [], colier: [] };
}

export function ciornaDin(l: ListaFirma, id: string): Ciorna {
  const start = preturiDin(l.continut);
  return { id, baza: l.versiune, noua: false, schelet: l.continut, start, valori: new Map(start), randuri: randuriDin(l.continut) };
}

/** O listă nouă, de la prețurile altui tip de ofertă sau goală (cu aceleași diametre și grosimi). */
export function ciornaNoua(sursa: ListaPreturi, d: Destinatie, goala: boolean, id: string): Ciorna {
  const l = goala ? listaGoala(sursa, d) : copiaListei(sursa, d);
  return { id, baza: null, noua: true, schelet: l, start: preturiDin(l), valori: preturiDin(l), randuri: randuriDin(sursa) };
}

/**
 * Ce a scris omul într-o celulă. Text gol = prețul pleacă din listă. Întoarce
 * „neschimbat” când nu e nimic de refăcut, sau de ce nu merge valoarea.
 */
export function scrieInCiorna(c: Ciorna, cheie: string, text: string, id: () => string): "schimbat" | "neschimbat" | { problema: string } {
  const vechi = c.valori.get(cheie);
  if (text.trim() === "") {
    if (vechi === undefined) return "neschimbat";
    c.valori.delete(cheie);
    c.id = id();
    return "schimbat";
  }
  const n = numarScris(text);
  if (n === 0) return { problema: "0 nu e un preț. Lasă căsuța goală dacă nu se ofertează." };
  if (n === null || n < 0 || n > PRET_MAXIM) return { problema: "Scrie un număr mai mare ca 0, de exemplu 12,50, sau lasă gol." };
  // Celula arată trei zecimale, lista are și șase: valoarea rămasă cum se vede nu e o schimbare.
  const start = c.start.get(cheie);
  const nou = start !== undefined && numarInCelula(start) === numarInCelula(n) ? start : n;
  if (nou === vechi) return "neschimbat";
  c.valori.set(cheie, nou);
  c.id = id();
  return "schimbat";
}

/** Un diametru sau o grosime în plus, goală până îi scrie omul prețurile. Întoarce problema, sau null. */
export function adaugaRand(c: Ciorna, t: Tabel, text: string): string | null {
  const n = numarScris(text);
  const ce = t === "grosimi" ? "Grosimea" : "Diametrul";
  if (n === null || n <= 0 || n > (t === "grosimi" ? 999 : 5000)) return `${ce} trebuie să fie un număr de milimetri.`;
  if (c.randuri[t].includes(n)) return `${ce} ${numarInCelula(n)} e deja în tabel.`;
  c.randuri[t] = crescator([...c.randuri[t], n]);
  return null;
}

const cheiSchimbate = (c: Ciorna): string[] =>
  [...new Set([...c.start.keys(), ...c.valori.keys()])].filter((k) => c.start.get(k) !== c.valori.get(k));

export const cateSchimbate = (c: Ciorna): number => cheiSchimbate(c).length;

/** Are ce salva: prețuri schimbate, sau o listă care încă nu există. */
export const eNesalvata = (c: Ciorna): boolean => c.noua || cateSchimbate(c) > 0;

/** Lista de trimis, din ciornă: rândurile fără preț lipsesc din ea. */
export function listaDinCiorna(c: Ciorna, sistem: Sistem, d: Destinatie): { lista: ContinutLista } | { problema: string } {
  const v = c.valori;
  if (esteGoluri(c.schelet)) {
    const s = c.schelet;
    for (const p of s.praguri_suprafata) {
      if (!v.has(`gol|${p.pana_la_mp}`)) {
        return { problema: `Scrie prețul golului până la ${nr(p.pana_la_mp, 2)} m²: fără el, golurile acestea ar lua prețul pragului următor.` };
      }
    }
    if (!v.has("gol|peste")) return { problema: "Scrie prețul pe m² al golurilor mari." };
    for (const k of c.randuri.colier) {
      if (v.has(`colier|${k}|1`) !== v.has(`colier|${k}|2`)) return { problema: `Colierul ø${numarInCelula(k)}: scrie ambele prețuri sau niciunul.` };
    }
    const obs = (m: "plastic" | "otel", k: number): string => s.banda_wrap[m].find((b) => b.diametru === k)?.obs ?? "";
    const banda = (m: "plastic" | "otel"): ListaGoluriFoc["banda_wrap"]["otel"] => c.randuri[m]
      .filter((k) => v.has(`banda|${m}|${k}`)).map((k) => ({ diametru: k, pret: v.get(`banda|${m}|${k}`)!, obs: obs(m, k) }));
    return verificaLista(sistem, d, {
      ...s,
      praguri_suprafata: s.praguri_suprafata.map((p) => ({ ...p, pret_buc: v.get(`gol|${p.pana_la_mp}`) })),
      peste_1mp_pret_pe_mp: v.get("gol|peste"),
      banda_wrap: { plastic: banda("plastic"), otel: banda("otel") },
      colier_promastop: c.randuri.colier.filter((k) => v.has(`colier|${k}|1`))
        .map((k) => ({ diametru: k, pret_urcare_1colier: v.get(`colier|${k}|1`), pret_orizontal_2coliere: v.get(`colier|${k}|2`) })),
    });
  }
  const s = c.schelet;
  const cu = (prefix: string): [string, number][] =>
    [...v].filter(([k]) => k.startsWith(`${prefix}|`)).map(([k, n]) => [k.slice(prefix.length + 1), n]);
  // O grosime adăugată și rămasă fără niciun preț nu intră: ar fi o coloană goală în listă.
  const folosite = new Set([...s.grosimi_mm, ...cu("ml").map(([k]) => Number(k.split("|")[1])), ...cu("mp").map(([k]) => Number(k))]);
  return verificaLista(sistem, d, {
    ...s, grosimi_mm: c.randuri.grosimi.filter((g) => folosite.has(g)),
    cells: Object.fromEntries(cu("ml")), per_mp: Object.fromEntries(cu("mp")),
    multiplicatori: s.multiplicatori.map((b) => ({
      band: b.band, ml: b.ml, ...Object.fromEntries(FACTORI.filter((f) => f in b).map((f) => [f, v.get(`ori|${b.band[0]}|${f}`) ?? null])),
    })),
  });
}

/* ------------------------------------------------------------- marcajul */

const FACTOR: Record<(typeof FACTORI)[number], string> = {
  manseta: "Manșetă",
  cot_teu_reductie: "Cot / teu / reducție",
  robinet_vana_flansa_contor: "Robinet / vană / flanșă / contor",
  flansa_robinet_contor_distribuitor: "Flanșă / robinet / contor / distribuitor",
  pompa_filtru_distribuitor: "Pompă / filtru / distribuitor",
  pompa_filtru_vana23: "Pompă / filtru / vană cu 2–3 căi",
};

/** Căsuța unui preț. `coloana` duce Enter pe rândul de dedesubt, ca în Excel. */
function casuta(c: Ciorna, cheie: string, coloana: string, eticheta: string, poate: boolean, gol = "—"): string {
  const v = c.valori.get(cheie) ?? null;
  if (!poate) return `<td class="n${v === null ? " gol" : ""}" title="${esc(eticheta)}">${v === null ? esc(gol) : esc(numarInCelula(v))}</td>`;
  const inainte = c.start.get(cheie);
  const schimbat = inainte !== c.valori.get(cheie);
  return `<td class="n">${celulaNumar({
    ed: coloana, valoare: v, eticheta, gol, schimbat, date: { k: cheie },
    inainte: inainte === undefined ? "Înainte: gol, nu se oferta" : `Înainte: ${numarInCelula(inainte)}`,
  })}</td>`;
}

const adauga = (t: Tabel, eticheta: string, poate: boolean): string => (poate
  ? `<form class="lista-adauga" data-adauga="${t}"><label>${esc(eticheta)}
      <input name="mm" type="text" inputmode="decimal" autocomplete="off" placeholder="mm" /></label>
      <button type="submit" class="secundar">Adaugă</button></form>`
  : "");

function tabelMatrice(c: Ciorna, poate: boolean): string {
  const grosimi = c.randuri.grosimi;
  // PVC-ul n-are grosimi: o singură coloană, cu cheia „ø|-”.
  const coloane = grosimi.length ? grosimi.map((g) => ({ g: String(g), titlu: `${numarInCelula(g)} mm` })) : [{ g: "-", titlu: "€ / ml" }];
  const randuri = c.randuri.ml.map((d) => `<tr><th scope="row" class="diam">${esc(numarInCelula(d))}</th>${coloane.map((k) =>
    casuta(c, `ml|${d}|${k.g}`, `ml-${k.g}`, `Preț pe metru, ø${numarInCelula(d)}${k.g === "-" ? "" : `, ${k.titlu}`}`, poate)).join("")}</tr>`);
  if (grosimi.length) {
    randuri.push(`<tr><th scope="row">€ / m²</th>${coloane.map((k) =>
      casuta(c, `mp|${k.g}`, `ml-${k.g}`, `Preț pe metru pătrat, ${k.titlu}`, poate)).join("")}</tr>`);
  }
  const capete = ["Ø mm", ...coloane.map((k) => k.titlu)];
  return `<div class="matrice${poate ? " lista-scrisa" : ""}">${tabel(capete, randuri, capete.map((_, i) => (i ? "n" : "")))}</div>
    ${poate ? `<div class="lista-adaugari">${adauga("ml", "Alt diametru", poate)}${grosimi.length ? adauga("grosimi", "Altă grosime", poate) : ""}</div>` : ""}`;
}

function tabelOri(c: Ciorna, l: ListaPreturi, poate: boolean): string {
  const campuri = FACTORI.filter((f) => l.multiplicatori.some((b) => f in b));
  const capete = ["Diametru (mm)", ...campuri.map((f) => FACTOR[f])];
  return `<div class="${poate ? "lista-scrisa" : ""}">${tabel(capete, l.multiplicatori.map((b) => {
    const [de, pana] = b.band;
    const banda = `Ø ${numarInCelula(de)}${pana >= 9999 ? " și peste" : `–${numarInCelula(pana)}`}`;
    return `<tr><th scope="row">${esc(banda)}</th>${campuri.map((f) =>
      casuta(c, `ori|${de}|${f}`, `ori-${f}`, `De câte ori prețul pe metru: ${FACTOR[f]}, ${banda}`, poate)).join("")}</tr>`;
  }), capete.map((_, i) => (i ? "n" : "")))}</div>`;
}

function tabeleGoluri(c: Ciorna, l: ListaGoluriFoc, poate: boolean): string {
  const scris = poate ? "lista-scrisa" : "";
  const mp = (v: number): string => `${nr(v, 2)} m²`;
  const ultim = l.praguri_suprafata.at(-1)!.pana_la_mp;
  const praguri = tabel(["Gol până la", "€ / buc"], [
    ...l.praguri_suprafata.map((p) => `<tr><th scope="row">${esc(mp(p.pana_la_mp))}</th>${
      casuta(c, `gol|${p.pana_la_mp}`, "gol", `Gol până la ${mp(p.pana_la_mp)}, preț pe bucată`, poate, "scrie prețul")}</tr>`),
    `<tr><th scope="row">peste ${esc(mp(ultim))}, pe m²</th>${casuta(c, "gol|peste", "gol", `Gol peste ${mp(ultim)}, preț pe metru pătrat`, poate, "scrie prețul")}</tr>`,
  ], ["", "n"]);
  const banda = (m: "plastic" | "otel", conducta: string): string => tabel(["Ø mm", "€", "Observații"], c.randuri[m].map((d) =>
    `<tr><th scope="row" class="diam">${esc(numarInCelula(d))}</th>${casuta(c, `banda|${m}|${d}`, `banda-${m}`, `Banda WRAP pe ${conducta}, ø${numarInCelula(d)}`, poate)}
     <td class="hint">${esc(l.banda_wrap[m].find((b) => b.diametru === d)?.obs ?? "")}</td></tr>`), ["", "n", ""]);
  const coliere = tabel(["Ø mm", "Urcare (1 colier)", "Orizontal (2 coliere)"], c.randuri.colier.map((d) =>
    `<tr><th scope="row" class="diam">${esc(numarInCelula(d))}</th>${casuta(c, `colier|${d}|1`, "colier-1", `Colier ø${numarInCelula(d)}, urcare`, poate)}${
      casuta(c, `colier|${d}|2`, "colier-2", `Colier ø${numarInCelula(d)}, orizontal`, poate)}</tr>`), ["", "n", "n"]);
  return `${nota("Prețul se adună: <strong>golul</strong>, după suprafața lui, plus <strong>banda WRAP</strong> și <strong>colierul</strong>, "
      + "când se cer. Clasa peretelui (EI30, EI60, EI120) nu schimbă prețul. Pe industrial, oferta adaugă 20 % pe totalul închiderilor.")}
    <h3>Golul, după suprafața lui</h3><div class="${scris}">${praguri}</div>
    <h3>Banda WRAP, pe conductă de plastic</h3><div class="${scris}">${banda("plastic", "plastic")}</div>${adauga("plastic", "Alt diametru", poate)}
    <h3>Banda WRAP, pe conductă de oțel</h3><div class="${scris}">${banda("otel", "oțel")}</div>${adauga("otel", "Alt diametru", poate)}
    <h3>Colier PROMASTOP UNICOLLAR</h3><div class="${scris}">${coliere}</div>${adauga("colier", "Alt diametru", poate)}
    ${nota("Banda și colierul se caută pe <strong>diametrul exact</strong>. La un diametru care nu e în tabel, prețul îl pune omul.")}`;
}

/** Filele de sus: materialele, apoi tipul ofertei la cele care au câte o listă pe fiecare. */
export function filePreturi(ales: FilaPreturi, dest: Destinatie, nesalvate: ReadonlySet<string>): string {
  const punct = (are: boolean): string => (are ? ` <span class="hint">nesalvat</span>` : "");
  const materiale = [...SISTEME_LISTE, "conlit" as const, "pirorock" as const].map((s) => `<button type="button" class="fila" data-act="material"
    data-material="${s}"${s === ales ? ` aria-current="page"` : ""}>${esc(NUME_LISTA[s])}${
      punct(DESTINATII.some((d) => nesalvate.has(`${s}|${d}`)))}</button>`).join("");
  const tipuri = esteListaFoc(ales) || ales === "goluri_foc" ? "" : `<div class="filtre" role="group" aria-label="Tipul ofertei">${
    DESTINATII.map((d) => `<button type="button" class="filtru" data-act="tip" data-dest="${d}" aria-pressed="${d === dest}">${
      esc(TIP[d])}${punct(nesalvate.has(`${ales}|${d}`))}</button>`).join("")}</div>`;
  return `<nav class="file" aria-label="Materialul">${materiale}</nav>${tipuri}`;
}

export interface StareLista {
  sistem: Sistem;
  dest: Destinatie;
  /** Lista activă; lipsește la una nouă, încă nesalvată. */
  lista?: ListaFirma | undefined;
  ciorna: Ciorna;
  /** Se poate schimba: în aplicația firmei, nu pe linkul demo. */
  poate: boolean;
  salveaza?: boolean;
  eroare?: string;
  info?: string;
  /** Deschise cu „Versiunile”; null = se aduc acum. */
  versiuni?: VersiuneVeche[] | null | undefined;
}

/** Un coleg a salvat lista după ce omul a început să scrie. */
export const eDepasita = (s: Pick<StareLista, "ciorna" | "lista">): boolean => (s.lista?.versiune ?? null) !== s.ciorna.baza
  || (s.ciorna.noua && s.lista !== undefined);

export function cardLista(s: StareLista): string {
  const { ciorna: c, lista: l } = s;
  const n = cateSchimbate(c);
  const nesalvat = eNesalvata(c);
  const depasita = nesalvat && eDepasita(s);
  const deCand = c.noua ? "Listă nouă, încă nesalvată. Căsuțele goale nu se ofertează."
    : l?.cand ? `Schimbată de ${esc(l.cine ?? "un coleg")} pe ${esc(candScris(l.cand))}.` : "Lista de pornire, primită de la firmă.";
  const mesaje = `${depasita ? `<div class="alerta alerta-buton" role="alert"><p>${esc(l?.cine ?? "Un coleg")} a salvat lista asta între timp.
        Ce ai scris se vede încă aici, dar nu se poate salva peste prețurile noi.</p>
        <button type="button" class="secundar" data-act="ia-noua">Arată lista nouă</button></div>` : ""}
    ${s.eroare && !depasita ? `<p class="alerta" role="alert">${esc(s.eroare)}</p>` : ""}
    ${s.info ? `<p class="hint" role="status">${esc(s.info)}</p>` : ""}`;
  const butoane = !s.poate
    ? `<p class="hint">Prețurile se schimbă doar în aplicația firmei, nu pe linkul demo.</p>`
    : `${nesalvat ? `<p class="hint">${c.noua ? "" : `${n === 1 ? "Un preț schimbat" : `${cate(n, "prețuri")} schimbate`}. `}Ofertele salvate rămân cu prețurile lor.
        Cererile noi și cele redeschise iau prețurile de aici.</p>` : ""}
      <div class="imp-formular-butoane">
        ${nesalvat && !depasita ? `<button type="button" class="primar" data-act="salveaza"${s.salveaza ? " disabled" : ""}>${s.salveaza ? "Se salvează…" : "Salvează lista"}</button>` : ""}
        ${nesalvat ? `<button type="button" class="secundar" data-act="renunta">Renunță la schimbări</button>` : ""}
        ${c.noua ? "" : `<button type="button" class="secundar" data-act="versiuni" aria-expanded="${s.versiuni !== undefined}">Versiunile</button>`}
      </div>`;
  const corp = esteGoluri(c.schelet) ? tabeleGoluri(c, c.schelet, s.poate)
    : `${tabelMatrice(c, s.poate)}
      ${nota("O căsuță goală înseamnă <strong>„nu se ofertează”</strong>, nu „preț zero”: poziția iese la import „Fără preț”, ca prețul să-l pună omul.")}
      <h3>Coturi, teuri, robineți: de câte ori prețul pe metru</h3>
      ${tabelOri(c, c.schelet, s.poate)}
      ${nota("Piesele nu au preț propriu: costă de atâtea ori prețul pe metru de la același diametru. Gol = materialul nu se socotește separat la piesa aceea.")}`;
  return `<section class="imp-card lista-preturi">
    <h2>${esc(NUME_LISTA[s.sistem])}${s.sistem === "goluri_foc" ? "" : `, ${esc(TIP[s.dest].toLowerCase())}`}</h2>
    <p class="hint">${deCand} Prețuri în euro, fără TVA, material și manoperă.</p>
    ${corp}
    <div class="lista-jos${nesalvat ? " lista-nesalvata" : ""}">${mesaje}${butoane}</div>
    ${s.versiuni !== undefined ? panouVersiuni(s.versiuni, s.poate && !nesalvat) : ""}
  </section>`;
}

/** „Versiunile”: cine, când, câte prețuri, cu „Pune la loc” pe cele vechi. */
export function panouVersiuni(v: VersiuneVeche[] | null, poate: boolean): string {
  if (v === null) return `<p class="hint" role="status">Se aduc versiunile…</p>`;
  const randuri = v.map((x) => `<tr>
    <td>${x.cand ? esc(candScris(x.cand)) : "Lista de pornire"}</td>
    <td>${x.cand ? esc(x.cine ?? "un coleg") : "primită de la firmă"}</td>
    <td>${x.schimbate === null ? "—" : x.schimbate === 0 ? "niciun preț" : x.schimbate === 1 ? "un preț" : esc(cate(x.schimbate, "prețuri"))}${
      x.pusaLaLoc ? `<br><span class="hint">pusă la loc dintr-o versiune mai veche</span>` : ""}</td>
    <td class="fix">${x.activa ? stare("se folosește acum", "ok")
      : poate && x.id ? `<button type="button" class="secundar" data-act="pune-la-loc" data-versiune="${esc(x.id)}">Pune la loc</button>` : ""}</td></tr>`);
  return `<div class="lista-versiuni"><h3>Versiunile</h3>${tabel(["Când", "Cine", "Ce s-a schimbat", ""], randuri)}
    <p class="hint">„Pune la loc” face o versiune nouă, cu prețurile celei vechi. Nimic nu se șterge.</p></div>`;
}

/** Nicio listă pe materialul și tipul ăsta: de unde ia acum prețul, și cum se face una. */
export function panouFaraLista(sistem: Sistem, dest: Destinatie, surse: Destinatie[], poate: boolean): string {
  const [prima] = surse;
  return `<section class="imp-card lista-preturi"><h2>${esc(NUME_LISTA[sistem])}, ${esc(TIP[dest].toLowerCase())}</h2>
    <p>Nu există încă o listă. ${prima ? `Până atunci, pe o ofertă de tipul ăsta prețul se ia din lista „${esc(TIP[prima])}”${
      sistem === "tabla_inox" ? "." : ", iar poziția e „De verificat”."}` : ""}</p>
    ${poate ? `<p class="hint">Fă lista aici. Nimic nu se folosește până nu apeși „Salvează lista”.</p>
      <div class="mat-actiuni">${surse.map((d) => `<button type="button" class="secundar" data-act="lista-noua" data-din="${d}">Pornește de la prețurile din „${esc(TIP[d])}”</button>`).join("")}
      ${prima ? `<button type="button" class="secundar" data-act="lista-noua" data-din="${prima}" data-goala="da">Pornește de la o listă goală</button>` : ""}</div>` : ""}
  </section>`;
}
