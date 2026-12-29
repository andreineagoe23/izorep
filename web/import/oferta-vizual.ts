import type { LinieProcesata } from "../../src/import/nucleu.js";
import type { CampuriRand } from "../../src/import/editare.js";
import type { FoaieBruta } from "../../src/import/parse-workbook.js";
import { cate, esc, suma, tabel } from "../ecrane/tip.js";
import { numeMoneda, simbolMoneda } from "../oferta.js";
import type { DocumentOferta, PozitieOferta } from "../document-oferta.js";
import { STARE } from "./text.js";
import type { FiltruStare } from "./vizual.js";

/**
 * Pasul de verificare, în două taburi (Andrei, 21 octombrie 2026):
 * „Verificare”, ce a înțeles aplicația și angajatul corectează
 * (`verificare-vizual.ts`), și „Cum iese oferta”, exact Excelul care s-ar
 * descărca în clipa aceea. Amândouă din `documentOferta`, documentul din care
 * se scrie Excelul (`web/registru-oferta.ts`), deci ce se vede e ce pleacă.
 * Foaia clientului ca în Excel a ieșit: descrierea și rândul lui stau la
 * „Verificare”.
 *
 * Pur, fără DOM, ca restul marcajului importului: testat în Node.
 */

/** Datele de pe antetul ofertei, cum le scrie omul la pasul „Oferta”; se țin în sesiune. */
export interface AntetScris {
  firma: string;
  numar: string;
  data: string;
  client: string;
  obiectiv: string;
  persoana: string;
  localitate: string;
  discount: number;
  /** Ziua în care clientul a refuzat oferta (ISO), 14 noiembrie 2026; lipsă = n-a refuzat. */
  refuzat?: string;
  /**
   * +20 % pe închiderile la foc, pe o ofertă industrială (Etapa 4, C2, 26
   * noiembrie 2026): regula din apelul din 29 septembrie, de care firma nu mai
   * știe. Bifă în cardul „Prețul”. Lipsă = da, ca ofertele de dinainte să iasă
   * la fel; o cerere nouă o pune oprită.
   */
  adaosFoc?: boolean;
  /**
   * Oferta în lei (plan v2, Faza 3, D11), ca `AntetOferta`: lipsă = euro, ca
   * cererile de dinainte. Cursul și ziua lui se țin cu cererea, ca la
   * redeschidere oferta să iasă la același curs, nu la cel de azi.
   */
  moneda?: "EUR" | "RON";
  curs?: number;
  dataCurs?: string;
}

/* ------------------------------------------------- antetul din fișier */

export interface AntetDocument {
  titlu: string | null;
  /** Randurile fara eticheta: numarul ofertei, persoana de contact. */
  linii: string[];
  /** Perechile eticheta–valoare: „Beneficiar : …", „Nume proiect | …". */
  date: [string, string][];
}

const ETICHETA_VALOARE = /^([^:]{2,40}?)\s*:\s*(.+)$/;

/** Majoritar majuscule: asa se scrie titlul unei oferte („OFERTA LUCRARI…"). */
function eTitlu(s: string): boolean {
  const litere = s.replace(/[^A-Za-zĂÂÎȘȚŞŢăâîșțşţ]/g, "");
  if (litere.length < 6) return false;
  return litere.replace(/[^A-ZĂÂÎȘȚŞŢ]/g, "").length / litere.length >= 0.7;
}

/**
 * Randurile de deasupra tabelului, asezate ca antet de document.
 *
 * Randate ca atare ieseau sase randuri lipite una sub alta, cu titlul, numarul
 * si beneficiarul la aceeasi greutate. Aici se despart: cea mai lunga linie
 * scrisa cu majuscule e titlul; un rand cu doua celule, sau cu „eticheta :
 * valoare" intr-una, e o pereche; restul sunt linii de detaliu.
 */
