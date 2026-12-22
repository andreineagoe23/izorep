import { micsoreaza, PlafonModel, rutaModel, stareModel, type StareModel } from "../imagine.js";
import { agrega, unesteRanduri, type RandSantier } from "../../src/santier/agrega.js";
import { continuaLocurile, inOrdine, rezumatLocuri, type LegaturaPagina } from "../../src/santier/pagini.js";
import { numeLoc } from "../../src/santier/loc.js";
import { RaspunsPoza, type Element, type Izolatie, type Jacheta } from "../../src/santier/schema.js";
import { legaCelule, numarScris, pastreazaCursorul } from "../celula.js";
import { ceriSpatiu } from "../meniu-stare.js";
import { spreCerere } from "../../src/santier/spre-cerere.js";
import { registruCerere } from "../../src/santier/registru.js";
import type { Destinatie } from "../../src/pricing/lists.js";
import { preda, predaSituatie } from "../predare.js";
import { adaugaPozitiePeste, citesteDepozit, citestePlanuri, modDate, puneComanda, salveazaMasuratori } from "../date.js";
import {
  cardComparatie, cardIncarca, cardPagina, cardRezumat, cardTrimite, cineRand, lipsa, pretAratat, previzualizare,
  type ListaClient, type PaginaSantier, type SantierAles, type Scop, type ValoareRand,
} from "../santier-vizual.js";
import { incarca as incarcaImport, listeaza as listeazaImporturi } from "../date.js";
import { stocSabloane } from "../stoc-sabloane.js";
import type { Comparatie } from "../../src/lucrari/comparatie.js";
import { esc, titluEcran, type Ecran } from "./tip.js";
import type { PretRand } from "../../src/lucrari/potrivire.js";
import { opresteSituatiaNoua } from "../../src/lucrari/situatii.js";
import { celulaPret, randuriFaraPret } from "../pret-rand-vizual.js";
import { citesteLucru, paginaRefacuta, scrieLucru } from "../masuratori-local.js";

/**
 * Măsurători: pozele carnetului -> randuri confirmate -> oferta sau situatia.
 *
 * Pozele vin in doua momente (Andrei, 2 octombrie 2026): inainte de oferta
 * (la clientii din apropiere firma masoara, iar oferta se face din poze) si in
 * timpul lucrarii (ce s-a executat). Citirea si verificarea sunt aceleasi; la
 * final randurile pleaca fie la import, ca o cerere, fie pe planul unui santier,
 * ca situatie noua (`src/lucrari/potrivire.ts`).
 *
 * Santierul nu foloseste aplicatia: scrie pe foaie si trimite poze. Omul de la
 * birou le incarca aici, modelul propune randurile (cand ruta exista: pe
 * server, dupa intrare; nu pe linkul de pe Pages), iar el le compara cu poza
 * si confirma pagina. Din
 * paginile verificate iese un registru `.xlsx` care trece prin import exact ca
 * o lista de la client — deci aceeasi tarifare, aceeasi verificare, aceeasi
 * oferta. Nicio a doua cale de pret.
 *
 * Starea sta la nivel de modul: plecat pe alt ecran si intors, munca e tot
 * acolo. Din 14 octombrie 2026 (R4) supravietuieste si reincarcarii: pozele si
 * randurile stau in IndexedDB pana pleaca (`web/masuratori-local.ts`).
 */
const RUTA_POZA = rutaModel("poza");
/** Cate pagini se citesc deodata. Fiecare apel dureaza secunde; doua tin progresul vizibil. */
const CONCURENTA = 2;

let pagini: PaginaSantier[] = [];
/** Pozele, pastrate ca „Citește din nou" sa aiba ce trimite. */
const fisiere = new Map<string, File>();
/** Pagina pe care ✕ a întrebat „Sigur scoți pagina?”; a doua apăsare o scoate. */
let deScos: string | null = null;
/** Numele ultimei liste trimise la import, ca omul sa stie ca a plecat. */
let trimisa = "";
/**
 * Redesenarea ecranului DESCHIS acum. O citire porneste pe un ecran si se poate
 * termina dupa ce omul a plecat si s-a intors: ea cheama ce e aici, nu
 * functia ecranului pe care a pornit, care nu mai e in pagina.
 */
let redeseneaza: (id?: string) => void = () => {};
let destinatie: Destinatie = "rezidential";
let scop: Scop = "situatie";
/** Santierul ales pentru „Pentru situatie”. */
let planAles = "";
/** Potrivirea ruleaza importul: cat dureaza, butonul e oprit. */
let lucreaza = false;
let titlu = "";
let eroare = "";
let urmator = 0;
/** Importul din istoric cu care se compara masuratorile, si rezultatul. */
let comparaCu = "";
let comparatie: { lista: string; c: Comparatie } | null = null;
/** Ce a ieșit la „Fă ciornele comenzii” când n-a fost nimic de comandat. */
let mesajComanda = "";

/**
 * Prețul fiecărui rând din pozele pentru situație, pe id-ul lui (D20): din
 * poziția găsită în planul șantierului. Se socotește din nou după fiecare
 * schimbare; un rând schimbat își pierde prețul vechi până vine cel nou.
 */
const preturi = new Map<string, PretRand>();
let ceasPreturi: ReturnType<typeof setTimeout> | undefined;
let randPreturi = 0;

/**
 * Pretul din liste al fiecarui rand, la pozele pentru oferta: doar pentru
 * rezumatul pe locuri (null = fara pret in liste). Socotit prin import, amanat.
 */
const preturiLista = new Map<string, number | null>();
let ceasLista: ReturnType<typeof setTimeout> | undefined;
let randLista = 0;

