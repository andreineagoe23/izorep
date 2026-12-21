import type { LinieProcesata } from "../../src/import/nucleu.js";
import { sistemePe, type Destinatie } from "../../src/pricing/lists.js";
import { cate, dataScurta, esc, eur, suma } from "../ecrane/tip.js";
import type { CampuriRand } from "../../src/import/editare.js";
import type { LinieExtrasa } from "../../src/import/schema.js";
import {
  FORME_EDITOR, MATERIAL, MATERIALE, MOTIV, STARE, grosimi,
  ajutorDiametru, inteles, motiveLinie, stareLinie, type CodMotiv, type Sistem, type Stare,
} from "./text.js";
import { numarScris } from "../celula.js";

/**
 * Bucatile ecranului de import, ca functii pure: date in, HTML out.
 *
 * Fara DOM si fara stare, ca sa se poata testa in Node — aceeasi regula ca la
 * `web/oferta.ts`. Ecranul (`web/ecrane/import.ts`) tine starea, asculta
 * evenimentele si pune bucatile astea in pagina. Orice text care vine din
 * fisierul clientului trece prin `esc`.
 *
 * Asezarea e gandita intai pentru ecranul mic: carduri una sub alta, butoane
 * cat degetul, actiunea principala intr-o bara lipita jos. Pe ecran lat,
 * CSS-ul intinde acelasi marcaj pe coloane — un singur marcaj, nu doua.
 */

export type Pas = 1 | 2 | 3;
export type FiltruStare = "toate" | Stare;

const SEGMENTE: { id: Destinatie; eticheta: string }[] = [
  { id: "rezidential", eticheta: "Rezidențială" },
  { id: "industrial", eticheta: "Industrială" },
  { id: "rafinarie", eticheta: "Rafinărie" },
];

/**
 * Tipurile de ofertă din care alege omul. Rafinăria apare doar când firma are
 * cel puțin o listă pe ea (plan v2, Faza 8, D24): fără nicio listă ar fi o
 * ofertă cu toate prețurile din alt tip. O cerere deja pe rafinărie o arată oricum.
 */
export const tipuriOferta = (activ?: Destinatie): { id: Destinatie; eticheta: string }[] =>
  SEGMENTE.filter((s) => s.id !== "rafinarie" || s.id === activ || sistemePe("rafinarie").length > 0);
export const SEGMENT: Record<Destinatie, string> = {
  rezidential: "rezidențială", industrial: "industrială", rafinarie: "rafinărie",
};

const ICOANA = {
  incarca: `<svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`,
  fisier: `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4"/><path d="m9.5 12 5 5m0-5-5 5"/></svg>`,
};

const numar = (n: number): string => n.toLocaleString("ro-RO", { maximumFractionDigits: 2 });
const pozitii = (n: number): string => (n === 1 ? "1 poziție" : cate(n, "poziții"));

/* ------------------------------------------------------------------ pasii */

const PASI: [Pas, string][] = [[1, "Fișierul"], [2, "Verificare"], [3, "Oferta"]];

/** Unde e omul in drum. Pasii la care se poate sari sunt butoane. */
export function pasi(activ: Pas, disponibil: Record<Pas, boolean>): string {
  return `<ol class="imp-pasi">${PASI.map(([n, titlu]) => {
    const stare = n === activ ? "activ" : n < activ ? "facut" : "urmeaza";
    const semn = `<span class="imp-pas-nr" aria-hidden="true">${n < activ ? "✓" : n}</span>`
      + `<span class="imp-pas-titlu">${titlu}</span>`;
    const interior = disponibil[n] && n !== activ
      ? `<button type="button" data-pas="${n}">${semn}</button>`
      : `<span>${semn}</span>`;
    return `<li class="imp-pas" data-stare="${stare}"${n === activ ? ' aria-current="step"' : ""}>${interior}</li>`;
  }).join("")}</ol>`;
}

/** Tipul ofertei: optiuni mari, radio adevarat, nu butoane care se prefac. */
export function alegereSegment(d: Destinatie): string {
  return `<fieldset class="imp-segment"><legend>Tip ofertă</legend><div>${tipuriOferta(d).map((s) =>
    `<label><input type="radio" name="segment" value="${s.id}"${s.id === d ? " checked" : ""} />`
    + `<span>${s.eticheta}</span></label>`).join("")}</div></fieldset>`;
}

/**
 * Firma care face oferta (Etapa 2, 26 noiembrie 2026): se alege la cererea nouă,
 * ca lucrarea să stea de la început la firma ei. Se poate schimba pe fila Ofertă.
 */
