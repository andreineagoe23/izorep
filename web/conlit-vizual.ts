/**
 * Cardul listei Conlit din Setări › Liste de prețuri (Etapa 2, N7): prețul pe m²
 * pe clasa EI, de la ce zi, și „Schimbă prețurile”. Pur, fără DOM: îl desenează
 * `web/ecrane/preturi.ts` și îl țin testele.
 */
import { CLASE_EI, type ListaConlit } from "../src/pricing/conlit.js";
import { eur, esc, tabel } from "./ecrane/tip.js";

export interface StareCardConlit {
  lista: ListaConlit;
  /** Formularul de schimbare e deschis. */
  editare: boolean;
  /** Se poate schimba (pe server; nu pe linkul demo). */
  poateSchimba: boolean;
  eroare?: string;
  info?: string;
}

const zi = (iso: string): string => {
  const [a, l, z] = iso.split("-");
  return `${z}.${l}.${a}`;
};

const cifra = (n: number): string => String(n).replace(".", ",");

export function cardConlit(s: StareCardConlit): string {
  const l = s.lista;
  const deLa = l.implicita
    ? "Lista de pornire: EI60 e prețul din Oferta 27.04.2026 (NISAL). Prețurile furnizorului nu le-am primit încă."
    : `Prețurile de la ${esc(zi(l.valabil))}.`;
  const sus = `<h2>Conlit, protecție la foc a tubulaturii</h2>
    <p class="hint" style="margin:0 0 12px">${deLa} Se aplică la tubulatura de desfumare și ventilație cu clasă de foc, pe m²
      de tubulatură izolată. O clasă fără preț iese la import „Fără preț”, cu prețul pus de mână; o cerere fără clasă
      scrisă intră la întrebările pentru client.</p>`;
  const mesaje = `${s.eroare ? `<p class="alerta" role="alert">${esc(s.eroare)}</p>` : ""}${
    s.info ? `<p class="hint" role="status">${esc(s.info)}</p>` : ""}`;
  if (!s.editare) {
    const randuri = CLASE_EI.map((c) => `<tr><td>EI${c}</td><td class="n">${
      l.pe_mp[c] === null ? `<span class="hint">fără preț: se pune de mână</span>` : `${eur(l.pe_mp[c]!)} / m²`}</td></tr>`);
    return `<section class="imp-card" id="card-conlit">${sus}
      ${tabel(["Clasa", "Preț"], randuri, ["", "n"])}
      ${mesaje}
      ${s.poateSchimba ? `<div class="mat-actiuni"><button type="button" class="secundar" data-act="conlit-schimba">Schimbă prețurile</button></div>`
        : `<p class="hint">Prețurile se schimbă în aplicația de pe server, nu pe linkul demo.</p>`}
    </section>`;
  }
  const azi = new Date().toISOString().slice(0, 10);
  return `<form class="imp-card" id="card-conlit">${sus}
    <div class="imp-campuri">
      ${CLASE_EI.map((c) => `<label>EI${c}, € / m²<input name="ei${c}" type="text" inputmode="decimal" autocomplete="off"
        value="${l.pe_mp[c] === null ? "" : cifra(l.pe_mp[c]!)}" placeholder="gol = fără preț" /></label>`).join("")}
      <label>Se aplică de la<input name="valabil" type="date" value="${l.implicita ? azi : esc(l.valabil > azi ? l.valabil : azi)}" required /></label>
    </div>
    <p class="hint">Ofertele salvate înainte rămân cu prețurile lor. Cererile deschise de acum iau prețurile noi.</p>
    ${mesaje}
    <div class="imp-formular-butoane">
      <button type="submit" class="primar">Salvează prețurile</button>
      <button type="button" class="secundar" data-act="conlit-renunta">Renunță</button>
    </div>
  </form>`;
}
