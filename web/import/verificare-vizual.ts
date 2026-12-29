import { LIPSESTE_MATERIALUL, PUS_DE_OM, TABLA_DE_ALES, dimensiuniRectangulare, faraMotiv, type LinieProcesata } from "../../src/import/nucleu.js";
import type { LinieExtrasa } from "../../src/import/schema.js";
import type { StratTarifat } from "../../src/pricing/types.js";
import { esc } from "../ecrane/tip.js";
import { celulaNumar, celulaText, numarInCelula, numarScris } from "../celula.js";
import type { DocumentOferta, PozitieOferta } from "../document-oferta.js";
import type { OptiuniDocument } from "./oferta-vizual.js";
import { FORME_EDITOR, MATERIAL, MATERIALE, MOTIV, STARE, ajutorDiametru, grosimi, motiveLinie, stareLinie, type Sistem } from "./text.js";
import { actiuniPozitie } from "./vizual.js";
import { explicaRand } from "./explica.js";

/**
 * Tabul „Verificare” (Andrei, 21 octombrie 2026): ce a înțeles aplicația din
 * fiecare rând al cererii, pe care angajatul îl verifică și îl corectează.
 *
 * Un tabel ca foaia Excel: pe fiecare rând descrierea clientului, apoi ce am
 * înțeles din ea (izolația, grosimea, protecția, diametrul, piesa), UM-ul,
 * cantitatea, prețul și starea, toate casete de aceeași înălțime, cu butoanele
 * pe aceeași linie. Fără total pe rând: îl arată „Cum iese oferta”, iar
 * descrierea are nevoie de loc la 1440 px. Al doilea strat de izolație
 * (elastomer + vată, NISAL) stă sub primul, cu grosimea lui sub grosime. Înainte, ce am înțeles stătea în pastile sub
 * descriere („Vată minerală 50 mm · ø114 în listă”).
 *
 * Totul se scrie pe loc. Descrierea e celula din fișierul clientului: schimbată
 * („DN100” → „DN50”), rândul se recitește și se retarifează la fiecare tastă.
 * O casetă schimbată face poziția a omului (ca o corectură din editor); prețul
 * scris e prețul pus de mână. Fără butoane „mai mult” (Andrei: fără rost).
 *
 * Pur, fără DOM: testat în Node.
 */

export const JACHETE = new Set<Sistem>(["tabla", "tabla_inox", "pvc"]);
/** Câte straturi poate avea un rând: izolația, cele de sub protecție și protecția (Andrei, 22 octombrie 2026). */
export const STRATURI_MAXIM = 4;
/** Ce poate sta sub jachetă, ca strat în plus: izolațiile. */
const IZOLATII = MATERIALE.filter((m) => !JACHETE.has(m) && m !== "goluri_foc");
/** UM-urile pe care le citește importul; un UM scris altfel de client rămâne în listă. */
const UM: [string, string][] = [["ml", "ml"], ["buc", "buc"], ["mp", "m²"]];

/** Protecția, cu grosimea în aceeași alegere: la inox grosimea schimbă prețul, la aluminiu lista o știe. */
const protectii = (): [string, string][] => [
  ["", "Fără"],
  ["tabla|", "Tablă aluminiu"],
  ...grosimi("tabla").map((g): [string, string] => [`tabla|${g}`, `Tablă aluminiu ${numarInCelula(g)} mm`]),
  ...grosimi("tabla_inox").map((g): [string, string] => [`tabla_inox|${g}`, `Tablă inox ${numarInCelula(g)} mm`]),
  ["tabla_inox|", "Tablă inox"],
  ["pvc|", "Manta PVC"],
];

const NOTATII: [NonNullable<LinieExtrasa["diametru_tip"]>, string][] = [["DN", "DN"], ["exterior", "Ø"], ["interior", "Di"]];

/** Jacheta de pe poziție, ca valoare a listei „Protecție”: „tabla|0.8”, „tabla_inox|0.5”, „” fără. */
function protectieDin(e: LinieExtrasa): string {
  const j = e.straturi_extra.find((s) => JACHETE.has(s.sistem));
  return j ? `${j.sistem}|${j.grosime_mm ?? ""}` : "";
}