export function alegereFirma(firme: readonly { id: string; scurt: string }[], activ: string): string {
  return `<fieldset class="imp-segment"><legend>Firma</legend><div>${firme.map((f) =>
    `<label><input type="radio" name="firma-start" value="${esc(f.id)}"${f.id === activ ? " checked" : ""} />`
    + `<span>${esc(f.scurt)}</span></label>`).join("")}</div></fieldset>`;
}

/* -------------------------------------------------------------- pasul 1 */

export interface OptiuniStart {
  destinatie: Destinatie;
  eroare: string;
  /** Firma lucrării noi; fără ea, nu se întreabă (pozele din carnet o au de dinainte). */
  firma?: { firme: readonly { id: string; scurt: string }[]; activ: string };
}

/**
 * Ce aduci la pasul 1, ca file (Andrei, 22 octombrie 2026: filele se găsesc mai
 * ușor decât listele): Excelul clientului, cu tipul ofertei, sau pozele din carnet.
 */
export function fileSursa(activ: "excel" | "poze"): string {
  const fila = (id: "excel" | "poze", eticheta: string): string =>
    `<button type="button" class="fila" data-act="sursa" data-sursa="${id}"${id === activ ? ' aria-current="page"' : ""}>${eticheta}</button>`;
  return `<nav class="file imp-sursa" aria-label="Ce aduci">${fila("excel", "Fișier Excel")}${fila("poze", "Poze din carnet")}</nav>`;
}

/**
 * Cerere nouă, înainte de fișier: tipul ofertei și fișierul. „Importuri
 * recente” a plecat (14 noiembrie 2026): lista „Lucrări” ține cererile.
 */
export function ecranStart(o: OptiuniStart): string {
  return `<div class="imp-start">
    <section class="imp-card imp-incarca">
      <div class="imp-alegeri">${o.firma ? alegereFirma(o.firma.firme, o.firma.activ) : ""}${alegereSegment(o.destinatie)}</div>
      <label class="imp-drop" id="drop" for="fisier">
        ${ICOANA.incarca}
        <span class="imp-drop-buton">Alege fișierul Excel</span>
        <span class="imp-drop-sub">sau trage-l aici</span>
        <input id="fisier" type="file" accept=".xlsx" />
      </label>
      ${o.eroare ? `<p class="alerta" role="alert">${o.eroare}</p>` : ""}
    </section>
  </div>`;
}

/** Cat timp se citeste fisierul. `procent` lipsa = nu stim inca cat dureaza. */
export function ecranProgres(text: string, procent: number | null): string {
  const p = procent === null ? null : Math.max(0, Math.min(100, Math.round(procent)));
  return `<section class="imp-card imp-progres" role="status" aria-live="polite">
    <p>${esc(text)}</p>
    <div class="imp-progres-bara"${p === null ? ' data-nedefinit="da"' : ""}><i style="width:${p ?? 35}%"></i></div>
  </section>`;
}

/* -------------------------------------------------------------- pasul 2 */

export interface OptiuniAntet {
  nume: string;
  cand: string;
  destinatie: Destinatie;
  /** „schimbă” apăsat: cele două tipuri, pe loc, în locul textului. */
  schimbaTip?: boolean;
}

/**
 * Tipul ofertei, după ce există fișierul (planul UX, Faza 3): s-a ales la
 * încărcare și se schimbă rar, deci e un text cu „schimbă”, nu două butoane
 * mari care se citeau ca o întrebare de acum.
 */
function tipOferta(d: Destinatie, deschis: boolean): string {
  if (deschis) return alegereSegment(d);
  return `<p class="imp-tip">Ofertă ${esc(SEGMENT[d])} <button type="button" class="legatura" data-act="schimba-tip"
    aria-label="Schimbă tipul ofertei">schimbă</button></p>`;
}

export function antetVerificare(o: OptiuniAntet): string {
  return `<div class="imp-antet">
    <div class="imp-antet-fisier">
      ${ICOANA.fisier}
      <div>
        <strong>${esc(o.nume)}</strong>
        <span>${esc(dataScurta(o.cand))} · <button type="button" class="legatura" data-act="schimba-fisier">Schimbă fișierul</button></span>
      </div>
    </div>
    <div class="imp-antet-optiuni">${tipOferta(o.destinatie, o.schimbaTip ?? false)}</div>
  </div>`;
}