/** Ce s-a legat pe fiecare pagina la ultima trecere (`continuaLocurile`), pe id-ul ei. */
const legaturi = new Map<string, LegaturaPagina>();
/** Ordinea paginilor la ultima desenare: schimbata, se redeseneaza tot ecranul. */
let ordineDesenata = "";

/**
 * Leaga locurile peste pagini (Adrian, 22 decembrie 2026): randurile fara antet
 * iau locul paginii de dinainte, locurile fara izolatie pe a locului de dinainte.
 * O pagina ale carei randuri s-au schimbat acum se verifica din nou. Intoarce
 * paginile schimbate.
 */
function lega(): Set<string> {
  const schimbate = new Set<string>();
  legaturi.clear();
  for (const l of continuaLocurile(pagini)) {
    legaturi.set(l.id, l);
    if (l.schimbata) {
      schimbate.add(l.id);
      const p = pagini.find((x) => x.id === l.id);
      if (p) p.verificata = false;
    }
  }
  return schimbate;
}

/** Toate randurile, in ordinea carnetului, unite pe loc si element peste pagini. */
function toateRandurile(): RandSantier[] {
  lega();
  return unesteRanduri(inOrdine(pagini).flatMap((p) => p.randuri));
}

/** Lucrul din IndexedDB se reface o singura data, la prima deschidere dupa incarcarea paginii. */
let refacut = false;

/**
 * Unde e montat ecranul (22 octombrie 2026): pagina „Măsurători” (situație,
 * comandă) sau fila „Poze” din Cerere nouă (ofertă). Fiecare loc are lucrul lui:
 * starea de mai sus e a locului deschis, iar celălalt așteaptă în `stari`.
 * Doar un loc e în pagină odată, deci schimbul se face la montare.
 */
export type Loc = "oferta" | "santier";
let loc: Loc = "santier";
interface StareLoc {
  pagini: PaginaSantier[]; deScos: string | null; trimisa: string; destinatie: Destinatie; scop: Scop; planAles: string;
  titlu: string; eroare: string; comparaCu: string; comparatie: { lista: string; c: Comparatie } | null; mesajComanda: string; refacut: boolean;
}
const stari: Partial<Record<Loc, StareLoc>> = {};
function treciPe(nou: Loc): void {
  if (nou === loc) return;
  stari[loc] = { pagini, deScos, trimisa, destinatie, scop, planAles, titlu, eroare, comparaCu, comparatie, mesajComanda, refacut };
  const s = stari[nou] ?? {
    pagini: [], deScos: null, trimisa: "", destinatie: "rezidential", scop: nou === "oferta" ? "oferta" : "situatie", planAles: "",
    titlu: "", eroare: "", comparaCu: "", comparatie: null, mesajComanda: "", refacut: false,
  };
  ({ pagini, deScos, trimisa, destinatie, scop, planAles, titlu, eroare, comparaCu, comparatie, mesajComanda, refacut } = s);
  lucreaza = false;
  loc = nou;
}
const cheieLucru = (): string => (loc === "oferta" ? "oferta" : "curent");
let ceasSalvare: ReturnType<typeof setTimeout> | undefined;

/** Scrie lucrul in browser, amanat: o citire, o corectura si un clic vin unul dupa altul. */
function salveazaLucru(): void {
  clearTimeout(ceasSalvare);
  ceasSalvare = setTimeout(() => {
    const cheie = cheieLucru();
    void scrieLucru({
      scop, destinatie, planAles, titlu,
      pagini: pagini.flatMap((p) => {
        const poza = fisiere.get(p.id);
        return poza ? [{
          id: p.id, nume: p.nume, poza, stare: p.stare, eroare: p.eroare, randuri: p.randuri, note: p.note,
          verificata: p.verificata, faraModel: p.faraModel, numar: p.numar ?? null, antete: p.antete ?? [],
        }] : [];
      }),
    }, cheie);
  }, 300);
}

/**
 * Paginile lasate la jumatate inainte de reincarcare, cu pozele lor. Pe un
 * santier (`fix`), doar lucrul lasat pe acelasi santier si pentru acelasi
 * scop: altfel pozele altui santier s-ar fi pus pe cel deschis acum.
 */
async function refaLucrul(fix?: { plan: string; scop: Scop }): Promise<void> {
  if (refacut || pagini.length > 0) { refacut = true; return; }
  refacut = true;
  const aici = loc;
  // Lucrul pentru ofertă de dinainte de 22 octombrie 2026 stătea tot sub „curent”.
  const vechi = await citesteLucru();
  const l = aici === "oferta" ? (await citesteLucru("oferta")) ?? (vechi?.scop === "oferta" ? vechi : null)
    : vechi?.scop === "oferta" ? null : vechi;
  if (!l || l.pagini.length === 0 || loc !== aici) return;
  if (fix && (l.planAles !== fix.plan || l.scop !== fix.scop)) return;
  ({ scop, destinatie, planAles, titlu } = l);
  pagini = l.pagini.map((p) => {
    const f = new File([p.poza], p.nume, { type: p.poza.type });
    fisiere.set(p.id, f);
    return paginaRefacuta(p, URL.createObjectURL(f));
  });
}

const idNou = (): string => `${Date.now().toString(36)}-${(urmator++).toString(36)}`;

async function modelDisponibil(): Promise<StareModel> {
  return stareModel("poza");
}

/** Id-urile randurilor unice pe pagina, ca editarea sa stie ce rand e. */
const cuId = (randuri: RandSantier[]): RandSantier[] => randuri.map((r) => ({ ...r, id: idNou() }));

