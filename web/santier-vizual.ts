import { esteCotRectangular, esteCutie, esteRectangular, laturi, laturiCutie, type RandSantier } from "../src/santier/agrega.js";
import type { Element, Izolatie, Jacheta } from "../src/santier/schema.js";
import type { Destinatie } from "../src/pricing/lists.js";
import { esc, nr, stare, tabel } from "./ecrane/tip.js";
import { celulaNumar, celulaText } from "./celula.js";
import type { Comparatie, StareComparatie } from "../src/lucrari/comparatie.js";
import type { StareModel } from "./imagine.js";
import type { PretRand } from "../src/lucrari/potrivire.js";
import { celulaPret, type PretAratat } from "./pret-rand-vizual.js";
import type { AntetPagina } from "../src/santier/schema.js";
import { intervalePagini, type LegaturaPagina, type LocRezumat } from "../src/santier/pagini.js";
import { cheieLoc } from "../src/santier/loc.js";

/**
 * Marcajul ecranului „Măsurători". Pur, fara DOM, ca la import; regulile care
 * nu au voie sa se strice sunt in `tests/ecrane.test.ts`.
 *
 * Ecranul il foloseste omul de la birou care a primit pozele pe telefon: poza
 * sta langa randurile citite din ea, ca sa le compare cu ochiul. Modelul doar
 * propune; o pagina intra in oferta abia dupa „Am verificat pagina".
 */

export interface PaginaSantier {
  id: string;
  nume: string;
  /** Object URL pentru afisare. */
  url: string;
  stare: "citeste" | "gata" | "eroare";
  eroare: string;
  randuri: RandSantier[];
  note: string[];
  verificata: boolean;
  /** Citirea automata nu e disponibila: randurile le scrie omul. */
  faraModel: boolean;
  /**
   * Cifra incercuita de pe pagina (citita sau scrisa de om): ordinea carnetului.
   * Lipsa sau null = nu se stie; paginile salvate inainte de 22 decembrie 2026 n-o au.
   */
  numar?: number | null;
  /** Anteturile de loc citite de model; lipsesc pe paginile vechi si pe cele scrise de mana. */
  antete?: AntetPagina[];
}

export const ELEMENT: Record<Element, { nume: string; um: string }> = {
  ml: { nume: "Metri liniari", um: "ml" },
  manseta: { nume: "Manșete", um: "buc" },
  cot: { nume: "Coturi", um: "buc" },
  teu: { nume: "Teuri", um: "buc" },
  reductie: { nume: "Reducții", um: "buc" },
  robinet: { nume: "Robineți", um: "buc" },
  vana: { nume: "Vane", um: "buc" },
  flansa: { nume: "Flanșe", um: "buc" },
  contor: { nume: "Contoare", um: "buc" },
  pompa: { nume: "Pompe", um: "buc" },
  filtru: { nume: "Filtre", um: "buc" },
  distribuitor: { nume: "Distribuitoare", um: "buc" },
  plenum: { nume: "Cutii plenum", um: "buc" },
  schimbator: { nume: "Schimbătoare de căldură", um: "buc" },
  alt: { nume: "Altceva", um: "buc" },
};

const IZOLATIE: Record<Izolatie, string> = { vata_minerala: "Vată minerală", elastomer: "Elastomer" };
const JACHETA: Record<Jacheta, string> = { aluminiu: "tablă aluminiu", inox: "tablă inox", pvc: "PVC" };

const cifra = (n: number): string => n.toLocaleString("ro-RO", { maximumFractionDigits: 2 });

export function straturi(r: Pick<RandSantier, "izolatie" | "grosime_mm" | "jacheta">): string {
  const iz = r.izolatie ? `${IZOLATIE[r.izolatie]}${r.grosime_mm !== null ? ` ${cifra(r.grosime_mm)} mm` : ""}` : "";
  const ja = r.jacheta ? JACHETA[r.jacheta] : "";
  if (iz && ja) return `${iz} + ${ja}`;
  if (ja) return `Doar ${ja}`;
  return iz || "—";
}

export function diametru(r: Pick<RandSantier, "diametru_valoare" | "diametru_tip" | "latura_b_mm" | "latura_c_mm" | "lungime_cot_m" | "element">): string {
  const c = (n: number | null | undefined): string => (n != null ? cifra(n) : "—");
  if (esteCutie(r)) return `${c(r.diametru_valoare)} × ${c(r.latura_b_mm)} × ${c(r.latura_c_mm)}`;
  if (esteCotRectangular(r)) return `${c(r.diametru_valoare)} × ${c(r.latura_b_mm)}, R=${c(r.lungime_cot_m)} m`;
  if (esteRectangular(r)) return `${r.diametru_valoare !== null ? cifra(r.diametru_valoare) : "—"} × ${r.latura_b_mm != null ? cifra(r.latura_b_mm) : "—"}`;
  if (r.diametru_valoare === null) return "—";
  return r.diametru_tip === "DN" ? `DN${cifra(r.diametru_valoare)}` : `ø${cifra(r.diametru_valoare)}`;
}