const numarSau = (v: string): number | null => numarScris(v);

/**
 * Corectura dintr-un câmp al rândului, ca `patch` peste extragere. Protecția
 * înlocuiește doar jacheta: straturile de izolație de la mijloc (elastomer +
 * vată, NISAL) rămân. Un diametru scris fără notație e Ø.
 */
export function patchDinCamp(e: LinieExtrasa, camp: string, valoare: string): Partial<LinieExtrasa> {
  // „Alege izolația” / „Alege tabla”: locul gol al alegerii, nu o valoare.
  if (valoare === "?") return {};
  // Strat nou de izolație, sub protecție: vată, cu grosimea de scris (Andrei, 22 octombrie 2026).
  // Primul strat scos: următoarea izolație îi ia locul, cu grosimea ei; protecția rămâne.
  if (camp === "scoate-primul") {
    const k = e.straturi_extra.findIndex((x) => !JACHETE.has(x.sistem));
    if (k < 0) return {};
    const urm = e.straturi_extra[k]!;
    return { sistem: urm.sistem, grosime_mm: urm.grosime_mm, straturi_extra: e.straturi_extra.filter((_, j) => j !== k) };
  }
  if (camp === "adauga-strat") {
    if (1 + e.straturi_extra.length >= STRATURI_MAXIM) return {};
    const izolatii = e.straturi_extra.filter((x) => !JACHETE.has(x.sistem));
    const jachete = e.straturi_extra.filter((x) => JACHETE.has(x.sistem));
    return { straturi_extra: [...izolatii, { sistem: "vata_minerala", grosime_mm: null }, ...jachete] };
  }
  // Un strat din mijloc: „strat0” e izolația lui („” îl scoate), „stratg0” grosimea.
  const strat = /^strat(g?)(\d+)$/.exec(camp);
  if (strat) {
    const k = Number(strat[2]);
    return {
      straturi_extra: e.straturi_extra.flatMap((x, j) => (j !== k ? [x]
        : strat[1] ? [{ ...x, grosime_mm: numarSau(valoare) }]
        : valoare ? [{ sistem: valoare as Sistem, grosime_mm: x.grosime_mm }] : [])),
    };
  }
  switch (camp) {
    // Materialul ales de om scoate „lipsește materialul”; protecția aleasă scoate
    // „tablă fără material” (`nucleu.ts` le ține „Fără preț” până atunci).
    case "sistem": {
      const motiv = faraMotiv(valoare === "tabla" || valoare === "tabla_inox" ? faraMotiv(e.motiv, TABLA_DE_ALES) : e.motiv, LIPSESTE_MATERIALUL);
      return { sistem: (valoare || null) as LinieExtrasa["sistem"], ...(motiv !== e.motiv ? { motiv } : {}) };
    }
    case "grosime": return { grosime_mm: numarSau(valoare) };
    case "forma": return { forma: (valoare || null) as LinieExtrasa["forma"] };
    case "diam_tip": return { diametru_tip: valoare as LinieExtrasa["diametru_tip"] };
    case "diam": {
      const d = numarSau(valoare);
      return d === null ? { diametru_valoare: null, diametru_tip: null } : { diametru_valoare: d, diametru_tip: e.diametru_tip ?? "exterior" };
    }
    case "gol_l": return { gol_latime_mm: numarSau(valoare) };
    case "gol_h": return { gol_inaltime_mm: numarSau(valoare) };
    case "protectie": {
      const [s, g] = valoare.split("|");
      const izolatii = e.straturi_extra.filter((x) => !JACHETE.has(x.sistem));
      const motiv = faraMotiv(e.motiv, TABLA_DE_ALES);
      return {
        straturi_extra: s ? [...izolatii, { sistem: s as Sistem, grosime_mm: numarSau(g ?? "") }] : izolatii,
        ...(motiv !== e.motiv ? { motiv } : {}),
      };
    }
    default: return {};
  }
}