export function antetDocument(randuri: string[][]): AntetDocument {
  const simple: string[] = [];
  const date: [string, string][] = [];
  for (const celule of randuri) {
    const c = celule.map((x) => x.trim()).filter((x) => x !== "");
    if (c.length === 0) continue;
    if (c.length === 2) { date.push([c[0]!.replace(/\s*:\s*$/, ""), c[1]!]); continue; }
    const kv = c.length === 1 ? ETICHETA_VALOARE.exec(c[0]!) : null;
    if (kv) { date.push([kv[1]!.trim(), kv[2]!.trim()]); continue; }
    simple.push(c.join(" · "));
  }
  let iTitlu = -1;
  simple.forEach((s, i) => {
    if (eTitlu(s) && (iTitlu < 0 || s.length > simple[iTitlu]!.length)) iTitlu = i;
  });
  return {
    titlu: iTitlu >= 0 ? simple[iTitlu]! : null,
    linii: simple.filter((_, i) => i !== iTitlu),
    date,
  };
}


const ETICHETE: [keyof Pick<AntetScris, "client" | "obiectiv" | "persoana">, RegExp][] = [
  ["client", /^(beneficiar|client|investitor|antreprenor|owner|customer)\b/i],
  ["obiectiv", /^(obiectiv|proiect|nume proiect|lucrare|santier|șantier|project|object)\b/i],
  ["persoana", /^(in atentia|în atenția|attn|contact|persoana de contact)\b/i],
];

/**
 * Beneficiarul, obiectivul și persoana, citite din rândurile de deasupra
 * tabelului („Beneficiar : Construct Nord SRL”). Până pe 14 octombrie 2026
 * pasul „Oferta” propunea ca beneficiar numele fișierului („Cerere Chitila”),
 * deși pasul de verificare arăta beneficiarul scris în fișier.
 */
export function antetDinFisier(foi: readonly FoaieBruta[]): Partial<Pick<AntetScris, "client" | "obiectiv" | "persoana">> {
  const out: Partial<Pick<AntetScris, "client" | "obiectiv" | "persoana">> = {};
  for (const f of foi) {
    const inceput = f.antet ? f.antet.rand : 0;
    if (inceput <= 1) continue;
    const a = antetDocument(f.randuri.filter((r) => r.rand < inceput)
      .map((r) => r.celule.map((c) => (c.v === null || c.v === undefined ? "" : String(c.v)))));
    for (const [k, v] of a.date) {
      const camp = ETICHETE.find(([, re]) => re.test(k.trim()))?.[0];
      if (camp && !out[camp] && v.trim()) out[camp] = v.trim();
    }
    // „In atentia d-nei Alina Maties” (118), fără „:”: persoana e restul rândului,
    // cu tot cu formulă, ca oferta să scrie „d-nei” unde clientul a scris „d-nei”.
    for (const r of f.randuri) {
      if (r.rand >= inceput || out.persoana) continue;
      const m = r.celule.map((c) => (c.v === null || c.v === undefined ? "" : String(c.v))).join(" ").trim()
        .match(/^(?:in atentia|în atenția)\s*:?\s+(.+)$/i);
      if (m) out.persoana = m[1]!.replace(/\s+/g, " ").trim();
    }
  }
  return out;
}

/* ------------------------------------------------------------ bara */

/**
 * Filtrele de stare și „Ce vezi”, ca file (14 noiembrie 2026): erau perechi
 * de butoane și pastile, deși fac ce fac filele din restul aplicației. Punctul
 * colorat al stării rămâne pe filă.
 */
function fileStare(numere: Record<FiltruStare, number>, activ: FiltruStare): string {
  const f = (x: FiltruStare, e: string): string =>
    `<button type="button" class="fila" data-filtru="${x}"${x === "toate" ? "" : ` data-stare="${x}"`}${
      x === activ ? ' aria-current="page"' : ""}>${e} <b>${numere[x]}</b></button>`;
  return f("toate", "Toate") + f("gata", STARE.gata) + f("de_validat", STARE.de_validat) + f("netarifate", STARE.netarifate);
}

/** Ce filtru se deschide: unde e ceva de văzut, întâi ce cere ochi. */
export function filtruImplicit(numere: Record<FiltruStare, number>): FiltruStare {
  return numere.de_validat > 0 ? "de_validat" : numere.netarifate > 0 ? "netarifate" : "toate";
}