/** Ce lipseste ca randul sa poata fi tarifat: diametrul, cantitatea, orice strat. */
export function lipsa(r: RandSantier): string | null {
  // Tubulatura de ventilație n-are diametru, are A × B: cere amândouă laturile.
  // Cutia (plenum, schimbător) cere trei laturi; cotul rectangular și R (lungimea lui, în m).
  if (esteCutie(r)) { if (laturiCutie(r) === null) return "lipsesc dimensiunile (A × B × C)"; }
  else if (esteRectangular(r)) {
    if (laturi(r) === null) return "lipsesc dimensiunile (A × B)";
    if (r.element === "cot" && !((r.lungime_cot_m ?? 0) > 0)) return "lipsește R (lungimea cotului, în m)";
  }
  else if (r.diametru_valoare === null) return "lipsește diametrul";
  if (!(r.cantitate > 0)) return "lipsește cantitatea";
  if (!r.izolatie && !r.jacheta) return "lipsește izolația sau protecția";
  return null;
}

/** Randurile care opresc „Am verificat pagina": nesigure sau incomplete. */
export const deVerificat = (p: PaginaSantier): number => p.randuri.filter((r) => r.nesigur || lipsa(r)).length;

/** Pagina poate fi marcata verificata: citita, cu randuri, fara randuri nesigure. */
export const poateFiVerificata = (p: PaginaSantier): boolean =>
  p.stare === "gata" && p.randuri.length > 0 && deVerificat(p) === 0;

const optiuni = <T extends string>(valori: [T | "", string][], ales: T | null): string =>
  valori.map(([v, t]) => `<option value="${v}"${(ales ?? "") === v ? " selected" : ""}>${esc(t)}</option>`).join("");

const IZOLATII: [Izolatie | "", string][] = [["vata_minerala", "Vată minerală"], ["elastomer", "Elastomer"], ["", "Fără"]];
const PROTECTII: [Jacheta | "", string][] = [["aluminiu", "Tablă aluminiu"], ["inox", "Tablă inox"], ["pvc", "PVC"], ["", "Fără"]];
const PIESE = (Object.keys(ELEMENT) as Element[]).map((e): [Element, string] => [e, ELEMENT[e].nume]);

/**
 * Prețul rândurilor, doar la pozele pentru situație: fără el coloana lipsește.
 * La ofertă și la comandă prețul iese după, din liste.
 */
export type PreturiPagina = ReadonlyMap<string, PretRand>;

/** Ce scrie în coloana „Preț” pentru un rând: necompletat, se caută, sau răspunsul. */
export const pretAratat = (r: RandSantier, preturi: PreturiPagina): PretAratat =>
  preturi.get(r.id) ?? (lipsa(r) ? undefined : "se_cauta");

export const cineRand = (r: RandSantier): string => `${diametru(r)} · ${ELEMENT[r.element].nume}`;

/** Capul tabelului; pe ecran îngust, același text e eticheta din card (`data-eticheta`). */
const CAPETE = ["Diametru", "Piesă", "Izolație", "Grosime (mm)", "Protecție", "Cantitate", "UM", "Stare"];
const CAP_PRET = "Preț (€)";

const NOTATII: ["exterior" | "DN" | "rectangular", string][] = [["exterior", "ø"], ["DN", "DN"], ["rectangular", "A × B"]];

/**
 * Coloana Diametru: notația și cifra, ca până acum; la tubulatura de ventilație
 * („500/300” în carnet, Adrian, 22 decembrie 2026) „A × B” și două casete pe un
 * rând, sub notație, în locul diametrului: rândul n-are diametru și nu se
 * completează cu unul.
 */
function celulaDiametru(r: RandSantier, cine: string, date: { pag: string; rand: string },
  sel: (camp: string, eticheta: string, html: string) => string): string {
  const caseta = (ed: string, valoare: number | null | undefined, eticheta: string, gol: string): string =>
    celulaNumar({ ed, valoare: valoare ?? null, eticheta: `${eticheta}, ${cine}`, gol, date });
  // Cutia n-are notație de ales: A × B pe un rând, înălțimea C dedesubt (coloana e îngustă pentru trei).
  if (esteCutie(r)) {
    return `<div class="ver-straturi"><div class="ver-diametru ver-ab">${caseta("diam", r.diametru_valoare, "Latura A a cutiei, în mm", "A")}<span aria-hidden="true">×</span>${
      caseta("latb", r.latura_b_mm, "Latura B a cutiei, în mm", "B")}</div>${
      caseta("latc", r.latura_c_mm, "Latura C (înălțimea) a cutiei, în mm", "C (h)")}</div>`;
  }
  const notatie = sel("diametru_tip", "Notația diametrului", optiuni(NOTATII, r.diametru_tip ?? "exterior"));
  if (!esteRectangular(r)) {
    return `<div class="ver-diametru">${notatie}${celulaNumar({ ed: "diam", valoare: r.diametru_valoare, eticheta: `Diametrul, ${cine}`, gol: "—", date })}</div>`;
  }
  return `<div class="ver-straturi">${notatie}<div class="ver-diametru ver-ab">${
    celulaNumar({ ed: "diam", valoare: r.diametru_valoare, eticheta: `Latura A a tubulaturii, în mm, ${cine}`, gol: "A", date })
  }<span aria-hidden="true">×</span>${
    celulaNumar({ ed: "latb", valoare: r.latura_b_mm ?? null, eticheta: `Latura B a tubulaturii, în mm, ${cine}`, gol: "B", date })}</div>${
    // Cotul: R, lungimea unui cot în metri, socotit ca metri din aceeași tubulatură.
    r.element === "cot" ? caseta("lcot", r.lungime_cot_m, "R, lungimea cotului, în m", "R (m)") : ""}</div>`;
}

