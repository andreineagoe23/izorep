/**
 * Marcajul ecranului „Beneficiari” (plan v2, Faza 4), fără DOM și fără date
 * proprii: lista pe firme, pagina beneficiarului și dosarul. Ce face fiecare
 * buton hotărăște `web/ecrane/beneficiari.ts`.
 */
import {
  EXTENSII_PRIMITE, CE_SE_PRIMESTE, cheieDosar, eDosarDeLucrare,
  type Beneficiar, type Dosar, type FelFisier, type FisierDosar, type StareDosare,
} from "../src/lucrari/dosare.js";
import { panouStergere } from "./confirmare.js";
import { FIRME, firmaDupa, type IdFirma } from "./date/firme.js";
import { cate, dataScurta, esc, nr, tabel } from "./ecrane/tip.js";

export const adresaBeneficiari = (firma?: string): string => `#/beneficiari${firma ? `?firma=${encodeURIComponent(firma)}` : ""}`;
export const adresaDosar = (beneficiar: string, dosar?: string): string =>
  `#/beneficiari/${encodeURIComponent(beneficiar)}${dosar ? `/${encodeURIComponent(dosar)}` : ""}`;

/** „850 kB”, „3,2 MB”: cât scrie și Finder-ul. */
export function marimeText(octeti: number): string {
  if (octeti < 1000) return `${octeti} B`;
  if (octeti < 1_000_000) return `${nr(Math.round(octeti / 1000))} kB`;
  return `${nr(octeti / 1_000_000, 1)} MB`;
}

/**
 * Propoziția din Setări › Contul meu. Fișierele (cererile, pozele, PDF-urile) stau în afara bazei din
 * 23 decembrie 2026 (`docs/plan-r2.md`): totalul le adună pe amândouă, fără să spună unde stau.
 */
export function textMarime(m: { total: number; separat?: number; dosare: number }): string {
  if (!m.separat) return `Toate datele aplicației: ${marimeText(m.total)}, din care fișierele din dosare: ${marimeText(m.dosare)}.`;
  return `Toate datele aplicației: ${marimeText(m.total)}. Din ele, fișierele puse (Excel, poze, PDF): ${marimeText(m.separat)}, `
    + `din care în dosare: ${marimeText(m.dosare)}.`;
}

const lucrariText = (n: number): string => (n === 1 ? "o lucrare" : cate(n, "lucrări"));
const fisiereText = (n: number): string => (n === 0 ? "niciun fișier" : n === 1 ? "un fișier" : cate(n, "fișiere"));

/* ------------------------------------------------------------------ lista */

/** Beneficiarii firmei care se potrivesc cu textul: după nume sau după numele unui dosar (obiectivul). */
export function cautaBeneficiari(st: StareDosare, firma: IdFirma, text: string): Beneficiar[] {
  const t = cheieDosar(text);
  return st.beneficiari.filter((b) => b.firma === firma && (!t || cheieDosar(b.denumire).includes(t)
    || st.dosare.some((d) => d.beneficiar === b.id && cheieDosar(d.nume).includes(t))));
}

export function randuriBeneficiari(st: StareDosare, firma: IdFirma, text: string): string {
  const gasiti = cautaBeneficiari(st, firma, text);
  const scurt = firmaDupa(firma)!.scurt;
  if (gasiti.length === 0) {
    return `<p class="hint" style="margin:0">${text.trim()
      ? `Niciun beneficiar sau dosar la ${esc(scurt)} cu „${esc(text.trim())}”.`
      : `Niciun beneficiar încă la ${esc(scurt)}. Apare singur, cu dosarul lucrării, când descarci prima ofertă pentru el.`}</p>`;
  }
  return tabel(["Beneficiarul", "În dosare", ""], gasiti.map((b) => {
    const ale = st.dosare.filter((d) => d.beneficiar === b.id && eDosarDeLucrare(d)).length;
    const fis = st.fisiere.filter((f) => f.beneficiar === b.id).length;
    return `<tr>
      <td><b style="overflow-wrap:anywhere">${esc(b.denumire)}</b></td>
      <td>${ale ? `${lucrariText(ale)}, ` : ""}${fisiereText(fis)}</td>
      <td class="fix"><a class="secundar" href="${adresaDosar(b.id)}" aria-label="Deschide ${esc(b.denumire)}">Deschide</a></td>
    </tr>`;
  }));
}

