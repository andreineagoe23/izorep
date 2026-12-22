/**
 * Cardurile listelor de protecție la foc din Setări › Liste de prețuri: Conlit
 * (Etapa 2, N7: prețul pe m² pe clasa EI) și Pirorock (22 decembrie 2026: pe
 * grosimea plăcii, 40 / 60 mm). Același card, cu treptele și textele listei
 * (`DefinitieCard`); de la ce zi se aplică și „Schimbă prețurile”. Pur, fără
 * DOM: îl desenează `web/ecrane/preturi.ts` și îl țin testele.
 */
import { CLASE_EI, type ListaConlit, type ListaPeMp } from "../src/pricing/conlit.js";
import { GROSIMI_PIROROCK, type ListaPirorock } from "../src/pricing/pirorock.js";
import { eur, esc, tabel } from "./ecrane/tip.js";

export interface StareCardLista<K extends string> {
  lista: ListaPeMp<K>;
  /** Formularul de schimbare e deschis. */
  editare: boolean;
  /** Se poate schimba (pe server; nu pe linkul demo). */
  poateSchimba: boolean;
  eroare?: string;
  info?: string;
}

export type StareCardConlit = StareCardLista<(typeof CLASE_EI)[number]>;
export type StareCardPirorock = StareCardLista<(typeof GROSIMI_PIROROCK)[number]>;

/** Ce diferă între cele două liste: treptele, numele lor și textele cardului. */
export interface DefinitieCard<K extends string> {
  /** `card-conlit`, `card-pirorock`; și prefixul acțiunilor (`conlit-schimba`). */
  id: string;
  titlu: string;
  trepte: readonly K[];
  /** Antetul coloanei: „Clasa”, „Grosimea”. */
  coloana: string;
  /** Prefixul casetelor din formular: `ei60`, `g40`. */
  camp: string;
  /** „EI60”, „40 mm”. */
  eticheta: (k: K) => string;
  /** Textul de sus pe lista de pornire. */
  pornire: string;
  /** Când se aplică și ce face un rând fără preț. */
  aplicare: string;
}

export const CARD_CONLIT: DefinitieCard<(typeof CLASE_EI)[number]> = {
  id: "conlit", titlu: "Conlit, protecție la foc a tubulaturii", trepte: CLASE_EI, coloana: "Clasa", camp: "ei",
  eticheta: (c) => `EI${c}`,
  pornire: "Lista de pornire: EI60 e prețul din Oferta 27.04.2026 (NISAL). Prețurile furnizorului nu le-am primit încă.",
  aplicare: `Se aplică la tubulatura de desfumare și ventilație cu clasă de foc, pe m²
      de tubulatură izolată. O clasă fără preț iese la import „Fără preț”, cu prețul pus de mână; o cerere fără clasă
      scrisă intră la întrebările pentru client.`,
};

export const CARD_PIROROCK: DefinitieCard<(typeof GROSIMI_PIROROCK)[number]> = {
  id: "pirorock", titlu: "Pirorock (Techrock), protecție la foc a tubulaturii", trepte: GROSIMI_PIROROCK, coloana: "Grosimea", camp: "g",
  eticheta: (g) => `${g} mm`,
  pornire: "Lista e goală: prețurile Pirorock le scrie firma.",
  aplicare: `Se aplică la tubulatura protejată la foc cu plăci Pirorock (Techrock), pe m² de tubulatură izolată,
      după grosimea plăcii scrisă pe rând. O grosime fără preț, sau alta decât 40 și 60 mm, iese la import „Fără preț”,
      cu prețul pus de mână; o cerere fără grosime scrisă intră la întrebările pentru client.`,
};

const zi = (iso: string): string => {
  const [a, l, z] = iso.split("-");
  return `${z}.${l}.${a}`;
};

const cifra = (n: number): string => String(n).replace(".", ",");

export function cardListaFoc<K extends string>(d: DefinitieCard<K>, s: StareCardLista<K>): string {
  const l = s.lista;
  const deLa = l.implicita ? d.pornire : `Prețurile de la ${esc(zi(l.valabil))}.`;
  const sus = `<h2>${esc(d.titlu)}</h2>
    <p class="hint" style="margin:0 0 12px">${deLa} ${d.aplicare}</p>`;
  const mesaje = `${s.eroare ? `<p class="alerta" role="alert">${esc(s.eroare)}</p>` : ""}${
    s.info ? `<p class="hint" role="status">${esc(s.info)}</p>` : ""}`;
  if (!s.editare) {
    const randuri = d.trepte.map((c) => `<tr><td>${esc(d.eticheta(c))}</td><td class="n">${
      l.pe_mp[c] === null ? `<span class="hint">fără preț: se pune de mână</span>` : `${eur(l.pe_mp[c]!)} / m²`}</td></tr>`);
    return `<section class="imp-card" id="card-${d.id}">${sus}
      ${tabel([d.coloana, "Preț"], randuri, ["", "n"])}
      ${mesaje}
      ${s.poateSchimba ? `<div class="mat-actiuni"><button type="button" class="secundar" data-act="${d.id}-schimba">Schimbă prețurile</button></div>`
        : `<p class="hint">Prețurile se schimbă în aplicația de pe server, nu pe linkul demo.</p>`}
    </section>`;
  }
  const azi = new Date().toISOString().slice(0, 10);
  return `<form class="imp-card" id="card-${d.id}">${sus}
    <div class="imp-campuri">
      ${d.trepte.map((c) => `<label>${esc(d.eticheta(c))}, € / m²<input name="${d.camp}${c}" type="text" inputmode="decimal" autocomplete="off"
        value="${l.pe_mp[c] === null ? "" : cifra(l.pe_mp[c]!)}" placeholder="gol = fără preț" /></label>`).join("")}
      <label>Se aplică de la<input name="valabil" type="date" value="${l.implicita ? azi : esc(l.valabil > azi ? l.valabil : azi)}" required /></label>
    </div>
    <p class="hint">Ofertele salvate înainte rămân cu prețurile lor. Cererile deschise de acum iau prețurile noi.</p>
    ${mesaje}
    <div class="imp-formular-butoane">
      <button type="submit" class="primar">Salvează prețurile</button>
      <button type="button" class="secundar" data-act="${d.id}-renunta">Renunță</button>
    </div>
  </form>`;
}

export const cardConlit = (s: StareCardLista<(typeof CLASE_EI)[number]>): string => cardListaFoc(CARD_CONLIT, s);
export const cardPirorock = (s: StareCardLista<(typeof GROSIMI_PIROROCK)[number]>): string => cardListaFoc(CARD_PIROROCK, s);

export type { ListaConlit, ListaPirorock };
