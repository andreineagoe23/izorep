/**
 * Marcajul Fazei 7 pe ecranul Lucrări: materialul șantierului (S9), inventarul
 * de la închidere și cifrele șantierului închis. Funcții pure, ca
 * `web/santier-vizual.ts`: fără DOM, testate în Node, orice text din date trece
 * prin `esc()`. Logica e în `src/lucrari/inchidere.ts`.
 */
import { esc, eur, stare, tabel } from "./ecrane/tip.js";
import { cantitate, cifra, felMaterial, numeArticol, propozitieMateriale, stareMaterial } from "./stoc-vizual.js";
import {
  PIERDERI, stocSantier, type CifreInchidere, type Destinatie, type MaterialSantier, type Pierdere, type RandMaterial,
  type RestNumarat,
} from "../src/lucrari/inchidere.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import { articolDin, esteAnulata, type Articol, type Miscare } from "../src/stoc/registru.js";
import { stareComanda, type Comanda, type DeComandatSantier } from "../src/stoc/comenzi.js";
import { cheieBaza } from "../src/stoc/registru.js";
import { PRAG_PIERDERE, type ConsumMaterial, type ConsumSantier } from "../src/stoc/consum.js";
import type { MaterialNecesar } from "../src/stoc/necesar.js";
import { formularConsumMana, randPierdere } from "./consum-vizual.js";
import { ATELIER, CENTRAL, inAtelier } from "../src/stoc/locuri.js";
import { numarInCelula, numarScris } from "./celula.js";

const zi = (iso: string): string => new Date(iso).toLocaleDateString("ro-RO");
const cant = (n: number, a: Articol): string => (n === 0 ? "—" : cantitate(n, a.um));

/** „12.345,67 € — 41,2 % din 29.950,00 € în ofertă”, pe trei rânduri, ca suma situației. */
function suma(eticheta: string, c: { cost: number; inOferta: number; procent: number | null; faraPret: number }): string {
  const fata = c.procent === null ? "fără valoare în ofertă pentru materialele lui"
    : `${cifra(c.procent)} % din ${eur(c.inOferta)} în ofertă`;
  const fara = c.faraPret > 0
    ? ` · ${c.faraPret === 1 ? "un material n-are preț și nu intră" : `${c.faraPret} materiale n-au preț și nu intră`} în cost` : "";
  return `<p class="imp-oferta-suma"><span>${esc(eticheta)}</span><strong>${eur(c.cost)}</strong><span>${fata}${fara}</span></p>`;
}

/** Un rând de pe fila Materiale a lucrării. */
export interface RandLucrare {
  articol: Articol;
  /** Materialul de pe listă; lipsește la ce a venit pe șantier fără să fie pe listă. */
  material?: MaterialNecesar;
  /** Trebuie, adus, comandat, rămas de comandat (ca în Materiale › De cumpărat). */
  d?: DeComandatSantier;
  /** Ce nu se vede din coloane: cât s-a pus, cât a rămas, pierderea (text, neescapat). */
  intamplat: string[];
  /** Cât a venit pe șantier, pentru „Adus” la materialul care nu e pe listă. */
  venit?: number;
  /** Pus mai mult decât a venit: lipsește o recepție sau o mutare. */
  cuMinus?: boolean;
  /** Pierderea trece de prag. */
  pestePrag: boolean;
  /** Pe șantier peste ce mai trebuie (N15): se poate muta în depozit. */
  inPlus?: number;
}

export interface MaterialeLucrare {
  /** Lista șantierului (necesarul), în ordinea ei. */
  materiale: readonly MaterialNecesar[];
  /** `ramasPeNecesar` pe lista de mai sus. */
  ramas: readonly DeComandatSantier[];
  santier: MaterialSantier;
  consum?: ConsumSantier | undefined;
}

const PRAG_PROCENT = PRAG_PIERDERE * 100;

/**
 * Ce s-a întâmplat cu un material pe șantier; gol când nimic (atunci nici nu se scrie). Din 29 decembrie 2026
 * doar ce nu scrie deja pe rând: comandat, venit, ce mai trebuie și ce e în plus sunt în coloane și pe buton.
 */