/** Cate pozitii are fiecare motiv, descrescator. */
export function numaraMotive(linii: LinieProcesata[]): [CodMotiv, number][] {
  const c = new Map<CodMotiv, number>();
  for (const l of linii) for (const m of motiveLinie(l)) c.set(m, (c.get(m) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Al doilea rand de filtre, pe motiv. Apare doar cand exista de ales. */
export function filtreMotiv(motive: [CodMotiv, number][], activ: CodMotiv | null): string {
  if (motive.length < 2 && activ === null) return "";
  return `<div class="imp-motive" role="group" aria-label="De ce">${motive.map(([m, n]) =>
    `<button type="button" class="imp-motiv" data-motiv="${m}" aria-pressed="${m === activ}">${esc(MOTIV[m])} <b>${n}</b></button>`,
  ).join("")}</div>`;
}

export interface OptiuniActiuni {
  deConfirmat: number;
  grosimi: number;
}

/**
 * Actiunile in masa ale filtrului curent. Fara nicio actiune nu se randeaza
 * nimic: un rand gol ar strica spatiul egal dintre blocuri.
 */
export function actiuniLista(o: OptiuniActiuni): string {
  if (o.deConfirmat === 0 && o.grosimi === 0) return "";
  return `<div class="imp-actiuni">
    ${o.deConfirmat > 0 ? `<button type="button" class="secundar" data-act="confirma-tot">${
      o.deConfirmat === 1 ? "Poziția e bine" : `Toate cele ${cate(o.deConfirmat, "poziții")} sunt bine`}</button>` : ""}
    ${o.grosimi > 0 ? `<button type="button" class="secundar" data-act="grosimi">Pune grosimea uzuală la ${pozitii(o.grosimi)}</button>` : ""}
  </div>`;
}

export interface OptiuniCard {
  /** Grosimea uzuala a firmei pentru linie, cand lipseste. */
  propunere: number | null;
  editeaza: boolean;
  /** Numele foii se scrie doar cand registrul are mai multe. */
  cuFoaie: boolean;
  /** Celulele randului, pentru editorul deschis. Vezi `OptiuniEditor`. */
  campuri?: CampuriRand;
}

/** Detaliul tehnic, pentru `title`: cine vrea sa stie exact de ce. */
function detaliu(l: LinieProcesata): string {
  return [
    l.eroare,
    ...(l.avertismente ?? []).map((a) => a.mesaj),
    ...(l.pret?.noteDeVerificat ?? []),
  ].filter(Boolean).join(" · ");
}

/**
 * Butoanele care rezolva o pozitie, aceleasi in card si in randul din tabel:
 * de verificat → „Confirmă"; fara pret, cu grosime uzuala → „Pune X mm";
 * oricare → „Modifică".
 */
export function actiuniPozitie(l: LinieProcesata, propunere: number | null, editeaza: boolean, cuModifica = true): string {
  const idx = l.extras.index;
  const stare = stareLinie(l);
  return [
    stare === "de_validat" ? `<button type="button" class="primar" data-act="confirma" data-idx="${idx}">E bine</button>` : "",
    stare === "netarifate" && propunere !== null
      ? `<button type="button" class="primar" data-act="pune-grosime" data-idx="${idx}" data-g="${propunere}">Pune ${numar(propunere)} mm</button>`
      : "",
    cuModifica ? `<button type="button" class="secundar" data-act="modifica" data-idx="${idx}" aria-expanded="${editeaza}">Modifică</button>` : "",
  ].join("");
}

/** Starea in cuvinte, cu motivul dedesubt; detaliul tehnic in `title`. */
export function starePozitie(l: LinieProcesata): string {
  const stare = stareLinie(l);
  const motive = motiveLinie(l).map((m) => MOTIV[m]);
  return `<span class="imp-stare" data-stare="${stare}"${detaliu(l) ? ` title="${esc(detaliu(l))}"` : ""}>${STARE[stare]}</span>`
    + (motive.length ? `<span class="imp-poz-motiv">${esc(motive.join(" · "))}</span>` : "");
}

export function cardPozitie(l: LinieProcesata, o: OptiuniCard): string {
  const idx = l.extras.index;
  const stare = stareLinie(l);
  const text = l.bruta.text.replace(/\s+/g, " ").trim();
  const um = l.bruta.um ?? "buc";
  const cantitate = l.bruta.cantitate ?? 1;
  const p = l.pret;

  return `<article class="imp-poz" data-idx="${idx}" data-stare="${stare}" aria-labelledby="poz-${idx}">
    <div class="imp-poz-text">
      <p id="poz-${idx}" class="imp-poz-descriere">${esc(text)}</p>
      <p class="imp-poz-meta">Rândul ${l.bruta.rand}${o.cuFoaie ? ` · ${esc(l.bruta.foaie)}` : ""} · ${esc(numar(cantitate))} ${esc(um)}${
        l.sursa === "om" ? ` · <span class="imp-verificat">verificat</span>` : ""}</p>
    </div>
    <ul class="imp-poz-inteles" aria-label="Ce am înțeles">${inteles(l.extras, l.pret).map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
    <div class="imp-poz-pret">${p
      ? `<strong>${eur(p.total)}</strong><span>${eur(p.pret_unitar)} / ${esc(um)}</span>`
      : `<strong class="imp-fara-pret">—</strong>`}</div>
    <div class="imp-poz-stare">${starePozitie(l)}</div>
    <div class="imp-poz-actiuni">${actiuniPozitie(l, o.propunere, o.editeaza)}</div>
    ${o.editeaza ? editorPozitie(l, o.campuri ? { campuri: o.campuri } : {}) : ""}
  </article>`;
}

export interface OptiuniEditor {
  /**
   * Celulele randului pe care editorul le corecteaza direct: descrierea, UM-ul,
   * cantitatea (`campuriRand`). Lipsa = doar campurile extrase.
   */
  campuri?: CampuriRand;
}

const MATERIALE_STRAT = MATERIALE.filter((s) => s !== "goluri_foc");
const numarCamp = (v: number | null): string => (v === null ? "" : String(v));

/** Un strat peste primul, in editor: materialul, grosimea lui si „×". */
export function randStrat(i: number, s: { sistem: Sistem; grosime_mm: number | null }): string {
  return `<div class="imp-strat">
    <select name="strat_sistem" aria-label="Materialul stratului">${MATERIALE_STRAT.map((m) =>
      `<option value="${m}"${m === s.sistem ? " selected" : ""}>${MATERIAL[m]}</option>`).join("")}</select>
    <input name="strat_grosime" type="text" inputmode="decimal" step="any" min="0" list="ed-g-${i}-${s.sistem}"
      value="${numarCamp(s.grosime_mm)}" placeholder="mm" aria-label="Grosimea stratului, în mm" />
    <button type="button" class="imp-scoate" data-act="scoate-strat" title="Scoate stratul" aria-label="Scoate stratul">×</button>
  </div>`;
}

/**
 * Corectura unei pozitii, deschisa sub card sau sub randul din foaie. Tot ce
 * decide pretul, cu numele obisnuite: descrierea, materialul, diametrul,
 * grosimea, forma, celelalte straturi (jacheta, cu grosimea ei), UM-ul si
 * cantitatea. „Nu e izolație" scoate randul din lista.
 *
 * Straturile erau pana acum invizibile aici: o jacheta citita din text nu se
 * putea scoate, una lipsa nu se putea adauga, iar la inox grosimea ei nu se
 * putea pune deloc — deci pozitia ramanea fara pret orice ar fi facut omul.
 */
export function editorPozitie(l: LinieProcesata, o: OptiuniEditor = {}): string {
  const e = l.extras;
  const i = e.index;
  const gol = e.sistem === "goluri_foc";
  const optiuni = MATERIALE.map((s) => `<option value="${s}"${s === e.sistem ? " selected" : ""}>${MATERIAL[s]}</option>`).join("");
  const val = numarCamp;
  const c = o.campuri;
  // Descrierea, pe mai multe randuri; celulele scurte („IZOLATII", un cod de
  // articol) raman editabile, dar pe un rand si alaturi: ca niste casete mari,
  // pareau fiecare inca o descriere.
  const lungi = (c?.texte ?? []).filter((t) => String(t.v).trim().length > 12);
  const scurte = (c?.texte ?? []).filter((t) => String(t.v).trim().length <= 12);
  const texte = c && c.texte.length > 0 ? `<div class="imp-editor-descriere">
      ${lungi.map((t) => `<label>${esc(t.eticheta.slice(0, 60))}
        <textarea name="text" data-cel="${t.cel}" rows="${String(t.v).length > 120 ? 5 : String(t.v).length > 60 ? 3 : 2}" spellcheck="false">${esc(String(t.v))}</textarea></label>`).join("")}
      ${scurte.length > 0 ? `<div class="imp-editor-scurte">${scurte.map((t) => `<label>${esc(t.eticheta.slice(0, 40))}
        <input name="text" data-cel="${t.cel}" value="${esc(String(t.v))}" spellcheck="false" /></label>`).join("")}</div>` : ""}
      <button type="button" class="secundar" data-act="reciteste" data-idx="${i}">Citește din descriere</button>
    </div>` : "";
  const forme = FORME_EDITOR.map(([f, et]) =>
    `<option value="${f}"${f === (e.forma ?? "ml") ? " selected" : ""}>${et}</option>`).join("");
  const liste = MATERIALE_STRAT.filter((m) => grosimi(m).length > 0).map((m) =>
    `<datalist id="ed-g-${i}-${m}">${grosimi(m).map((g) => `<option value="${g}"></option>`).join("")}</datalist>`).join("");
  const cantitate = `${c?.cantitate ? `<label>${esc(c.cantitate.eticheta.slice(0, 30))}
      <input name="cantitate" data-cel="${c.cantitate.cel}" type="text" inputmode="decimal" step="any" min="0" value="${c.cantitate.v}" /></label>` : ""}
    ${c?.um ? `<label>${esc(c.um.eticheta.slice(0, 30))}
      <input name="um" data-cel="${c.um.cel}" value="${esc(String(c.um.v))}" list="ed-um-${i}" autocomplete="off" />
      <datalist id="ed-um-${i}"><option value="ml"></option><option value="buc"></option><option value="mp"></option></datalist></label>` : ""}`;

  const ajutor = ajutorDiametru(l);
  // Pretul pus de mana: pentru ce nu acopera listele (echipamente la comanda,
  // livrarea tevii cu izolatia inclusa). Gol = pretul din lista.
  const manual = l.pret && "manual" in l.pret && l.pret.manual ? String(l.pret.pret_unitar) : "";
  const pretManual = `<label class="imp-editor-pret">Preț unitar pus de mână (€)
      <input name="pret_manual" type="text" inputmode="decimal" step="any" min="0" value="${manual}" placeholder="din listă" />
      <span class="imp-ajutor">Gol = prețul din listă. Pentru ce nu acoperă listele.</span></label>`;

  return `<form class="imp-editor" data-idx="${i}">
    <p class="imp-editor-titlu">Corectează poziția · rândul ${l.bruta.rand} din fișier</p>
    ${texte}
    <div class="imp-editor-campuri">
      <label>Material
        <select name="sistem">${optiuni}<option value=""${e.sistem === null ? " selected" : ""}>Nu e izolație (scoate din listă)</option></select></label>
      <div class="imp-editor-teava"${gol || e.sistem === null ? " hidden" : ""}>
        <div class="imp-camp">
          <span id="ed-d-${i}">Diametru</span>
          <div class="imp-rand-campuri">
            <select name="diametru_tip" aria-labelledby="ed-d-${i}">
              <option value="DN"${e.diametru_tip === "DN" ? " selected" : ""}>DN</option>
              <option value="exterior"${e.diametru_tip === "exterior" || e.diametru_tip === null ? " selected" : ""}>Ø</option>
              <option value="interior"${e.diametru_tip === "interior" ? " selected" : ""}>Di</option>
            </select>
            <input name="diametru" type="text" inputmode="decimal" step="any" min="0" value="${val(e.diametru_valoare)}" aria-labelledby="ed-d-${i}" />
          </div>
          ${ajutor ? `<p class="imp-ajutor">${esc(ajutor)}</p>` : ""}
        </div>
        <label>Grosime (mm)
          <input name="grosime" type="text" inputmode="decimal" step="any" min="0" list="ed-g-${i}-${e.sistem ?? "vata_minerala"}" value="${val(e.grosime_mm)}" /></label>
        <label>Formă
          <select name="forma">${forme}</select></label>
        <fieldset class="imp-straturi">
          <legend>Straturi peste izolație</legend>
          <div class="imp-straturi-lista">${e.straturi_extra.map((s) => randStrat(i, s)).join("")}</div>
          <button type="button" class="secundar" data-act="adauga-strat" data-idx="${i}">Adaugă strat</button>
        </fieldset>
      </div>
      <div class="imp-editor-gol"${gol ? "" : " hidden"}>
        <label>Lățime gol (mm)<input name="gol_latime" type="text" inputmode="numeric" min="0" value="${val(e.gol_latime_mm)}" /></label>
        <label>Înălțime gol (mm)<input name="gol_inaltime" type="text" inputmode="numeric" min="0" value="${val(e.gol_inaltime_mm)}" /></label>
      </div>
      ${cantitate}
      ${pretManual}
    </div>
    ${liste}
    <div class="imp-editor-butoane">
      <button type="submit" class="primar">Salvează</button>
      <button type="button" class="secundar" data-act="renunta">Renunță</button>
    </div>
  </form>`;
}

/**
 * Campurile extrase din formularul editorului, ca `patch` peste linie. Pur, ca
 * sa se poata testa: ecranul doar il aplica. Straturile vin in ordinea din
 * formular; o grosime lasata goala ramane `null` (la aluminiu motorul o
 * deduce, la inox pozitia ramane fara pret).
 */
export function patchDinFormular(date: FormData): Partial<LinieExtrasa> {
  const nr = (v: FormDataEntryValue | null | undefined): number | null => numarScris(String(v ?? ""));
  const sistem = (String(date.get("sistem") ?? "") || null) as LinieExtrasa["sistem"];
  if (sistem === "goluri_foc") {
    return { sistem, gol_latime_mm: nr(date.get("gol_latime")), gol_inaltime_mm: nr(date.get("gol_inaltime")) };
  }
  const grosimi = date.getAll("strat_grosime");
  const diametru = nr(date.get("diametru"));
  return {
    sistem,
    diametru_valoare: diametru,
    diametru_tip: diametru === null ? null : String(date.get("diametru_tip")) as LinieExtrasa["diametru_tip"],
    grosime_mm: nr(date.get("grosime")),
    forma: (String(date.get("forma") ?? "") || null) as LinieExtrasa["forma"],
    straturi_extra: date.getAll("strat_sistem").map((s, k) => ({
      sistem: String(s) as Sistem,
      grosime_mm: nr(grosimi[k]),
    })),
  };
}

/**
 * Rândurile plecate la citit și neîntoarse (planul UX, Faza 6, punctul 7):
 * „12 rânduri n-au fost citite.” cu „Încearcă din nou”, care trimite doar
 * rândurile astea. Cu plafonul zilnic atins, mesajul lui (cu ora), nu butonul:
 * altfel s-ar apăsa la nesfârșit. Fără citire automată (link demo, server fără
 * model), omul le completează de mână.
 */
export function alertaNecitite(n: number, o: { plafon: string; cuModel: boolean; inLucru: boolean }): string {
  if (n <= 0) return "";
  const cate = n === 1 ? "Un rând n-a fost citit." : `${n} rânduri n-au fost citite.`;
  const unde = n === 1 ? "E la „De verificat” sau la „Lăsate afară”" : "Sunt la „De verificat” sau la „Lăsate afară”";
  if (o.plafon) return `<p class="alerta"><strong>${cate}</strong> ${esc(o.plafon)}</p>`;
  if (!o.cuModel) return `<p class="alerta"><strong>${cate}</strong> ${unde}: completează-le de mână.</p>`;
  return `<div class="alerta alerta-buton" role="status"><p><strong>${cate}</strong> ${unde} până le citim.</p>
    <button type="button" class="secundar" data-act="reincearca"${o.inLucru ? " disabled" : ""}>${
      o.inLucru ? "Se citesc…" : "Încearcă din nou"}</button></div>`;
}

export function toast(text: string, cuAnulare: boolean): string {
  return `<div class="imp-toast" role="status">${esc(text)}${
    cuAnulare ? ` <button type="button" class="legatura" data-act="anuleaza">Anulează</button>` : ""}</div>`;
}

/* -------------------------------------------------------------- pasul 3 */

export interface OptiuniOferta {
  gata: number;
  valoare: number;
  /** Adaosul de 20 % pe închiderile la foc, pe o ofertă industrială; inclus în `valoare`. */
  adaosFoc: number;
  /** Ajustarea tehnicului pe toate prețurile, în procente. */
  ajustare: number;
  deVerificat: number;
  faraPret: number;
  destinatie: Destinatie;
  /** Ce a scris omul pe antet (păstrat în sesiune), sau ce s-a citit din fișier. */
  antet: {
    firma: string; numar: string; data: string; client: string; obiectiv: string;
    persoana: string; localitate: string; discount: number; adaosFoc?: boolean;
    moneda?: "EUR" | "RON"; curs?: number; dataCurs?: string;
  };
  /** Ofertă industrială cu închideri la foc: bifa adaosului de 20 % (Etapa 4, C2). */
  areFoc?: boolean;
  firme: readonly { id: string; denumire: string; serieOferta: string }[];
  eroare: string;
  /**
   * Oferta e deja salvată: albastrul paginii e atunci răspunsul clientului, în
   * rândul „Urmează”, iar „Descarcă oferta” (din nou) rămâne alb.
   */
  descarcata?: boolean;
  /**
   * Cererea a venit într-un .xlsx al clientului (Etapa 5; plan v2, Faza 3,
   * D12–D13): descărcarea principală e fișierul lui, cu prețurile în coloanele
   * lui și foaia „Calcul”; oferta în formatul nostru e a doua.
   */
  inFisierulClientului?: boolean;
}

/** „lei” când oferta e în lei cu un curs bun; altfel „€” (fără curs, sumele sunt încă în euro). */
export const simbolAntet = (a: { moneda?: string; curs?: number }): string =>
  a.moneda === "RON" && typeof a.curs === "number" && a.curs > 0 ? "lei" : "€";

/** „4,9771”: cursul cum îl scrie omul, cu virgulă. */
export const cursScris = (curs: number | undefined): string =>
  typeof curs === "number" && curs > 0 ? String(curs).replace(".", ",") : "";

/**
 * Sub caseta cursului: de unde e cursul. Ziua se scrie doar pentru cursul BNR
 * neschimbat; scris de om, nu mai e „cursul din ziua X”, iar nota ofertei
 * spune doar cursul.
 */
export function ajutorCurs(a: { curs?: number; dataCurs?: string }): string {
  if (!(typeof a.curs === "number" && a.curs > 0)) {
    return "Scrie câți lei face un euro. Fără curs, oferta nu se poate descărca în lei.";
  }
  return a.dataCurs
    ? `Cursul BNR din ${esc(a.dataCurs)}. Îl poți schimba: prețurile se refac pe loc.`
    : "Curs scris de tine. Fiecare preț în lei = prețul în euro × curs.";
}

/** Sub valoarea ofertei: ce e inclus în ea, dincolo de prețurile din liste. */
export function detaliuValoare(adaosFoc: number, ajustare: number, discount = 0, simbol = "€"): string {
  const parti = [
    ajustare ? `prețuri ajustate cu ${ajustare > 0 ? "+" : ""}${String(ajustare).replace(".", ",")} %` : "",
    adaosFoc > 0 ? `include ${suma(adaosFoc, simbol)}: +20 % pe totalul închiderilor la foc (ofertă industrială)` : "",
    discount > 0 ? `după discountul de ${String(discount).replace(".", ",")} %` : "",
  ].filter(Boolean);
  return parti.length ? esc(parti.join(" · ")) : "Prețurile din liste, neajustate.";
}

/**
 * Fila Ofertă pe două carduri (planul UX, Faza 3): „Cui trimitem” (antetul
 * documentului) și „Prețul” (suma, ajustarea, discountul, descărcarea). Un
 * singur formular în jurul amândurora: câmpurile se citesc tot din
 * `#antet-oferta`, iar „Descarcă oferta” le trimite pe toate.
 */
export function ecranOferta(o: OptiuniOferta): string {
  const camp = (nume: string, eticheta: string, valoare: string, extra = ""): string =>
    `<label>${eticheta}<input name="${nume}" value="${esc(valoare)}" ${extra} /></label>`;
  const afara = o.deVerificat + o.faraPret;
  const lei = o.antet.moneda === "RON";
  const simbol = simbolAntet(o.antet);
  const principal = o.descarcata ? "secundar" : "primar";
  return `<form class="imp-oferta imp-formular" id="antet-oferta">
    <section class="imp-card" aria-labelledby="titlu-cui">
      <h2 id="titlu-cui">Cui trimitem</h2>
      <div class="imp-campuri">
        <label>Firma<select name="firma">${o.firme.map((f) =>
          `<option value="${esc(f.id)}"${f.id === o.antet.firma ? " selected" : ""}>${esc(f.denumire)}</option>`).join("")}</select></label>
        ${camp("numar", "Număr ofertă", o.antet.numar,
          // La prima ofertă a unei firme în aplicație nu e de la ce număr să continue: îl scrie omul.
          'required inputmode="numeric" autocomplete="off" placeholder="scrie numărul, de ex. 291"')}
        ${camp("data", "Data", o.antet.data, "required")}
        ${camp("client", "Beneficiar", o.antet.client, "required")}
        ${/* Obligatoriu (Etapa 7): șantierul se numește după el, iar „Clientul a acceptat” pica după descărcare. */ ""}
        ${camp("obiectiv", "Obiectiv (numele șantierului)", o.antet.obiectiv, "required")}
        ${camp("persoana", "În atenția (cu d-lui sau d-nei)", o.antet.persoana, 'placeholder="d-nei Alina Maties" autocomplete="off"')}
        ${camp("localitate", "Localitate", o.antet.localitate, "required")}
      </div>
    </section>
    <section class="imp-card imp-oferta-rezumat" aria-labelledby="titlu-pret">
      <h2 id="titlu-pret">Prețul</h2>
      <p class="imp-oferta-suma"><span>Intră în ofertă</span><strong id="valoare-oferta">${suma(o.valoare, simbol)}</strong>
        <span>${pozitii(o.gata)} · ofertă ${SEGMENT[o.destinatie]}</span></p>
      <p class="hint" id="detaliu-valoare">${detaliuValoare(o.adaosFoc, o.ajustare, o.antet.discount, simbol)}</p>
      ${/* Euro · Lei ca file (Andrei: file, nu liste); moneda și ziua cursului pleacă cu formularul. */ ""}
      <div class="imp-oferta-moneda">
        <span class="hint" id="eticheta-moneda">Moneda ofertei</span>
        <div class="file" role="group" aria-labelledby="eticheta-moneda">
          <button type="button" class="fila" data-act="moneda" data-moneda="EUR"${lei ? "" : ' aria-current="page"'}>Euro</button>
          <button type="button" class="fila" data-act="moneda" data-moneda="RON"${lei ? ' aria-current="page"' : ""}>Lei</button>
        </div>
        <input type="hidden" name="moneda" value="${lei ? "RON" : "EUR"}" />
        <input type="hidden" name="dataCurs" value="${esc(o.antet.dataCurs ?? "")}" />
        ${lei ? `<div class="imp-campuri">${camp("curs", "Cursul (lei pentru un euro)", cursScris(o.antet.curs),
          'type="text" inputmode="decimal" autocomplete="off" placeholder="de ex. 4,9771" aria-describedby="ajutor-curs"')}</div>
        <p class="imp-ajutor" id="ajutor-curs">${ajutorCurs(o.antet)}</p>` : ""}
      </div>
      <div class="imp-campuri imp-oferta-procente">
        ${camp("ajustare", "Ajustare prețuri (%)", String(o.ajustare),
          'type="text" inputmode="decimal" min="-50" max="100" step="any" aria-describedby="ajutor-ajustare"')}
        ${camp("discount", "Discount (%)", String(o.antet.discount), 'type="text" inputmode="decimal" min="0" max="100" step="any"')}
        <p class="imp-ajutor" id="ajutor-ajustare">Ajustarea mută toate prețurile: 10 = cu 10 % mai mari, −5 = mai mici.
          Pe un singur rând se pune la verificare, în căsuța „± %” de sub preț.</p>
      </div>
      ${o.areFoc ? `<label class="imp-bifa"><input type="checkbox" name="adaosFoc" value="da"${o.antet.adaosFoc !== false ? " checked" : ""} />
        Adaugă 20 % pe totalul închiderilor la foc</label>` : ""}
      ${afara > 0 ? `<p class="imp-oferta-lipsa">Oferta descărcată nu va conține ${pozitii(afara)}: ${o.deVerificat} de verificat
        și ${o.faraPret} fără preț. Dacă trebuie să fie în ofertă, rezolvă-le întâi la verificare.
        <button type="button" class="legatura" data-act="la-verificare">Înapoi la verificare</button></p>` : ""}
      ${o.eroare ? `<p class="alerta" role="alert">${esc(o.eroare)}</p>` : ""}
      ${/* Albastru doar cât lucrarea n-are ofertă; după, albastrul e răspunsul clientului, din „Urmează”. */ ""}
      <div class="imp-formular-butoane">
        ${o.inFisierulClientului
          ? `<button type="submit" name="fel" value="client" class="${principal}">Descarcă oferta în fișierul clientului</button>
            <button type="submit" name="fel" value="noi" class="secundar">Descarcă oferta în formatul nostru</button>`
          : `<button type="submit" name="fel" value="noi" class="${principal}">Descarcă oferta</button>`}
      </div>
      ${o.inFisierulClientului ? `<p class="hint" style="margin:0">În fișierul clientului: foile lui, neschimbate. Prețurile intră
        în coloanele lui de preț; totalul și calculul sunt pe foaia nouă „Calcul”.</p>` : ""}
    </section>
  </form>`;
}