/**
 * Un rând citit din poză, ca la „Verificare” din import (Andrei, 21 octombrie
 * 2026): fiecare câmp se scrie direct în tabel, fără „Modifică”, și se aplică
 * la fiecare tastă. Cantitatea schimbată față de ce s-a citit din poză e
 * galbenă și spune, sub mouse, ce s-a citit. Cum s-a adunat de pe foaie („6 + 4
 * + 2”) nu se mai arată: citirea scrisului de mână greșea des (Andrei, 21
 * octombrie 2026), iar coloana doar încurca.
 */
function randEditabil(p: PaginaSantier, r: RandSantier, preturi?: PreturiPagina): string {
  const date = { pag: p.id, rand: r.id };
  const atr = `data-pag="${esc(p.id)}" data-rand="${esc(r.id)}"`;
  const cine = cineRand(r);
  const sel = (camp: string, eticheta: string, html: string): string =>
    `<select data-sc="${camp}" ${atr} aria-label="${esc(`${eticheta}, ${cine}`)}">${html}</select>`;
  const td = (eticheta: string, continut: string, clasa = ""): string =>
    `<td${clasa ? ` class="${clasa}"` : ""} data-eticheta="${esc(eticheta)}">${continut}</td>`;
  const dePeFoaie = r.termeni.length > 0 ? Math.round(r.termeni.reduce((s, t) => s + t.cantitate * t.multiplicator, 0) * 100) / 100 : null;
  const schimbata = dePeFoaie !== null && dePeFoaie !== r.cantitate;
  const lipseste = lipsa(r);
  const motiv = lipseste ?? (r.nesigur ? "cifră greu de citit, uită-te pe poză" : "");
  const actiune = lipseste
    ? `<span class="imp-stare" data-stare="de_validat">De completat</span>`
    : r.nesigur
      ? `<button type="button" class="secundar" data-act="confirma" ${atr}>Confirmă</button>`
      : `<span class="imp-stare" data-stare="gata">Gata</span>`;
  return `<tr class="ver-poz" data-stare="${lipseste || r.nesigur ? "de_validat" : "gata"}">
    ${td("Diametru", celulaDiametru(r, cine, date, sel))}
    ${td("Piesă", sel("element", "Piesa", optiuni(PIESE, r.element)))}
    ${td("Izolație", sel("izolatie", "Izolația", optiuni(IZOLATII, r.izolatie)))}
    ${td("Grosime (mm)", celulaNumar({ ed: "gros", valoare: r.grosime_mm, eticheta: `Grosimea izolației, ${cine}`, gol: "—", date }))}
    ${td("Protecție", sel("jacheta", "Protecția", optiuni(PROTECTII, r.jacheta)))}
    ${td("Cantitate", celulaNumar({ ed: "cant", valoare: r.cantitate, eticheta: `Cantitatea, ${cine}`, gol: "—", date,
      schimbat: schimbata, ...(schimbata ? { inainte: `Citit din poză: ${cifra(dePeFoaie!)}` } : {}) }), "n")}
    ${td("UM", esc(ELEMENT[r.element].um), "ver-text-cel")}
    ${preturi ? `<td data-eticheta="${CAP_PRET}" data-pret-rand="${esc(r.id)}">${celulaPret(r, pretAratat(r, preturi), cine, date)}</td>` : ""}
    <td class="ver-stare"><div class="ver-actiuni">${actiune}
      <button type="button" class="cel-scoate" data-act="scoate-rand" ${atr} aria-label="${esc(`Scoate rândul ${cine}`)}" title="Scoate rândul">✕</button></div>
      ${motiv ? `<p class="ver-motiv">${esc(motiv)}</p>` : ""}
      ${r.straturi_de_la && cheieLoc(r.straturi_de_la) !== cheieLoc(r.zona) ? `<p class="ver-motiv">Izolația luată de la ${esc(r.straturi_de_la)}.</p>` : ""}
      ${r.pret_dublu ? `<p class="ver-motiv sant-dublu">Pe foaie scrie „preț dublu”.
        <button type="button" class="legatura" data-act="fara-dublu" ${atr} aria-label="${esc(`Fără preț dublu, ${cine}`)}">Nu e dublu</button></p>` : ""}</td>
  </tr>`;
}

