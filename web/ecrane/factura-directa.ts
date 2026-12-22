/**
 * „Am primit o factură” pe pagina Comenzi (planul v2, Faza 6, D15): ce se
 * intampla la fiecare apasare. Marcajul e in `web/factura-vizual.ts`,
 * socotelile in `src/stoc/factura-directa.ts`, scrierea in `web/date.ts`.
 *
 * Factura inceputa sta aici, la nivel de modul, si in `sessionStorage`: o
 * citire care se termina dupa ce omul a schimbat ecranul nu se pierde, iar
 * Comenzi se poate redesena oricand (`cardFactura`).
 */
import { esc } from "./tip.js";
import { citesteDepozit, citestePlanuri, idNou, modDate, treceFacturaDirecta } from "../date.js";
import { articoleCunoscute, CENTRAL, depozite, deschis } from "../materiale.js";
import { citesteDocument, mesajCitire, pregatesteFisier } from "../citire-document.js";
import { numarScris } from "../celula.js";
import {
  accesoriuCautat, formularFactura, liniiDinFormular, notaRand, pretInCelula, randDinCitire, textAsteptare, textTotal, umRand,
  type Alegeri, type FormularFactura,
} from "../factura-vizual.js";
import { FURNIZORI } from "../../src/stoc/furnizori.js";
import { articolDin, cheieBaza, type Articol } from "../../src/stoc/registru.js";
import { articoleDinEvidenta, comenziInAsteptare, furnizorCitit, randuriDinCitire } from "../../src/stoc/factura-directa.js";
import { ATELIER } from "../../src/stoc/locuri.js";
import type { CitireAviz } from "../../src/stoc/aviz.js";

const CHEIE = "izorep-factura-directa";
const FIRMA = "RADOIA ISOLIRUNG SRL";

/**
 * Unde e montat formularul (23 decembrie 2026): `null` pe Comenzi, unde locul se alege;
 * id-ul santierului pe fila Materiale a lucrarii, unde locul e fix. Fiecare loc isi are
 * factura lui, in modul si in `sessionStorage`: cea inceputa pe o lucrare nu apare pe
 * Comenzi si nici pe alta lucrare.
 */
type Montare = string | null;
let montat: Montare = null;
const cheie = (m: Montare): string => (m ? `${CHEIE}:${m}` : CHEIE);

const gol = (m: Montare = montat): FormularFactura => ({
  deschis: false, stare: "gol", spre: m ?? CENTRAL, furnizor: "", serie: "", numar: "",
  data: new Date().toISOString().slice(0, 10), moneda: "RON", curs: "", transport: "", randuri: [],
});

function pastrat(m: Montare): FormularFactura {
  try {
    const brut = sessionStorage.getItem(cheie(m));
    if (!brut) return gol(m);
    const f = { ...gol(m), ...(JSON.parse(brut) as FormularFactura), ...(m ? { spre: m } : {}) };
    // O citire intrerupta de reincarcare nu se mai termina singura.
    return f.stare === "citeste" ? { ...f, stare: "gol" } : f;
  } catch { return gol(m); }
}

const formulare = new Map<string, FormularFactura>();
function stare(m: Montare = montat): FormularFactura {
  let x = formulare.get(cheie(m));
  if (!x) { x = pastrat(m); formulare.set(cheie(m), x); }
  return x;
}
/** Inlocuieste factura unui loc (golita, citita). */
const inlocuieste = (x: FormularFactura, m: Montare = montat): FormularFactura => { formulare.set(cheie(m), x); return x; };

function tine(m: Montare = montat): void {
  const x = stare(m);
  try { sessionStorage.setItem(cheie(m), JSON.stringify(x)); } catch {
    try {
      sessionStorage.setItem(cheie(m), JSON.stringify(x.fisier ? { ...x, fisier: { nume: x.fisier.nume, dataUrl: "" } } : x));
    } catch { /* fara stocare: ramane doar cat e pagina deschisa */ }
  }
}