function intamplat(r: RandMaterial | undefined, c: ConsumMaterial | undefined): { parti: string[]; pestePrag: boolean } {
  const parti: string[] = [];
  if (r) {
    const um = r.articol.um;
    // Nimic venit: „Adus —” și „Lipsește intrarea” spun deja că lipsește tot.
    if (r.ramas < 0 && (r.venit > 0 || -r.ramas !== r.pus)) {
      parti.push(`pus ${cantitate(r.pus, um)}, fără intrare pentru ${cantitate(-r.ramas, um)}`);
    } else if (r.pus) parti.push(`pus ${cantitate(r.pus, um)}`);
    if (r.ramas > 0 && r.ramas !== r.venit) parti.push(`pe șantier ${cantitate(r.ramas, um)}`);
  }
  let pestePrag = false;
  if (c && c.pierdereProcent !== null && Math.abs(c.pierdere) >= 0.005) {
    const semn = c.pierdere > 0 ? "+" : "−";
    parti.push(`pierdere ${semn}${cantitate(Math.abs(c.pierdere), c.um)} (${cifra(c.pierdereProcent)} %)`);
    pestePrag = c.pierdereProcent > PRAG_PROCENT;
  }
  return { parti, pestePrag };
}

/**
 * Rândurile filei Materiale a lucrării (15 noiembrie 2026, planul UX, Faza 4):
 * ce trebuie să vadă omul (`vazute`) și ce are tot (`strinse`), care stă într-un
 * singur rând până îl desface. Materialul venit fără să fie pe listă e la
 * coada celor văzute. Pur: îl folosește cardul și îl țin testele.
 */
export function randuriLucrare(x: MaterialeLucrare): { vazute: RandLucrare[]; strinse: RandLucrare[] } {
  const pe = new Map(x.ramas.map((d) => [d.material, d]));
  const peCheie = new Map(x.santier.randuri.map((r) => [cheieBaza(r.articol), r]));
  const consum = new Map((x.consum?.materiale ?? []).map((c) => [c.cheie, c]));
  const folosite = new Set<string>();
  const vazute: RandLucrare[] = [];
  const strinse: RandLucrare[] = [];
  for (const m of x.materiale) {
    const d = pe.get(m);
    const articol = d?.articol ?? articolDin(m);
    const cheie = cheieBaza(articol);
    // Același material de două ori pe listă: ce s-a întâmplat se spune o singură dată.
    const prima = !folosite.has(cheie);
    folosite.add(cheie);
    const i = prima ? intamplat(peCheie.get(cheie), consum.get(cheie)) : { parti: [], pestePrag: false };
    const plus = prima ? peCheie.get(cheie)?.inPlus ?? 0 : 0;
    const rand: RandLucrare = { articol, material: m, ...(d ? { d } : {}), intamplat: i.parti, pestePrag: i.pestePrag, ...(plus ? { inPlus: plus } : {}),
      ...(prima && (peCheie.get(cheie)?.ramas ?? 0) < 0 ? { cuMinus: true } : {}) };
    // Cu minus pe șantier (C-30) rândul nu se strânge: e motivul pentru care nu se poate închide.
    (felMaterial(m, d) === "gata" && !i.pestePrag && !plus && !rand.cuMinus ? strinse : vazute).push(rand);
  }
  for (const r of x.santier.randuri) {
    const cheie = cheieBaza(r.articol);
    if (folosite.has(cheie)) continue;
    folosite.add(cheie);
    const i = intamplat(r, consum.get(cheie));
    vazute.push({ articol: r.articol, intamplat: i.parti, pestePrag: i.pestePrag, venit: r.venit,
      ...(r.inPlus ? { inPlus: r.inPlus } : {}), ...(r.ramas < 0 ? { cuMinus: true } : {}) });
  }
  // Un singur rând strâns n-ar economisi nimic: se arată.
  return strinse.length < 2 ? { vazute: [...vazute, ...strinse], strinse: [] } : { vazute, strinse };
}

const LIPSESTE_INTRAREA = "Lipsește intrarea";