/** O zonă de pe foaie: numele ei se scrie pe loc și mută toate rândurile ei. */
function tabelZona(p: PaginaSantier, zona: string, randuri: RandSantier[], preturi?: PreturiPagina): string {
  const capete = preturi ? [...CAPETE.slice(0, -1), CAP_PRET, "Stare"] : CAPETE;
  return `<section class="sant-zona">
    ${celulaText({ ed: "zona", text: zona, eticheta: `Numele zonei ${zona}`, clasa: "sant-zona-nume", date: { pag: p.id, zona } })}
    <table class="ver-tabel sant-tabel">
      <colgroup>${["diam", "piesa", "material", "gros", "prot", "n", "um", ...(preturi ? ["pret"] : []), "stare"].map((k) => `<col class="sant-col-${k}">`).join("")}</colgroup>
      <thead><tr>${capete.map((t, k) => `<th scope="col"${k === 5 ? ' class="n"' : ""}>${t}</th>`).join("")}</tr></thead>
      <tbody>${randuri.map((r) => randEditabil(p, r, preturi)).join("")}</tbody>
    </table>
  </section>`;
}

/**
 * O pagină de carnet: miniatura, titlul, starea și ✕ (scoate pagina) pe rândul
 * de sus, ca ✕ de pe rânduri (Andrei, 21 octombrie 2026). Cu rânduri pe ea, ✕
 * întreabă întâi („Sigur scoți pagina?”, `deScos`): pleacă și poza, și ce s-a
 * verificat, fără drum înapoi.
 */
export function cardPagina(p: PaginaSantier, _nr: number, o: {
  destinatie: Destinatie; cuModel?: boolean; deScos?: boolean; preturi?: PreturiPagina;
  /** Ce s-a legat pe pagina: locurile ei, de unde continua (`continuaLocurile`). */
  legatura?: LegaturaPagina;
  /** Cate pagini sunt: lista numerelor de ales merge putin peste. */
  totalPagini?: number;
}): string {
  const zone = [...new Set(p.randuri.map((r) => r.zona))];
  const nv = deVerificat(p);
  const titlu = p.numar ? `Pagina ${p.numar}` : "Pagina fără număr";
  const antetStare = p.stare === "citeste" ? stare("Se citește…", "neutru")
    : p.stare === "eroare" ? stare("Nu s-a putut citi", "atentie")
    : p.verificata ? stare("Verificată", "ok")
    : nv > 0 ? stare(`${nv} de verificat`, "atentie")
    : p.faraModel && p.randuri.length === 0 ? stare("Scrii de mână", "neutru") : stare("De verificat", "neutru");

  const industrial = o.destinatie !== "industrial" && p.note.some((n) => /industrial/i.test(n));
  const note = p.note.length === 0 ? "" : `<div class="sant-note">
    <h3>Scris pe pagină</h3>
    <ul>${p.note.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
    ${industrial ? `<p class="imp-oferta-lipsa">Pe foaie scrie de prețuri industriale. Alege sus „Industrială” dacă e cazul.</p>` : ""}
  </div>`;

  const corp = p.stare === "citeste"
    ? `<p class="hint">Se citesc rândurile de pe poză. Durează câteva secunde.</p>`
    : p.stare === "eroare"
      ? `<p class="alerta" role="alert">${esc(p.eroare)}</p>
         <div class="sant-actiuni">
           <button type="button" class="primar" data-act="reciteste" data-pag="${esc(p.id)}">Citește din nou</button>
           <button type="button" class="secundar" data-act="de-mana" data-pag="${esc(p.id)}">Scriu de mână</button>
         </div>`
      : `${p.faraModel && p.randuri.length === 0
          ? o.cuModel
            ? `<div class="sant-actiuni"><p class="hint">Poza n-a fost citită: când a fost adăugată, citirea automată nu era pornită.</p>
                <button type="button" class="primar" data-act="reciteste" data-pag="${esc(p.id)}">Citește poza acum</button></div>`
            : `<p class="hint">Scrie rândurile de mână, cu poza alături: „Adaugă rând”, jos.</p>`
          : ""}
        ${zone.map((z) => tabelZona(p, z, p.randuri.filter((r) => r.zona === z), o.preturi)).join("")}
        ${note}`;

  const verificare = p.stare !== "gata" ? "" : p.verificata
    ? `<button type="button" class="secundar" data-act="reverifica" data-pag="${esc(p.id)}">Mai verific o dată</button>`
    : `<button type="button" class="primar" data-act="verificata" data-pag="${esc(p.id)}"${poateFiVerificata(p) ? "" : " disabled"}>Am verificat pagina</button>
       ${nv > 0 ? `<span class="hint">Întâi ${nv === 1 ? "rândul marcat" : `cele ${nv} rânduri marcate`} mai sus.</span>` : ""}`;

  // Poza stă mică lângă titlu; clic → mare, în panoul de previzualizare (`previzualizare`).
  return `<section class="imp-card sant-card" aria-label="${esc(titlu)}">
    <div class="sant-antet">
      <button type="button" class="sant-poza" data-act="mareste" data-pag="${esc(p.id)}" aria-label="${esc(`Mărește poza, ${titlu}`)}">
        <img src="${esc(p.url)}" alt="" /><span>Mărește</span>
      </button>
      <h2>${esc(titlu)} <span class="hint">· ${esc(p.nume)}</span></h2>
      ${alegeNumar(p, o.totalPagini ?? 1)}
      ${antetStare}
      ${o.deScos
        ? `<button type="button" class="secundar" data-act="scoate-pagina" data-pag="${esc(p.id)}">Sigur scoți pagina?</button>`
        : `<button type="button" class="cel-scoate" data-act="scoate-pagina" data-pag="${esc(p.id)}"
            aria-label="${esc(`Scoate ${titlu.toLowerCase()}`)}" title="Scoate pagina">✕</button>`}
    </div>
    ${o.legatura ? locurilePaginii(o.legatura) : ""}
    <div class="sant-pagina">
      <div class="sant-randuri">
        ${corp}
        <div class="sant-actiuni">
          ${verificare}
          ${p.stare === "gata" ? `<button type="button" class="secundar" data-act="adauga" data-pag="${esc(p.id)}">Adaugă rând</button>` : ""}
        </div>
      </div>
    </div>
  </section>`;
}