/**
 * O propoziție deasupra tabelului, din aceleași cifre ca filele. Pozițiile
 * fără preț se spun mereu, nu se ascund în „cer să te uiți”. Drumul mai
 * departe („Mergi la ofertă”) e al rândului „Urmează” de pe pagina lucrării.
 */
export function rezumatVerificare(numere: Record<FiltruStare, number>, afara = 0): string {
  const total = numere.toate;
  // Rândurile cu cantitate rămase afară se spun și ele (Etapa 7): altfel „Toate au preț” ascundea că
  // un rând al clientului n-a intrat deloc în ofertă.
  const af = afara > 0 ? ` ${afara === 1 ? "Un rând cu cantitate a rămas afară" : `${cate(afara, "rânduri")} cu cantitate au rămas afară`}: vezi „Lăsate afară”.` : "";
  if (total === 0) return af ? `<div class="imp-rezumat"><p>${af.trim()}</p></div>` : "";
  const de = numere.de_validat;
  const fara = numere.netarifate;
  if (de + fara === 0) {
    return `<div class="imp-rezumat"><p>${total === 1 ? "Poziția are preț." : `Toate cele ${total} au preț.`}${af}</p></div>`;
  }
  const parti = [
    `${numere.gata} din ${cate(total, total === 1 ? "poziție" : "poziții")} ${numere.gata === 1 ? "are" : "au"} preț sigur.`,
    de > 0 ? `${de} ${de === 1 ? "cere" : "cer"} să te uiți.` : "",
    fara > 0 ? `${fara} ${fara === 1 ? "n-are" : "n-au"} preț.` : "",
    af.trim(),
  ].filter(Boolean);
  return `<div class="imp-rezumat"><p>${parti.join(" ")}</p></div>`;
}

/**
 * Bara de deasupra pozițiilor: propoziția, apoi filtrele, cu eticheta lor. Pe
 * pagina lucrării (14 noiembrie 2026) „Cum iese oferta” e pe fila Ofertă, unde
 * e întrebarea ei, deci aici nu mai e „Ce vezi”. „Mergi la ofertă” e doar în
 * rândul „Urmează” (Faza 3): al doilea, lângă propoziție, făcea același lucru.
 */
export function baraVerificare(
  numere: Record<FiltruStare, number>, filtru: FiltruStare,
  /** Fila „Lăsate afară · N” (Faza 6): câte și dacă e deschisă. */
  afara?: { n: number; activ: boolean },
  /** Șantierul e pornit sau lucrarea închisă: propoziția nu mai cere să te uiți. */
  santier?: "pornit" | "inchis" | null,
): string {
  const file = afara?.activ ? fileStare(numere, filtru).replace(/ aria-current="page"/g, "") : fileStare(numere, filtru);
  const fila = afara ? `<button type="button" class="fila" data-filtru="afara"${afara.activ ? ' aria-current="page"' : ""}>Lăsate afară <b>${afara.n}</b></button>` : "";
  return `<section class="imp-card imp-bara-foi imp-bara-singura">
    ${santier ? `<div class="imp-rezumat"><p>${santier === "inchis" ? "Lucrarea e închisă." : "Șantierul e pornit."
      } Cererea rămâne aici, așa cum a plecat oferta.</p></div>` : rezumatVerificare(numere, afara?.n ?? 0)}
    <div class="imp-bara-stanga"><p class="imp-eticheta-control" id="eticheta-filtre">Arată pozițiile</p>
      <nav class="file" aria-labelledby="eticheta-filtre">${file}${fila}</nav></div>
  </section>`;
}

/* ------------------------------------------------------- documentul */

