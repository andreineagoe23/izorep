/**
 * „Am primit o factură” (planul v2, Faza 6, D15): marcajul formularului, pur
 * si testat. Ce se intampla la apasare e in `web/ecrane/factura-directa.ts`.
 *
 * Tot ce a scris omul sta in `FormularFactura`, nu doar in casete: pagina
 * Comenzi se redeseneaza si cand scrie un coleg, iar factura inceputa nu are
 * voie sa se piarda.
 */
import { esc, tabel } from "./ecrane/tip.js";
import { cifra, numeArticol, unitate } from "./stoc-vizual.js";
import { numarInCelula, numarScris } from "./celula.js";
import { bani } from "../src/pricing/engine.js";
import { articolDinDenumire, denumireComanda, kgPeMp } from "../src/stoc/produse.js";
import { articolAccesoriu, articolDin, cheieBaza, type Articol } from "../src/stoc/registru.js";
import type { RandFactura } from "../src/stoc/factura-directa.js";
import { produseDeAles, produsDinDenumire, umAccesoriu } from "../src/stoc/accesorii.js";

export interface RandFormular extends Omit<RandFactura, "cantitate" | "pret"> {
  /** Cum le-a scris omul: „2,9” pe jumatate nu se pierde la redesenare. */
  cantitate: string;
  pret: string;
}

export interface FormularFactura {
  deschis: boolean;
  stare: "gol" | "citeste" | "gata" | "eroare" | "fara-citire";
  fisier?: { nume: string; dataUrl: string };
  mesaj?: string;
  /** Documentul citit e aviz, nu factura. */
  eAviz?: boolean;
  spre: string;
  furnizor: string;
  serie: string;
  numar: string;
  data: string;
  moneda: "RON" | "EUR";
  curs: string;
  transport: string;
  randuri: RandFormular[];
  gresit?: string;
  /** Confirmarea dupa ce factura a fost trecuta. */
  trecut?: string;
}

export const randDinCitire = (r: RandFactura): RandFormular =>
  ({ ...r, cantitate: numarInCelula(r.cantitate), pret: r.pret === null ? "" : pretInCelula(r.pret) });

/** Pretul din factura are patru zecimale („22,0780”): rotunjit la trei ar schimba suma. */
export const pretInCelula = (n: number): string => n.toLocaleString("ro-RO", { useGrouping: false, maximumFractionDigits: 6 });

/** Unitatea in care se scrie cantitatea: kg la tabla, ca pe factura. */
export const umRand = (a: Articol | null, um: string | null): string =>
  a ? (kgPeMp(a) !== null ? "kg" : unitate(a.um)) : (um ?? "").toLowerCase();

/**
 * Produsul cautat de om pe rand („sau caută un accesoriu”): doar o denumire din
 * lista firmei, aceeasi dupa normalizare, in unitatea de pe factura (fara ea,
 * bucati). Izolatia din lista ia articolul ei, ca in stoc sa fie una singura.
 */
export function accesoriuCautat(text: string, um: string | null): Articol | null {
  const g = text.trim() ? produsDinDenumire(text) : null;
  if (!g || g.potrivire !== "exacta" || g.produs.fel !== "produs") return null;
  const iz = g.produs.izolatie ? articolDinDenumire(g.produs.denumire) : null;
  return iz ? articolDin(iz) : articolAccesoriu(g.produs.denumire, umAccesoriu(um) ?? "buc");
}

const simbol = (m: "RON" | "EUR"): string => (m === "EUR" ? "€" : "lei");
const suma = (n: number): string => n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Cat se trece si cat ramane afara, ca omul sa compare cu totalul de pe factura. */
export function totaluri(f: Pick<FormularFactura, "randuri" | "transport">): { trecut: number; afara: number } {
  const val = (r: RandFormular): number => (numarScris(r.cantitate) ?? r.cantitateScrisa ?? 0) * (numarScris(r.pret) ?? 0);
  return {
    trecut: bani(f.randuri.filter((r) => !r.afara).reduce((t, r) => t + val(r), 0) + (numarScris(f.transport) ?? 0)),
    afara: bani(f.randuri.filter((r) => r.afara).reduce((t, r) => t + val(r), 0)),
  };
}

export function textTotal(f: Pick<FormularFactura, "randuri" | "transport" | "moneda">): string {
  const t = totaluri(f);
  return `Total: ${suma(t.trecut)} ${simbol(f.moneda)} fără TVA, cu transport${
    t.afara > 0 ? ` · nu se pun în stoc: ${suma(t.afara)} ${simbol(f.moneda)}` : ""}. Compară cu factura.`;
}

/** Ce are de facut omul pe rand; gol = nimic. */
export function notaRand(r: RandFormular): string {
  if (r.afara) return "Rămâne în afara stocului.";
  if (!r.articol) return "Alege materialul.";
  if (r.semn === "alt_um") return `Altă unitate pe factură. Scrie cantitatea în ${umRand(r.articol, r.um)}.`;
  if (r.semn === "dupa_dimensiuni") return "Potrivit după dimensiuni: verifică materialul.";
  if (r.semn === "dupa_denumire") return "Găsit în lista de produse după o denumire apropiată: verifică produsul.";
  if (r.semn === "fara_um") return `Fără unitate pe factură: verifică dacă sunt ${umRand(r.articol, r.um)}.`;
  return "";
}