function alegeri(spre: string): Alegeri {
  const st = citesteDepozit();
  const eDeschis = deschis();
  const altele = new Map<string, Articol>();
  for (const a of [...articoleCunoscute(st).map((x) => articolDin(x)), ...articoleDinEvidenta()]) altele.set(cheieBaza(a), a);
  return {
    // Atelierul primeste material doar prin transfer; factura e pentru un santier sau pentru central.
    // Montat pe o lucrare, singurul loc e santierul ei.
    locuri: depozite().filter((d) => d.id !== ATELIER && eDeschis(d.id) && (!montat || d.id === montat)),
    furnizori: FURNIZORI.map(([n]) => n),
    necesar: st.necesare.filter((n) => n.santier === spre).flatMap((n) => n.materiale.map((m) => articolDin(m))),
    altele: [...altele.values()],
  };
}

function asteptare(furnizor: string): string {
  const st = citesteDepozit();
  const nume = furnizorCitit(furnizor);
  return textAsteptare(nume, comenziInAsteptare(st.comenzi ?? [], st.miscari, nume).length);
}

/**
 * Deschis de pe fila Materiale a unei lucrari („Am primit o factură”, 22 decembrie 2026): formularul
 * vine deschis, cu marfa pentru santierul ei. Ce era scris ramane; se schimba doar locul.
 */
export function deschideFacturaPentru(santier: string): void {
  montat = null;
  const x = stare();
  x.deschis = true;
  x.spre = santier;
  tine();
}

/**
 * Pe fila Materiale a lucrarii (23 decembrie 2026): formularul se deschide acolo, pe santierul ei,
 * fara drum pe Comenzi. Ce era inceput pe lucrarea asta ramane.
 */
export function deschideFacturaPe(santier: string): void {
  montat = santier;
  const x = stare();
  x.deschis = true;
  delete x.trecut;
  tine();
}

/** „Factura … e trecută” nu mai e adevarat dupa ce omul a sters-o din istoricul filei Materiale. */
export function uitaConfirmarea(santier: string): void {
  delete stare(santier).trecut;
}

/** Cat e deschis formularul lucrarii: fila Materiale ascunde atunci butonul care il deschide. */
export const facturaDeschisaPe = (santier: string): boolean => stare(santier).deschis;

/**
 * Cardul, din ce a scris omul pana acum. Fara `santier`, al paginii Comenzi; cu el, al filei
 * Materiale a lucrarii, unde inchis nu se deseneaza (ramane doar confirmarea, dupa „Trece factura”).
 */
export function cardFactura(citeste: boolean, santier?: string): string {
  montat = santier ?? null;
  const x = stare();
  if (montat && !x.deschis) return x.trecut ? `<p class="hint" role="status">${esc(x.trecut)}</p>` : "";
  const a = alegeri(x.spre);
  // Santierul ales s-a inchis intre timp: inapoi la central, nu pe o alegere care nu mai exista.
  if (!montat && !a.locuri.some((l) => l.id === x.spre)) x.spre = CENTRAL;
  return formularFactura(x, a, { citeste, pastreaza: modDate() === "server", asteptare: asteptare(x.furnizor) });
}

function dinCitire(x: FormularFactura, c: CitireAviz): FormularFactura {
  const a = alegeri(x.spre);
  return {
    ...x, stare: "gata", eAviz: c.tip === "aviz",
    furnizor: c.furnizor ? furnizorCitit(c.furnizor) : x.furnizor,
    serie: c.serie ?? "", numar: c.numar ?? "",
    data: c.data && /^\d{4}-\d{2}-\d{2}$/.test(c.data) ? c.data : x.data,
    moneda: c.moneda ?? "RON",
    curs: c.curs && c.curs > 0 ? pretInCelula(c.curs) : "",
    transport: c.transport && c.transport > 0 ? pretInCelula(c.transport) : "",
    randuri: randuriDinCitire(c, a.necesar, a.altele, idNou).map(randDinCitire),
  };
}

let redeseneaza: () => void = () => {};

/**
 * Ascultarile, delegate pe pagina Comenzi sau, cu `santier`, pe fila Materiale a lucrarii.
 * `redesenare` o pune din nou, cu formularul la zi.
 */