const select = (nume: string, idx: number, eticheta: string, optiuni: [string, string][], ales: string): string => {
  const lista = optiuni.some(([v]) => v === ales) ? optiuni : [...optiuni, [ales, ales] as [string, string]];
  return `<select data-vc="${nume}" data-idx="${idx}" aria-label="${esc(eticheta)}">${lista.map(([v, t]) =>
    `<option value="${esc(v)}"${v === ales ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
};

/** Grosimea și diametrul se scriu pe loc, ca cantitatea și prețul (`legaCelule`). */
const numarPeLoc = (ed: string, idx: number, valoare: number | null, eticheta: string, gol = ""): string =>
  celulaNumar({ ed, valoare, eticheta, ...(gol ? { gol } : {}), date: { idx } });

/** O valoare a rândului, arătată pe sub-rândul stratului: aceeași casetă, fără scris. */
const fix = (v: string, titlu = ""): string =>
  `<span class="ver-fix"${titlu ? ` title="${esc(titlu)}"` : ""}>${esc(v)}</span>`;
const SUB_STRAT = fix("—", "Protecția stă pe stratul de deasupra");
/** Prețul unui strat (cu multiplicatorul piesei), plus protecția pusă peste el. */
function pretStrat(t: StratTarifat | undefined, peste: (StratTarifat | undefined)[] = []): string {
  const toate = [t, ...peste];
  if (toate.some((x) => !x)) return fix("—");
  const v = toate.reduce((s, x) => s + (x!.inclus ? Math.round(x!.pret_unitar * x!.multiplicator * 100) / 100 : 0), 0);
  return fix(v.toFixed(2).replace(".", ","), t!.inclus ? "" : "Stratul ăsta nu intră în prețul piesei (regula firmei)");
}

/** Capul tabelului; pe ecran îngust, același text e eticheta din card (`data-eticheta`). */
interface Coloane { gros: string; prot: string }

/**
 * Starea, în coloana ei: pe linia casetelor butonul care o rezolvă („Confirmă”,
 * „Pune 50 mm”) sau, gata, cuvântul ei, apoi lista rândului; motivul, mărunt,
 * dedesubt. Meniul „⋯” ține locul vechiului ✕ (Andrei, 22 octombrie 2026: fără loc
 * pentru încă un buton): „Adaugă un strat” (până la 4) sau „Scoate rândul din ofertă”.
 * Meniu al nostru, nu listă nativă: aceea se deschidea mare, în stilul sistemului.
 */
function stare(l: LinieProcesata, propunere: number | null, cine: string, faraActiune = false): string {
  const st = stareLinie(l);
  // Șantierul pornit (`doarText`): fără „E bine”, doar starea.
  const actiune = faraActiune ? "" : actiuniPozitie(l, propunere, false, false);
  // Pe „De verificat” motivul e propoziția de sub descriere (`explicatie`): aici ar fi de două ori.
  // Tubulatura rectangulară fără A × B (D7): ambele drumuri spre preț, nu doar „lipsește diametrul”.
  const rectFara = st === "netarifate" && l.codEroare === "fara_diametru" && dimensiuniRectangulare(l.extras, l.bruta.text) !== null;
  const motive = explicaRand(l) ? []
    : rectFara ? ["Scrie dimensiunile A × B sau alege piesa „m²” (cu cantitatea în m²)"]
      : motiveLinie(l).map((m) => MOTIV[m]);
  const e = l.extras;
  const areStraturi = e.straturi_extra.some((x) => !JACHETE.has(x.sistem));
  const poateStrat = e.sistem !== null && e.sistem !== "goluri_foc" && 1 + e.straturi_extra.length < STRATURI_MAXIM;
  // Prețul 0 voit (D6): se spune pe stare, ca să nu pară uitat.
  const zero = st === "gata" && l.pret && "manual" in l.pret && l.pret.manual && l.pret.pret_unitar === 0;
  return `<div class="ver-actiuni">${actiune || `<span class="imp-stare" data-stare="${st}">${STARE[st]}${zero ? " · preț 0" : ""}</span>`}
      <div class="cel-meniu-loc">
        <button type="button" class="cel-meniu" data-act="meniu-rand" data-idx="${e.index}" aria-haspopup="menu" aria-expanded="false"
          aria-label="${esc(`Ce faci cu ${cine}`)}" title="Adaugă un strat sau scoate rândul">⋯</button>
        <div class="meniu-rand" role="menu" hidden>
          <button type="button" role="menuitem" data-act="strat-nou" data-idx="${e.index}"${poateStrat ? "" : " disabled"}>${
            poateStrat ? "Adaugă un strat" : `Adaugă un strat (cel mult ${STRATURI_MAXIM})`}</button>
          ${areStraturi ? `<button type="button" role="menuitem" data-act="scoate-primul" data-idx="${e.index}">Scoate stratul 1</button>` : ""}
          ${st === "netarifate" ? `<button type="button" role="menuitem" data-act="pret-zero" data-idx="${e.index}">Lasă-l în ofertă cu preț 0</button>` : ""}
          <button type="button" role="menuitem" data-act="scoate-pozitie" data-idx="${e.index}">Scoate rândul din ofertă</button>
        </div>
      </div></div>
    ${motive.length ? `<p class="ver-motiv">${esc(motive.join(" · "))}</p>` : ""}`;
}

/**
 * Sub descrierea unui rând „De verificat”: ce am presupus, cu valoarea, și
 * „Schimb”, care duce cursorul în caseta presupunerii (Faza 6, punctul 9).
 * „E bine” (confirmă) stă în coloana stării, ca înainte „Confirmă”. Fără
 * casetă de schimbat (rândul necitit), doar propoziția.
 */
function explicatie(l: LinieProcesata, cine: string): string {
  const x = explicaRand(l);
  if (!x) return "";
  return `<div class="ver-explica"><p class="ver-motiv">${esc(x.text)}</p>${x.camp
    ? `<button type="button" class="secundar" data-act="schimb" data-idx="${l.extras.index}" data-camp="${x.camp}"
        aria-label="${esc(`Schimb, ${cine}`)}">Schimb</button>` : ""}</div>`;
}

/**
 * Rândurile „Gata” ca text (decis de Andrei pe 15 noiembrie 2026: „fă ce crezi
 * că e mai bine”): pe TRANSAVIA, 99 de rânduri gata erau ~990 de casete și o
 * pagină de 12.700 px. Un rând gata se citește, nu se scrie; un clic (sau
 * Enter / Space) îl deschide cu casetele, cu cursorul unde s-a dat clic.
 *
 * Singurul loc care decide „text sau casete”: `TEXT_PE_GATA = false` le pune
 * pe toate înapoi pe casete. Cu casete, mereu: ce cere ochi (De verificat,
 * Fără preț), rândul pus de om din „Lăsate afară”, rândul deschis de om
 * (`deschise`) și cel cu ceva scris de om peste citire (galben).
 */
export const TEXT_PE_GATA = true;

export function cuCasete(p: PozitieOferta, l: LinieProcesata, deschis: boolean, s: SchimbariRand, doarText = false): boolean {
  if (!TEXT_PE_GATA || deschis) return true;
  // Șantierul pornit: cererea e de văzut, nu de verificat; un clic tot o deschide.
  if (doarText) return false;
  if (p.stare !== "gata") return true;
  if (l.extras.motiv === PUS_DE_OM) return true;
  return s.cant !== undefined || s.pret !== undefined || s.den !== undefined;
}
type SchimbariRand = { cant?: string; pret?: string; den?: string };

/** Unde merge cursorul când se deschide rândul text, după coloana pe care s-a dat clic. */
export const CASETA_COLOANEI: Record<string, string> = {
  desc: '[data-ed="desc"]', material: '[data-vc="sistem"]', gros: '[data-ed="gros"], [data-ed="gol_l"]',
  prot: '[data-vc="protectie"], [data-ed="gol_h"]', diam: '[data-ed="diam"], [data-ed="gol_l"]', piesa: '[data-vc="forma"]',
  um: "[data-um]", cant: '[data-ed="cant"]', pret: '[data-ed="pret"]',
};

const eticheta = (v: [string, string][], ales: string): string => v.find(([k]) => k === ales)?.[1] ?? ales;
const mm = (g: number | null): string => (g === null ? "—" : `${numarInCelula(g)} mm`);

/** Rândul gata, ca text pe aceleași coloane. Focusabil: Enter sau Space îl deschide. */
function randText(p: PozitieOferta, l: LinieProcesata, o: OptiuniDocument, c: Coloane, cine: string): string {
  const e = l.extras;
  const i = e.index;
  const gol = e.sistem === "goluri_foc";
  const td = (camp: string, et: string, v: string, clasa = ""): string =>
    `<td data-camp="${camp}"${clasa ? ` class="${clasa}"` : ""} data-eticheta="${esc(et)}"><span class="ver-val">${v}</span></td>`;
  const mijloc = e.straturi_extra.filter((x) => !JACHETE.has(x.sistem));
  const rect = dimensiuniRectangulare(e, l.bruta.text);
  // Fără nicio latură scrisă (tubulatura la m²) nu e nimic de întrebat: „? × ?” părea o lipsă.
  const diametru = rect ? (rect.a === null && rect.b === null ? "—" : `${rect.a ?? "?"} × ${rect.b ?? "?"}`)
    : e.diametru_valoare === null ? "—"
      : `${eticheta(NOTATII, e.diametru_tip ?? "exterior")}${numarInCelula(e.diametru_valoare)}`;
  const desc = o.descriere?.(l)?.text ?? p.textClient;
  return `<tr class="ver-poz ver-citit" data-idx="${i}" data-stare="${p.stare}" tabindex="0"
      aria-label="${esc(`${cine[0]!.toUpperCase()}${cine.slice(1)}, gata. Apasă Enter ca s-o schimbi.`)}">
    <td class="ver-rand" data-eticheta="Rândul">${p.sursa.rand}</td>
    <td class="ver-desc" data-camp="desc"><p class="ver-text">${esc(desc)}${p.cod ? ` <span class="ver-cod">${esc(p.cod)}</span>` : ""}</p></td>
    ${td("material", "Izolație", esc([e.sistem, ...mijloc.map((x) => x.sistem)].map((x) => (x ? MATERIAL[x] : "—")).join(" + ")))}
    ${gol
      ? td("gros", "Lățime gol (mm)", esc(numarInCelula(e.gol_latime_mm ?? 0))) + td("prot", "Înălțime gol (mm)", esc(numarInCelula(e.gol_inaltime_mm ?? 0)))
        + `<td></td><td></td>`
      : td("gros", c.gros, esc([e.grosime_mm, ...mijloc.map((x) => x.grosime_mm)].map(mm).join(" + ")))
        + td("prot", c.prot, esc(eticheta(protectii(), protectieDin(e))))
        + td("diam", "Diametru", esc(diametru))
        + td("piesa", "Piesă", esc(eticheta(FORME_EDITOR, e.forma ?? "ml")))}
    ${td("um", "UM", esc(o.um?.(l)?.v.trim() || p.um || "—"))}
    ${td("cant", "Cantitate", esc(numarInCelula(p.cantitate)), "n")}
    ${td("pret", "Preț unitar €", `${esc(p.pretUnitar === null ? "—" : p.pretUnitar.toFixed(2).replace(".", ","))}${
      p.procent !== undefined ? `<span class="hint ver-procent-text"> ${esc(procentText(p.procent))}</span>` : ""}`, "n")}
    <td class="ver-stare">${stare(l, o.propunere(l), cine, o.doarText)}</td>
  </tr>`;
}

function randVerificare(p: PozitieOferta, o: OptiuniDocument, c: Coloane): string {
  const l = o.linii.get(p.linie)!;
  {
    const s0 = o.schimbari?.(p) ?? {};
    if (!cuCasete(p, l, o.deschise?.has(l.extras.index) ?? false, s0, o.doarText)) {
      return randText(p, l, o, c, p.nr === null ? `rândul ${p.sursa.rand}` : `poziția ${p.nr}`);
    }
  }
  const e = l.extras;
  const i = e.index;
  const s = o.schimbari?.(p) ?? {};
  const cine = p.nr === null ? `rândul ${p.sursa.rand}` : `poziția ${p.nr}`;
  // Descrierea e celula din fișierul clientului: scrisă, rândul se recitește pe loc.
  const cel = o.descriere?.(l);
  const text = cel
    ? celulaText({ ed: "desc", text: cel.text, eticheta: `Descrierea, ${cine}`, clasa: "ver-text",
      date: { idx: i, foaie: p.sursa.foaie, rand: p.sursa.rand, cel: cel.cel } })
    : `<p class="ver-text">${esc(p.textClient)}</p>`;
  const gol = e.sistem === "goluri_foc";
  const rect = gol ? null : dimensiuniRectangulare(e, l.bruta.text);
  const td = (eticheta: string, continut: string, clasa = ""): string =>
    `<td${clasa ? ` class="${clasa}"` : ""} data-eticheta="${esc(eticheta)}">${continut}</td>`;
  // Rândul spune izolație fără material: caseta nu arată materialul pus doar
  // ca loc (ar părea citit), ci „Alege izolația”; alegerea face poziția a omului.
  const alege = l.codEroare === "lipseste_materialul";
  const material = select("sistem", i, `Izolația, ${cine}`,
    [...(alege ? [["?", "Alege izolația"] as [string, string]] : []),
      ...MATERIALE.map((m): [string, string] => [m, MATERIAL[m]]), ["", "Nu e izolație"]], alege ? "?" : e.sistem ?? "");
  // Straturile de izolație de sub protecție, peste primul: fiecare e un sub-rând
  // întreg (Andrei, 22 octombrie 2026), cu protecția pe cel de deasupra.
  const mijloc = e.straturi_extra.flatMap((x, k) => (JACHETE.has(x.sistem) ? [] : [{ x, k }]));
  // „protecție cu tablă” fără material: caseta cere alegerea, nu arată o tablă presupusă.
  const alegeTabla = l.codEroare === "tabla_fara_material";
  const protectie = select("protectie", i, `Protecția, ${cine}`,
    [...(alegeTabla ? [["?", "Alege tabla"] as [string, string]] : []), ...protectii()], alegeTabla ? "?" : protectieDin(e));
  const celUm = o.um?.(l);
  const um = celUm
    ? `<select data-um="1" data-idx="${i}" aria-label="${esc(`UM, ${cine}`)}">${
      (UM.some(([v]) => v === celUm.v.trim()) ? UM : [...UM, [celUm.v.trim(), celUm.v.trim() || "Alege"] as [string, string]])
        .map(([v, t]) => `<option value="${esc(v)}"${v === celUm.v.trim() ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`
    : "";
  // Straturile tarifate, pe ordinea din extragere: primul, apoi cele în plus.
  const tarifate = l.pret && "straturi" in l.pret ? l.pret.straturi : [];
  const pe: (StratTarifat | undefined)[] = [e.sistem, ...e.straturi_extra.map((x) => x.sistem)]
    .map((sis, k) => (tarifate[k]?.sistem === sis ? tarifate[k] : undefined));
  const jachete = e.straturi_extra.flatMap((x, k) => (JACHETE.has(x.sistem) ? [pe[k + 1]] : []));
  const cantitate = celulaNumar({ ed: "cant", valoare: p.cantitate, eticheta: `Cantitate, ${cine}`,
    schimbat: s.cant !== undefined, ...(s.cant !== undefined ? { inainte: s.cant } : {}), date: { idx: i } });
  const pretSingur = celulaNumar({ ed: "pret", valoare: p.pretUnitar, eticheta: `Preț unitar, ${cine}`, gol: "fără preț",
    schimbat: s.pret !== undefined, ...(s.pret !== undefined ? { inainte: s.pret } : {}), date: { idx: i } });
  // Discount sau adaos pe rând (Etapa 4), sub preț: doar pe un preț din listă (cel pus de mână e deja final).
  const pret = p.pretUnitar !== null && !p.manual
    ? `<div class="ver-pret">${pretSingur}<label class="ver-procent"><span>± %</span>${celulaNumar({
      ed: "procent", valoare: p.procent ?? null, eticheta: `Discount sau adaos pe rând, în procente, ${cine}`, gol: "0",
      schimbat: p.procent !== undefined, date: { idx: i } })}</label></div>`
    : pretSingur;
  return `<tr class="ver-poz" data-idx="${i}" data-stare="${p.stare}">
    <td class="ver-rand" data-eticheta="Rândul">${p.sursa.rand}</td>
    <td class="ver-desc">${text}${p.cod ? `<span class="ver-cod">${esc(p.cod)}</span>` : ""}${explicatie(l, cine)}</td>
    ${td("Izolație", material)}
    ${gol
      ? td("Lățime gol (mm)", numarPeLoc("gol_l", i, e.gol_latime_mm, `Lățimea golului, ${cine}`, "lățime"))
        + td("Înălțime gol (mm)", numarPeLoc("gol_h", i, e.gol_inaltime_mm, `Înălțimea golului, ${cine}`, "înălțime"))
        + td("Diametru", "") + td("Piesă", "")
      : td(c.gros, numarPeLoc("gros", i, e.grosime_mm, `Grosimea, ${cine}`, "—"))
        + td(c.prot, mijloc.length ? SUB_STRAT : protectie)
        + td(rect ? "A × B (mm)" : "Diametru", rect
          // Tubulatura rectangulară (D7): dimensiunile, nu un diametru; prețul pe regula firmei.
          ? `<div class="ver-diametru ver-ab">${numarPeLoc("gol_l", i, rect.a, `Latura A a tubulaturii, în mm, ${cine}`, "A")}<span aria-hidden="true">×</span>${
            numarPeLoc("gol_h", i, rect.b, `Latura B a tubulaturii, în mm, ${cine}`, "B")}</div>`
          : `<div class="ver-diametru"${ajutorDiametru(l) ? ` title="${esc(ajutorDiametru(l))}"` : ""}>${
          select("diam_tip", i, `Notația diametrului, ${cine}`, NOTATII, e.diametru_tip ?? "exterior")}${
          numarPeLoc("diam", i, e.diametru_valoare, `Diametrul, ${cine}`, "—")}</div>`)
        + td("Piesă", select("forma", i, `Piesa, ${cine}`, FORME_EDITOR, e.forma ?? "ml"))}
    ${um ? td("UM", um) : td("UM", esc(p.um || "—"), "ver-text-cel")}
    ${td("Cantitate", cantitate, "n")}
    ${td("Preț unitar €", mijloc.length ? pretStrat(pe[0]) : pret, "n")}
    <td class="ver-stare">${stare(l, o.propunere(l), cine)}</td>
  </tr>${mijloc.map(({ x, k }, j) => {
    const ultim = j === mijloc.length - 1;
    const t = pe[k + 1];
    const eticheta = `stratul ${j + 2}, ${cine}`;
    return `<tr class="ver-strat" data-idx="${i}" data-stare="${p.stare}">
    <td class="ver-rand" data-eticheta="Rândul"></td>
    <td class="ver-desc"><p class="ver-text ver-strat-nume">Stratul ${j + 2}</p></td>
    ${td("Izolație", select(`strat${k}`, i, `Izolația, ${eticheta}`,
      IZOLATII.map((m): [string, string] => [m, MATERIAL[m]]), x.sistem))}
    ${td(c.gros, numarPeLoc(`stratg${k}`, i, x.grosime_mm, `Grosimea, ${eticheta}`, "—"))}
    ${td(c.prot, ultim ? protectie : SUB_STRAT)}
    ${td("Diametru", fix(t ? `ø${numarInCelula(Math.round(t.diametru_geometric * 10) / 10)}` : "—",
      t ? `Stă peste stratul de dedesubt: ø${numarInCelula(Math.round(t.diametru_geometric * 10) / 10)}, rândul ${t.rand_lista} din listă` : ""))}
    ${td("Piesă", fix(FORME_EDITOR.find(([f]) => f === (e.forma ?? "ml"))?.[1] ?? "—"))}
    ${td("UM", fix(p.um || "—"))}
    ${td("Cantitate", fix(numarInCelula(p.cantitate)), "n")}
    ${td("Preț unitar €", pretStrat(t, ultim ? jachete : []), "n")}
    <td class="ver-stare"><div class="ver-actiuni"><button type="button" class="cel-scoate" data-act="sterge-strat" data-idx="${i}" data-k="${k}"
      aria-label="${esc(`Scoate ${eticheta}`)}" title="Scoate stratul">✕</button></div></td>
  </tr>`;
  }).join("")}${mijloc.length ? `<tr class="ver-strat ver-strat-total" data-idx="${i}" data-stare="${p.stare}">
    <td class="ver-rand"></td>
    <td class="ver-desc" colspan="8"><p class="ver-text ver-strat-nume">Prețul rândului, suma straturilor</p></td>
    ${td("Preț unitar €", pret, "n")}
    <td class="ver-stare"></td>
  </tr>` : ""}`;
}

/**
 * Tabul „Verificare”: un tabel ca în Excel (Andrei, 21 octombrie 2026: „prefer
 * view-ul pe coloane”), pe capitolele clientului, cu toate pozițiile (și cele
 * care nu intră încă în ofertă). Pe ecran îngust rândul devine card.
 */
/** „−5 %”, „+10 %”: procentul pe rând, scris românește. */
export const procentText = (p: number): string => `${p > 0 ? "+" : "−"}${String(Math.abs(p)).replace(".", ",")} %`;

export function verificarePeEcran(d: DocumentOferta, o: OptiuniDocument): string {
  const vede = (p: PozitieOferta): boolean => o.vizibile === null || o.vizibile.has(p.linie);
  const toate = d.capitole.flatMap((cap) => cap.pozitii);
  // Doar închideri la foc (Matari): coloanele grosimii și protecției țin golul.
  const doarGoluri = toate.length > 0 && toate.every((p) => o.linii.get(p.linie)?.extras.sistem === "goluri_foc");
  const c: Coloane = doarGoluri ? { gros: "Lățime gol (mm)", prot: "Înălțime gol (mm)" } : { gros: "Grosime (mm)", prot: "Protecție" };
  const capete = ["Rând", "Descrierea clientului", "Izolație", c.gros, c.prot, "Diametru", "Piesă", "UM", "Cantitate", "Preț unitar €", "Stare"];
  const n = capete.length;
  // Doar rânduri text pe ecran: coloanele noastre se strâng, iar descrierea ia locul casetelor.
  const casete = (p: PozitieOferta): boolean => {
    const l = o.linii.get(p.linie)!;
    return cuCasete(p, l, o.deschise?.has(l.extras.index) ?? false, o.schimbari?.(p) ?? {}, o.doarText);
  };
  const compact = !toate.filter(vede).some(casete);
  const corp = d.capitole.map((cap) => {
    const vazute = cap.pozitii.filter(vede);
    if (vazute.length === 0) return "";
    return `<tbody>${cap.titlu ? `<tr class="ver-capitol"><th colspan="${n}" scope="colgroup">${esc(cap.titlu)}</th></tr>` : ""}${
      vazute.map((p) => randVerificare(p, o, c)).join("")}</tbody>`;
  }).join("");
  return `<section class="imp-card ver" aria-label="Verificare">
    ${corp ? `<table class="ver-tabel${compact ? " ver-compact" : ""}">
      <colgroup>${["rand", "desc", "material", "gros", "prot", "diam", "piesa", "um", "n", "n", "stare"]
        .map((k) => `<col class="ver-col-${k}">`).join("")}</colgroup>
      <thead><tr>${capete.map((t, k) => `<th scope="col"${[8, 9].includes(k) ? ' class="n"' : ""}>${t}</th>`).join("")}</tr></thead>
      ${corp}
    </table>` : `<p class="imp-gol">Nicio poziție aici.</p>`}
  </section>`;
}