export interface Alegeri {
  locuri: readonly { id: string; nume: string }[];
  furnizori: readonly string[];
  /** Ce cere santierul ales. */
  necesar: readonly Articol[];
  /** Restul materialelor cunoscute. */
  altele: readonly Articol[];
}

function optiuni(r: RandFormular, a: Alegeri): string {
  const ales = r.articol ? cheieBaza(r.articol) : null;
  const puse = new Set<string>();
  const grup = (lista: readonly Articol[]): string => lista.map((x) => {
    const cheie = cheieBaza(x);
    if (puse.has(cheie)) return "";
    puse.add(cheie);
    return `<option value="${esc(cheie)}"${!r.afara && cheie === ales ? " selected" : ""}>${esc(numeArticol(x))}</option>`;
  }).join("");
  const necesar = grup(a.necesar);
  const altele = grup([...(r.articol ? [r.articol] : []), ...a.altele]);
  return `<option value=""${!r.afara && !ales ? " selected" : ""}>Alege materialul</option>
    ${r.text ? `<option value="afara"${r.afara ? " selected" : ""}>Nu e material de stoc</option>` : ""}
    ${necesar ? `<optgroup label="Trebuie pe șantier">${necesar}</optgroup>` : ""}
    <optgroup label="${necesar ? "Alte materiale" : "Materiale"}">${altele}</optgroup>`;
}

function randTabel(r: RandFormular, f: FormularFactura, a: Alegeri): string {
  const scris = r.text
    ? `${esc(r.text)}<br><span class="hint">pe factură: ${r.cantitateScrisa !== null ? cifra(r.cantitateScrisa) : ""} ${esc(r.um ?? "fără unitate")}</span>`
    : `<button type="button" class="legatura" data-fd="scoate" data-rand="${esc(r.id)}">Scoate rândul</button>`;
  const id = esc(r.id);
  return `<tr>
    <td>${scris}</td>
    <td><select name="m-${id}" aria-label="Materialul" style="width:16rem;max-width:100%;min-width:0">${optiuni(r, a)}</select>
      <input name="c-${id}" list="fd-produse" autocomplete="off" placeholder="sau caută un accesoriu" aria-label="Caută în lista de produse"
        style="width:16rem;max-width:100%;min-width:0;margin-top:4px" />
      <span class="hint" data-fd-nota="${id}">${esc(notaRand(r))}</span></td>
    <td class="n"><input name="q-${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(r.cantitate)}" aria-label="Cantitatea" />
      <span class="hint" data-fd-um="${id}">${esc(umRand(r.articol, r.um))}</span></td>
    <td class="n"><input name="p-${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(r.pret)}" aria-label="Prețul unitar, fără TVA" />
      <span class="hint" data-fd-moneda>${simbol(f.moneda)}</span></td>
  </tr>`;
}

/** Zona de fisier; gol cand fisierul nici nu se citeste, nici nu se pastreaza (linkul demo). */
function zonaFisier(f: FormularFactura, citeste: boolean, pastreaza: boolean): string {
  if (!citeste && !pastreaza) return "";
  const nume = f.fisier?.nume ?? "";
  // Pozele mari nu incap in memoria filei: dupa reincarcare ramane doar numele.
  const pierdut = f.fisier && !f.fisier.dataUrl && pastreaza ? " Pagina s-a reîncărcat: alege fișierul încă o dată ca să rămână atașat." : "";
  const mesaj = f.stare === "citeste" ? `<p class="hint" role="status">Citesc ${esc(nume)}…</p>`
    : f.stare === "eroare" ? `<p class="alerta" role="alert">${esc(f.mesaj ?? "Documentul nu s-a putut citi.")} Scrie rândurile de mână.</p>`
    : f.stare === "fara-citire" ? `<p class="hint">${esc(nume)} se atașează la salvare.${pierdut}</p>`
    : f.stare === "gata" ? `<p class="hint" role="status">Am completat din ${esc(nume)}. Verifică cifrele cu factura.${pierdut}</p>${
      f.eAviz ? `<p class="alerta" role="alert">Documentul pare un aviz, nu o factură. Dacă ai comandat marfa din aplicație, apasă „A venit marfa” la comanda ei.</p>` : ""}` : "";
  return `<label class="imp-drop" style="min-height:0;padding:16px">
      <span class="imp-drop-buton">${citeste ? "Citește factura din poză sau PDF" : "Atașează factura (poză sau PDF)"}</span>
      <span class="imp-drop-sub">${citeste ? "Rândurile de mai jos se completează singure; le verifici tu." : "Rândurile le scrii tu mai jos."}</span>
      <input type="file" accept="image/*,application/pdf" data-fd-fisier />
    </label>${mesaj}`;
}