function randLucrare(r: RandLucrare): string {
  const um = r.articol.um;
  const trebuie = r.d ? r.d.necesar : r.material ? (um === "ml" ? r.material.ml : r.material.m2) : 0;
  const adus = r.d ? r.d.adus : r.venit ?? 0;
  const stareRand = `${r.material ? stareMaterial(r.material, r.d) : r.cuMinus ? "" : stare("Nu e pe listă", "neutru")}${
    r.cuMinus ? ` ${stare(LIPSESTE_INTRAREA, "atentie")}` : ""}`.trim();
  return `<tr>
    <td>${esc(numeArticol(r.articol))}${r.material?.manual ? `<br><span class="hint">adăugat de mână: ${esc(r.material.manual)}</span>` : ""}${
      r.intamplat.length ? `<br><span class="hint">${esc(r.intamplat.join(" · "))}</span>` : ""}${
      r.pestePrag ? ` ${stare(`pierdere peste ${PRAG_PROCENT} %`, "atentie")}` : ""}</td>
    <td class="n">${trebuie > 0 ? cantitate(trebuie, um) : "—"}</td>
    <td class="n">${adus > 0 ? cantitate(adus, um) : "—"}</td>
    <td><div class="stare-buton"><span>${stareRand}</span>${r.inPlus ? `<button type="button" class="secundar" data-act="muta-in-plus" data-cheie="${esc(cheieBaza(r.articol))}"
      data-cant="${r.inPlus}">Mută ${cantitate(r.inPlus, um)} în depozit</button>` : ""}</div></td>
  </tr>`;
}

/**
 * Fila Materiale a lucrării: același tabel ca Materiale › De cumpărat
 * (Material · Trebuie · Adus pe șantier · Stare), cu „Comandă ce lipsește”.
 * Ce are tot stă într-un rând („Încă 6 materiale, toate pe șantier”), care se
 * desface (`desfacut`). Pus, rămas și pierderea se scriu sub numele
 * materialului, doar unde s-a întâmplat ceva: până pe 15 noiembrie 2026
 * erau opt coloane, pe TRANSAVIA cele mai multe pline de „—”. Jos, costul
 * față de ofertă, pierderea pe tot șantierul și consumul de mână.
 *
 * `comanda`: butonul „Comandă ce lipsește” (albastru doar când e pasul
 * lucrării; altfel alb), sau nimic când nu lipsește nimic.
 */
export function cardMaterial(x: MaterialeLucrare, opt: { comanda?: "primar" | "secundar"; desfacut?: boolean } = {}): string {
  const m = x.santier;
  if (m.randuri.length === 0 && x.materiale.length === 0) {
    return `<section class="imp-card"><h2>Materialul șantierului</h2>
      <p class="hint" style="margin:0">Șantierul nu are încă listă de materiale și nici material adus.</p></section>`;
  }
  const { vazute, strinse } = randuriLucrare(x);
  const desfacut = opt.desfacut || strinse.length === 0;
  const randuri = [...vazute, ...(desfacut ? strinse : [])].map(randLucrare);
  if (strinse.length > 0) {
    randuri.push(`<tr><td colspan="4"><button type="button" class="secundar" data-act="arata-gata" aria-expanded="${desfacut}">${
      desfacut ? "Strânge materialele care au tot"
        : vazute.length === 0 ? `Toate cele ${cifra(strinse.length)} materiale sunt pe șantier`
          : `Încă ${cifra(strinse.length)} materiale, toate pe șantier`}</button></td></tr>`);
  }
  const c = x.consum;
  // Nimic venit încă (șantier nou): „0,00 €, 0 %” nu spunea nimic (15 noiembrie 2026).
  const nimicVenit = m.cost.cost === 0 && m.cost.faraPret === 0;
  return `<section class="imp-card mat-necesar">
    <div class="mat-antet">
      <div><h2>Materialul șantierului</h2>${x.materiale.length ? `<p>${propozitieMateriale(x.materiale, x.ramas)}</p>` : ""}</div>
      ${opt.comanda ? `<div class="mat-actiuni"><button type="button" class="${opt.comanda}" data-act="comanda-lipsa">Comandă ce lipsește</button></div>` : ""}
    </div>
    ${tabel(["Material", "Trebuie", "Adus pe șantier", "Stare"], randuri, ["", "n", "n", ""])}
    ${m.randuri.some((r) => r.ramas < 0) ? `<p class="hint">„${LIPSESTE_INTRAREA}”: s-a pus pe șantier mai mult decât a venit. Trece
      factura, avizul sau mutarea care lipsește.</p>` : ""}
    ${m.randuri.some((r) => r.inPlus > 0) ? `<p class="hint">Ce e peste cât mai trebuie se poate muta acum în depozit; altfel rămâne pe
      șantier până la închidere.</p>` : ""}
    ${nimicVenit ? `<p class="hint">Costul materialului se vede aici după ce vine primul material pe șantier.</p>` : `${suma("Costul materialului, până acum", m.cost)}
    <p class="hint">Tot materialul rămas pe șantier, la prețul cu care a venit. Suma din ofertă are și manopera.</p>`}
    ${c ? randPierdere(c) : ""}
    ${c ? formularConsumMana(c) : ""}
  </section>`;
}