export function listaBeneficiari(st: StareDosare, firma: IdFirma, text: string): string {
  return `<div class="imp">
    <nav class="file file-firme" aria-label="Firma">${FIRME.map((f) =>
      `<a href="${adresaBeneficiari(f.id)}" class="fila" data-firma="${f.id}"${f.id === firma ? ' aria-current="page"' : ""}>${esc(f.scurt)} <b>${
        st.beneficiari.filter((b) => b.firma === f.id).length}</b></a>`).join("")}</nav>
    <section class="imp-card">
      <div class="imp-campuri" style="margin-bottom:16px"><label>Caută un beneficiar sau o lucrare<input id="cauta-beneficiar" type="search" value="${esc(text)}"
        autocomplete="off" placeholder="de ex. Nisal, Hala Nord" /></label></div>
      <div id="beneficiari-randuri">${randuriBeneficiari(st, firma, text)}</div>
    </section>
  </div>`;
}

/* --------------------------------------------------- bucățile de pagină */

/** Ce e deschis pe pagină: un formular, o confirmare, un mesaj. */
export interface StarePagina {
  formular?: "dosar-nou" | "redenumeste" | "uneste" | undefined;
  /** Fișierul sau dosarul care așteaptă confirmarea ștergerii. */
  deSters?: { fel: "fisier" | "dosar"; id: string } | undefined;
  eroare?: string | undefined;
  info?: string | undefined;
  /** Se urcă fișiere: butoanele stau. */
  lucreaza?: boolean | undefined;
}

const mesaje = (s: StarePagina): string =>
  `<p class="hint" role="status" id="dosar-info" style="margin:0"${s.info ? "" : " hidden"}>${esc(s.info ?? "")}</p>${
    s.eroare ? `<p class="alerta" role="alert" style="white-space:pre-line">${esc(s.eroare)}</p>` : ""}`;

const inapoi = (href: string, text: string): string => `<p style="margin:0"><a class="legatura" href="${href}">← ${esc(text)}</a></p>`;

function butoaneAdauga(s: StarePagina, cuDosarNou: boolean): string {
  const stop = s.lucreaza ? " disabled" : "";
  return `<div class="mat-actiuni">
    <button type="button" class="primar" data-act="adauga"${stop}>Adaugă fișiere</button>
    ${cuDosarNou ? `<button type="button" class="secundar" data-act="dosar-nou"${stop}>Dosar nou</button>` : ""}
    <input type="file" id="dosar-fisiere" multiple accept="${EXTENSII_PRIMITE}" hidden aria-label="Alege fișierele" />
  </div>`;
}

const formularNume = (id: string, eticheta: string, valoare: string, buton: string): string =>
  `<form id="${id}" class="imp-card" novalidate>
    <div class="imp-campuri"><label>${eticheta}<input name="nume" value="${esc(valoare)}" maxlength="120" autocomplete="off" required /></label></div>
    <div class="imp-formular-butoane">
      <button type="submit" class="secundar">${buton}</button>
      <button type="button" class="secundar" data-act="renunta">Renunță</button>
    </div>
  </form>`;

const FEL: Record<FelFisier, string> = {
  incarcat: "", oferta: "oferta, în formatul nostru", oferta_client: "oferta, în fișierul clientului",
  situatie: "situația pentru aprobare, fără prețuri", receptie: "recepția, cu prețuri", comanda: "comanda",
};

/** Sub numele fișierului: ce document e, ca numele lung să nu trebuiască citit. */
function explicaFisier(f: FisierDosar): string {
  const versiune = (f.fel === "oferta" || f.fel === "oferta_client") && f.document ? `, versiunea ${f.document}` : "";
  return FEL[f.fel] ? `<br><span class="hint">${esc(FEL[f.fel] + versiune)}</span>` : "";
}

/** Un rând de fișier, oriunde ar sta el: în dosar sau deja în aplicație (cererea, avizul, poza). */
export interface RandFisier { nume: string; sub?: string; marime?: number; cand?: string; href: string; descarca: boolean; sterge?: string }

function tabelFisiere(randuri: readonly RandFisier[], linkuriStergere: boolean): string {
  return tabel(["Fișierul", "Mărimea", "Data", ""], randuri.map((r) => `<tr>
    <td><b style="overflow-wrap:anywhere">${esc(r.nume)}</b>${r.sub ?? ""}</td>
    <td class="fix">${r.marime !== undefined ? marimeText(r.marime) : ""}</td>
    <td class="fix">${r.cand ? esc(dataScurta(r.cand)) : ""}</td>
    <td class="fix"><a class="secundar" href="${esc(r.href)}" ${r.descarca ? "download" : 'target="_blank" rel="noopener"'} aria-label="${
      r.descarca ? "Descarcă" : "Deschide"} ${esc(r.nume)}">${r.descarca ? "Descarcă" : "Deschide"}</a>${
      linkuriStergere && r.sterge ? ` <button type="button" class="secundar" data-act="sterge-fisier" data-id="${esc(r.sterge)}" aria-label="Șterge ${esc(r.nume)}">Șterge</button>` : ""}</td>
  </tr>`));
}