export function legaFactura(root: HTMLElement, citeste: () => boolean, redesenare: () => void, santier?: string): void {
  montat = santier ?? null;
  redeseneaza = redesenare;
  delete stare().trecut; // spus o data, pe pagina pe care s-a trecut
  const formular = (): HTMLFormElement | null => root.querySelector("[data-fd-form]");
  const alFacturii = (e: Event): boolean => (e.target as HTMLElement).closest("[data-fd-form]") !== null;

  /** Din casete in stare. */
  function citesteCasetele(): void {
    const form = formular();
    const x = stare();
    if (!form) return;
    const d = new FormData(form);
    const val = (n: string): string => String(d.get(n) ?? "").trim();
    Object.assign(x, {
      spre: montat ?? (val("spre") || CENTRAL), furnizor: val("furnizor"), serie: val("serie"), numar: val("numar"), data: val("data"),
      moneda: val("moneda") === "EUR" ? "EUR" : "RON", curs: val("curs"), transport: val("transport"),
    });
    const a = alegeri(x.spre);
    const dupaCheie = new Map([...a.altele, ...a.necesar, ...x.randuri.flatMap((r) => (r.articol ? [r.articol] : []))].map((y) => [cheieBaza(y), y]));
    for (const r of x.randuri) {
      r.cantitate = val(`q-${r.id}`);
      r.pret = val(`p-${r.id}`);
      // Cautat in lista de produse: bate lista de mai sus pana la redesenare (atunci e ales in ea).
      const cautat = accesoriuCautat(val(`c-${r.id}`), r.um);
      if (cautat) { delete r.afara; delete r.semn; r.articol = cautat; continue; }
      const ales = val(`m-${r.id}`);
      if (ales === "afara") { r.afara = true; r.articol = null; continue; }
      delete r.afara;
      if (ales === (r.articol ? cheieBaza(r.articol) : "")) continue;
      r.articol = dupaCheie.get(ales) ?? null;
      delete r.semn; // materialul ales de om nu mai are ce verifica din potrivire
    }
    delete x.gresit;
    delete x.trecut;
    tine();
  }

  /** La fiecare tasta: totalul, unitatile, notele, fara redesenare (cursorul ramane in caseta). */
  function arata(): void {
    const form = formular();
    const x = stare();
    if (!form) return;
    const pune = (sel: string, text: string): void => {
      const el = form.querySelector<HTMLElement>(sel);
      if (el) { el.textContent = text; }
    };
    for (const r of x.randuri) {
      const id = CSS.escape(r.id);
      pune(`[data-fd-um="${id}"]`, umRand(r.articol, r.um));
      pune(`[data-fd-nota="${id}"]`, notaRand(r));
    }
    for (const el of form.querySelectorAll("[data-fd-moneda]")) el.textContent = x.moneda === "EUR" ? "€" : "lei";
    pune("[data-fd-total]", textTotal(x));
    const curs = form.querySelector<HTMLElement>("[data-fd-curs]");
    if (curs) curs.hidden = x.moneda === "EUR";
    const el = form.querySelector<HTMLElement>("[data-fd-asteptare]");
    if (el) { el.textContent = asteptare(x.furnizor); el.hidden = !el.textContent; }
  }

  async function laFisier(input: HTMLInputElement): Promise<void> {
    const ales = input.files?.[0];
    if (!ales) return;
    citesteCasetele();
    // Citirea tine de locul pe care a inceput: omul poate trece intre timp pe Comenzi sau pe alta lucrare.
    const m = montat;
    const aici = (): void => { if (montat === m) redeseneaza(); };
    let fisier: Awaited<ReturnType<typeof pregatesteFisier>>;
    try { fisier = await pregatesteFisier(ales); } catch { fisier = { gresit: "Poza nu s-a putut deschide. Încearcă alt fișier." }; }
    if ("gresit" in fisier) { stare(m).gresit = fisier.gresit; aici(); return; }
    if (!citeste()) { Object.assign(stare(m), { stare: "fara-citire", fisier }); tine(m); aici(); return; }
    Object.assign(stare(m), { stare: "citeste", fisier });
    aici();
    // Alt fisier ales sau „Renunță” intre timp: citirea veche nu mai scrie nimic.
    const inca = (): boolean => stare(m).stare === "citeste" && stare(m).fisier === fisier;
    try {
      const c = await citesteDocument(fisier);
      if (!inca()) return;
      inlocuieste(dinCitire(stare(m), c), m);
    } catch (e) {
      console.error(e);
      if (!inca()) return;
      Object.assign(stare(m), { stare: "eroare", mesaj: mesajCitire(e) });
    }
    tine(m);
    aici();
  }

  function trece(): void {
    citesteCasetele();
    const x = stare();
    const refuza = (gresit: string): void => { x.gresit = gresit; tine(); redeseneaza(); };
    const r = liniiDinFormular(x);
    if ("gresit" in r) return refuza(r.gresit);
    const curs = numarScris(x.curs);
    const transport = numarScris(x.transport);
    if (x.transport && transport === null) return refuza("Transportul nu e un număr.");
    const santier = citestePlanuri().find((p) => p.id === x.spre);
    const gresit = treceFacturaDirecta({
      id: idNou(), creat: new Date().toISOString(), spre: x.spre, ...(santier ? { santier: santier.id } : {}),
      firma: santier?.firma ?? FIRMA, furnizor: furnizorCitit(x.furnizor),
      document: { tip: "factura", ...(x.serie ? { serie: x.serie } : {}), numar: x.numar, data: x.data },
      ...(x.moneda === "RON" && curs ? { curs } : {}),
      ...(transport && transport > 0 ? { transport: { valoare: transport, moneda: x.moneda } } : {}),
      linii: r.linii,
    }, x.fisier);
    if (gresit) return refuza(gresit);
    const loc = alegeri(x.spre).locuri.find((l) => l.id === x.spre)?.nume ?? "depozit";
    const nou = inlocuieste(gol());
    tine();
    nou.trecut = `Factura ${[x.serie, x.numar].filter(Boolean).join(" ")} e trecută: ${r.linii.length} ${r.linii.length === 1 ? "material a intrat" : "materiale au intrat"} în ${loc}.`;
    redeseneaza();
  }

  // Inaintea ascultarilor lui Comenzi: `submit`-ul nostru nu are voie sa ajunga la ele.
  root.addEventListener("submit", (e) => {
    if (!alFacturii(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    trece();
  });
  root.addEventListener("input", (e) => { if (alFacturii(e)) { citesteCasetele(); arata(); } });
  root.addEventListener("change", (e) => {
    if (!alFacturii(e)) return;
    const t = e.target as HTMLInputElement;
    if (t.type === "file") { void laFisier(t); return; }
    // Accesoriul cautat: redesenat, ca lista de materiale sa-l arate ales.
    if (t.name.startsWith("c-")) { citesteCasetele(); redeseneaza(); return; }
    // Alt loc: alta lista „Trebuie pe șantier”.
    if (t.name === "spre") { citesteCasetele(); redeseneaza(); formular()?.querySelector<HTMLElement>("[name=spre]")?.focus(); return; }
    citesteCasetele();
    arata();
  });
  root.addEventListener("toggle", (e) => {
    const t = e.target as HTMLElement;
    if (!(t instanceof HTMLDetailsElement) || !t.matches("[data-fd-card]")) return;
    stare().deschis = t.open;
    tine();
    // Pe lucrare, inchis, formularul pleaca de pe fila si revine butonul care il deschide.
    if (montat && !t.open) redeseneaza();
  }, true);
  root.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-fd]");
    if (!b) return;
    citesteCasetele();
    const x = stare();
    if (b.dataset["fd"] === "renunta") inlocuieste(gol());
    if (b.dataset["fd"] === "scoate") x.randuri = x.randuri.filter((r) => r.id !== b.dataset["rand"]);
    if (b.dataset["fd"] === "rand") {
      x.randuri.push({ id: idNou(), text: "", cantitateScrisa: null, um: null, articol: null, cantitate: "", pret: "" });
    }
    tine();
    redeseneaza();
    if (b.dataset["fd"] === "rand") formular()?.querySelector<HTMLElement>(`[name="m-${CSS.escape(x.randuri.at(-1)!.id)}"]`)?.focus();
  });
}