const randGol = (zona: string): RandSantier => ({
  id: idNou(), zona, diametru_valoare: null, diametru_tip: "exterior", izolatie: "vata_minerala", grosime_mm: 50,
  jacheta: "aluminiu", element: "ml", pret_dublu: false, cantitate: 0, termeni: [], nesigur: false,
});

/**
 * Pozele din timpul lucrării, pe un șantier: `#/masuratori/<santier>/<situatie|comanda>`,
 * intrat din filele lucrării („Situație din poze”, „Comandă din poze”).
 * Din 15 noiembrie 2026 (planul UX, Faza 4) nu mai e ecran de sine stătător:
 * fără șantier (adresa veche `#/masuratori`, `#/santier`), sau cu unul închis,
 * pagina spune de unde se intră, cu un link la Lucrări. Alegerea scopului și a
 * șantierului a ieșit odată cu ea.
 */
export const ecran: Ecran = {
  id: "masuratori",
  titlu: "Poze din carnet",
  render: (root) => {
    const [, plan, ce] = location.hash.replace(/^#\/?/, "").split("/").map((x) => decodeURIComponent(x));
    const p = plan ? citestePlanuri().find((x) => x.id === plan) : undefined;
    const scopAles: Scop | undefined = ce === "situatie" || ce === "comanda" ? ce : undefined;
    if (p && !p.inchis && scopAles) return montezaPoze(root, "santier", { fix: { plan: p.id, scop: scopAles } });
    titluEcran("Poze din carnet");
    root.innerHTML = `<div class="imp"><section class="imp-card">
      <p style="margin:0 0 12px">${p?.inchis ? `Șantierul ${esc(p.denumire)} e închis: nu mai primește poze.`
        : "Pozele din carnet se pun de pe lucrarea lor: fila Situații, „Situație din poze”, sau fila Materiale, „Comandă din poze”."}</p>
      <a class="secundar" href="${p ? `#/lucrari/${encodeURIComponent(p.id)}` : "#/lucrari?stadiu=in-lucru"}">${p ? "Mergi la lucrare" : "Mergi la Lucrări"}</a>
    </section></div>`;
  },
};

/**
 * Pozele din carnet, montate în `root`. `laOferta`: ce face Cerere nouă după
 * „Trimite la ofertă” (e deja pe ecran; o navigare spre `#/import` n-ar schimba nimic).
 */
export async function montezaPoze(
  root: HTMLElement, unde: Loc, opt: { laOferta?: () => void; fix?: { plan: string; scop: Scop } } = {},
): Promise<void> {
  treciPe(unde);
  if (unde === "santier" && scop === "oferta") scop = "situatie";
  const fix = opt.fix;
  const inapoi = fix ? `#/lucrari/${encodeURIComponent(fix.plan)}/${fix.scop === "situatie" ? "situatii" : "materiale"}` : "";
  if (fix) {
    // Pozele rămase de pe alt șantier sau pentru alt scop nu se amestecă: au plecat la el.
    if (planAles !== fix.plan || scop !== fix.scop) { pagini = []; trimisa = ""; mesajComanda = ""; eroare = ""; }
    scop = fix.scop;
    planAles = fix.plan;
    const denumire = citestePlanuri().find((p) => p.id === fix.plan)?.denumire ?? "";
    titluEcran(`Poze de pe ${denumire}`, fix.scop === "situatie"
      ? "Pozele din carnet cu ce s-a executat. Rândurile citite, verificate de tine, ajung în situația nouă."
      : "Pozele din carnet cu ce s-a măsurat. Rândurile citite, verificate de tine, devin ciornele comenzii.");
  }
  root.innerHTML = `<div class="imp sant">
    ${fix ? `<p style="margin:0"><a class="legatura" href="${esc(inapoi)}">← Înapoi la lucrare</a></p>` : ""}
    <div id="sant-incarca"></div>
    <div id="sant-pagini" class="imp-pagina"></div>
    <div id="sant-rezumat"></div>
    <div id="sant-trimite"></div>
    <div id="sant-comparatie"></div>
    ${previzualizare()}
  </div>`;
  const gazda = root.querySelector<HTMLElement>(".sant")!;
  let [model] = await Promise.all([modelDisponibil(), refaLucrul(fix)]);
  /** Importurile din istoric: listele clientilor cu care se pot compara masuratorile. */
  let liste: ListaClient[] = [];
  try { liste = (await listeazaImporturi()).map((x) => ({ id: x.id, nume: x.nume })); } catch { liste = []; }

  const santiere = (): SantierAles[] => citestePlanuri().filter((p) => !p.inchis).map((p) => ({ id: p.id, denumire: p.denumire, client: p.client }));
  /** Pe situatie, tipul ofertei e al santierului, nu cel ales sus. */
  const destinatiaPaginii = (): Destinatie =>
    scop !== "oferta" ? ((citestePlanuri().find((p) => p.id === planAles)?.destinatie as Destinatie | undefined) ?? destinatie) : destinatie;
  const incarca = (): string => cardIncarca({ eroare, trimisa, model });

  const deseneaza = (): void => {
    lega();
    const ordonate = inOrdine(pagini);
    ordineDesenata = ordonate.map((p) => p.id).join("|");
    gazda.querySelector("#sant-incarca")!.innerHTML = incarca();
    gazda.querySelector("#sant-pagini")!.innerHTML = ordonate
      .map((p, i) => `<div data-pagina="${p.id}">${cardPagina(p, i + 1, optiuniPagina(p))}</div>`).join("");
    deseneazaTrimite();
    legaDrop();
    salveazaLucru();
    cautaPreturile();
    // Cu pagini, tabelul rândurilor are nevoie de lățime, ca la import: bara se pliază.
    ceriSpatiu(gazda, pagini.length > 0);
  };
  const deseneazaTrimite = (): void => {
    gazda.querySelector("#sant-rezumat")!.innerHTML = pagini.some((p) => p.stare === "gata" && p.randuri.length > 0)
      ? cardRezumat(rezumatLocuri(pagini), { scop, valoare }) : "";
    gazda.querySelector("#sant-trimite")!.innerHTML = cardTrimite({
      pagini, titlu, scop, lucreaza, santier: santiere().find((x) => x.id === planAles) ?? null,
      ...(scop === "oferta" ? { liste, comparaCu } : {}),
      ...(scop === "comanda" && mesajComanda ? { mesaj: mesajComanda } : {}),
      ...(scop === "situatie" ? { faraPret: randuriFaraPret(pagini.flatMap((p) => p.randuri), preturi) } : {}),
    });
    gazda.querySelector("#sant-comparatie")!.innerHTML =
      comparatie && scop === "oferta" && pagini.length > 0 ? cardComparatie(comparatie.c, comparatie.lista) : "";
  };
  /**
   * Doar pagina atinsa. O citire care se termina pe pagina 3 nu are voie sa
   * redeseneze pagina 1, unde omul poate scrie chiar atunci.
   */
  const deseneazaPagina = (id: string): void => {
    // Locul dus peste pagini: o schimbare aici poate muta randuri pe alta pagina, sau ordinea lor.
    const schimbate = lega();
    const ordonate = inOrdine(pagini);
    if (ordonate.map((p) => p.id).join("|") !== ordineDesenata || [...schimbate].some((x) => x !== id)) {
      return pastreazaCursorul(gazda, deseneaza);
    }
    const i = ordonate.findIndex((p) => p.id === id);
    const loc = gazda.querySelector(`[data-pagina="${CSS.escape(id)}"]`);
    if (i < 0 || !loc) return deseneaza();
    loc.innerHTML = cardPagina(ordonate[i]!, i + 1, optiuniPagina(ordonate[i]!));
    deseneazaTrimite();
    salveazaLucru();
    cautaPreturile();
  };
  /** Doar celulele de preț: omul poate scrie chiar atunci într-un rând, deci caseta lui nu se atinge. */
  const deseneazaPreturi = (): void => {
    for (const td of gazda.querySelectorAll<HTMLElement>("[data-pret-rand]")) {
      if (td.contains(document.activeElement)) continue;
      const p = pagini.find((x) => x.randuri.some((r) => r.id === td.dataset["pretRand"]));
      const r = p?.randuri.find((x) => x.id === td.dataset["pretRand"]);
      if (p && r) td.innerHTML = celulaPret(r, pretAratat(r, preturi), cineRand(r), { pag: p.id, rand: r.id });
    }
    if (!gazda.querySelector("#sant-trimite")!.contains(document.activeElement)) deseneazaTrimite();
  };
  /** Caută prețurile, amânat: importul rulează o dată după ce omul termină de scris, nu la fiecare tastă. */
  const cautaPreturile = (): void => {
    if (scop === "oferta") return cautaPreturileListei();
    if (scop !== "situatie") return;
    clearTimeout(ceasPreturi);
    const acum = ++randPreturi;
    const plan = citestePlanuri().find((p) => p.id === planAles);
    const randuri = pagini.flatMap((p) => p.randuri);
    if (!plan || randuri.length === 0) return;
    ceasPreturi = setTimeout(() => {
      void import("../../src/lucrari/potrivire.js").then(({ preturiPeRanduri }) => preturiPeRanduri(plan, randuri)).then((noi) => {
        // Între timp s-a mai schimbat ceva, sau s-a plecat pe alt șantier: răspunsul ăsta e vechi.
        if (acum !== randPreturi) return;
        preturi.clear();
        for (const [id, x] of noi) preturi.set(id, x);
        if (gazda.isConnected) deseneazaPreturi();
      }).catch((e: unknown) => console.error(e));
    }, 300);
  };
  /**
   * Preturile din liste, pentru rezumat, la pozele pentru oferta: acelasi import
   * ca oferta, amanat ca la situatie. Tipul ofertei se alege abia la verificare,
   * deci aici e cel de sus (implicit rezidential).
   */
  const cautaPreturileListei = (): void => {
    clearTimeout(ceasLista);
    const acum = ++randLista;
    const complete = pagini.flatMap((p) => p.randuri).filter((r) => r.cantitate > 0 && !lipsa(r));
    if (complete.length === 0) return;
    ceasLista = setTimeout(() => {
      void import("../../src/lucrari/potrivire.js").then(({ executatDinMasuratori }) => executatDinMasuratori(complete, destinatie)).then((ex) => {
        if (acum !== randLista) return;
        preturiLista.clear();
        complete.forEach((r, i) => preturiLista.set(r.id, ex[i]?.pretLista ?? null));
        if (gazda.isConnected && !gazda.querySelector("#sant-trimite")!.contains(document.activeElement)) deseneazaTrimite();
      }).catch((e: unknown) => console.error(e));
    }, 300);
  };
  /** Valoarea unui rand in rezumat: din oferta santierului la situatie, din liste la oferta. */
  const valoare = (r: RandSantier): ValoareRand | undefined => {
    if (lipsa(r)) return undefined;
    if (scop === "situatie") {
      const v = preturi.get(r.id);
      if (!v) return { fel: "se_cauta" };
      if (v.fel === "din_plan") return { fel: "plan", bani: v.pret * r.cantitate };
      if (v.fel === "in_plus") return r.pret !== undefined ? { fel: "plus", bani: r.pret * r.cantitate } : { fel: "nu_e" };
      if (v.fel === "de_ales") return { fel: "de_ales" };
      return { fel: "nu_e" };
    }
    if (scop === "oferta") {
      if (!preturiLista.has(r.id)) return { fel: "se_cauta" };
      const u = preturiLista.get(r.id);
      return u == null ? { fel: "fara_pret" } : { fel: "lista", bani: u * r.cantitate };
    }
    return undefined;
  };
  const optiuniPagina = (p: PaginaSantier) => ({
    destinatie: destinatiaPaginii(), cuModel: model === "pornit", deScos: deScos === p.id,
    totalPagini: pagini.length, ...(legaturi.get(p.id) ? { legatura: legaturi.get(p.id)! } : {}),
    ...(scop === "situatie" ? { preturi } : {}),
  });
  redeseneaza = (id) => (id ? deseneazaPagina(id) : deseneaza());

  const pagina = (id: string | undefined): PaginaSantier | undefined => pagini.find((p) => p.id === id);
  const randDin = (el: HTMLElement): { p: PaginaSantier; r: RandSantier } | null => {
    const p = pagina(el.dataset["pag"]);
    const r = p?.randuri.find((x) => x.id === el.dataset["rand"]);
    return p && r ? { p, r } : null;
  };

  /**
   * Un câmp al rândului s-a schimbat (Andrei, 21 octombrie 2026: ca la import,
   * fără „Modifică”). Omul s-a uitat la rând, deci nu mai e nesigur; pagina se
   * verifică din nou.
   */
  const schimbat = (p: PaginaSantier, r: RandSantier, campuri: Partial<RandSantier>): void => {
    Object.assign(r, campuri, { nesigur: false });
    // Straturile schimbate de om sunt ale lui: nu se mai iau de la loc.
    if ("izolatie" in campuri || "grosime_mm" in campuri || "jacheta" in campuri) delete r.straturi_de_la;
    if (r.izolatie === null) r.grosime_mm = null;
    p.verificata = false;
    // Alt diametru sau alt strat e altă poziție: prețul vechi nu mai e al rândului. Cantitatea nu-l schimbă.
    if (!("cantitate" in campuri)) preturi.delete(r.id);
  };

  // Poza mare: panoul de deasupra paginii, cu ✕ în colț; Escape îl închide singur.
  const mare = gazda.querySelector<HTMLDialogElement>("#sant-mare")!;
  mare.addEventListener("click", (e) => { if (e.target === mare) mare.close(); });

  async function citeste(p: PaginaSantier, f: File): Promise<void> {
    if (model !== "pornit") {
      p.stare = "gata";
      p.faraModel = true;
      return;
    }
    try {
      const imagine = await micsoreaza(f);
      const r = await fetch(RUTA_POZA, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Izorep": "1" },
        body: JSON.stringify({ imagine }), signal: AbortSignal.timeout(400_000),
      });
      const corp = (await r.json()) as { termeni?: unknown; note?: unknown; numar_pagina?: unknown; antete?: unknown; eroare?: string };
      if (r.status === 429 && corp.eroare) throw new PlafonModel(corp.eroare);
      if (!r.ok) throw new Error(corp.eroare ?? `HTTP ${r.status}`);
      // Ce vine de la server trece prin aceeasi schema inca o data.
      const citit = RaspunsPoza.parse({ termeni: corp.termeni, note: corp.note, numar_pagina: corp.numar_pagina ?? null, antete: corp.antete ?? [] });
      p.numar = citit.numar_pagina ?? null;
      p.antete = citit.antete ?? [];
      p.randuri = cuId(agrega(citit.termeni));
      p.note = citit.note;
      p.stare = "gata";
      p.faraModel = false;
    } catch (e) {
      console.error(e);
      p.stare = "eroare";
      p.eroare = e instanceof PlafonModel ? e.message : "Poza nu s-a putut citi.";
    }
  }

  async function adaugaPoze(alese: File[]): Promise<void> {
    eroare = "";
    trimisa = "";
    const imagini = alese.filter((f) => f.type.startsWith("image/"));
    if (imagini.length < alese.length) {
      eroare = "Unele fișiere nu sunt poze și n-au fost adăugate. Aici merg doar poze (JPG, PNG).";
    }
    const noi = imagini.map((f) => ({
      f,
      p: {
        id: idNou(), nume: f.name, url: URL.createObjectURL(f), stare: "citeste" as const, eroare: "",
        randuri: [], note: [], verificata: false, faraModel: false,
      } satisfies PaginaSantier as PaginaSantier,
    }));
    // Paginile noi se adauga la capat; cele existente nu se ating, ca o
    // corectura deschisa pe alta pagina sa nu se piarda.
    const inainte = pagini.length;
    // Modelul oprit se mai intreaba o data la fiecare poza noua: serverul
    // poate fi trezit intre timp, sau cheia pusa, fara reincarcarea paginii.
    if (model !== "pornit" && noi.length > 0) model = await modelDisponibil();
    pagini.push(...noi.map((x) => x.p));
    for (const { f, p } of noi) fisiere.set(p.id, f);
    salveazaLucru();
    gazda.querySelector("#sant-incarca")!.innerHTML = incarca();
    legaDrop();
    gazda.querySelector("#sant-pagini")!.insertAdjacentHTML("beforeend", noi.map(({ p }, k) =>
      `<div data-pagina="${p.id}">${cardPagina(p, inainte + k + 1, optiuniPagina(p))}</div>`).join(""));
    // Paginile fara numar inca stau dupa ultima incarcata: la capat, unde s-au pus.
    ordineDesenata = inOrdine(pagini).map((p) => p.id).join("|");
    deseneazaTrimite();
    ceriSpatiu(gazda, true);
    let i = 0;
    const lucrator = async (): Promise<void> => {
      for (let j = i++; j < noi.length; j = i++) {
        await citeste(noi[j]!.p, noi[j]!.f);
        redeseneaza(noi[j]!.p.id);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURENTA, noi.length) }, lucrator));
  }

  function legaDrop(): void {
    const drop = gazda.querySelector<HTMLElement>("#drop");
    if (!drop) return;
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("peste"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("peste"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("peste");
      void adaugaPoze([...(e.dataTransfer?.files ?? [])]);
    });
  }

  gazda.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === "poze" && t.files) void adaugaPoze([...t.files]);
    if (t.name === "compara-cu") { comparaCu = t.value; comparatie = null; deseneazaTrimite(); }
  });

  gazda.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === "titlu" && t.closest("#trimite")) { titlu = t.value; salveazaLucru(); }
  });

  gazda.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b) return;
    const p = pagina(b.dataset["pag"] ?? b.closest<HTMLElement>("[data-pagina]")?.dataset["pagina"]);
    const r = p?.randuri.find((x) => x.id === b.dataset["rand"]);
    // „Sigur scoți pagina?” rămâne doar până la următorul clic.
    if (deScos && b.dataset["act"] !== "scoate-pagina") {
      const fost = deScos;
      deScos = null;
      if (pagina(fost)) deseneazaPagina(fost);
    }
    switch (b.dataset["act"]) {
      case "mareste": {
        if (!p) return;
        const img = mare.querySelector("img")!;
        img.src = p.url;
        img.alt = `Pagina ${pagini.indexOf(p) + 1}, ${p.nume}`;
        mare.showModal();
        return;
      }
      case "micsoreaza":
        mare.close();
        return;
      case "compara":
        void compara();
        return;
      case "verifica-model":
        b.disabled = true;
        void modelDisponibil().then((m) => { model = m; deseneaza(); });
        return;
      case "reciteste": {
        const f = p && fisiere.get(p.id);
        if (!p || !f) return;
        p.stare = "citeste";
        p.eroare = "";
        redeseneaza(p.id);
        void citeste(p, f).then(() => redeseneaza(p.id));
        return;
      }
      case "de-mana":
        if (p) { p.stare = "gata"; p.faraModel = true; p.eroare = ""; }
        break;
      case "confirma":
        if (r) r.nesigur = false;
        break;
      case "fara-dublu":
        if (p && r) schimbat(p, r, { pret_dublu: false });
        break;
      case "scoate-rand":
        if (p) { p.randuri = p.randuri.filter((x) => x !== r); p.verificata = false; }
        break;
      case "adauga":
        if (p) {
          const nou = randGol(p.randuri.at(-1)?.zona ?? "Fără zonă");
          p.randuri.push(nou);
          p.verificata = false;
          deseneazaPagina(p.id);
          gazda.querySelector<HTMLInputElement>(`.cel-ed[data-ed="diam"][data-rand="${CSS.escape(nou.id)}"]`)?.focus();
        }
        return;
      case "verificata":
        if (p) p.verificata = true;
        break;
      case "reverifica":
        if (p) p.verificata = false;
        break;
      case "scoate-pagina":
        if (p && p.randuri.length > 0 && deScos !== p.id) {
          deScos = p.id;
          deseneazaPagina(p.id);
          gazda.querySelector<HTMLElement>(`[data-pagina="${CSS.escape(p.id)}"] [data-act="scoate-pagina"]`)?.focus();
          return;
        }
        deScos = null;
        if (p) { URL.revokeObjectURL(p.url); fisiere.delete(p.id); legaturi.delete(p.id); pagini = pagini.filter((x) => x !== p); }
        deseneaza();
        return;
      default:
        return;
    }
    if (!p) return deseneaza();
    deseneazaPagina(p.id);
  });

  // Alegerile din rând (notația, piesa, izolația, protecția) se aplică pe loc.
  gazda.addEventListener("change", (e) => {
    const t = e.target as HTMLSelectElement;
    const camp = t.dataset["sc"];
    if (camp === "numar") {
      // Alt numar = alt loc in carnet: locurile se leaga din nou si pagina se muta.
      const p = pagina(t.dataset["pag"]);
      if (!p) return;
      p.numar = t.value ? Number(t.value) : null;
      deseneaza();
      gazda.querySelector<HTMLSelectElement>(`select[data-sc="numar"][data-pag="${CSS.escape(p.id)}"]`)?.focus();
      return;
    }
    const x = camp ? randDin(t) : null;
    if (!camp || !x) return;
    const v = t.value;
    // Trecut pe rotund, latura B pleacă: altfel rândul ar avea o latură fără tubulatură.
    schimbat(x.p, x.r, camp === "diametru_tip" ? (v === "rectangular" ? { diametru_tip: "rectangular" }
      : { diametru_tip: v === "DN" ? "DN" : "exterior", latura_b_mm: null })
      : camp === "element" ? { element: v as Element }
      : camp === "izolatie" ? { izolatie: (v || null) as Izolatie | null }
      : { jacheta: (v || null) as Jacheta | null });
    pastreazaCursorul(gazda, () => deseneazaPagina(x.p.id));
  });

  // Diametrul, grosimea, cantitatea și numele zonei se scriu în tabel, ca în Excel.
  let desenari = 0;
  let deRedesenat = "";
  legaCelule(gazda, {
    scrie: (el, peLoc) => {
      if (el.dataset["ed"] === "zona") {
        if (peLoc) return false;
        const p = pagina(el.dataset["pag"]);
        const nume = numeLoc(el.textContent) || "Fără zonă";
        if (!p || nume === el.dataset["zona"]) return false;
        // Scris de om, locul nu mai e dus de pe pagina de dinainte.
        for (const r of p.randuri) if (r.zona === el.dataset["zona"]) { r.zona = nume; delete r.zona_continuata; }
        p.verificata = false;
        deRedesenat = p.id;
        return true;
      }
      const x = randDin(el);
      if (!x) return false;
      const text = (el as HTMLInputElement).value;
      const n = numarScris(text);
      // Un text care nu e număr („12a”) nu se aplică; golul înseamnă „lipsește”.
      if (n === null && text.trim() !== "") return false;
      if (n !== null && n < 0) return false;
      if (el.dataset["ed"] === "pret") {
        // Prețul nu e citit de pe foaie: scris după „Am verificat pagina”, nu o strică.
        if (n === null) delete x.r.pret; else x.r.pret = n;
        deRedesenat = x.p.id;
        return true;
      }
      const campuri: Partial<RandSantier> = el.dataset["ed"] === "diam" ? { diametru_valoare: n }
        : el.dataset["ed"] === "latb" ? { latura_b_mm: n }
        : el.dataset["ed"] === "latc" ? { latura_c_mm: n }
        : el.dataset["ed"] === "lcot" ? { lungime_cot_m: n }
        : el.dataset["ed"] === "gros" ? { grosime_mm: n }
        : el.dataset["ed"] === "cant" ? { cantitate: n ?? 0 } : {};
      schimbat(x.p, x.r, campuri);
      deRedesenat = x.p.id;
      return true;
    },
    deseneaza: () => { desenari++; deseneazaPagina(deRedesenat); },
    desenari: () => desenari,
  });

  gazda.addEventListener("submit", (e) => {
    e.preventDefault();
    if ((e.target as HTMLFormElement).id === "trimite") void trimite();
  });

  /** Paginile au plecat; ramase aici, s-ar putea trimite a doua oara. */
  function golesteDupaTrimitere(): void {
    for (const p of pagini) URL.revokeObjectURL(p.url);
    pagini = [];
    fisiere.clear();
    preturi.clear();
    preturiLista.clear();
    legaturi.clear();
    titlu = "";
    comparatie = null;
    salveazaLucru();
  }

  /**
   * Lista clientului (un import din istoric, refacut fara model) fata de
   * randurile din pagini. Ca la situatie, randurile trec prin import pe tipul
   * ofertei ales sus, deci cad pe aceleasi randuri din lista ca cererea.
   */
  async function compara(): Promise<void> {
    if (!comparaCu || lucreaza) return;
    lucreaza = true;
    deseneazaTrimite();
    try {
      const s = await incarcaImport(comparaCu);
      if (!s) throw new Error("importul nu mai e in istoric");
      const [{ redeschideImport }, { executatDinMasuratori }, { comparaCuLista, randuriDinLista }] =
        await Promise.all([
          import("../../src/import/redeschide.js"), import("../../src/lucrari/potrivire.js"),
          import("../../src/lucrari/comparatie.js"),
        ]);
      // Memoria de sabloane a ecranului de import: lista iese cum a vazut-o omul acolo.
      const rez = await redeschideImport(s, {
        stoc: await stocSabloane(), destinatie,
        grosimiPropuse: new Map(s.grosimiPropuse ?? []),
        descrieriSchimbate: new Set(s.descrieriSchimbate ?? []),
        preturiManuale: new Map(s.preturiManuale ?? []),
      });
      const masurat = await executatDinMasuratori(toateRandurile(), destinatie);
      comparatie = { lista: s.nume, c: comparaCuLista(randuriDinLista(rez.linii), masurat) };
      eroare = "";
    } catch (e) {
      console.error(e);
      comparatie = null;
      eroare = "Lista clientului nu s-a putut compara. Încearcă din nou.";
    }
    lucreaza = false;
    deseneaza();
    gazda.querySelector("#comparatie")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /**
   * Paginile verificate, cu poza lor, pastrate pe server cand pleaca (pe
   * linkul demo nu se pastreaza). O poza care nu se poate citi din nou nu
   * opreste trimiterea: randurile pleaca oricum.
   */
  async function pastreazaPagini(santierId?: string): Promise<void> {
    if (modDate() !== "server") return;
    // Poza din `fisiere`, nu din `fetch(p.url)`: politica paginii (connect-src 'self')
    // refuză adresele `blob:`, iar pozele plecau pe tăcute fără poză (15 noiembrie 2026).
    const cuPoze = await Promise.all(pagini.map(async (p) => {
      const f = fisiere.get(p.id);
      if (!f) return { randuri: p.randuri };
      try {
        return { poza: await micsoreaza(f), randuri: p.randuri };
      } catch {
        return { randuri: p.randuri };
      }
    }));
    salveazaMasuratori(scop, santierId, cuPoze);
  }

  async function puneInSituatie(): Promise<void> {
    const plan = citestePlanuri().find((p) => p.id === planAles);
    if (!plan || lucreaza) return;
    // Înainte de orice scriere în plan: oprită după, pozele s-ar goli, iar lucrările în plus ar rămâne.
    const opreste = opresteSituatiaNoua(plan);
    if (opreste) { eroare = opreste; deseneaza(); return; }
    lucreaza = true;
    deseneazaTrimite();
    try {
      // Importul (ExcelJS) se incarca abia acum, ca la citirea unui fisier.
      const { cuLucrariInPlus, executatDinMasuratori, locuriDinPoze, potriveste } = await import("../../src/lucrari/potrivire.js");
      const executat = await executatDinMasuratori(toateRandurile(), plan.destinatie as Destinatie);
      // Ce nu e în ofertă și are prețul scris de om devine lucrare în plus, cu aceeași operație ca butonul din situație.
      const { potrivire } = cuLucrariInPlus(plan, potriveste(plan, executat), (x) => adaugaPozitiePeste(plan.id, x));
      predaSituatie({ plan: plan.id, potrivire, locuri: locuriDinPoze(potrivire), pagini: pagini.length });
      await pastreazaPagini(plan.id);
    } catch (e) {
      console.error(e);
      eroare = "Rândurile nu s-au putut pune pe șantier. Încearcă din nou.";
      lucreaza = false;
      deseneaza();
      return;
    }
    lucreaza = false;
    golesteDupaTrimitere();
    trimisa = `Ultimele măsurători au plecat în situația nouă de pe șantierul „${plan.denumire}”.`;
    // Pagina lucrării ia situația venită din poze (`preiaSituatie`) și o deschide pe fila Situații.
    location.hash = `#/lucrari/${encodeURIComponent(plan.id)}/situatii`;
  }

  /**
   * Comanda etapei din masuratori (S2): materialul randurilor masurate, ca la
   * oferta, minus ce e acum pe santier si ce e comandat nesosit, rotunjit la
   * ambalaj. Ciornele pleaca in Comenzi; nimic nu se trimite singur.
   */
  async function faComanda(): Promise<void> {
    const plan = citestePlanuri().find((p) => p.id === planAles);
    if (!plan || lucreaza) return;
    lucreaza = true;
    mesajComanda = "";
    deseneazaTrimite();
    try {
      const [{ necesarDinMasuratori }, { ciorneDinRamas, deComandatSantier }, { pretPropus }] = await Promise.all([
        import("../../src/stoc/din-masuratori.js"), import("../../src/stoc/comenzi.js"), import("../../src/stoc/preturi-furnizori.js"),
      ]);
      const dep = citesteDepozit();
      const al = dep.necesare.find((n) => n.santier === plan.id);
      const nec = await necesarDinMasuratori(toateRandurile(), plan.destinatie as Destinatie, {
        ...(al?.pierderi ? { pierderi: al.pierderi } : {}), ...(al?.pragTub !== undefined ? { pragTub: al.pragTub } : {}),
        ...(al?.tuburiPeste ? { tuburiPeste: al.tuburiPeste } : {}),
      });
      const alte = dep.necesare.filter((n) => n.santier && n.santier !== plan.id).map((n) => ({ depozit: n.santier!, materiale: n.materiale }));
      const ramas = deComandatSantier(nec.materiale, dep.miscari, dep.comenzi ?? [], plan.id, dep.ambalaje, alte, "sold");
      const data = new Date().toLocaleDateString("ro-RO");
      const ciorne = ciorneDinRamas(ramas, {
        firma: plan.firma, santier: plan.id, spre: plan.id,
        nota: `Din măsurătorile de pe teren din ${data} (${pagini.length === 1 ? "o pagină" : `${pagini.length} pagini`}).`,
      }, idNou, new Date().toISOString(), (a, f) => pretPropus(a, f, dep.miscari));
      const fara = nec.faraNecesar.length;
      if (ciorne.length === 0) {
        lucreaza = false;
        mesajComanda = `Nimic de comandat: ce s-a măsurat e acoperit de ce e pe șantier sau deja comandat.${
          fara ? ` ${fara === 1 ? "Un rând n-a dat" : `${fara} rânduri n-au dat`} material (fără preț în liste).` : ""}`;
        deseneazaTrimite();
        return;
      }
      for (const c of ciorne) puneComanda(c);
      await pastreazaPagini(plan.id);
    } catch (e) {
      console.error(e);
      eroare = "Materialele nu s-au putut calcula. Încearcă din nou.";
      lucreaza = false;
      deseneaza();
      return;
    }
    lucreaza = false;
    golesteDupaTrimitere();
    trimisa = `Ultimele măsurători au făcut ciornele de comandă pentru „${plan.denumire}”, în Comenzi.`;
    location.hash = "#/comenzi";
  }

  async function trimite(): Promise<void> {
    if (pagini.some((p) => !p.verificata)) return;
    if (scop === "situatie") return puneInSituatie();
    if (scop === "comanda") return faComanda();
    const linii = spreCerere(toateRandurile());
    if (linii.length === 0) return;
    const nume = titlu.trim() || "Măsurători de șantier";
    const buf = await registruCerere(linii, nume);
    const fisier = new File([buf], `${nume.replace(/[\\/:*?"<>|]+/g, " ").trim()} - masuratori santier.xlsx`, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    preda({ fisier, destinatie, pretDublu: true });
    await pastreazaPagini();
    golesteDupaTrimitere();
    trimisa = `Ultima listă a plecat la verificare: ${fisier.name}. O găsești și în importurile recente.`;
    if (opt.laOferta) opt.laOferta();
    else location.hash = "#/lucrari/noua";
  }

  // Montat în Cerere nouă, ecranul gazdă are propriile ascultători pe aceleași
  // nume (`data-act="confirma"`, celulele `data-ed`): evenimentele de aici rămân aici.
  if (unde === "oferta") {
    for (const tip of ["click", "change", "input", "keydown", "pointerdown", "focusin", "focusout", "submit", "dragover", "drop", "dragleave"]) {
      gazda.addEventListener(tip, (e) => e.stopPropagation());
    }
  }

  deseneaza();
}