const randDin = (f: FisierDosar, link: (id: string) => string): RandFisier => ({
  nume: f.nume, sub: explicaFisier(f), marime: f.marime, cand: f.cand, href: link(f.id), descarca: true,
  ...(f.fel === "incarcat" ? { sterge: f.id } : {}),
});

function confirmaFisier(s: StarePagina, fisiere: readonly FisierDosar[]): string {
  const f = s.deSters?.fel === "fisier" ? fisiere.find((x) => x.id === s.deSters!.id) : undefined;
  return f ? panouStergere({ ce: `fișierul „${f.nume}”`, linii: [`${f.nume}, ${marimeText(f.marime)}`], date: { id: f.id } }) : "";
}

function tabelDosare(st: StareDosare, dosare: readonly Dosar[]): string {
  return tabel(["Dosarul", "În el", ""], dosare.map((d) => {
    const inauntru = new Set([d.id, ...st.dosare.filter((x) => x.parinte === d.id).map((x) => x.id)]);
    return `<tr>
      <td><b style="overflow-wrap:anywhere">${esc(d.nume)}</b><br><span class="hint">${
        eDosarDeLucrare(d) ? `dosarul lucrării, din ${esc(dataScurta(d.creat))}` : "dosar făcut de voi"}</span></td>
      <td>${fisiereText(st.fisiere.filter((f) => f.dosar !== undefined && inauntru.has(f.dosar)).length)}</td>
      <td class="fix"><a class="secundar" href="${adresaDosar(d.beneficiar, d.id)}" aria-label="Deschide dosarul ${esc(d.nume)}">Deschide</a></td>
    </tr>`;
  }));
}

/* ------------------------------------------------- pagina beneficiarului */

export function paginaBeneficiar(st: StareDosare, b: Beneficiar, s: StarePagina, link: (id: string) => string): string {
  const dosare = st.dosare.filter((d) => d.beneficiar === b.id && !d.parinte);
  // Lucrările întâi, cele mai noi sus; apoi dosarele făcute de om, după nume.
  const lucrari = dosare.filter(eDosarDeLucrare).sort((x, y) => y.creat.localeCompare(x.creat));
  const aleOmului = dosare.filter((d) => !eDosarDeLucrare(d)).sort((x, y) => x.nume.localeCompare(y.nume, "ro"));
  const fisiere = st.fisiere.filter((f) => f.beneficiar === b.id && !f.dosar);
  const altii = st.beneficiari.filter((x) => x.firma === b.firma && x.id !== b.id);
  return `<div class="imp">
    ${inapoi(adresaBeneficiari(b.firma), "Toți beneficiarii")}
    <header class="pagina-antet"><div><p class="hint">${esc(firmaDupa(b.firma)?.scurt ?? b.firma)} · ${
      lucrari.length ? lucrariText(lucrari.length) : "nicio lucrare"}</p></div>${butoaneAdauga(s, true)}</header>
    ${mesaje(s)}
    ${s.formular === "dosar-nou" ? formularNume("form-dosar-nou", "Numele dosarului", "", "Fă dosarul") : ""}
    <section class="imp-card"><h2>Dosare</h2>${dosare.length ? tabelDosare(st, [...lucrari, ...aleOmului])
      : `<p class="hint" style="margin:0">Niciun dosar încă. Dosarul unei lucrări se face singur, când descarci oferta.</p>`}</section>
    ${fisiere.length ? `<section class="imp-card"><h2>Fișiere</h2>${tabelFisiere(fisiere.map((f) => randDin(f, link)), true)}${confirmaFisier(s, fisiere)}</section>` : ""}
    ${altii.length ? `<details class="imp-card"${s.formular === "uneste" ? " open" : ""} id="uneste">
      <summary>E același cu alt beneficiar?</summary>
      <form id="form-uneste" novalidate>
        <p class="hint" style="margin:0 0 12px">Toate dosarele și fișierele de aici trec la cel ales, iar „${esc(b.denumire)}” nu mai apare
          în listă. Ofertele viitoare pe numele ăsta merg tot la cel ales. Unirea nu se mai poate desface.</p>
        <div class="imp-campuri"><label>Rămâne beneficiarul<select name="cu" required><option value="">Alege…</option>${
          altii.map((x) => `<option value="${esc(x.id)}">${esc(x.denumire)}</option>`).join("")}</select></label></div>
        <div class="imp-formular-butoane"><button type="submit" class="secundar">Unește</button></div>
      </form></details>` : ""}
    <p class="hint" style="margin:0">${CE_SE_PRIMESTE}</p>
  </div>`;
}