/* ---------------------------------------------------- inventarul de închidere */

export interface RestPeSantier {
  cheie: string;
  articol: Articol;
  /** Numele materialului, pentru om (`numeArticol`). */
  nume: string;
  /** Cât arată registrul. */
  scriptic: number;
  /** Furnizorii care l-au adus pe șantier: spre ei se poate întoarce. */
  furnizori: string[];
}

/** Locul implicit pentru rest: înapoi în central (S8: „se întoarce în depozit”). */
const IMPLICIT = `depozit:${CENTRAL}`;

/**
 * Ce e de numărat pe șantier, unde poate pleca și ce trebuie știut înainte:
 * tabla pusă deoparte în atelier pentru el, comenzile care n-au venit toate.
 */
export function restulPeSantier(
  p: PlanSantier, planuri: readonly PlanSantier[], d: { miscari: readonly Miscare[]; comenzi?: readonly Comanda[] },
): Pick<FormularInchidere, "stoc" | "locuri" | "atentie"> {
  const stoc = stocSantier(d.miscari, p.id).map((s): RestPeSantier => ({
    cheie: s.articol.cheie, articol: s.articol, nume: numeArticol(s.articol), scriptic: s.cantitate,
    furnizori: [...new Set(d.miscari.filter((m) => m.tip === "intrare" && m.spre === p.id && m.furnizor
      && m.articol.cheie === s.articol.cheie && !m.anuleaza && !esteAnulata(m, d.miscari)).map((m) => m.furnizor!))],
  }));
  const locuri = [
    { id: CENTRAL, nume: "Depozitul central" },
    { id: ATELIER, nume: "Atelier București" },
    ...planuri.filter((x) => x.id !== p.id && !x.inchis).map((x) => ({ id: x.id, nume: `Șantier ${x.denumire}` })),
  ];
  const atentie: string[] = [];
  const deoparte = inAtelier(d.miscari).filter((x) => x.pentru === p.id);
  if (deoparte.length) {
    atentie.push(`În atelier e pus deoparte pentru șantier: ${deoparte.map((x) => `${numeArticol(x.articol)}, ${cantitate(x.cantitate, x.articol.um)}`).join("; ")}. `
      + "După închidere nu mai poate pleca pe șantier: trimite-l acum, sau lasă-l în atelier pentru altă lucrare.");
  }
  for (const c of d.comenzi ?? []) {
    if (c.anulata || !c.trimisa || (c.spre !== p.id && c.santier !== p.id)) continue;
    const st = stareComanda(c, d.miscari);
    if (st === "trimisa" || st === "partial") {
      atentie.push(`Comanda la ${c.furnizor} din ${zi(c.trimisa)} n-a venit toată. Anuleaz-o în Comenzi, sau la recepție alege alt loc decât șantierul.`);
    }
  }
  // Pus mai mult decât a venit pe șantier: la închidere diferența intră la
  // inventar, dar fără preț, iar costul ieșea „0,00 €, 0 %” fără nicio
  // explicație (16 octombrie 2026).
  const cuMinus = stoc.filter((r) => r.scriptic < 0);
  if (cuMinus.length) {
    atentie.push(`${cuMinus.length === 1 ? "Un material e" : `${cuMinus.length} materiale sunt`} în registru cu minus: `
      + "s-a pus pe șantier mai mult decât a venit. "
      + "Trece întâi facturile sau mutările lipsă; altfel materialul acela nu intră în cost.");
  }
  return { stoc, locuri, atentie };
}