export interface OptiuniDocument {
  /** Liniile importului, pe index: starea, ce am înțeles, acțiunile. */
  linii: ReadonlyMap<number, LinieProcesata>;
  /** Pozițiile care trec de filtre; `null` = toate. */
  vizibile: ReadonlySet<number> | null;
  editIdx: number | null;
  propunere: (l: LinieProcesata) => number | null;
  /** Celulele rândului din fișier, pentru editorul deschis. */
  campuri?: CampuriRand;
  /** Fișierul are mai multe foi: rândul spune și foaia. */
  cuFoaie: boolean;
  /** Celula cu descrierea poziției în fișierul clientului, ca s-o scrie omul (vezi `scrieDescrierea`). */
  descriere?: (l: LinieProcesata) => { cel: number; text: string } | undefined;
  /** Celula cu UM-ul rândului în fișierul clientului: lipsă = UM-ul nu se poate schimba de aici. */
  um?: (l: LinieProcesata) => { cel: number; v: string } | undefined;
  /**
   * Ce a schimbat omul pe poziție (denumirea, cantitatea, prețul unitar),
   * fiecare cu ce era înainte, în cuvinte: caseta e galbenă și o spune.
   */
  schimbari?: (p: PozitieOferta) => SchimbariPozitie;
  /** Șantierul e pornit: toate rândurile ca text, fără „Schimb” și „E bine” (se deschid la clic). */
  doarText?: boolean;
  /** Rândurile „Gata” deschise de om cu casetele (`cuCasete` în `verificare-vizual.ts`). */
  deschise?: ReadonlySet<number>;
}

/** Câmpurile scrise de om pe o poziție; valoarea e ce era înainte. */
export interface SchimbariPozitie {
  den?: string;
  cant?: string;
  pret?: string;
}

const numar = (n: number): string => n.toLocaleString("ro-RO", { maximumFractionDigits: 3 });

/** Coloanele, după document: codul doar cu coduri, golul doar la foc. Aceleași ca în Excel, fără diacritice. */
function capete(d: DocumentOferta): [string, string][] {
  return [
    ["Nr.", "nr"],
    ...(d.coloanaCod ? [["Cod", "cod"] as [string, string]] : []),
    ["Denumire", "den"],
    ["UM", "um"],
    ["Cantitate", "n"],
    ...(d.coloaneGol ? [["Dimensiune gol", "gol"], ["Suprafata (mp)", "n"]] as [string, string][] : []),
    [`Pret unitar ${numeMoneda(d.antet)}`, "n"],
    [`Pret total ${numeMoneda(d.antet)}`, "n"],
  ];
}

/**
 * Tabul „Cum iese oferta”: Excelul care s-ar descărca acum, doar citire, cu
 * aceleași rânduri ca foaia „Ofertă” din `registru-oferta.ts`: titlul,
 * numărul, „In atentia”, beneficiarul, obiectivul, pozițiile gata pe capitole
 * cu subtotal, specificația noastră cu roșu în denumire, totalurile, nota,
 * elementele speciale și semnătura. Fără logo: îl pune doar Excelul.
 */