/**
 * Numarul paginii, de ales (Adrian, 22 decembrie 2026: ordinea e cifra
 * incercuita; omul o corecteaza cand modelul a citit-o gresit sau lipseste).
 * O lista, nu o caseta: ordinea se schimba la alegere, nu la fiecare tasta.
 */
function alegeNumar(p: PaginaSantier, total: number): string {
  const pana = Math.max(total + 5, p.numar ?? 0, 10);
  const val = [["", "—"], ...Array.from({ length: pana }, (_, i) => [String(i + 1), String(i + 1)])];
  return `<label class="hint">Nr. pagină <select data-sc="numar" data-pag="${esc(p.id)}" aria-label="${esc(`Numărul paginii, ${p.nume}`)}">${
    val.map(([v, t]) => `<option value="${v}"${String(p.numar ?? "") === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
}

/** „Etaj 1 (continuat de pe pagina 1) · izolația luată de la Parter”: unde s-a pus pagina. */
function locurilePaginii(l: LegaturaPagina): string {
  if (l.locuri.length === 0) return "";
  const dePe = l.continuat ? (l.continuat.dePe.numar ? `pagina ${l.continuat.dePe.numar}` : "pagina de dinainte") : "";
  const parti = l.locuri.map((loc) => {
    const cont = l.continuat && cheieLoc(l.continuat.loc) === cheieLoc(loc) ? ` (continuat de pe ${dePe})` : "";
    const de = l.straturiDeLa.find((x) => cheieLoc(x.loc) === cheieLoc(loc));
    return `${loc}${cont}${de ? `, izolația luată de la ${de.de}` : ""}`;
  });
  return `<p class="hint" data-locuri>${esc(parti.join(" · "))}</p>`;
}

/** Ce vine în coloana de valoare a rezumatului, pe un rând de pe o pagină. */
export type ValoareRand =
  | { fel: "plan" | "plus" | "lista"; bani: number }
  | { fel: "nu_e" | "de_ales" | "fara_pret" | "se_cauta" };

const eurScurt = (n: number): string => `${n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/**
 * La sfarsitul citirii, pe fiecare loc (Adrian, 22 decembrie 2026): de pe ce
 * pagini vine, ce s-a masurat, unit peste pagini, si cat face; apoi totalul.
 * Valoarea o da ecranul (`valoare`): la situatie din oferta santierului, la
 * oferta din liste; la comanda nu se socoteste.
 */
export function cardRezumat(locuri: readonly LocRezumat[], o: { scop: Scop; valoare?: (r: RandSantier) => ValoareRand | undefined }): string {
  if (locuri.length === 0) return "";
  const cuBani = o.scop !== "comanda" && !!o.valoare;
  let total = 0;
  let plus = 0;
  let nuE = 0;
  let deAles = 0;
  let faraPret = 0;
  let seCauta = 0;
  const sectiuni = locuri.map((l) => {
    let sumaLoc = 0;
    const ordonate = [...l.randuri].sort((a, b) => straturi(a.rand).localeCompare(straturi(b.rand), "ro")
      || diametru(a.rand).localeCompare(diametru(b.rand), "ro", { numeric: true }));
    const randuri = ordonate.map((x) => {
      let bani = 0;
      const feluri = new Set<string>();
      for (const r of x.surse) {
        const v = o.valoare?.(r);
        if (!v) continue;
        feluri.add(v.fel);
        if ("bani" in v) {
          bani += v.bani;
          if (v.fel === "plus") plus += v.bani; else total += v.bani;
        } else if (v.fel === "nu_e") nuE++;
        else if (v.fel === "de_ales") deAles++;
        else if (v.fel === "fara_pret") faraPret++;
        else seCauta++;
      }
      sumaLoc += bani;
      const text = feluri.has("se_cauta") ? "se caută…"
        : bani > 0 ? `${eurScurt(bani)}${feluri.has("plus") ? " · lucrare în plus" : ""}${feluri.size > 1 ? " · o parte fără preț" : ""}`
        : feluri.has("nu_e") ? "nu e în ofertă"
        : feluri.has("de_ales") ? "de ales în situație"
        : feluri.has("fara_pret") ? "fără preț în listă" : "—";
      return `<tr><td data-eticheta="Izolație">${esc(straturi(x.rand))}</td>
        <td data-eticheta="Diametru">${esc(diametru(x.rand))}</td>
        <td data-eticheta="Piesă">${esc(ELEMENT[x.rand.element].nume)}</td>
        <td class="n" data-eticheta="Cantitate">${esc(`${cifra(x.cantitate)} ${ELEMENT[x.rand.element].um}`)}</td>
        ${cuBani ? `<td class="n" data-eticheta="Valoare">${esc(text)}</td>` : ""}</tr>`;
    });
    const pagini = [l.pagini.length ? `${l.pagini.length === 1 ? "pagina" : "paginile"} ${intervalePagini(l.pagini)}` : "",
      l.faraNumar ? (l.faraNumar === 1 ? "o pagină fără număr" : `${l.faraNumar} pagini fără număr`) : ""].filter(Boolean).join(" și ");
    const capete = ["Izolație", "Diametru", "Piesă", "Cantitate", ...(cuBani ? ["Valoare"] : [])];
    return `<section class="sant-zona">
      <h3>${esc(l.loc)}${pagini ? ` <span class="hint">· ${esc(pagini)}</span>` : ""}${cuBani && sumaLoc > 0 ? ` <span class="hint">· ${esc(eurScurt(sumaLoc))}</span>` : ""}</h3>
      ${l.straturiDeLa.length ? `<p class="hint">Izolația luată de la ${esc(l.straturiDeLa.join(", "))}.</p>` : ""}
      ${tabel(capete, randuri)}
    </section>`;
  });
  const sub: string[] = [];
  if (o.scop === "situatie") {
    if (plus > 0) sub.push(`Lucrare în plus, cu prețul scris de tine: ${eurScurt(plus)}.`);
    if (nuE) sub.push(`${nuE === 1 ? "Un rând nu e" : `${nuE} rânduri nu sunt`} în oferta șantierului și n-au preț: nu intră în valoare.`);
    if (deAles) sub.push(`${deAles === 1 ? "Un rând se potrivește" : `${deAles} rânduri se potrivesc`} pe mai multe poziții: alegi în situație, iar valoarea lor nu e aici.`);
  }
  if (o.scop === "oferta" && faraPret) sub.push(`${faraPret === 1 ? "Un rând n-are" : `${faraPret} rânduri n-au`} preț în listă: se vede la verificare.`);
  if (seCauta) sub.push("Prețurile se caută…");
  const titluTotal = o.scop === "situatie" ? "Total din oferta șantierului" : "Total după listele de prețuri";
  return `<section class="imp-card" id="rezumat" aria-label="Pe fiecare loc">
    <h2>Pe fiecare loc</h2>
    <p class="hint">Rândurile de pe toate paginile, adunate pe loc. ${o.scop === "comanda" ? "La comanda de material nu se socotește valoarea."
      : o.scop === "situatie" ? "Valoarea e din prețurile ofertei, doar pentru rândurile care sunt în ofertă."
      : "Valoarea e din listele de prețuri, fără discount; oferta finală iese după verificare."}</p>
    ${sectiuni.join("")}
    ${cuBani ? `<p><strong>${titluTotal}: ${esc(eurScurt(total))}</strong>${o.scop === "situatie" && plus > 0 ? ` · cu lucrarea în plus: ${esc(eurScurt(total + plus))}` : ""}</p>` : ""}
    ${sub.map((x) => `<p class="hint">${esc(x)}</p>`).join("")}
  </section>`;
}

/**
 * Panoul cu poza mare, unul pe ecran: poza aleasă pe tot ecranul, cu ✕ în colț
 * (și Escape, și clic lângă poză) care o readuce la miniatură.
 */
export const previzualizare = (): string => `<dialog class="sant-mare" id="sant-mare" aria-label="Poza mărită">
    <img alt="" />
    <button type="button" class="cel-scoate" data-act="micsoreaza" aria-label="Închide poza" title="Închide">✕</button>
  </dialog>`;

/**
 * Pentru ce sunt pozele (Andrei, 2 octombrie 2026): masuratori inainte de
 * oferta (clientii din apropiere) sau ce s-a executat, pentru situatie.
 * Citirea si verificarea sunt aceleasi; difera unde pleaca randurile.
 */
export type Scop = "oferta" | "situatie" | "comanda";

/** Șantierul pe care pleacă pozele (situația sau comanda lui). */
export interface SantierAles {
  id: string;
  denumire: string;
  client: string;
}

/**
 * Ce face omul cand pozele nu se citesc singure. Fara mesajul asta pagina
 * trecea direct pe „scrii de mana”, iar omul credea ca modelul a citit poza si
 * n-a gasit nimic (14 octombrie 2026). Motivul tehnic (link demo, server fara
 * cheie) nu se spune: omului de la birou nu-i spune nimic (Andrei, 18 octombrie
 * 2026). Se spune doar ce are de facut.
 */
export function mesajModel(m: StareModel | undefined): string {
  if (m === undefined || m === "pornit") return "";
  const text = m === "nu-raspunde"
    ? "Pozele nu s-au putut citi acum. Apasă „Încearcă din nou” sau scrie rândurile de pe poză, lângă ea."
    : "Aici pozele nu se citesc singure. Încarcă poza, apoi scrie rândurile de pe ea în tabelul de lângă, cu „Adaugă rând”.";
  return `<div class="sant-model" role="status">
    <p>${stare(m === "nu-raspunde" ? "Nu s-au citit" : "Scrii de mână", "atentie")} ${esc(text)}</p>
    ${m === "nu-raspunde" ? `<button type="button" class="secundar" data-act="verifica-model">Încearcă din nou</button>` : ""}
  </div>`;
}

/**
 * Sus, „Alege pozele”. Nimic de ales înainte: pentru ofertă tipul se alege la
 * verificare, ca la orice cerere; pentru situație și comandă, șantierul și
 * scopul vin din fila lucrării de pe care s-a intrat (din 15 noiembrie 2026
 * Măsurători nu mai e ecran de sine stătător, deci alegerea lor a ieșit).
 */
export function cardIncarca(o: { eroare: string; trimisa?: string; model?: StareModel }): string {
  return `<section class="imp-card imp-incarca">
    <label class="imp-drop" id="drop" for="poze">
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/></svg>
      <span class="imp-drop-buton">Alege pozele</span>
      <span class="imp-drop-sub">sau trage-le aici · o poză pentru fiecare pagină de carnet</span>
      <input id="poze" type="file" accept="image/*" multiple />
    </label>
    ${mesajModel(o.model)}
    ${o.eroare ? `<p class="alerta" role="alert">${esc(o.eroare)}</p>` : ""}
    ${o.trimisa ? `<p class="hint">${esc(o.trimisa)}</p>` : ""}
  </section>`;
}

/** Un import din istoric cu care se pot compara masuratorile. */
export interface ListaClient { id: string; nume: string }

export function cardTrimite(o: {
  pagini: PaginaSantier[]; titlu: string; scop?: Scop; santier?: SantierAles | null; lucreaza?: boolean;
  liste?: ListaClient[]; comparaCu?: string; mesaj?: string;
  /** La situație: rânduri care nu sunt în ofertă și n-au preț scris. */
  faraPret?: number;
}): string {
  if (o.pagini.length === 0) return "";
  const neverificate = o.pagini.filter((p) => !p.verificata).length;
  const randuri = o.pagini.reduce((s, p) => s + p.randuri.filter((r) => r.cantitate > 0).length, 0);
  const dublu = o.pagini.reduce((s, p) => s + p.randuri.filter((r) => r.pret_dublu).length, 0);
  const dinPagini = `${randuri} rânduri din ${o.pagini.length === 1 ? "o pagină" : `${o.pagini.length} pagini`}`;
  const lipsa = neverificate > 0
    ? `<p class="imp-oferta-lipsa">Mai ${neverificate === 1 ? "e o pagină neverificată" : `sunt ${neverificate} pagini neverificate`}.
      ${o.scop === "situatie" ? "În situație intră" : o.scop === "comanda" ? "Comanda se face" : "Oferta se face"} doar din pagini verificate.</p>`
    : "";
  if (o.scop === "comanda") {
    const oprit = neverificate > 0 || randuri === 0 || !o.santier || o.lucreaza;
    return `<form class="imp-card imp-formular" id="trimite">
    <h2>Fă comanda pentru ce s-a măsurat</h2>
    <p class="hint">${dinPagini}. ${o.santier
      ? `Materialul pentru rândurile măsurate se calculează ca la ofertă (pierderi, tuburi până la prag, piese în metri),
        apoi se scade ce e acum pe șantierul „${esc(o.santier.denumire)}” și ce e comandat și n-a sosit. Ce rămâne se
        rotunjește la ambalaj și devine câte o ciornă pe furnizor, cu prețul lui, în Comenzi. O verifici și o trimiți de acolo.`
      : "Șantierul nu mai e deschis."}</p>
    ${lipsa}
    ${o.mesaj ? `<p class="hint" role="status">${esc(o.mesaj)}</p>` : ""}
    <div class="imp-formular-butoane">
      <button type="submit" class="primar"${oprit ? " disabled" : ""}>${o.lucreaza ? "Se calculează materialele…" : "Fă ciornele comenzii"}</button>
    </div>
  </form>`;
  }
  if (o.scop === "situatie") {
    const oprit = neverificate > 0 || randuri === 0 || !o.santier || o.lucreaza;
    return `<form class="imp-card imp-formular" id="trimite">
    <h2>Pune în situația de lucrări</h2>
    <p class="hint">${dinPagini}. ${o.santier
      ? `Fiecare rând se pune pe poziția din oferta șantierului „${esc(o.santier.denumire)}” care e aceeași lucrare
        (material, grosime, diametru, formă). Se deschide o situație nouă, completată; o verifici și o salvezi pe pagina lucrării.
        Ce nu se potrivește sigur rămâne de ales de tine, iar ce nu e în ofertă și are preț scris intră ca lucrare în plus.`
      : "Șantierul nu mai e deschis."}</p>
    ${o.faraPret ? `<p class="hint" data-fara-pret>${o.faraPret === 1 ? "Un rând nu e în ofertă și n-are preț"
      : `${o.faraPret} rânduri nu sunt în ofertă și n-au preț`}: scrie-l în coloana „Preț”, altfel nu intră în situație.</p>` : ""}
    ${lipsa}
    <div class="imp-formular-butoane">
      <button type="submit" class="primar"${oprit ? " disabled" : ""}>${o.lucreaza ? "Se potrivesc rândurile…" : "Pune în situație"}</button>
    </div>
  </form>`;
  }
  return `<form class="imp-card imp-formular" id="trimite">
    <h2>Trimite la ofertă</h2>
    <div class="imp-campuri">
      <label>Obiectiv (apare în titlul listei)<input name="titlu" value="${esc(o.titlu)}" autocomplete="off" placeholder="de ex. Stație de epurare" /></label>
    </div>
    <p class="hint">${dinPagini}. Rândurile trec prin
      verificarea de la import, apoi se descarcă oferta, ca la o listă în Excel.${dublu > 0
        ? ` La ${dublu === 1 ? "un rând" : `${dublu} rânduri`} cu „preț dublu” prețul e de două ori cel din listă; se vede la verificare.` : ""}</p>
    ${lipsa}
    ${(o.liste ?? []).length > 0 ? `<div class="imp-campuri">
      <label>Compară cu lista clientului (opțional)
        <select name="compara-cu">
          <option value="">— fără comparație —</option>
          ${o.liste!.map((l) => `<option value="${esc(l.id)}"${l.id === o.comparaCu ? " selected" : ""}>${esc(l.nume)}</option>`).join("")}
        </select>
      </label>
    </div>` : ""}
    <div class="imp-formular-butoane">
      ${(o.liste ?? []).length > 0 ? `<button type="button" data-act="compara"${!o.comparaCu || randuri === 0 || o.lucreaza ? " disabled" : ""}>${o.lucreaza ? "Se compară…" : "Compară"}</button>` : ""}
      <button type="submit" class="primar"${neverificate > 0 || randuri === 0 ? " disabled" : ""}>Trimite la ofertă</button>
    </div>
  </form>`;
}

const STARE_COMPARATIE: Record<StareComparatie, [string, "ok" | "atentie" | "neutru"]> = {
  la_fel: ["La fel", "ok"],
  diferit: ["Cantitate diferită", "atentie"],
  doar_in_lista: ["Nu s-a măsurat", "atentie"],
  doar_masurat: ["Lipsește din listă", "atentie"],
};

/**
 * Lista clientului fata de masuratori (`comparaCuLista`). Sus, ce nu se
 * potriveste; pozitiile la fel stau la final, ca omul sa nu le caute printre.
 */
export function cardComparatie(c: Comparatie, numeLista: string): string {
  const ordine: StareComparatie[] = ["diferit", "doar_in_lista", "doar_masurat", "la_fel"];
  const pozitii = [...c.pozitii].sort((a, b) => ordine.indexOf(a.stare) - ordine.indexOf(b.stare));
  const deVazut = pozitii.filter((p) => p.stare !== "la_fel").length;
  const cant = (x: number): string => (x === 0 ? "—" : nr(x, x % 1 ? 2 : 0));
  return `<section class="imp-card" id="comparatie">
    <h2>Lista clientului față de măsurători</h2>
    <p class="hint">Lista: ${esc(numeLista)}. ${deVazut === 0
      ? "Toate pozițiile se potrivesc."
      : `${deVazut === 1 ? "O poziție nu se potrivește" : `${deVazut} poziții nu se potrivesc`}.`}
      Pozițiile se compară după material, grosime, diametru și formă; cantitățile se adună pe toate zonele.
      Oferta se face din măsurători.</p>
    ${tabel(["Poziție", "În listă", "Măsurat", "Diferență", "Stare"], pozitii.map((p) => {
      const [text, ton] = STARE_COMPARATIE[p.stare];
      const dif = p.masurat - p.lista;
      return `<tr><td>${esc(p.text)}</td><td>${cant(p.lista)}</td><td>${cant(p.masurat)}</td>
        <td>${p.stare === "la_fel" ? "—" : `${dif > 0 ? "+" : ""}${nr(dif, dif % 1 ? 2 : 0)}`}</td><td>${stare(text, ton)}</td></tr>`;
    }))}
    ${c.necomparabile.length ? `<p class="hint">Nu s-au putut compara ${c.necomparabile.length === 1 ? "un rând" : `${c.necomparabile.length} rânduri`}
      (n-au fost citite complet): ${c.necomparabile.map((x) => `${esc(x.text.slice(0, 60))} (${x.sursa === "lista" ? "din listă" : "măsurat"})`).join("; ")}.</p>` : ""}
  </section>`;
}