/** Comenzile furnizorului care inca asteapta marfa sau factura: intai acolo. */
export const textAsteptare = (furnizor: string, cate: number): string => (cate === 0 ? ""
  : `${furnizor} are ${cate === 1 ? "o comandă" : `${cate} comenzi`} în așteptare mai sus. Dacă factura e pentru ${
    cate === 1 ? "ea" : "una din ele"}, trece-o acolo, ca marfa să nu intre de două ori.`);

export function formularFactura(
  f: FormularFactura, a: Alegeri, o: { citeste: boolean; pastreaza: boolean; asteptare: string },
): string {
  const sel = (da: boolean): string => (da ? " selected" : "");
  return `${f.trecut ? `<p class="hint" role="status">${esc(f.trecut)}</p>` : ""}<details class="imp-card" data-fd-card${f.deschis ? " open" : ""}>
    <summary>Am primit o factură: marfă cumpărată fără comandă în aplicație</summary>
    <form class="mat-receptie" data-fd-form>
      <div class="imp-campuri">
        <label>Pentru ce e marfa<select name="spre">${a.locuri.map((l) =>
          `<option value="${esc(l.id)}"${sel(l.id === f.spre)}>${esc(l.nume)}</option>`).join("")}</select></label>
      </div>
      ${zonaFisier(f, o.citeste, o.pastreaza)}
      <div class="imp-campuri">
        <label>Furnizorul<input name="furnizor" list="fd-furnizori" autocomplete="off" value="${esc(f.furnizor)}" /></label>
        <label>Seria (opțional)<input name="serie" autocomplete="off" value="${esc(f.serie)}" /></label>
        <label>Numărul facturii<input name="numar" autocomplete="off" value="${esc(f.numar)}" /></label>
        <label>Data facturii<input name="data" type="date" value="${esc(f.data)}" /></label>
        <label>Moneda prețurilor<select name="moneda"><option value="RON"${sel(f.moneda === "RON")}>lei</option><option value="EUR"${sel(f.moneda === "EUR")}>euro</option></select></label>
        <label data-fd-curs${f.moneda === "EUR" ? " hidden" : ""}>Cursul de pe factură (lei pentru 1 €)<input name="curs" type="text" inputmode="decimal" autocomplete="off" value="${esc(f.curs)}" /></label>
        <label>Transport pe factură (opțional)<input name="transport" type="text" inputmode="decimal" autocomplete="off" value="${esc(f.transport)}" /></label>
      </div>
      <datalist id="fd-furnizori">${a.furnizori.map((x) => `<option value="${esc(x)}"></option>`).join("")}</datalist>
      ${f.randuri.length > 0 ? `<datalist id="fd-produse">${produseDeAles().map((p) => `<option value="${esc(p.denumire)}"></option>`).join("")}</datalist>` : ""}
      <p class="alerta" role="status" data-fd-asteptare${o.asteptare ? "" : " hidden"}>${esc(o.asteptare)}</p>
      ${f.randuri.length > 0
        ? tabel(["Pe factură", "Material", "Cantitate", "Preț unitar fără TVA"], f.randuri.map((r) => randTabel(r, f, a)), ["", "", "n", "n"], true) : ""}
      <p class="hint" data-fd-total${f.randuri.length > 0 ? "" : " hidden"}>${esc(textTotal(f))}</p>
      ${f.gresit ? `<p class="alerta" role="alert">${esc(f.gresit)}</p>` : ""}
      <div class="imp-formular-butoane">
        <button type="submit" class="primar"${f.stare === "citeste" ? " disabled" : ""}>Trece factura</button>
        <button type="button" class="secundar" data-fd="rand">Adaugă rând</button>
        <button type="button" class="secundar" data-fd="renunta">Renunță</button>
      </div>
      <p class="hint">Marfa intră în stoc cu prețurile de pe factură, iar comanda apare la „Primite”.</p>
    </form>
  </details>`;
}

/** De ce nu se poate citi formularul; altfel randurile gata de trecut. */
export function liniiDinFormular(f: FormularFactura):
  { linii: { id: string; articol: Articol; cantitate: number; pret: { valoare: number; moneda: "RON" | "EUR" } }[] } | { gresit: string } {
  const linii = [];
  for (const r of f.randuri) {
    if (r.afara) continue;
    if (!r.articol) {
      return { gresit: r.text ? `Alege materialul la „${r.text}” sau „Nu e material de stoc”.` : "Alege materialul pe rândul adăugat sau scoate rândul." };
    }
    const cantitate = numarScris(r.cantitate);
    const pret = numarScris(r.pret);
    const nume = denumireComanda(r.articol);
    if (cantitate === null || cantitate <= 0) return { gresit: `Scrie cantitatea la ${nume}.` };
    if (pret === null || pret < 0) return { gresit: `Scrie prețul la ${nume}.` };
    linii.push({ id: r.id, articol: r.articol, cantitate, pret: { valoare: pret, moneda: f.moneda } });
  }
  return { linii };
}
