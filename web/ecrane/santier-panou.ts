/**
 * Șantierul unei lucrări: filele Materiale, Situații și Închidere (și planul,
 * din „⋯”) de pe pagina lucrării. Până pe 14 noiembrie 2026 erau pagina unui
 * șantier din „Șantiere”; conținutul a rămas, s-a schimbat locul: antetul,
 * filele și adresa sunt ale paginii lucrării (`lucrari.ts`).
 *
 * Logica e în `src/lucrari/situatii.ts`, `src/lucrari/inchidere.ts` și
 * `src/stoc/`; datele prin `web/date.ts`.
 */
import { cate, esc, stare, suma, tabel } from "./tip.js";
import {
  adaugaPozitiePeste, anuleazaAprobarea, aprobaSituatiaPe, citesteDepozit, citestePlanuri, idNou, inchideSantier, linkDocument, puneComanda, salveazaSituatie, schimbaSituatia,
  nuAmTrimisSituatia, scrieDepozit, stergeUltimaSituatie, trimiteSituatia,
} from "../date.js";
import { consumPlan } from "../consum-vizual.js";
import { consumSituatie, dinMarci } from "../../src/stoc/consum.js";
import { cheieBaza, umScurt } from "../../src/stoc/registru.js";
import { numeArticol } from "../stoc-vizual.js";
import { depozite, ramasPeNecesar } from "../materiale.js";
import { alegereNoua, aplicaComanda, ecranComanda, schimbaAlegerea, type AlegereComanda } from "../comanda-lipsa.js";
import { cardNecesar, cifra } from "../stoc-vizual.js";
import { descarcaInDosar } from "../pastrare.js";
import { numeSituatie, registruSituatie, type FelSituatie } from "../situatie.js";
import { MIME_PDF, pdfSituatie } from "../situatie-pdf.js";
import { logoPentru } from "../logo.js";
import { preiaSituatie } from "../predare.js";
import { citesteInceputa, refaPePlan, tineSituatia, uitaSituatia } from "../situatie-local.js";
import { numarInCaseta, pastreazaCursorul, numarScris } from "../celula.js";
import type { Potrivire } from "../../src/lucrari/potrivire.js";
import { cifreInchidere, materialSantier, valideazaInchidere } from "../../src/lucrari/inchidere.js";
import { cardInchis, cardMaterial, formularInchidere, randuriInchidere, restulPeSantier } from "../inchidere-vizual.js";
import {
  inMonedaPlanului, opresteSituatiaNoua, progresPlan, randuriSituatie, simbolPlan, situatieNoua, stareSituatie, totalSituatie,
  valideazaSituatie, vedereSituatie,
  type PlanSantier, type Situatie,
} from "../../src/lucrari/situatii.js";
import { PIERDERI_IMPLICITE, PRAG_TUB_MM, type Pierderi } from "../../src/stoc/necesar.js";
import type { ReguliNecesar } from "../santier-din.js";
import { cuTotRestul, faraCompletare, schimbari } from "../../src/lucrari/completare.js";
import { adaugaLoc, locuriPeScurt } from "../../src/lucrari/locuri.js";
import { avertismenteMaterial, type AvertismentMaterial } from "../../src/lucrari/material-situatie.js";
import { FARA_ZONA } from "../../src/santier/agrega.js";
import { avertismente, butonAnulare, listaLocuri, randSub, type Completare } from "../situatie-vizual.js";
import { cardFactura, deschideFacturaPe, facturaDeschisaPe, legaFactura, uitaConfirmarea } from "./factura-directa.js";
import { modelPornit } from "../imagine.js";
import { documenteSantier, type DocumentSantier } from "../../src/stoc/documente-santier.js";
import { anuleazaDocumentul } from "../anulare-document.js";

export type FilaSantier = "situatii" | "materiale" | "inchidere" | "plan";

export interface OptiuniSantier {
  plan: string;
  fila: FilaSantier;
  /** Cererea din care s-a făcut șantierul: fără ea nu se pot schimba regulile listei. */
  cerere?: string | undefined;
  /** Ceva s-a scris (o situație, închiderea, lista): pagina își reface antetul și „Urmează”. */
  laSchimbare: () => void;
}

export interface ControlSantier {
  arata(f: FilaSantier): void;
  /** „Situație nouă” din rândul „Urmează”. */
  situatieNoua(): void;
}

const zi = (iso: string): string => new Date(iso).toLocaleDateString("ro-RO");
/**
 * Banii planului în moneda ofertei (plan v2, Faza 3): la o ofertă în lei, prețurile
 * unitare în lei la cursul din ofertă (`inMonedaPlanului`), același la fiecare
 * situație; altfel euro. Planul rămâne în euro, doar ce se arată se trece.
 */
const bani = (p: PlanSantier) => (n: number): string => suma(n, simbolPlan(p));

const cant = (n: number, um: string): string => `${cifra(n)}${um ? ` ${esc(um)}` : ""}`;

/**
 * Ce e în valoarea situației: cu discountul ofertei scăzut și cu adaosul de foc,
 * ca oferta (C-32: suma ieșea mai mică decât lucrările, fără să spună de ce).
 */
export function eticheteSituatie(p: Pick<PlanSantier, "discountProcent" | "adaosFocProcent">): string {
  const pr = (n: number): string => String(n).replace(".", ",");
  const parti = [
    p.adaosFocProcent > 0 ? `cu adaosul de ${pr(p.adaosFocProcent)} % la foc` : "",
    p.discountProcent > 0 ? `cu discountul de ${pr(p.discountProcent)} % scăzut` : "",
  ].filter(Boolean);
  return parti.length ? `Valoarea situației, ${parti.join(", ")}` : "Valoarea situației";
}