const numar = (v: string | undefined): number => (numarScris(String(v ?? "").trim()) ?? NaN);

/**
 * Ce scrie în caseta „Numărat” până o schimbă omul. Cu virgulă: `String(1.875)` dădea „1.875”, iar `numarScris` îl
 * citește o mie opt sute șaptezeci și cinci (29 decembrie 2026).
 */
const numaratImplicit = (r: RestPeSantier): string => numarInCelula(Math.max(0, r.scriptic));

/** Ce a scris omul în formular → inventarul de închidere (o destinație pe material). */
export function randuriInchidere(stoc: readonly RestPeSantier[], scris: FormularInchidere["scris"]): RestNumarat[] {
  return stoc.map((r) => {
    const s = scris[r.cheie] ?? {};
    // Caseta neatinsă înseamnă exact cât arată registrul, nu numărul rotunjit din ea.
    const neatins = s.numarat === undefined || s.numarat.trim() === "" || s.numarat.trim() === numaratImplicit(r);
    const numarat = neatins ? Math.max(0, r.scriptic) : numar(s.numarat);
    const unde = destinatieDin(s.unde ?? IMPLICIT);
    return {
      cheie: r.cheie, scriptic: r.scriptic, numarat,
      destinatii: numarat > 0 && unde ? [{ unde, cantitate: numarat }] : [],
    };
  });
}

export interface FormularInchidere {
  stoc: RestPeSantier[];
  /** Unde poate pleca materialul: centralul, atelierul, celelalte șantiere deschise. */
  locuri: { id: string; nume: string }[];
  /** Ce a scris omul până acum, pe cheie (după o eroare, ca să nu se piardă). */
  scris: Record<string, { numarat?: string; unde?: string }>;
  eroare: string;
  /** Prima apăsare a cerut confirmarea. */
  confirma: boolean;
  deschis: boolean;
  /** Ce nu oprește închiderea, dar trebuie știut (tabla pusă deoparte în atelier, comenzi pe drum). */
  atentie: string[];
}

const NUME_PIERDERE: Record<Pierdere, string> = { pierdut: "Pierdut", furat: "Nejustificat", reciclat: "Reciclat (deșeu)" };

/** Valoarea din select ↔ destinația: `depozit:<id>`, `furnizor:<nume>`, `pierdut` … */
export const valoareDestinatie = (d: Destinatie): string =>
  d.fel === "depozit" ? `depozit:${d.depozit}` : d.fel === "furnizor" ? `furnizor:${d.furnizor}` : d.fel;

export function destinatieDin(v: string): Destinatie | null {
  if (v.startsWith("depozit:") && v.length > 8) return { fel: "depozit", depozit: v.slice(8) };
  if (v.startsWith("furnizor:") && v.length > 9) return { fel: "furnizor", furnizor: v.slice(9) };
  return (PIERDERI as readonly string[]).includes(v) ? { fel: v as Pierdere } : null;
}

