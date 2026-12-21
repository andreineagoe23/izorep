/**
 * Beneficiari (plan v2, Faza 4; D1–D4, D10): firmă › beneficiar › câte un dosar
 * pe lucrare, plus dosarele și fișierele puse de om. Lucrări rămâne cum e.
 *
 * Adresele:
 * - `#/beneficiari?firma=<firma>`: lista, pe fila firmei;
 * - `#/beneficiari/<id>`: beneficiarul, cu dosarele lui;
 * - `#/beneficiari/<id>/<dosar>`: un dosar.
 *
 * Marcajul e în `web/beneficiari-vizual.ts`, datele în `web/date.ts`.
 */
import { titluEcran, type Ecran } from "./tip.js";
import {
  adaugaFisiere, citesteDepozit, citesteDosare, citesteOferte, citestePlanuri, faDosar, idNou, linkCerere, linkDocument, linkFisier,
  linkPoza, listeaza, redenumesteDosar, stergeDosar, stergeFisier, unesteBeneficiari,
} from "../date.js";
import {
  NIMIC_DIN_APLICATIE, adresaDosar, listaBeneficiari, paginaBeneficiar, paginaDosar, randuriBeneficiari,
  type DinAplicatie, type StarePagina,
} from "../beneficiari-vizual.js";
import { eDosarDeLucrare, type Dosar, type StareDosare } from "../../src/lucrari/dosare.js";
import { FIRME, firmaDupa, tineFirma, ultimaFirma, type IdFirma } from "../date/firme.js";
import { legaPanouStergere } from "../confirmare.js";
import { gasesteLucrarea, lucrariDin } from "../lucrare.js";

const TITLU = "Beneficiari";
const SUBTITLU = "Fiecare beneficiar, cu un dosar pentru fiecare lucrare. Ofertele, situațiile și comenzile intră singure când le descarci.";

/** Ce s-a întâmplat pe pagina de dinainte (dosar șters, beneficiari uniți), spus o dată pe următoarea. */
let mesajUrmator = "";

/**
 * Paginile cu o urcare sau o schimbare în lucru, după adresă. Un coleg poate
 * redesena pagina între timp, iar omul poate pleca de pe ea: starea o ia pagina
 * desenată din nou, ca „fișierul X nu s-a pus” să nu se piardă.
 */
const inLucru = new Map<string, StarePagina>();
let paginaDeschisa: { cheie: string; deseneaza: () => void } | null = null;

function deseneazaLista(root: HTMLElement, st: StareDosare): void {
  const dinAdresa = firmaDupa(/[?&]firma=([\w-]+)/.exec(location.hash)?.[1])?.id;
  const are = (f: IdFirma): boolean => st.beneficiari.some((b) => b.firma === f);
  const ultima = ultimaFirma();
  // Ca la Lucrări: din adresă; altfel ultima aleasă, dacă are ceva; altfel prima care are.
  const firma: IdFirma = dinAdresa ?? (are(ultima) ? ultima : FIRME.find((f) => are(f.id))?.id ?? ultima);
  root.innerHTML = listaBeneficiari(st, firma, "");
  // Doar rândurile se schimbă la tastă: caseta rămâne aceeași, cu cursorul în ea.
  root.querySelector("#cauta-beneficiar")!.addEventListener("input", (e) => {
    root.querySelector("#beneficiari-randuri")!.innerHTML = randuriBeneficiari(st, firma, (e.target as HTMLInputElement).value);
  });
  root.querySelector(".file-firme")!.addEventListener("click", (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>("[data-firma]")?.dataset["firma"];
    if (f) tineFirma(f);
  });
}

/** Ce e deja în aplicație despre lucrarea dosarului: cererea, avizele și facturile, pozele. */
async function dinAplicatie(st: StareDosare, d: Dosar): Promise<DinAplicatie> {
  const id = d.cerere ?? d.santier;
  if (!eDosarDeLucrare(d) || !id) return NIMIC_DIN_APLICATIE;
  const l = gasesteLucrarea(lucrariDin(await listeaza(), citesteOferte(), citestePlanuri()), id);
  if (!l) return NIMIC_DIN_APLICATIE;
  const dep = citesteDepozit();
  const santier = l.plan?.id;
  const comenzi = new Set((dep.comenzi ?? []).filter((c) => santier !== undefined && (c.santier === santier || c.spre === santier)).map((c) => c.id));
  return {
    lucrare: `#/lucrari/${encodeURIComponent(l.id)}`,
    ...(l.cerere ? { cerere: { nume: l.cerere.nume, marime: l.cerere.marime, cand: l.cerere.cand, href: linkCerere(l.cerere.id), descarca: true } } : {}),
    avize: (dep.documente ?? []).filter((x) => comenzi.has(x.comanda)).map((x) => ({
      nume: `${x.tip === "aviz" ? "Avizul" : "Factura"} ${x.numar}`, href: linkDocument(x.id), descarca: false,
    })),
    poze: st.poze.filter((p) => p.santier === santier).map((p, i) => ({ nume: `Poza ${i + 1}`, cand: p.cand, href: linkPoza(p.id), descarca: true })),
  };
}