/* ------------------------------------------------------- pagina dosarului */

/** Ce arată dosarul lucrării din ce e deja în aplicație, fără să fie copiat în el. */
export interface DinAplicatie {
  /** Adresa lucrării; lipsă când nu se mai găsește. */
  lucrare?: string | undefined;
  cerere?: RandFisier | undefined;
  avize: RandFisier[];
  poze: RandFisier[];
}
export const NIMIC_DIN_APLICATIE: DinAplicatie = { avize: [], poze: [] };

/** Grupele dosarului unei lucrări, în ordinea fluxului; doar cele care au ceva. */
export function grupeDosar(fisiere: readonly FisierDosar[], a: DinAplicatie, link: (id: string) => string): { titlu: string; randuri: RandFisier[] }[] {
  // Cele mai noi întâi: ultima ofertă e cea pe care o caută omul.
  const deFel = (...fel: FelFisier[]): RandFisier[] =>
    fisiere.filter((f) => fel.includes(f.fel)).sort((x, y) => y.cand.localeCompare(x.cand)).map((f) => randDin(f, link));
  return [
    { titlu: "Cererea clientului", randuri: a.cerere ? [a.cerere] : [] },
    { titlu: "Oferte", randuri: deFel("oferta", "oferta_client") },
    { titlu: "Comenzi, avize, facturi", randuri: [...deFel("comanda"), ...a.avize] },
    { titlu: "Situații și recepții", randuri: deFel("situatie", "receptie") },
    { titlu: "Poze din carnet", randuri: a.poze },
  ].filter((g) => g.randuri.length > 0);
}

export function paginaDosar(
  st: StareDosare, b: Beneficiar, d: Dosar, a: DinAplicatie, s: StarePagina, link: (id: string) => string,
): string {
  const parinte = d.parinte ? st.dosare.find((x) => x.id === d.parinte) : undefined;
  const fisiere = st.fisiere.filter((f) => f.dosar === d.id);
  const puse = fisiere.filter((f) => f.fel === "incarcat");
  const copii = st.dosare.filter((x) => x.parinte === d.id).sort((x, y) => x.nume.localeCompare(y.nume, "ro"));
  const deLucrare = eDosarDeLucrare(d);
  const sus = `${inapoi(adresaDosar(b.id, parinte?.id), parinte ? parinte.nume : b.denumire)}
    <header class="pagina-antet"><div><p class="hint">${esc(b.denumire)}${parinte ? ` · ${esc(parinte.nume)}` : ""}${
      deLucrare && a.lucrare ? ` · <a class="legatura" href="${esc(a.lucrare)}">Deschide lucrarea</a>` : ""}</p></div>${butoaneAdauga(s, deLucrare)}</header>
    ${mesaje(s)}
    ${s.formular === "dosar-nou" ? formularNume("form-dosar-nou", "Numele dosarului", "", "Fă dosarul") : ""}
    ${s.formular === "redenumeste" ? formularNume("form-redenumeste", "Numele nou al dosarului", d.nume, "Salvează numele") : ""}`;
  const cardPuse = puse.length || !deLucrare
    ? `<section class="imp-card"><h2>${deLucrare ? "Puse de voi" : "Fișiere"}</h2>${puse.length ? tabelFisiere(puse.map((f) => randDin(f, link)), true)
      : `<p class="hint" style="margin:0">Dosarul e gol. ${CE_SE_PRIMESTE}</p>`}${confirmaFisier(s, puse)}</section>`
    : "";
  if (!deLucrare) {
    const stergere = s.deSters?.fel === "dosar"
      ? `<section class="imp-card">${panouStergere({ ce: `dosarul „${d.nume}”`, linii: ["dosarul, care e gol"], date: { id: d.id } })}</section>` : "";
    return `<div class="imp">${sus}${cardPuse}${stergere}
      <div class="mat-actiuni">
        <button type="button" class="secundar" data-act="redenumeste">Redenumește dosarul</button>
        <button type="button" class="secundar" data-act="sterge-dosar">Șterge dosarul</button>
      </div></div>`;
  }
  const grupe = grupeDosar(fisiere, a, link);
  return `<div class="imp">${sus}
    ${grupe.map((g) => `<section class="imp-card"><h2>${g.titlu}</h2>${tabelFisiere(g.randuri, false)}</section>`).join("")}
    ${copii.length ? `<section class="imp-card"><h2>Dosare făcute de voi</h2>${tabelDosare(st, copii)}</section>` : ""}
    ${cardPuse}
    <p class="hint" style="margin:0">Ofertele, situațiile, recepțiile și comenzile intră singure aici când le descarci, exact cum au plecat.</p>
  </div>`;
}
