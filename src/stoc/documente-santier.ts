/**
 * Facturile si avizele unui santier (23 decembrie 2026): istoricul de pe fila
 * Materiale a lucrarii. Adrian: „sa tina minte care s-a introdus acolo”, si sa
 * se poata sterge o factura gresita, cu marfa ei scoasa din stoc.
 *
 * Nu e o evidenta noua: documentele se citesc din intrarile comenzilor care vin
 * pe santier (`spre` sau `santier`), ca „Ce a venit” de pe Comenzi
 * (`receptiiPeComanda`), dar si cele anulate, care raman in istoric. Stergerea
 * e tot „Anulează recepția” (`anulareReceptie`, storno pe intrari); in plus,
 * comanda facuta doar din factura fara comanda se anuleaza dupa ea
 * (`comandaDeAnulat`), altfel ar ramane „comandat, vine” pe necesar.
 *
 * Pur, fara I/O: ruleaza la fel in pagina si in teste.
 */
import {
  cheieDocument, receptiiPeComanda, stareComanda, type Comanda, type DocumentAtasat, type DocumentIntrare,
} from "./comenzi.js";
import { esteAnulata, type Miscare } from "./registru.js";

export interface DocumentSantier {
  comanda: Comanda;
  /** `cheieDocument`: tipul, seria si numarul; ce primeste `anulareReceptie`. */
  cheie: string;
  document: DocumentIntrare;
  furnizor: string;
  /** Intrarile documentului, fara stornouri, anulate sau nu, in ordinea id-urilor. */
  intrari: Miscare[];
  /** Cand a fost inregistrat: prima intrare. */
  inregistrat: string;
  /** Are intrari neanulate: se poate sterge (e una din `receptiiPeComanda`). */
  activ: boolean;
  /** Toate intrarile anulate: data ultimului storno. */
  anulat?: string;
  /** Avizul inlocuit de factura care a venit dupa el: marfa a ramas, pe factura. */
  inlocuitDe?: string;
  /** Din pretul intrarilor: euro, si lei cand toate intrarile cu pret au lei. */
  valoare?: { eur: number; lei?: number };
  /** Comanda facuta din factura fara comanda: dupa stergere se anuleaza si ea. */
  dinFactura: boolean;
  /** Poza sau PDF-ul atasat la trecere, cand exista (doar pe server). */
  atasat?: DocumentAtasat;
}

const peSantier = (c: Comanda, santier: string): boolean => c.spre === santier || c.santier === santier;

/** „DM 0261”, „DM261”, „dm 261”: acelasi numar, pentru a gasi fisierul atasat. */
const numarCurat = (s: string): string => {
  const m = /^([A-Z]*)0*(.*)$/.exec(s.toUpperCase().replace(/[^A-Z0-9]/g, ""))!;
  return m[1]! + m[2]!;
};

/** Intrarile cu document ale comenzii (fara stornouri), pe document. */
function peDocument(c: Pick<Comanda, "id">, miscari: readonly Miscare[]): Map<string, Miscare[]> {
  const pe = new Map<string, Miscare[]>();
  for (const m of miscari) {
    if (m.tip !== "intrare" || m.anuleaza || m.comanda?.id !== c.id || !m.document) continue;
    const k = cheieDocument(m.document);
    pe.set(k, [...(pe.get(k) ?? []), m]);
  }
  return pe;
}

/**
 * Comanda facuta de „Am primit o factură” (`comandaDinFactura`, nota „din
 * factura …”), pe care n-a venit alt document. O comanda reala, facuta din
 * necesar, nu se anuleaza niciodata singura: ramane deschisa, ca pe Comenzi.
 */
export function eDinFactura(c: Comanda, miscari: readonly Miscare[]): boolean {
  return /^din factura /.test(c.nota ?? "") && peDocument(c, miscari).size === 1;
}

/**
 * Dupa stergerea facturii: comanda din factura nu mai are nimic primit, deci
 * s-ar socoti „comandat, vine” (`comandatNesosit`) si materialul n-ar mai aparea
 * la „Lipsește”. Atunci se anuleaza si ea.
 */
export function comandaDeAnulat(c: Comanda, miscariDupa: readonly Miscare[]): boolean {
  return !c.anulata && eDinFactura(c, miscariDupa) && stareComanda(c, miscariDupa) === "trimisa";
}

/** Facturile si avizele intrate pe santier, si cele anulate; cele mai noi sus. */
export function documenteSantier(
  santier: string, comenzi: readonly Comanda[], miscari: readonly Miscare[], atasate: readonly DocumentAtasat[] = [],
): DocumentSantier[] {
  const stornouri = new Map<string, Miscare>();
  for (const m of miscari) if (m.anuleaza) stornouri.set(m.anuleaza, m);
  const loc = new Map(miscari.map((m, i) => [m.id, i]));
  const out: (DocumentSantier & { ordine: number })[] = [];
  for (const c of comenzi) {
    if (!peSantier(c, santier)) continue;
    const active = new Set(receptiiPeComanda(c, miscari).map((r) => r.cheie));
    const dinFactura = eDinFactura(c, miscari);
    for (const [cheie, toate] of peDocument(c, miscari)) {
      const intrari = [...toate].sort((a, b) => a.id.localeCompare(b.id));
      const document = intrari[0]!.document!;
      const activ = active.has(cheie);
      const st = activ ? [] : intrari.map((m) => stornouri.get(m.id)).filter((x): x is Miscare => !!x);
      const inlocuit = st.map((x) => /^înlocuită de factura (.+)$/.exec(x.nota ?? "")?.[1]).find(Boolean);
      // Anulata din Istoric (storno pe storno) fara inregistrare: data intrarii.
      const anulat = activ || inlocuit ? undefined
        : st.map((x) => x.data).sort().at(-1) ?? (intrari.every((m) => esteAnulata(m, miscari)) ? intrari[0]!.data : undefined);
      const cuPret = intrari.filter((m) => m.pret);
      const eur = cuPret.reduce((s, m) => s + m.pret!.valoare * m.cantitate, 0);
      const lei = cuPret.every((m) => m.pret!.lei !== undefined) ? cuPret.reduce((s, m) => s + m.pret!.lei! * m.cantitate, 0) : undefined;
      const nr = numarCurat(`${document.serie ?? ""}${document.numar}`);
      const atasat = atasate.find((a) => a.comanda === c.id && a.tip === document.tip
        && (numarCurat(a.numar) === nr || numarCurat(a.numar) === numarCurat(document.numar)));
      out.push({
        comanda: c, cheie, document, furnizor: intrari[0]!.furnizor ?? c.furnizor, intrari,
        inregistrat: intrari.map((m) => m.data).sort()[0]!, activ, dinFactura,
        ...(anulat ? { anulat } : {}), ...(inlocuit ? { inlocuitDe: inlocuit } : {}),
        ...(cuPret.length > 0 ? { valoare: { eur: Math.round(eur * 100) / 100, ...(lei !== undefined ? { lei: Math.round(lei * 100) / 100 } : {}) } } : {}),
        ...(atasat ? { atasat } : {}),
        // Trecute în aceeași clipă (sau cu ceasul altui calculator): ultima scrisă e mai nouă.
        ordine: Math.max(...intrari.map((m) => loc.get(m.id) ?? 0)),
      });
    }
  }
  return out.sort((a, b) => b.inregistrat.localeCompare(a.inregistrat) || b.ordine - a.ordine).map(({ ordine: _o, ...d }) => d);
}