/** Inventarul de la sfârșit (S45) și unde pleacă fiecare rest (S4, S8, S43). */
export function formularInchidere(f: FormularInchidere): string {
  const optiuni = (r: RestPeSantier, ales: string): string => {
    const o = (v: string, t: string): string => `<option value="${esc(v)}"${v === ales ? " selected" : ""}>${esc(t)}</option>`;
    return [
      `<optgroup label="Înapoi sau mutat">${f.locuri.map((l) => o(`depozit:${l.id}`, l.nume)).join("")}</optgroup>`,
      r.furnizori.length ? `<optgroup label="Retur">${r.furnizori.map((x) => o(`furnizor:${x}`, `Înapoi la ${x}`)).join("")}</optgroup>` : "",
      `<optgroup label="Nu mai e">${PIERDERI.map((p) => o(p, NUME_PIERDERE[p])).join("")}</optgroup>`,
    ].join("");
  };
  const randuri = f.stoc.map((r) => {
    const s = f.scris[r.cheie] ?? {};
    const numarat = s.numarat ?? numaratImplicit(r);
    return `<tr>
      <td>${esc(numeArticol(r.articol))}</td>
      <td class="n">${cantitate(r.scriptic, r.articol.um)}</td>
      <td class="n"><input name="numarat" data-cheie="${esc(r.cheie)}" type="text" inputmode="decimal" min="0" step="any"
        value="${esc(numarat)}" aria-label="Numărat, ${esc(numeArticol(r.articol))}" style="width:100%;max-width:9rem" /></td>
      <td><select name="unde" data-cheie="${esc(r.cheie)}" style="width:100%;min-width:0" aria-label="Unde pleacă, ${esc(numeArticol(r.articol))}">${
        optiuni(r, s.unde ?? IMPLICIT)}</select></td>
    </tr>`;
  });
  return `<section class="imp-card" id="inchidere">
    <h2>Închide șantierul</h2>
    <form id="form-inchidere">
      <p class="hint">Scrie cât s-a numărat pe șantier la sfârșit și unde pleacă fiecare material. Diferența față de registru se
        trece singură. Un șantier închis nu mai primește situații sau material.</p>
      ${f.atentie.map((t) => `<p class="hint">${stare("De știut", "atentie")} ${esc(t)}</p>`).join("")}
      ${f.stoc.length
        ? tabel(["Material", "În registru", "Numărat", "Unde pleacă"], randuri, ["", "n", "n", ""])
        : `<p class="hint">Pe șantier nu mai e nimic de numărat.</p>`}
      ${f.eroare ? `<p class="alerta" role="alert">${esc(f.eroare)}</p>` : ""}
      <div class="imp-formular-butoane">
        <button type="submit" class="primar">${f.confirma ? "Sigur închizi șantierul?" : "Închide șantierul"}</button>
        ${f.confirma ? `<span class="hint">Apasă încă o dată. Dacă mai e ceva de lucru după aceea, îl redeschizi din „⋯”, de sus.</span>` : ""}
      </div>
    </form>
  </section>`;
}

/* ------------------------------------------------ cifrele șantierului închis */

/** Ce a rămas din fiecare material și cât a costat, plus numărul șantierului: costul față de ofertă. */
export function cardInchis(c: CifreInchidere): string {
  const pierdut = (r: CifreInchidere["randuri"][number]): number => r.pierdut.pierdut + r.pierdut.furat + r.pierdut.reciclat;
  const randuri = c.randuri.map((r) => `<tr>
    <td>${esc(numeArticol(r.articol))}</td>
    <td class="n">${cant(r.venit, r.articol)}</td>
    <td class="n">${cant(r.pus, r.articol)}</td>
    <td class="n">${cant(r.inapoi, r.articol)}</td>
    <td class="n">${cant(r.laFurnizor, r.articol)}</td>
    <td class="n">${cant(pierdut(r) + Math.max(0, -r.inventar), r.articol)}</td>
    <td class="n">${r.cost === null ? "—" : eur(r.cost)}</td>
  </tr>`);
  return `<section class="imp-card"><h2>Șantier închis pe ${esc(zi(c.inchis))}</h2>
    ${suma("Materialul a costat", c.cost)}
    ${c.pierderi > 0 ? `<p class="hint">Din cost, ${eur(c.pierderi)} e material pierdut, nejustificat, dus la reciclat sau lipsă la inventar.</p>` : ""}
    ${randuri.length ? tabel(["Material", "Venit", "Pus", "Înapoi sau mutat", "La furnizor", "Pierdut sau lipsă", "Cost"], randuri,
      ["", "n", "n", "n", "n", "n", "n"]) : ""}
  </section>`;
}