export function exportPeEcran(d: DocumentOferta): string {
  const a = d.antet;
  const col = capete(d);
  // În moneda ofertei (plan v2, Faza 3): pe o ofertă în lei, documentul e tot în lei.
  const sumaM = (n: number): string => suma(n, simbolMoneda(d.antet));
  const m = numeMoneda(d.antet);
  const n = col.length;
  const cuNumar = d.capitole.filter((c) => c.pozitii.some((p) => p.nr !== null));
  const corp = cuNumar.map((cap) => {
    const randuri = cap.pozitii.filter((p) => p.nr !== null).map((p) => `<tr>
      <td data-eticheta="Nr.">${p.nr}</td>${d.coloanaCod ? `<td class="ex-cod" data-eticheta="Cod">${esc(p.cod ?? "")}</td>` : ""}
      <td>${esc(p.textOferta)}${p.specificatie ? ` <span class="ex-rosu">${esc(p.specificatie)}</span>` : ""}</td>
      <td data-eticheta="UM">${esc(p.um)}</td><td class="n" data-eticheta="Cantitate">${numar(p.cantitate)}</td>
      ${d.coloaneGol ? `<td data-eticheta="Dimensiune gol">${p.gol ? esc(p.gol.dimensiune) : ""}</td>`
        + `<td class="n" data-eticheta="Suprafata (mp)">${p.gol ? numar(p.gol.suprafata) : ""}</td>` : ""}
      <td class="n" data-eticheta="Pret unitar ${m}">${sumaM(p.pretUnitar!)}</td><td class="n" data-eticheta="Pret total ${m}">${sumaM(p.valoare!)}</td></tr>`).join("");
    const titlu = cap.titlu ? `<tr class="ex-capitol"><th colspan="${n}" scope="colgroup">${esc(cap.titlu)}</th></tr>` : "";
    const subtotal = cap.titlu && cuNumar.length > 1
      ? `<tr class="ex-total"><td colspan="${n - 1}">Total ${esc(cap.titlu)}</td><td class="n">${sumaM(cap.subtotal)}</td></tr>` : "";
    return `<tbody>${titlu}${randuri}${subtotal}</tbody>`;
  }).join("");
  const total = (eticheta: string, valoare: number): string =>
    `<div class="ex-suma"><span>${eticheta}</span><strong>${sumaM(valoare)}</strong></div>`;
  const afara = d.numarate.de_validat + d.numarate.netarifate;
  const camp = (v: string): string => (v.trim() ? esc(v) : `<span class="of-gol">de completat</span>`);
  return `<section class="imp-card ex" aria-label="Cum iese oferta">
    ${afara > 0 ? `<p class="of-afara">Nu intră încă: ${d.numarate.de_validat} de verificat și ${d.numarate.netarifate} fără preț. Le rezolvi la „Verificare”.</p>` : ""}
    <header class="ex-antet">
      <h2>OFERTA LUCRARI IZOLATII TERMICE</h2>
      <p>${a.numar.trim() ? `Nr. ${esc(a.serie)}${esc(a.numar)} / ${esc(a.data)}` : `Nr. <span class="of-gol">de completat</span> / ${esc(a.data)}`}</p>
      <dl>
        <div><dt>In atentia</dt><dd>${camp(a.persoana)}</dd></div>
        <div><dt>Beneficiar</dt><dd>${camp(a.client)}</dd></div>
        <div><dt>Obiectiv</dt><dd>${camp(a.obiectiv)}</dd></div>
      </dl>
      ${[a.numar, a.persoana, a.client, a.obiectiv].every((v) => v.trim()) ? ""
        : `<button type="button" class="secundar" data-pas="3">Completează datele ofertei</button>`}
    </header>
    ${corp ? `<div class="tabelwrap ex-tabelwrap" tabindex="0"><table class="ex-tabel">
      <thead><tr>${col.map(([t, c]) => `<th scope="col" class="ex-col-${c}${c === "n" ? " n" : ""}">${t}</th>`).join("")}</tr></thead>
      ${corp}
    </table></div>` : `<p class="imp-gol">Nicio poziție gata încă.</p>`}
    <div class="ex-sume">
      ${d.adaosFoc > 0 ? total("ADAOS INCHIDERI GOLURI LA FOC, OFERTA INDUSTRIALA 20 %", d.adaosFoc) : ""}
      ${total("TOTAL LUCRARI IZOLATII TERMICE (fara TVA)", d.total)}
      ${d.discount > 0 ? total(`DISCOUNT ${String(d.antet.discountProcent ?? 0).replace(".", ",")} %`, d.discount)
        + total("TOTAL GENERAL (FARA TVA)", d.totalGeneral) : ""}
    </div>
    <div class="ex-nota"><p><strong>Nota :</strong></p>${d.note.map((x) => (/^Nota \d+ :$/.test(x) ? `<p><strong>${esc(x)}</strong></p>` : `<p>${esc(x)}</p>`)).join("")}</div>
    ${d.speciale.map((t) => `<div class="of-speciale"><p>${esc(t.titlu)}</p>${
      tabel(t.capete, t.randuri.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`))}</div>`).join("")}
    <footer class="ex-semnatura"><p>${esc(a.localitate)},<br>${esc(a.data)}</p><p>${esc(a.firma)}</p></footer>
  </section>`;
}