export function montezaSantier(root: HTMLElement, opt: OptiuniSantier): ControlSantier {
  let planuri = citestePlanuri();
  let fila: FilaSantier = opt.fila;
  let inLucru: Situatie | null = null;
  /**
   * Ce face formularul: o situație nouă, una neaprobată schimbată, sau aprobarea
   * clientului (cantitățile lui, tăiate sau nu). Doar cea nouă se ține în browser.
   */
  let mod: "noua" | "modifica" | "aproba" = "noua";
  /** De ce n-a intrat lucrarea în plus (N11). */
  let eroarePozitie = "";
  /** Completările în masă ale situației în lucru, ultima la sfârșit: „Anulează” le întoarce pe rând (D21). */
  let completari: Completare[] = [];
  let eroare = "";
  let mesaj = "";
  /** Ce a facut ultima salvare (consumul scris): informatie, nu eroare. */
  let info = "";
  /** Inchiderea (Faza 7): ce a scris omul, eroarea, a doua apasare, cardul deschis. */
  let inchidere = { scris: {} as Record<string, { numarat?: string; unde?: string }>, eroare: "", confirma: false, deschis: false };
  /** Situatia in lucru a venit din poze: ce s-a pus, ce e de ales, ce nu e in oferta. */
  let dinPoze: Potrivire | null = null;
  /** „Schimbă regulile de calcul”: cererea deschisă o dată și regulile scrise. */
  let reguli: {
    cerere: Awaited<ReturnType<typeof import("./import.js")["deschideReguli"]>>; r: ReguliNecesar; eroare: string;
  } | null = null;
  let seDeschidReguli = false;
  /** Situația nouă: căutarea și pozițiile terminate, desfăcute. */
  let cauta = "";
  let arataTerminate = false;
  /** Fila Materiale: rândul cu materialele care au tot, desfăcut; „Comandă ce lipsește” deschisă. */
  let desfacut = false;
  let comanda: AlegereComanda | null = null;
  /** „Am primit o factură” pe fila Materiale: citirea din poză sau PDF, dacă serverul are modelul. */
  let cuModel = false;
  /** Istoricul facturilor: rândul cu „Sigur ștergi…?” deschis și refuzul ștergerii, pe rândul lui. */
  let stergeDoc: string | null = null;
  let eroareDoc: { rand: string; text: string } | null = null;

  const plan = (): PlanSantier | undefined => planuri.find((p) => p.id === opt.plan);
  /** Comenzi (și facturi trecute) pe șantier: cardul regulilor spune că ele rămân. */
  const areComenziPe = (p: PlanSantier | undefined): boolean =>
    !!p && (citesteDepozit().comenzi ?? []).some((c) => c.spre === p.id || c.santier === p.id);

  const venita = preiaSituatie();
  const tinta = venita && venita.plan === opt.plan ? plan() : undefined;
  if (venita && tinta && opresteSituatiaNoua(tinta)) {
    fila = "situatii";
    mesaj = `${opresteSituatiaNoua(tinta)} Măsurătorile din poze nu s-au pus încă în nicio situație: încarcă-le din nou după aprobare.`;
  } else if (venita && tinta) {
    fila = "situatii";
    inLucru = {
      ...situatieNoua(tinta, idNou(), new Date().toISOString()),
      cantitati: { ...venita.potrivire.cantitati },
      ...(venita.locuri ? { locuri: { ...venita.locuri } } : {}),
      nota: `Din măsurători (${venita.pagini === 1 ? "o pagină" : `${venita.pagini} pagini`} din carnet)`,
    };
    dinPoze = venita.potrivire;
  } else {
    // Situația începută și nesalvată în acest browser (15 noiembrie 2026): se reia de unde a rămas.
    const x = citesteInceputa(opt.plan);
    const refacuta = x ? refaPePlan(x, plan()) : null;
    if (refacuta) { inLucru = refacuta.situatie; dinPoze = refacuta.dinPoze; }
    else if (x) uitaSituatia(opt.plan);
  }
  if (venita && tinta && inLucru) tineSituatia(opt.plan, inLucru, dinPoze, new Date().toISOString());

  /**
   * Ține situația în lucru în browser (sau o uită, când nu mai e). Când trece
   * între „începută” și „nimic”, pagina își reface „Urmează”.
   */
  function tine(): void {
    const inainte = !!citesteInceputa(opt.plan);
    if (mod !== "noua") return;
    if (inLucru) tineSituatia(opt.plan, inLucru, dinPoze, new Date().toISOString());
    else uitaSituatia(opt.plan);
    if (inainte !== !!citesteInceputa(opt.plan)) opt.laSchimbare();
  }

  function deseneaza(): void {
    const p = plan();
    if (!p) { root.innerHTML = `<p class="alerta" role="alert">Șantierul nu mai există.</p>`; return; }
    const sus = `${mesaj ? `<p class="alerta" role="alert">${esc(mesaj)}</p>` : ""}${
      info ? `<p class="hint" role="status" style="margin:0">${esc(info)}</p>` : ""}`;
    root.innerHTML = sus + {
      situatii: () => panouSituatii(p),
      materiale: () => panouMateriale(p),
      inchidere: () => panouInchidere(p),
      plan: () => panouPlan(p),
    }[fila]();
  }

  function panouSituatii(p: PlanSantier): string {
    const opreste = opresteSituatiaNoua(p);
    // Cu o situație care așteaptă, pasul e pe rândul ei (și în „Urmează”): fără buton aici.
    const butoane = p.inchis || inLucru || opreste ? "" : `<div class="mat-actiuni">
      <button type="button" class="secundar" data-act="situatie-noua">Situație nouă</button>
      <a class="secundar " href="#/masuratori/${encodeURIComponent(p.id)}/situatie">Situație din poze</a>
    </div>`;
    return `${butoane}
      ${inLucru && dinPoze ? cardDinPoze(p, inLucru, dinPoze) : ""}
      ${inLucru ? formularSituatie(p, inLucru) : ""}
      ${istoric(p)}`;
  }

  function panouMateriale(p: PlanSantier): string {
    const dep = citesteDepozit();
    const necesar = dep.necesare.find((n) => n.santier === p.id);
    const materiale = dep.necesare.filter((n) => n.santier === p.id).flatMap((n) => n.materiale);
    const scoase = dep.necesare.filter((n) => n.santier === p.id).flatMap((n) => n.scoase ?? []);
    if (p.inchis) return cardInchis(cifreInchidere(p, materiale, dep.miscari, scoase)) + cardDocumente(p);
    if (comanda && necesar && comanda.id === necesar.id) {
      const nume = (id?: string): string => depozite().find((d) => d.id === id)?.nume ?? "—";
      return ecranComanda(dep, necesar, comanda, nume);
    }
    const ramas = necesar ? ramasPeNecesar(dep, necesar) : [];
    const lipsa = ramas.some((d) => d.ramas > 0);
    const areComenzi = areComenziPe(p);
    // Regulile se schimbă cât șantierul n-are situații (pozițiile planului se refac). Comenzile și facturile
    // nu opresc: planul și necesarul își păstrează id-urile, iar „Lipsește” se socotește după ce a venit și
    // ce e comandat (23 decembrie 2026: după câteva facturi trecute, butonul dispărea).
    const poateReguli = !!opt.cerere && p.situatii.length === 0;
    const butoane = `<div class="mat-actiuni">
      ${poateReguli && !reguli ? `<button type="button" class="secundar" data-act="reguli"${seDeschidReguli ? " disabled" : ""}>${
        seDeschidReguli ? "Se deschide…" : "Schimbă regulile de calcul"}</button>` : ""}
      <a class="secundar " href="#/masuratori/${encodeURIComponent(p.id)}/comanda">Comandă din poze</a>
      ${facturaDeschisaPe(p.id) ? "" : `<button type="button" class="secundar" data-act="factura">Am primit o factură (poză sau PDF)</button>`}
    </div>
    ${cardFactura(cuModel, p.id)}`;
    const card = reguli?.cerere ? `${cardNecesar(reguli.cerere.necesar(reguli.r), areComenzi)}${
      reguli.eroare ? `<p class="alerta" role="alert">${esc(reguli.eroare)}</p>` : ""}` : "";
    // Albastru doar cât e pasul lucrării („Urmează” nu-l mai desenează pe fila asta);
    // cu tot executat, pasul e închiderea, iar comanda e albă.
    const butonComanda = !lipsa || !necesar ? undefined : progresPlan(p) < 100 ? "primar" as const : "secundar" as const;
    // Cu regulile deschise, lista lor e singura de pe filă și „Refă lista” singurul albastru:
    // dedesubt era și lista șantierului, cu „Comandă ce lipsește” (15 noiembrie 2026).
    if (card) return `${butoane}${card}${cardDocumente(p)}`;
    return `${butoane}${cardMaterial(
      { materiale: necesar?.materiale ?? [], ramas, santier: materialSantier(p, materiale, dep.miscari, dep.comenzi ?? [], scoase), consum: consumPlan(p, dep) },
      { ...(butonComanda ? { comanda: butonComanda } : {}), desfacut },
    )}${cardDocumente(p)}`;
  }

  /**
   * Facturile și avizele șantierului (23 decembrie 2026): câte un rând pe document, cele mai noi sus, și cele
   * șterse (tăiate, gri), ca să se știe ce s-a trecut aici. „Șterge factura” e „Anulează recepția” de pe Comenzi.
   */
  function cardDocumente(p: PlanSantier): string {
    const dep = citesteDepozit();
    const docs = documenteSantier(p.id, dep.comenzi ?? [], dep.miscari, dep.documente ?? []);
    if (docs.length === 0) {
      return p.inchis ? "" : `<section class="imp-card"><h2>Facturile și avizele șantierului</h2>
        <p class="hint" style="margin:0">Încă nicio factură sau aviz pe șantierul ăsta. Ce treci cu „Am primit o factură”
          sau primești pe o comandă apare aici.</p></section>`;
    }
    const randuri = docs.map((d) => randDocument(p, d));
    return `<section class="imp-card" id="documente-santier"><h2 tabindex="-1">Facturile și avizele șantierului · ${docs.length}</h2>
      ${tabel(["Documentul", "Ce a adus", "Valoarea", ""], randuri, ["", "", "n", ""])}
      ${docs.some((d) => d.activ) && !p.inchis ? `<p class="hint">„Șterge factura” scoate din stoc tot ce a intrat cu ea. O poți
        trece din nou.</p>` : ""}
    </section>`;
  }

  function randDocument(p: PlanSantier, d: DocumentSantier): string {
    const rand = `${d.comanda.id}|${d.cheie}`;
    const fel = d.document.tip === "aviz" ? "avizul" : "factura";
    const nr = [d.document.serie, d.document.numar].filter(Boolean).join(" ");
    const titlu = `${d.document.tip === "aviz" ? "Aviz" : "Factură"} ${nr}`;
    const adus = d.intrari.map((m) => `${esc(numeArticol(m.articol))}: ${cant(m.cantitate, umScurt(m.articol.um))}`).join("; ");
    const valoare = d.valoare ? (d.valoare.lei !== undefined ? suma(d.valoare.lei, "lei") : suma(d.valoare.eur, "€")) : "—";
    const fisier = d.atasat ? `<a class="secundar" href="${esc(linkDocument(d.atasat.id))}" target="_blank" rel="noopener">Vezi ${fel}</a>` : "";
    const starea = d.inlocuitDe ? `<br>${stare(`înlocuit de factura ${d.inlocuitDe}`, "neutru")}`
      : d.anulat ? `<br>${stare(`${d.document.tip === "aviz" ? "șters" : "ștearsă"} pe ${zi(d.anulat)}`, "neutru")}` : "";
    const sigur = stergeDoc === rand;
    const buton = !d.activ ? "" : p.inchis ? `<span class="hint">Șantierul e închis: nu se mai șterge.</span>`
      : `<button type="button" class="secundar" data-act="sterge-doc" data-rand="${esc(rand)}">${
        sigur ? `Sigur ștergi ${esc(fel)} ${esc(nr)}? Marfa ${d.document.tip === "aviz" ? "lui" : "ei"} iese din stoc.` : `Șterge ${esc(fel)}`}</button>`;
    const eroareRand = eroareDoc?.rand === rand ? `<p class="alerta" role="alert" style="margin:8px 0 0">${esc(eroareDoc.text)}</p>` : "";
    return `<tr${d.activ ? "" : ` class="doc-sters"`}>
      <td><b class="doc-nr">${esc(titlu)}</b><br><span class="hint">${esc(d.furnizor)} · ${esc(zi(d.document.data))}${
        d.dinFactura ? "" : " · pe o comandă"}</span>${starea}</td>
      <td>${adus}</td>
      <td class="n">${valoare}</td>
      <td class="doc-actiuni"><div class="imp-formular-butoane" style="margin:0">${fisier}${buton}</div>${eroareRand}</td>
    </tr>`;
  }

  function panouInchidere(p: PlanSantier): string {
    const dep = citesteDepozit();
    if (p.inchis) {
      const materiale = dep.necesare.filter((n) => n.santier === p.id).flatMap((n) => n.materiale);
      const scoase = dep.necesare.filter((n) => n.santier === p.id).flatMap((n) => n.scoase ?? []);
      return cardInchis(cifreInchidere(p, materiale, dep.miscari, scoase));
    }
    return formularInchidere({ ...restulPeSantier(p, planuri, dep), ...inchidere });
  }

  function panouPlan(p: PlanSantier): string {
    const ultima = p.situatii.at(-1);
    const cumulat = ultima ? randuriSituatie(p, ultima) : null;
    const b = bani(p);
    const randuriPlan = inMonedaPlanului(p).pozitii.map((poz, i) => {
      const c = cumulat?.[i];
      return `<tr>
        <td>${poz.nr}. ${esc(poz.denumire)}</td>
        <td class="n">${cant(poz.cantitate, poz.um)}</td>
        <td class="n">${b(poz.pretUnitar)}</td>
        <td class="n">${c ? cant(c.cumulat, poz.um) : "—"}${c?.pesteOferta ? ` ${stare("peste ofertă", "atentie")}` : ""}</td>
      </tr>`;
    });
    const executatPlan = cumulat ? p.pozitii.filter((_, i) => (cumulat[i]?.cumulat ?? 0) > 0).length : 0;
    return `<section class="imp-card"><h2>Planul de șantier · ${p.pozitii.length === 1 ? "o poziție" : `${p.pozitii.length} poziții`}${
      cumulat ? ` · ${executatPlan} începute` : ""}</h2>
      <p class="hint" style="margin:0 0 12px">Pozițiile ofertei, cu prețurile trimise clientului. Nu se schimbă
        dacă se schimbă listele de prețuri.</p>
      ${tabel(["Poziția", "Cant. ofertă", "Preț unitar", "Executat"], randuriPlan, ["", "n", "n", "n"])}
    </section>`;
  }

  /**
   * Situațiile, cu drumul fiecăreia (0020): de trimis → trimisă spre aprobare →
   * aprobată, cu un singur pas de făcut pe rând. Fără bani merge la client
   * înainte de aprobare; recepția, cu bani, după.
   */
  function istoric(p: PlanSantier): string {
    const miscari = citesteDepozit().miscari;
    const azi = Date.now();
    const b = bani(p);
    const randuri = p.situatii.map((s, i) => {
      const t = totalSituatie(inMonedaPlanului(p), s);
      const ultima = i === p.situatii.length - 1;
      const st = stareSituatie(s);
      const id = esc(s.id);
      // Același document, în două forme: Excel ca să se poată lucra pe el, PDF ca să plece la client.
      const descarca = (fel: FelSituatie, text: string) => (["xlsx", "pdf"] as const).map((f) =>
        `<button type="button" class="secundar" data-act="descarca" data-fel="${fel}" data-format="${f}" data-id="${id}">${text} în ${f === "pdf" ? "PDF" : "Excel"}</button>`).join("");
      const zile = s.trimisa ? Math.floor((azi - new Date(s.trimisa).getTime()) / 86_400_000) : 0;
      const starea = st === "aprobata"
        ? `${stare("aprobată", "ok")}${s.aprobata ? `<br><span class="hint" style="white-space:nowrap">pe ${esc(zi(s.aprobata))}</span>` : ""}`
        : st === "trimisa"
          ? `${stare("așteaptă aprobarea", "atentie")}<br>${s.trimisa ? `<span class="hint" style="white-space:nowrap">trimisă pe ${esc(zi(s.trimisa))}${zile >= 1 ? `, de ${zile === 1 ? "o zi" : `${zile} zile`}` : ""}</span>` : ""}`
          : stare("de trimis la client", "atentie");
      const pasi = p.inchis ? [descarca(st === "aprobata" ? "receptie" : "aprobare", st === "aprobata" ? "Recepția" : "Situația")]
        : st === "de_trimis" ? [
          descarca("aprobare", "Situația"),
          `<button type="button" class="primar" data-act="trimisa" data-id="${id}">Am trimis-o</button>`,
          `<button type="button" class="secundar" data-act="modifica" data-id="${id}">Modifică</button>`,
        ] : st === "trimisa" ? [
          `<button type="button" class="primar" data-act="aproba" data-id="${id}">A aprobat-o</button>`,
          descarca("aprobare", "Situația"),
          // Faza 9: „Am trimis-o” apăsat din greșeală se întoarce.
          `<button type="button" class="secundar" data-act="netrimisa" data-id="${id}">Nu am trimis-o încă</button>`,
        ] : [
          descarca("receptie", "Recepția"),
          // Faza 9: doar pe ultima; după ea, alta ar sta pe cantitățile ei.
          ...(ultima ? [`<button type="button" class="secundar" data-act="neaprobata" data-id="${id}">Anulează aprobarea</button>`] : []),
        ];
      if (ultima && !p.inchis) pasi.push(`<button type="button" class="legatura pericol" data-act="scoate-situatie">Șterge</button>`);
      const pus = st === "aprobata" ? consumSituatie(miscari, s.id) : [];
      const lista = pus.map((m) => `${esc(numeArticol(m.articol))}: ${cant(m.cantitate, umScurt(m.articol.um))}`);
      // Peste trei materiale lista se deschide la cerere: pe Campus erau 30, un paragraf de 14 rânduri.
      const material = pus.length === 0 ? "" : pus.length <= 3 ? `<br><span class="hint">Material pus: ${lista.join("; ")}</span>`
        : `<details class="sit-material"><summary>Material pus: ${cate(pus.length, "materiale")}</summary><ul>${
          lista.map((x) => `<li>${x}</li>`).join("")}</ul></details>`;
      return `<tr>
        <td><b>Situația ${s.nr}</b> · ${esc(zi(s.data))}${s.nota ? `<br><span class="hint">${esc(s.nota)}</span>` : ""}${
          s.locuri ? `<br><span class="hint">Unde: ${esc(locuriPeScurt(s))}</span>` : ""}${material}</td>
        <td>${starea}</td>
        <td class="n">${b(t.curent.total)}</td>
        <td class="n">${b(t.cumulat.total)}</td>
        <td class="sit-pasi"><div class="imp-formular-butoane" style="margin:0">${pasi.join("")}</div></td>
      </tr>`;
    });
    return `<section class="imp-card"><h2>Situații de lucrări</h2>
      ${p.situatii.length === 0
        ? `<p class="hint" style="margin:0 0 12px">Nicio situație încă. O situație spune cât s-a executat într-o
          perioadă. Pleacă întâi fără prețuri la client, spre aprobare; după ce o aprobă, descarci recepția, cu prețurile
          din ofertă.</p>`
        : tabel(["Situația", "Starea", "În perioadă", "Cumulat", ""], randuri, ["", "", "n", "n", ""])}
    </section>`;
  }

  function cardDinPoze(p: PlanSantier, s: Situatie, d: Potrivire): string {
    const pozitiiPuse = new Set(d.puse.map((x) => x.pozitie)).size;
    // Pozitiile cu acelasi material se deosebesc prin zona, iar cand cererea
    // n-are zone, prin cat a mai ramas de executat din ele.
    const rest = new Map(randuriSituatie(p, s).map((x) => [x.poz.nr, x.rest]));
    const deAles = d.deAles.map((x, i) => `<tr>
      <td>${esc(x.rand.text)}<br><span class="hint">${esc(x.rand.zona)}</span></td>
      <td class="n">${cifra(x.rand.cantitate)}</td>
      <td>${x.pozitii.map((nr) => {
        const poz = p.pozitii.find((y) => y.nr === nr);
        return `<button type="button" class="secundar" data-act="pune-la" data-i="${i}" data-nr="${nr}">Poziția ${nr} · ${
          poz?.zona ? esc(poz.zona) : `rămas ${cant(Math.max(0, rest.get(nr) ?? 0), poz?.um ?? "")}`}</button>`;
      }).join(" ")}</td>
    </tr>`);
    const nepotrivite = d.nepotrivite.map((x) => `<tr>
      <td>${esc(x.text)}</td><td>${esc(x.zona)}</td><td class="n">${cifra(x.cantitate)}</td>
    </tr>`);
    return `<section class="imp-card"><h2>Din măsurători</h2>
      ${d.planVechi
        ? `<p class="alerta" role="alert" style="margin:0 0 12px">Șantierul a fost făcut înainte ca aplicația să poată potrivi
          măsurătorile cu oferta. Refă-l din fila Materiale („Schimbă regulile de calcul”, „Refă lista”) cât nu are
          situații, sau scrie cantitățile de mână.</p>`
        : d.puse.length === 0
          ? `<p class="hint" style="margin:0 0 12px">Niciun rând din carnet nu s-a putut pune singur pe o poziție. Alege mai
            jos, sau scrie cantitățile de mână.</p>`
          : `<p class="hint" style="margin:0 0 12px">${d.puse.length === 1 ? "Un rând" : `${d.puse.length} rânduri`} din carnet
            ${d.puse.length === 1 ? "a fost pus" : "au fost puse"} pe ${pozitiiPuse === 1 ? "o poziție" : `${pozitiiPuse} poziții`}
            (marcate „din poze” mai jos). Verifică și salvează.</p>`}
      ${deAles.length ? `<h3>De ales: același material e pe mai multe poziții</h3>
        ${tabel(["Rândul din carnet", "Cantitate", "Pune la"], deAles, ["", "n", ""])}` : ""}
      ${nepotrivite.length ? `<h3>Nu sunt în oferta șantierului</h3>
        <p class="hint" style="margin:0 0 12px">Lucrări în plus, sau scrise altfel decât în ofertă. Nu intră în situație;
          dacă sunt o poziție din ofertă, scrie cantitatea de mână la ea.</p>
        ${tabel(["Rândul din carnet", "Zona", "Cantitate"], nepotrivite, ["", "", "n"])}` : ""}
    </section>`;
  }

  /**
   * Pozițiile situației: doar ce mai are de executat, pe capitolele ofertei,
   * filtrate de căutare (`vedereSituatie`); cele terminate într-un rând care
   * se desface. Se redesenează singur la fiecare tastă din căutare.
   */
  function randuriFormular(p: PlanSantier, s: Situatie): string {
    // La aprobare, doar pozițiile trimise clientului, cu ce s-a scris pe ele: clientul taie, nu adaugă.
    const trimisa = mod === "aproba" ? p.situatii.find((x) => x.id === s.id) : undefined;
    // Prețurile din rânduri, în moneda ofertei; cantitățile și numerele pozițiilor sunt aceleași.
    const v0 = vedereSituatie(inMonedaPlanului(p), s, { cauta, terminate: arataTerminate || !!trimisa });
    const b = bani(p);
    const v = trimisa ? {
      ...v0, terminate: 0,
      grupuri: v0.grupuri.map((g) => ({ ...g, randuri: g.randuri.filter((r) => (trimisa.cantitati[r.poz.nr] ?? 0) > 0) }))
        .filter((g) => g.randuri.length > 0),
    } : v0;
    const dinCarnet = new Set(dinPoze?.puse.map((x) => x.pozitie) ?? []);
    const cuTitluri = v.grupuri.some((g) => g.titlu !== null);
    const averturi = averturiSituatie(p, s);
    const tabele = v.grupuri.map((g) => {
      const randuri = g.randuri.flatMap((x) => [`<tr>
        <td>${x.poz.nr}. ${esc(x.poz.denumire)}<br><span class="hint">${b(x.poz.pretUnitar)}${x.poz.um ? ` / ${esc(x.poz.um)}` : ""}</span>${
          x.poz.peste ? ` ${stare("în plus față de ofertă")}` : ""}</td>
        <td class="n">${x.poz.peste ? cant(x.anterior, x.poz.um) : `${cant(x.anterior, x.poz.um)} din ${cant(x.poz.cantitate, x.poz.um)}`}</td>
        <td class="n"><input name="cant-${x.poz.nr}" type="text" inputmode="decimal" min="0" step="any"
          value="${numarInCaseta(x.curent || null)}" aria-label="Executat acum, poziția ${x.poz.nr}" style="width:100%;max-width:9rem" />${
          x.pesteOferta && !x.poz.peste ? `<br>${stare("peste ofertă", "atentie")}` : ""}${
          trimisa ? `<br><span class="hint">trimis: ${cant(trimisa.cantitati[x.poz.nr] ?? 0, x.poz.um)}</span>` : ""}${
          dinCarnet.has(x.poz.nr) && x.curent > 0 ? `<br>${stare("din poze")}` : ""}</td>
      </tr>`, randSub(x.poz, {
        scris: x.curent, loc: s.locuri?.[x.poz.nr] ?? "", blocat: !!trimisa,
        averturi: avertismente(averturi.get(x.poz.nr), x.poz, x.curent, legaturaMateriale(p)),
      })]);
      return `${cuTitluri ? `<h3>${esc(g.titlu ?? "Alte poziții")}</h3>` : ""}${
        tabel(["Poziția", "Executat înainte", trimisa ? "Aprobat" : "Executat acum"], randuri, ["", "n", "n"])}`;
    }).join("");
    const gol = v.grupuri.length > 0 ? ""
      : cauta.trim() ? `<p class="hint" style="margin:0 0 12px">Nicio poziție de executat nu se potrivește cu „${esc(cauta.trim())}”.</p>`
        : `<p class="hint" style="margin:0 0 12px">Toate pozițiile sunt executate în situațiile de dinainte.</p>`;
    const terminate = v.terminate === 0 ? "" : `<p style="margin:12px 0 0"><button type="button" class="secundar" data-act="arata-terminate"
      aria-expanded="${arataTerminate}">${arataTerminate ? "Ascunde pozițiile terminate"
        : `${v.terminate === 1 ? "O poziție terminată" : `${v.terminate} poziții terminate`} · arată`}</button></p>`;
    return `${gol}${tabele}${terminate}`;
  }

  /** Materialul față de ce e scris (D17), din lista și stocul șantierului de acum. */
  function averturiSituatie(p: PlanSantier, s: Situatie): Map<number, AvertismentMaterial[]> {
    const dep = citesteDepozit();
    return avertismenteMaterial(p, s, dep.necesare.find((n) => n.santier === p.id)?.materiale ?? [], dep.miscari);
  }
  const legaturaMateriale = (p: PlanSantier): string | undefined =>
    mod === "noua" ? `#/lucrari/${encodeURIComponent(p.id)}/materiale` : undefined;

  /** Rândurile de sub poziții, la fiecare tastă, fără să se redeseneze casetele. */
  function reimprospateazaSub(f: HTMLFormElement, p: PlanSantier, s: Situatie): void {
    const averturi = averturiSituatie(p, s);
    for (const rand of f.querySelectorAll<HTMLElement>("[data-sub]")) {
      const nr = Number(rand.dataset["sub"]);
      const scris = s.cantitati[nr] ?? 0;
      const poz = p.pozitii.find((x) => x.nr === nr);
      if (!poz) continue;
      rand.hidden = !(scris > 0);
      const loc = rand.querySelector<HTMLElement>("[data-avert]")!;
      const html = avertismente(averturi.get(nr), poz, scris, legaturaMateriale(p));
      // Același text nu se rescrie: cititorul de ecran l-ar spune la fiecare tastă.
      if (loc.dataset["text"] !== html) { loc.innerHTML = html; loc.dataset["text"] = html; }
    }
  }

  function formularSituatie(p: PlanSantier, s: Situatie): string {
    const t = totalSituatie(inMonedaPlanului(p), s);
    const b = bani(p);
    const titlu = mod === "aproba" ? `Aprobarea situației nr. ${s.nr}` : `Situația nr. ${s.nr}`;
    const explica = mod === "aproba"
      ? `Scrie cantitățile aprobate de client. Unde a tăiat, schimbă cifra; unde a aprobat tot, las-o așa. După „Aprobă”
        situația nu se mai schimbă, iar materialul pus se scade de pe șantier.`
      : `Scrie cât s-a executat în perioada asta. „Tot restul” pune la pozițiile goale ce a mai rămas din ofertă. Situația
        pleacă întâi la aprobare, fără prețuri.`;
    const salveaza = mod === "aproba" ? "Aprobă" : mod === "modifica" ? "Salvează schimbările" : "Salvează";
    return `<form class="imp-card" id="situatie">
      <h2>${titlu}</h2>
      <p class="hint" style="margin:0 0 12px">${explica}</p>
      <div class="imp-campuri">
        <label>Data situației<input name="data" type="date" value="${s.data.slice(0, 10)}" required /></label>
        <label>Notă (perioada, zona)<input name="nota" value="${esc(s.nota ?? "")}" autocomplete="off" /></label>
        <label>Caută o poziție<input id="cauta-pozitie" name="cauta" type="search" value="${esc(cauta)}" autocomplete="off"
          placeholder="de ex. DN50, cot, etaj 1" /></label>
      </div>
      ${mod === "aproba" ? "" : listaLocuri(p, s)}
      <div id="situatie-randuri">${randuriFormular(p, s)}</div>
      ${mod === "aproba" ? "" : `<details class="imp-card" style="margin:12px 0"${eroarePozitie ? " open" : ""}>
        <summary>Adaugă o lucrare care nu e în ofertă</summary>
        <p class="hint" style="margin:8px 0 12px">Pentru ce s-a cerut în plus pe șantier. Intră în situație și în recepție
          ca „peste ofertă”, cu prețul scris aici; ofertatul ei e 0.</p>
        <div class="imp-campuri">
          <label>Ce lucrare e<input id="poz-denumire" autocomplete="off" placeholder="de ex. Izolație vată 50 mm DN65, ml" /></label>
          <label>UM<select id="poz-um"><option>ml</option><option>buc</option><option>m²</option></select></label>
          <label>${p.moneda === "RON" && p.curs
            // Pozițiile planului stau în euro; în situație și recepție se trec în lei la cursul ofertei.
            ? "Preț unitar (€; în situație se trece în lei la cursul ofertei)" : "Preț unitar (€)"}<input id="poz-pret" type="text" inputmode="decimal" autocomplete="off" /></label>
        </div>
        ${eroarePozitie ? `<p class="alerta" role="alert">${esc(eroarePozitie)}</p>` : ""}
        <button type="button" class="secundar" data-act="adauga-pozitie">Adaugă poziția</button>
      </details>`}
      <p class="imp-oferta-suma"><span>${esc(eticheteSituatie(p))}</span><strong id="total-situatie">${b(t.curent.total)}</strong>
        <span>cumulat ${b(t.cumulat.total)}</span></p>
      ${eroare ? `<p class="alerta" role="alert">${esc(eroare)}</p>` : ""}
      <div class="imp-formular-butoane">
        <button type="submit" class="primar">${salveaza}</button>
        ${mod === "aproba" ? "" : `<button type="button" class="secundar" data-act="tot-restul">Tot restul</button>
          ${butonAnulare(completari.at(-1))}`}
        <button type="button" class="secundar" data-act="renunta">Renunță</button>
      </div>
    </form>`;
  }

  /**
   * Citește cantitățile din formular în situația în lucru. Doar pozițiile care
   * se văd au câmp: celelalte (ascunse de căutare sau terminate) își păstrează
   * ce era scris.
   */
  function citesteFormular(f: HTMLFormElement): void {
    if (!inLucru) return;
    const date = new FormData(f);
    const cantitati: Record<number, number> = { ...inLucru.cantitati };
    const locuri: Record<number, string> = { ...inLucru.locuri };
    for (const [k, v] of date) {
      const l = /^loc-(\d+)$/.exec(k);
      if (l) {
        // Spațiile de la capăt se taie la salvare, nu sub degetele omului.
        if (String(v).trim()) locuri[Number(l[1])] = String(v);
        else delete locuri[Number(l[1])];
        continue;
      }
      const m = /^cant-(\d+)$/.exec(k);
      if (!m) continue;
      const val = String(v).trim();
      if (val === "") delete cantitati[Number(m[1])];
      else cantitati[Number(m[1])] = numarScris(val) ?? NaN;
    }
    const d = String(date.get("data") ?? "");
    const notaSit = String(date.get("nota") ?? "").trim();
    const { nota: _, locuri: _l, ...rest } = inLucru;
    inLucru = {
      ...rest, cantitati,
      data: d ? new Date(`${d}T12:00:00`).toISOString() : inLucru.data,
      ...(Object.keys(locuri).length ? { locuri } : {}),
      ...(notaSit ? { nota: notaSit } : {}),
    };
  }

  /** Ce e scris în casete și nu e număr: nu stă în cantități, dar „Anulează” trebuie să-l poată pune la loc. */
  function textePeJumatate(f: HTMLFormElement): Record<number, string> {
    const out: Record<number, string> = {};
    for (const el of f.querySelectorAll<HTMLInputElement>("input[name^='cant-']")) {
      if (el.value.trim() && numarScris(el.value) === null) out[Number(el.name.slice(5))] = el.value;
    }
    return out;
  }

  /** Întoarce ultima completare în masă: casetele revin exact cum erau; ce a corectat omul după ea rămâne. */
  function anuleazaCompletarea(): void {
    const c = completari.pop();
    const f = root.querySelector<HTMLFormElement>("#situatie");
    if (!c || !inLucru || !f) return;
    citesteFormular(f);
    const r = faraCompletare(inLucru.cantitati, c.puse);
    const locuri = { ...inLucru.locuri };
    if (c.loc && locuri[c.loc.nr] === c.loc.dupa) {
      if (c.loc.inainte === undefined) delete locuri[c.loc.nr];
      else locuri[c.loc.nr] = c.loc.inainte;
    }
    inLucru = { ...inLucru, cantitati: r.cantitati, locuri };
    if (c.dinPoze) dinPoze = c.dinPoze;
    tine();
    deseneaza();
    for (const nr of r.laLoc) {
      const el = root.querySelector<HTMLInputElement>(`#situatie input[name="cant-${nr}"]`);
      if (el && c.texte[nr] !== undefined) el.value = c.texte[nr]!;
    }
    root.querySelector<HTMLElement>('[data-act="tot-restul"]')?.focus();
  }

  /** Regulile listei, cum le arată cardul: pornesc de la cele cu care s-a făcut lista de acum. */
  function reguliDinNecesar(p: PlanSantier): ReguliNecesar {
    const n = citesteDepozit().necesare.find((x) => x.santier === p.id);
    return {
      pierderi: { ...PIERDERI_IMPLICITE, ...n?.pierderi },
      pragTub: n?.pragTub ?? PRAG_TUB_MM, tuburiPeste: [...(n?.tuburiPeste ?? [])],
    };
  }

  async function deschideRegulile(p: PlanSantier): Promise<void> {
    if (!opt.cerere) return;
    seDeschidReguli = true;
    deseneaza();
    const { deschideReguli } = await import("./import.js");
    const cerere = await deschideReguli(opt.cerere);
    seDeschidReguli = false;
    if (!cerere) { mesaj = "Cererea lucrării nu s-a putut deschide. Reîncarcă pagina."; deseneaza(); return; }
    reguli = { cerere, r: reguliDinNecesar(p), eroare: "" };
    deseneaza();
    root.querySelector<HTMLElement>("#prag-tub")?.focus();
  }

  /** O regulă scrisă în card: lista se socotește din nou, fără să se scrie nimic până la „Refă lista”. */
  function scrieRegula(t: HTMLInputElement | HTMLSelectElement): boolean {
    if (!reguli) return false;
    const r = reguli.r;
    if (t.id === "prag-tub") { reguli.r = { ...r, pragTub: Number(t.value) }; return true; }
    if (t.dataset["act"] === "tub-peste") {
      const d = Number(t.value);
      const bifat = (t as HTMLInputElement).checked;
      reguli.r = { ...r, tuburiPeste: bifat ? [...new Set([...r.tuburiPeste, d])] : r.tuburiPeste.filter((x) => x !== d) };
      return true;
    }
    if (t.dataset["act"] !== "pierdere") return false;
    const v = (numarScris(t.value) ?? NaN);
    const cat = t.dataset["cat"] as keyof Pierderi;
    if (t.value.trim() === "" || !Number.isFinite(v) || v < 0 || v > 100 || r.pierderi[cat] === v / 100) return false;
    reguli.r = { ...r, pierderi: { ...r.pierderi, [cat]: v / 100 } };
    return true;
  }

  /** Doar cardul regulilor, ca să nu se piardă cursorul din câmpul în care se scrie. */
  function redeseneazaReguli(): void {
    const el = root.querySelector("#necesar");
    if (el && reguli?.cerere) el.outerHTML = cardNecesar(reguli.cerere.necesar(reguli.r), areComenziPe(plan()));
  }

  // Factura fara comanda, pe fila Materiale (23 decembrie 2026): formularul de pe Comenzi, montat aici pe
  // santierul lucrarii. Primul, ca `submit`-ul lui sa nu ajunga la cel de mai jos. Dupa „Trece factura”
  // stocul s-a schimbat: fila se redeseneaza, iar pagina isi reface antetul si „Urmează”.
  let miscari = citesteDepozit().miscari.length;
  legaFactura(root, () => cuModel, () => {
    deseneaza();
    const n = citesteDepozit().miscari.length;
    if (n !== miscari) { miscari = n; opt.laSchimbare(); }
  }, opt.plan);

  root.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b) return;
    const p = plan();
    mesaj = "";
    info = "";
    // Orice alt clic renunță la „Sigur ștergi…?”, ca pe Comenzi.
    if (b.dataset["act"] !== "sterge-doc") { stergeDoc = null; eroareDoc = null; }
    switch (b.dataset["act"]) {
      case "situatie-noua": deschideNoua(p); break;
      case "sterge-doc": {
        const rand = b.dataset["rand"] ?? "";
        if (!p || p.inchis) return;
        eroareDoc = null;
        if (stergeDoc !== rand) { stergeDoc = rand; deseneaza(); root.querySelector<HTMLElement>(`[data-rand="${CSS.escape(rand)}"]`)?.focus(); return; }
        stergeDoc = null;
        const [comandaId, ...rest] = rand.split("|");
        const r = anuleazaDocumentul(comandaId!, rest.join("|"));
        if ("eroare" in r) eroareDoc = { rand, text: r.eroare };
        else {
          uitaConfirmarea(p.id);
          info = r.comandaAnulata ? "Factura e ștearsă: marfa ei a ieșit din stoc, iar ce adusese apare din nou la „Lipsește”."
            : "Documentul e șters: marfa lui a ieșit din stoc. Comanda pe care venise rămâne deschisă, ca pe Comenzi.";
          opt.laSchimbare();
        }
        tine();
        deseneaza();
        // Butonul a plecat odată cu rândul: focusul pe istoric, nu pe începutul paginii.
        (root.querySelector<HTMLElement>(`[data-rand="${CSS.escape(rand)}"]`) ?? root.querySelector<HTMLElement>("#documente-santier h2"))?.focus();
        return;
      }
      case "factura": {
        if (!p || p.inchis) return;
        deschideFacturaPe(p.id);
        deseneaza();
        root.querySelector<HTMLElement>("[data-fd-card] summary")?.focus();
        return;
      }
      case "renunta": inLucru = null; dinPoze = null; completari = []; eroare = ""; cauta = ""; arataTerminate = false; mod = "noua"; break;
      case "modifica":
      case "aproba": {
        const s = p?.situatii.find((x) => x.id === b.dataset["id"]);
        if (!p || !s || inLucru) return;
        mod = b.dataset["act"] === "aproba" ? "aproba" : "modifica";
        inLucru = structuredClone(s);
        dinPoze = null; completari = []; eroare = ""; cauta = ""; arataTerminate = false;
        deseneaza();
        root.querySelector<HTMLInputElement>("#situatie input[name^='cant-']")?.focus();
        return;
      }
      case "muta-in-plus": {
        // N15: ce e în plus pe șantier pleacă în central, pe mărcile care sunt acolo.
        if (!p || p.inchis) return;
        const dep = citesteDepozit();
        const cheie = b.dataset["cheie"];
        const q = Number(b.dataset["cant"]);
        const articol = dep.miscari.find((m) => cheieBaza(m.articol) === cheie)?.articol;
        if (!articol || !(q > 0)) return;
        const data = new Date().toISOString();
        const noi = dinMarci(articol, q, dep.miscari, p.id).map((x) => ({
          id: idNou(), data, tip: "transfer" as const, articol: x.articol, cantitate: x.cantitate, din: p.id, spre: "central",
          lucrareId: p.id, nota: "în plus pe șantier, mutat în depozit",
        }));
        if (!scrieDepozit({ ...dep, miscari: [...dep.miscari, ...noi] })) mesaj = "Browserul nu permite salvarea: modificarea se pierde la reîncărcare.";
        else info = `${numeArticol(articol)}: ${cifra(q)} ${umScurt(articol.um)} mutat în depozitul central.`;
        opt.laSchimbare();
        break;
      }
      case "adauga-pozitie": {
        const f = root.querySelector<HTMLFormElement>("#situatie");
        if (!p || !inLucru || !f) return;
        citesteFormular(f);
        const val = (id: string) => (root.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)?.value ?? "").trim();
        const pret = numarScris(val("poz-pret"));
        const r = adaugaPozitiePeste(p.id, { denumire: val("poz-denumire"), um: val("poz-um"), pretUnitar: pret ?? NaN });
        if (typeof r === "string") { eroarePozitie = r; deseneaza(); return; }
        eroarePozitie = "";
        planuri = citestePlanuri();
        cauta = "";
        info = `Poziția ${r} e adăugată, peste ofertă: scrie cât s-a executat la ea.`;
        deseneaza();
        root.querySelector<HTMLInputElement>(`#situatie input[name="cant-${r}"]`)?.focus();
        opt.laSchimbare();
        return;
      }
      case "trimisa": {
        if (!p) return;
        mesaj = trimiteSituatia(p.id, b.dataset["id"]!) ?? "";
        planuri = citestePlanuri();
        if (!mesaj) info = "Situația e trimisă spre aprobare. Când o aprobă clientul, apasă „A aprobat-o”.";
        opt.laSchimbare();
        break;
      }
      case "netrimisa": {
        if (!p) return;
        mesaj = nuAmTrimisSituatia(p.id, b.dataset["id"]!) ?? "";
        planuri = citestePlanuri();
        if (!mesaj) info = "Situația e din nou de trimis la client. O poți modifica înainte s-o trimiți.";
        opt.laSchimbare();
        break;
      }
      case "neaprobata": {
        if (!p) return;
        mesaj = anuleazaAprobarea(p.id, b.dataset["id"]!) ?? "";
        planuri = citestePlanuri();
        if (!mesaj) {
          info = "Aprobarea e anulată: situația așteaptă din nou aprobarea clientului, iar materialul scris la aprobare "
            + "s-a scos din consum. Cantitățile aprobate au rămas; le poți schimba la „A aprobat-o”.";
        }
        opt.laSchimbare();
        break;
      }
      case "arata-terminate": {
        const f = root.querySelector<HTMLFormElement>("#situatie");
        if (f) citesteFormular(f);
        arataTerminate = !arataTerminate;
        break;
      }
      case "pune-la": {
        const i = Number(b.dataset["i"]);
        const nr = Number(b.dataset["nr"]);
        const ales = dinPoze?.deAles[i];
        if (!p || !inLucru || !dinPoze || !ales) return;
        const f = root.querySelector<HTMLFormElement>("#situatie");
        if (f) citesteFormular(f);
        const cantitati = { ...inLucru.cantitati };
        // Un text care nu e număr („12a”) stă în cantități ca NaN: rândul din carnet îl înlocuiește.
        cantitati[nr] = Math.round(((cantitati[nr] || 0) + ales.rand.cantitate) * 1000) / 1000;
        // Zona din carnet e locul unde s-a executat (D16).
        const era = inLucru.locuri?.[nr];
        const loc = ales.rand.zona === FARA_ZONA ? "" : adaugaLoc(era, ales.rand.zona);
        completari.push({
          eticheta: `Pune la poziția ${nr}`, puse: schimbari(inLucru.cantitati, cantitati), texte: f ? textePeJumatate(f) : {}, dinPoze,
          ...(loc ? { loc: { nr, dupa: loc, ...(era === undefined ? {} : { inainte: era }) } } : {}),
        });
        inLucru = { ...inLucru, cantitati, ...(loc ? { locuri: { ...inLucru.locuri, [nr]: loc } } : {}) };
        dinPoze = {
          ...dinPoze,
          puse: [...dinPoze.puse, { rand: ales.rand, pozitie: nr }],
          deAles: dinPoze.deAles.filter((_, k) => k !== i),
        };
        break;
      }
      case "tot-restul": {
        if (!p || !inLucru) return;
        citesteFormular(b.form!);
        const cantitati = cuTotRestul(p, inLucru);
        const puse = schimbari(inLucru.cantitati, cantitati);
        // Fără nimic de completat, „Anulează” n-ar avea ce întoarce.
        if (puse.length > 0) completari.push({ eticheta: "Tot restul", puse, texte: textePeJumatate(b.form!) });
        inLucru = { ...inLucru, cantitati };
        break;
      }
      case "anuleaza-completarea": anuleazaCompletarea(); return;
      case "scoate-situatie":
        if (!p) return;
        // Consumul situatiei se anuleaza odata cu ea (Faza 6).
        mesaj = stergeUltimaSituatie(p.id) ?? "";
        planuri = citestePlanuri();
        opt.laSchimbare();
        break;
      case "descarca": {
        const s = p?.situatii.find((x) => x.id === b.dataset["id"]);
        if (!p || !s) return;
        const fel: FelSituatie = b.dataset["fel"] === "aprobare" ? "aprobare" : "receptie";
        const pus = fel === "receptie" ? consumSituatie(citesteDepozit().miscari, s.id) : [];
        const pdf = b.dataset["format"] === "pdf";
        void (async () => {
          const logo = await logoPentru(p.firma);
          const buf = pdf ? await pdfSituatie(p, s, fel, logo) : await registruSituatie(p, s, fel, pus, logo);
          await descarcaInDosar(buf, numeSituatie(p, s, fel, pdf ? "pdf" : "xlsx"),
            { lucrare: { santier: p.id }, fel: fel === "aprobare" ? "situatie" : "receptie", document: s.id }, ...(pdf ? [MIME_PDF] : []));
        })();
        return;
      }
      case "arata-gata": desfacut = !desfacut; break;
      case "comanda-lipsa": {
        const n = citesteDepozit().necesare.find((x) => x.santier === p?.id);
        if (!n) return;
        comanda = alegereNoua(n.id);
        deseneaza();
        root.querySelector<HTMLElement>('[data-act="inapoi"]')?.focus();
        return;
      }
      case "inapoi": comanda = null; break;
      case "confirma": {
        const dep = citesteDepozit();
        const n = dep.necesare.find((x) => x.id === b.dataset["id"]);
        if (!n || !comanda) return;
        const r = aplicaComanda(dep, n, comanda, idNou);
        if (r.mutate > 0 && !scrieDepozit(r.st)) mesaj = "Browserul nu permite salvarea: modificarea se pierde la reîncărcare.";
        for (const c of r.ciorne) puneComanda(c);
        comanda = null;
        opt.laSchimbare();
        // Ciornele se trimit din Comenzi, ca din Materiale › De cumpărat.
        if (r.ciorne.length > 0) { location.hash = "#/comenzi"; return; }
        info = r.mutate === 1 ? "Materialul a fost mutat pe șantier." : `${r.mutate} materiale au fost mutate pe șantier.`;
        break;
      }
      case "reguli": if (p) void deschideRegulile(p); return;
      case "reguli-renunta": reguli = null; break;
      case "refa-lista": {
        if (!reguli?.cerere) return;
        const r = reguli.cerere.aplica(reguli.r);
        if ("eroare" in r) { reguli.eroare = r.eroare; break; }
        reguli = null;
        planuri = citestePlanuri();
        info = "Lista de materiale a fost refăcută cu regulile noi.";
        opt.laSchimbare();
        break;
      }
      default: return;
    }
    tine();
    deseneaza();
  });

  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (comanda && t.isConnected && schimbaAlegerea(comanda, t)) { deseneaza(); return; }
    if (!t.isConnected || !t.closest("#necesar")) return;
    if (t.dataset["act"] === "pierdere") return; // la tastă, mai jos
    if (scrieRegula(t)) redeseneazaReguli();
  });

  // Totalul situației se actualizează la fiecare tastă, fără să redeseneze
  // formularul (s-ar pierde cursorul). Pierderile din regulile listei la fel.
  root.addEventListener("input", (e) => {
    const camp = e.target as HTMLInputElement;
    if (camp.dataset["act"] === "pierdere" && camp.closest("#necesar")) {
      if (scrieRegula(camp)) pastreazaCursorul(root, redeseneazaReguli);
      return;
    }
    // Schimbat ceva in inventar dupa prima apasare: confirmarea se cere din nou.
    const fi = (e.target as HTMLElement).closest<HTMLFormElement>("#form-inchidere");
    if (fi && inchidere.confirma) {
      inchidere = { ...inchidere, confirma: false };
      fi.querySelector("button[type=submit]")!.textContent = "Închide șantierul";
      fi.querySelector("button[type=submit] + .hint")?.remove();
    }
    const f = (e.target as HTMLElement).closest<HTMLFormElement>("#situatie");
    const p = plan();
    if (!f || !p || !inLucru) return;
    citesteFormular(f);
    // „Pune la poziția 5”, apoi altă cifră la 5: rândul din carnet nu se mai poate scoate din ea,
    // deci nici „Anulează” nu se mai oferă pentru el (ar aduce rândul înapoi și l-ar număra de două ori).
    const nrScris = Number(/^cant-(\d+)$/.exec(camp.name)?.[1] ?? NaN);
    const inainteDe = completari.at(-1);
    completari = completari.filter((c) => !c.dinPoze || !c.puse.some((x) => x.nr === nrScris));
    const buton = f.querySelector<HTMLElement>('[data-act="anuleaza-completarea"]');
    if (completari.at(-1) !== inainteDe) {
      if (completari.length === 0) buton?.remove();
      else if (buton) buton.outerHTML = butonAnulare(completari.at(-1));
    }
    tine();
    // Căutarea: doar pozițiile se redesenează, cursorul rămâne în casetă.
    if (camp.id === "cauta-pozitie") {
      cauta = camp.value;
      f.querySelector("#situatie-randuri")!.innerHTML = randuriFormular(p, inLucru);
      return;
    }
    if (Number.isFinite(nrScris)) reimprospateazaSub(f, p, inLucru);
    const t = totalSituatie(inMonedaPlanului(p), inLucru);
    f.querySelector("#total-situatie")!.textContent = bani(p)(t.curent.total);
    f.querySelector("#total-situatie + span")!.textContent = `cumulat ${bani(p)(t.cumulat.total)}`;
  });

  // Enter în căutare nu salvează situația.
  root.addEventListener("keydown", (e) => {
    const t = e.target as HTMLInputElement;
    // Nici în „Unde s-a executat”: acolo Enter alege o propunere din listă.
    if (e.key === "Enter" && (t.id === "cauta-pozitie" || t.name?.startsWith("loc-"))) e.preventDefault();
  });

  root.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement;
    const p = plan();
    if (f.id === "consum-mana" && p) { consumDeMana(p, f); return; }
    if (f.id === "form-inchidere" && p && !p.inchis) {
      // Inventarul de la sfarsit (Faza 7): prima apasare verifica, a doua inchide.
      const dep = citesteDepozit();
      const { stoc } = restulPeSantier(p, planuri, dep);
      const scris: typeof inchidere.scris = {};
      for (const el of f.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-cheie]")) {
        const k = el.dataset["cheie"]!;
        scris[k] = { ...scris[k], [el.name === "numarat" ? "numarat" : "unde"]: el.value };
      }
      const inventar = randuriInchidere(stoc, scris);
      const nume = (cheie: string): string => stoc.find((r) => r.cheie === cheie)?.nume ?? cheie;
      const gresit = valideazaInchidere({ santier: p.id, inventar }, dep.miscari, nume);
      if (gresit) inchidere = { scris, eroare: gresit, confirma: false, deschis: true };
      else if (!inchidere.confirma) inchidere = { scris, eroare: "", confirma: true, deschis: true };
      else {
        const refuz = inchideSantier(p.id, inventar, nume);
        inchidere = refuz ? { scris, eroare: refuz, confirma: false, deschis: true } : { scris: {}, eroare: "", confirma: false, deschis: false };
        if (!refuz) { planuri = citestePlanuri(); opt.laSchimbare(); }
      }
      deseneaza();
      return;
    }
    if (f.id !== "situatie" || !p || !inLucru) return;
    citesteFormular(f);
    const problema = valideazaSituatie(p, inLucru);
    if (problema) { eroare = problema; deseneaza(); return; }
    // Nouă: pleacă de trimis, fără consum. Aprobată: scrie consumul de material (0020).
    const nr = inLucru.nr;
    if (mod === "aproba") {
      const r = aprobaSituatiaPe(p.id, inLucru.id, inLucru.cantitati);
      if ("eroare" in r) { eroare = r.eroare; deseneaza(); return; }
      info = `Situația nr. ${nr} e aprobată: descarcă recepția.${r.consum ? ` S-a scăzut de pe șantier materialul pus (${r.consum === 1 ? "un material" : `${r.consum} materiale`}).` : ""}`;
    } else if (mod === "modifica") {
      const r = schimbaSituatia(p.id, inLucru);
      if (r) { eroare = r; deseneaza(); return; }
      info = `Situația nr. ${nr} e schimbată.`;
    } else {
      const r = salveazaSituatie(p.id, inLucru);
      if ("eroare" in r) { eroare = r.eroare; deseneaza(); return; }
      info = `Situația nr. ${nr} e salvată. Descarc-o, trimite-o clientului, apoi apasă „Am trimis-o”.`;
      uitaSituatia(p.id);
    }
    planuri = citestePlanuri();
    mod = "noua";
    inLucru = null;
    dinPoze = null;
    completari = [];
    eroare = "";
    cauta = "";
    arataTerminate = false;
    deseneaza();
    opt.laSchimbare();
  });

  /** Consumul notat de mână (S7 b), din stocul șantierului, pe mărcile de acolo. */
  function consumDeMana(p: PlanSantier, f: HTMLFormElement): void {
    const date = new FormData(f);
    const cantitate = numarScris(String(date.get("cantitate") ?? "")) ?? NaN;
    const dep = citesteDepozit();
    const m = consumPlan(p, dep).materiale.find((x) => x.cheie === date.get("cheie"));
    if (!m || !(cantitate > 0)) return;
    const nota = String(date.get("nota") ?? "").trim();
    const data = new Date().toISOString();
    const noi = dinMarci(m.articol, cantitate, dep.miscari, p.id).map((x) => ({
      id: idNou(), data, tip: "consum" as const, articol: x.articol, cantitate: x.cantitate, din: p.id, lucrareId: p.id,
      nota: nota ? `notat de mână · ${nota}` : "notat de mână",
    }));
    if (!scrieDepozit({ ...dep, miscari: [...dep.miscari, ...noi] })) mesaj = "Browserul nu permite salvarea: modificarea se pierde la reîncărcare.";
    deseneaza();
    opt.laSchimbare();
  }

  /** „Situație nouă”: doar când nu așteaptă alta aprobarea; altfel spune de ce. */
  function deschideNoua(p: PlanSantier | undefined): void {
    if (!p || inLucru) return;
    const opreste = opresteSituatiaNoua(p);
    if (opreste) { mesaj = opreste; return; }
    mod = "noua";
    inLucru = situatieNoua(p, idNou(), new Date().toISOString());
    completari = []; eroare = ""; cauta = ""; arataTerminate = false;
  }

  deseneaza();
  void modelPornit("aviz").then((da) => { if (da !== cuModel) { cuModel = da; if (fila === "materiale") deseneaza(); } });
  return {
    // Planurile din nou: șantierul poate fi redeschis între timp, de pe pagina lucrării (D23).
    arata: (f) => { planuri = citestePlanuri(); fila = f; mesaj = ""; info = ""; comanda = null; deseneaza(); },
    situatieNoua: () => {
      fila = "situatii";
      deschideNoua(plan());
      deseneaza();
      root.querySelector<HTMLInputElement>("#situatie input[name^='cant-']")?.focus();
    },
  };
}