async function deseneazaPagina(root: HTMLElement, idBeneficiar: string, idDosar: string | undefined): Promise<void> {
  const gazda = document.createElement("div");
  gazda.dataset["paginaDosar"] = "";
  root.replaceChildren(gazda);
  const cheie = adresaDosar(idBeneficiar, idDosar);
  const s: StarePagina = inLucru.get(cheie) ?? { info: mesajUrmator || undefined };
  if (!s.lucreaza) inLucru.delete(cheie);
  mesajUrmator = "";
  let a = NIMIC_DIN_APLICATIE;

  const acum = () => {
    const st = citesteDosare()!;
    const b = st.beneficiari.find((x) => x.id === idBeneficiar);
    return { st, b, d: idDosar ? st.dosare.find((x) => x.id === idDosar && x.beneficiar === idBeneficiar) : undefined };
  };

  function deseneaza(): void {
    const { st, b, d } = acum();
    if (!b || (idDosar && !d)) {
      titluEcran(b ? "Dosarul nu mai e aici" : "Beneficiarul nu mai e aici");
      gazda.innerHTML = `<div class="imp"><p class="alerta" role="alert">Poate l-a șters, l-a mutat sau l-a unit cu altul un coleg.</p>
        <p style="margin:0"><a class="legatura" href="${b ? adresaDosar(b.id) : "#/beneficiari"}">← ${b ? "La beneficiar" : "Toți beneficiarii"}</a></p></div>`;
      return;
    }
    titluEcran(d ? d.nume : b.denumire);
    gazda.innerHTML = d ? paginaDosar(st, b, d, a, s, linkFisier) : paginaBeneficiar(st, b, s, linkFisier);
  }

  const incepe = (): void => { s.lucreaza = true; s.eroare = s.info = undefined; inLucru.set(cheie, s); };
  const gata = (): void => {
    s.lucreaza = false;
    if (paginaDeschisa?.cheie !== cheie || !document.querySelector("[data-pagina-dosar]")) return;
    inLucru.delete(cheie);
    paginaDeschisa.deseneaza();
  };

  /** O schimbare: butoanele stau cât pleacă, apoi pagina din lista nouă. Întoarce dacă a mers. */
  async function fa(lucru: () => Promise<string | null>, info: string): Promise<boolean> {
    if (s.lucreaza) return false;
    incepe();
    const gresit = await lucru();
    if (gresit) s.eroare = gresit;
    else { s.formular = s.deSters = undefined; s.info = info; }
    gata();
    return !gresit;
  }

  async function urca(fisiere: File[]): Promise<void> {
    if (fisiere.length === 0 || s.lucreaza) return;
    incepe();
    s.formular = s.deSters = undefined;
    deseneaza();
    const r = await adaugaFisiere({ beneficiar: idBeneficiar, ...(idDosar ? { dosar: idDosar } : {}) }, fisiere, (i, nume) => {
      const el = paginaDeschisa?.cheie === cheie ? document.querySelector<HTMLElement>("#dosar-info") : null;
      if (el) { el.hidden = false; el.textContent = `Se pune ${fisiere.length > 1 ? `${i} din ${fisiere.length}: ` : ""}${nume}…`; }
    });
    s.info = [
      r.puse ? (r.puse === 1 ? "Un fișier a fost pus." : `${r.puse} fișiere au fost puse.`) : "",
      r.erau ? (r.erau === 1 ? "Unul era deja aici, exact același: nu s-a dublat." : `${r.erau} erau deja aici, exact aceleași: nu s-au dublat.`) : "",
    ].filter(Boolean).join(" ") || undefined;
    s.eroare = r.gresite.join("\n") || undefined;
    gata();
  }

  legaPanouStergere(gazda);
  gazda.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === "dosar-fisiere") void urca([...(el.files ?? [])]);
  });
  gazda.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const val = (n: string): string => String(new FormData(form).get(n) ?? "").trim();
    if (form.id === "form-uneste") {
      const cu = val("cu");
      if (!cu) { form.querySelector<HTMLElement>("select")?.focus(); return; }
      const { st, b } = acum();
      const ales = st.beneficiari.find((x) => x.id === cu);
      s.formular = "uneste";
      void fa(() => unesteBeneficiari(idBeneficiar, cu), "").then((mers) => {
        if (!mers) return;
        mesajUrmator = `„${b?.denumire ?? ""}” a fost unit cu „${ales?.denumire ?? ""}”.`;
        location.hash = adresaDosar(cu);
      });
      return;
    }
    const nume = val("nume");
    if (!nume) { form.querySelector<HTMLElement>("input")?.focus(); return; }
    if (form.id === "form-dosar-nou") {
      void fa(() => faDosar({ id: idNou(), beneficiar: idBeneficiar, ...(idDosar ? { parinte: idDosar } : {}), nume }), `Dosarul „${nume}” e făcut.`);
    } else if (form.id === "form-redenumeste" && idDosar) {
      void fa(() => redenumesteDosar(idDosar, nume), "Numele a fost schimbat.");
    }
  });
  gazda.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b || s.lucreaza) return;
    const arata = (focus: string): void => { s.eroare = s.info = undefined; deseneaza(); gazda.querySelector<HTMLElement>(focus)?.focus(); };
    switch (b.dataset["act"]) {
      case "adauga": gazda.querySelector<HTMLInputElement>("#dosar-fisiere")?.click(); return;
      case "dosar-nou": s.formular = "dosar-nou"; s.deSters = undefined; arata('#form-dosar-nou [name="nume"]'); return;
      case "redenumeste": s.formular = "redenumeste"; s.deSters = undefined; arata('#form-redenumeste [name="nume"]'); return;
      case "renunta": s.formular = undefined; arata('[data-act="adauga"]'); return;
      case "sterge-fisier":
        s.formular = undefined;
        s.deSters = { fel: "fisier", id: b.dataset["id"]! };
        arata('[data-act="sterge-bifa"]');
        return;
      case "sterge-dosar": {
        const n = acum().st.fisiere.filter((f) => f.dosar === idDosar).length;
        s.formular = s.deSters = undefined;
        if (n > 0) {
          s.info = undefined;
          s.eroare = `Dosarul nu e gol: are ${n === 1 ? "un fișier" : `${n} fișiere`}. Șterge-le întâi pe ele.`;
          deseneaza();
          return;
        }
        s.deSters = { fel: "dosar", id: idDosar! };
        arata('[data-act="sterge-bifa"]');
        return;
      }
      case "sterge-renunta": s.deSters = undefined; arata('[data-act="adauga"]'); return;
      case "sterge-definitiv": {
        const x = s.deSters;
        if (!x) return;
        b.disabled = true;
        b.textContent = "Se șterge…";
        if (x.fel === "fisier") { void fa(() => stergeFisier(x.id), "Fișierul a fost șters."); return; }
        const { d } = acum();
        void fa(() => stergeDosar(x.id), "").then((mers) => {
          if (!mers) return;
          mesajUrmator = `Dosarul „${d?.nume ?? ""}” a fost șters.`;
          location.hash = adresaDosar(idBeneficiar, d?.parinte);
        });
        return;
      }
    }
  });

  const { st, d } = acum();
  if (d) a = await dinAplicatie(st, d);
  paginaDeschisa = { cheie, deseneaza };
  deseneaza();
}

export const ecran: Ecran = {
  id: "beneficiari",
  titlu: TITLU,
  subtitlu: SUBTITLU,
  async render(root) {
    const st = citesteDosare();
    if (!st) {
      const { faraDosare } = await import("./clienti.js");
      root.innerHTML = await faraDosare();
      return;
    }
    const parti = location.hash.replace(/^#\/?/, "").split("?")[0]!.split("/");
    const id = decodeURIComponent(parti[1] ?? "");
    if (!id) { deseneazaLista(root, st); return; }
    await deseneazaPagina(root, id, parti[2] ? decodeURIComponent(parti[2]) : undefined);
  },
};
