import { z } from "zod";
import type { CelulaBruta, FoaieBruta, RandBrut } from "./parse-workbook.js";
import { normalizeaza } from "./sabloane.js";

/**
 * L1: ce rol are fiecare coloana a unei foi.
 *
 * Azi nimic nu citeste randul de antet. Cantitatea se ghiceste — "primul numar
 * lipit de unitatea de masura" — iar `Flower City`, care are trei coloane de
 * cantitate deodata (`Cantitate / unitate`, `Nr. Unitati`, `Cantitate TOTAL`),
 * poate da factorul in loc de cantitate.
 *
 * Randul de antet exista si se gaseste fizic pe 14 din 15 foi masurate, dar nu
 * e pe pozitie fixa (r1, r2, r5, r6, r9, r12, r14, r15), iar pe doua foi regula
 * fizica greseste: una n-are antet deloc, alta are un rand de coduri de articol
 * care trece drept antet. De-aia maparea vine de la model.
 *
 * Si de-aia nu ramane acolo: modelul PROPUNE, iar `valideazaMapare` — cod
 * determinist peste datele foii — accepta sau respinge. O mapare care spune ca
 * o coloana de text e "cantitate" pica pe loc.
 */

export const ROLURI = [
  "nr", "denumire", "denumire_alt", "um", "cantitate", "cantitate_unitara",
  "nr_unitati", "pret_unitar", "pret_total", "dimensiune", "observatii", "ignora",
] as const;
export type RolColoana = (typeof ROLURI)[number];

export const MapareFoaie = z.object({
  /** Indexul randului de antet in `FoaieBruta.randuri`, sau null daca nu are. */
  rand_antet: z.number().int().nullable(),
  /** Primul rand de date, ca index in `FoaieBruta.randuri`. */
  rand_start: z.number().int(),
  /** Cate un rol per coloana, in ordinea coloanelor. */
  roluri: z.array(z.enum(ROLURI)),
  motiv: z.string(),
});
export type MapareFoaie = z.infer<typeof MapareFoaie>;

export const JSON_SCHEMA_MAPARE = {
  name: "mapare_coloane",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["rand_antet", "rand_start", "roluri", "motiv"],
    properties: {
      rand_antet: { type: ["integer", "null"] },
      rand_start: { type: "integer" },
      roluri: { type: "array", items: { type: "string", enum: [...ROLURI] } },
      motiv: { type: "string" },
    },
  },
} as const;

/**
 * Coloana reala a unei celule.
 *
 * Nu e indexul din vector: parserul strange imbinarile orizontale intr-o
 * singura celula cu `span`, deci pe un rand cu imbinari indexul se decaleaza
 * fata de coloana din Excel. Maparea vorbeste despre COLOANE, nu despre
 * pozitii in vector, altfel un titlu imbinat pe doua coloane ar muta rolurile
 * pe randul lui si numai pe el.
 */
export function laColoana(celule: CelulaBruta[], coloana: number): string | number | null {
  let c = 0;
  for (const cel of celule) {
    if (coloana >= c && coloana < c + cel.span) return cel.v;
    c += cel.span;
  }
  return null;
}

export const UM_TOKEN = /^(ml|m|m²|m2|mp|buc|buc\.|pcs|stk|lm|kg|to|set|kpl)$/i;

const esteNumar = (v: string | number | null): boolean =>
  typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v.replace(",", "."))));

const esteText = (v: string | number | null): boolean =>
  typeof v === "string" && v.trim().length > 3 && !esteNumar(v);

export interface AvertismentMapare {
  coloana: number;
  rol: RolColoana;
  mesaj: string;
}

/**
 * Verifica maparea peste datele foii, nu peste etichetele din antet.
 *
 * Eticheta poate sa mintă — "Cantitate" deasupra unei coloane goale, antet in
 * germana, foaie fara antet. Continutul coloanei nu minte: o coloana de
 * cantitate e numerica pe majoritatea randurilor de date, una de denumire e
 * text, una de UM contine tokeni de unitate.
 *
 * Pragul e 60% din randurile NEGOALE ale coloanei, nu din toate: coloanele
 * reale au goluri peste tot — subtotaluri, randuri de titlu, pozitii fara pret.
 */
export function valideazaMapare(
  foaie: FoaieBruta,
  m: MapareFoaie,
  prag = 0.6,
): AvertismentMapare[] {
  const av: AvertismentMapare[] = [];
  const date = foaie.randuri.slice(m.rand_start);

  if (m.rand_antet !== null && m.rand_antet >= m.rand_start) {
    av.push({ coloana: -1, rol: "ignora", mesaj: "randul de antet nu e deasupra datelor" });
  }
  if (date.length === 0) {
    av.push({ coloana: -1, rol: "ignora", mesaj: "maparea nu lasa niciun rand de date" });
    return av;
  }

  const unice: RolColoana[] = ["denumire", "um", "cantitate", "pret_unitar", "pret_total"];
  for (const rol of unice) {
    const n = m.roluri.filter((r) => r === rol).length;
    if (n > 1) av.push({ coloana: -1, rol, mesaj: `rolul "${rol}" e dat pe ${n} coloane` });
  }

  const proportie = (coloana: number, test: (v: string | number | null) => boolean): number | null => {
    const valori = date.map((r) => laColoana(r.celule, coloana))
      .filter((v) => v !== null && String(v).trim() !== "");
    if (valori.length === 0) return null;
    return valori.filter(test).length / valori.length;
  };

  /**
   * Rolurile pe care pipeline-ul chiar le CITESTE. Doar la ele o coloana goala
   * e o problema.
   *
   * O lista de cantitati de la client are aproape intotdeauna coloanele de pret
   * goale — pretul e ce urmeaza sa punem noi. Prima varianta a validarii
   * respingea maparea lui `Flower City` exact pentru asta, desi restul ei era
   * corect. Goliciunea unei coloane pe care nu o folosim nu spune nimic despre
   * calitatea mapari.
   */
  const CONSUMATE = new Set<RolColoana>(["denumire", "um", "cantitate", "cantitate_unitara"]);

  const cere = (coloana: number, rol: RolColoana, test: (v: string | number | null) => boolean, ce: string): void => {
    const p = proportie(coloana, test);
    if (p === null) {
      if (CONSUMATE.has(rol)) {
        av.push({ coloana, rol, mesaj: `coloana marcata "${rol}" e goala pe toate randurile de date` });
      }
    } else if (p < prag) {
      av.push({ coloana, rol, mesaj: `coloana marcata "${rol}" e ${ce} doar in ${(p * 100).toFixed(0)}% din randuri` });
    }
  };

  for (const [coloana, rol] of m.roluri.entries()) {
    switch (rol) {
      case "cantitate": case "cantitate_unitara": case "nr_unitati":
      case "pret_unitar": case "pret_total":
        cere(coloana, rol, esteNumar, "numerica");
        break;
      case "denumire": case "denumire_alt":
        cere(coloana, rol, esteText, "text");
        break;
      case "um":
        cere(coloana, rol, (v) => typeof v === "string" && UM_TOKEN.test(v.trim()), "unitate de masura");
        break;
      default:
        break;
    }
  }
  return av;
}

/**
 * Amprenta layoutului unei foi: etichetele de antet normalizate plus latimea.
 *
 * E cheia de cache. `cerere-de-oferta-spital.xlsx` are sapte foi cu antet identic — o mapare,
 * sapte foi — iar a doua lista cu acelasi layout nu mai cheama modelul deloc.
 * Fara antet, amprenta e doar latimea plus numele foii: slaba, dar suficienta
 * ca sa nu se reintrebe modelul de doua ori in acelasi import.
 */
export function amprentaAntet(foaie: FoaieBruta, randAntet: number | null): string {
  const rand: RandBrut | undefined = randAntet === null ? undefined : foaie.randuri[randAntet];
  const etichete = rand
    ? rand.celule.map((c) => (c.v === null ? "" : normalizeaza(String(c.v)))).join("|")
    : `fara-antet:${normalizeaza(foaie.nume)}`;
  return `${foaie.coloane}::${etichete}`;
}

/**
 * Indexul randului pe care regula fizica il crede antet, daca exista.
 *
 * E doar un CANDIDAT — pe 15 foi masurate il gaseste pe 14, dar pe una ia un
 * rand de coduri de articol drept antet, iar pe alta nu exista antet deloc.
 * Serveste la amprenta de cache, care trebuie sa fie calculabila FARA model.
 */
export const indexAntetFizic = (foaie: FoaieBruta): number | null => {
  if (!foaie.antet) return null;
  const i = foaie.randuri.indexOf(foaie.antet);
  return i >= 0 ? i : null;
};

/** Amprenta de cache a unei foi, calculata fara niciun apel la model. */
export const amprentaFoaie = (foaie: FoaieBruta): string =>
  amprentaAntet(foaie, indexAntetFizic(foaie));

/** Primele randuri ale foii, ca text, pentru intrebarea catre model. */
export function blocAntet(foaie: FoaieBruta, randuri = 15): string {
  return foaie.randuri.slice(0, randuri).map((r, i) => {
    const celule = r.celule.map((c) => (c.v === null ? "" : String(c.v).replace(/\s+/g, " ").slice(0, 40)));
    return `[${i}] ${celule.join(" | ")}`;
  }).join("\n");
}

const numar = (v: string | number | null): number | undefined => {
  if (typeof v === "number") return v > 0 ? v : undefined;
  if (typeof v !== "string") return undefined;
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/**
 * Aplica maparea peste liniile deja extrase din foaie.
 *
 * Modifica liniile PE LOC, si asta e deliberat: ecranul de import tine aceleasi
 * obiecte si in grila, si in lista trimisa la extragere, tocmai ca o corectie
 * facuta intr-un rand sa se vada in linia care pleaca mai departe. Daca aici
 * s-ar construi linii noi, cele doua s-ar desparti in tacere.
 *
 * Ce se schimba, cand maparea o spune:
 *  - `text` devine DOAR coloana de denumire. Azi e concatenarea tuturor
 *    celulelor de text, deci codul de articol si observatiile pleaca la model
 *    degeaba.
 *  - `um` si `cantitate` vin din coloanele lor, nu din euristica "primul numar
 *    lipit de unitatea de masura". La `Flower City`, unde exista
 *    "Cantitate / unitate", "Nr. Unitati" si "Cantitate TOTAL", euristica poate
 *    lua factorul in loc de cantitate.
 *
 * Randurile de deasupra `rand_start` raman neatinse: acolo sunt antetul si
 * titlurile, iar contextul de sectiune se calculeaza pe ele.
 */
/**
 * Aplica maparea pe UN singur rand deja extras.
 *
 * Separata de bucla peste foaie fiindca dupa o corectie de celula in ecranul
 * de import, `editare.reconstruieste` reface `linie.text/um/cantitate` din
 * `construiesteLinie` — care nu stie nimic despre mapare — deci maparea
 * trebuie reaplicata pe ACEL rand, nu pe toata foaia. Reaplicata pe toata
 * foaia, corectia ar costa un rescan inutil al randurilor neatinse; deloc
 * reaplicata, coloana mapata nu se mai citeste dupa prima editare din foaia
 * aia si randul cade inapoi pe euristica de cantitate.
 */
export function aplicaMapareRand(rand: RandBrut, m: MapareFoaie, coloaneDN: ReadonlySet<number> = new Set()): void {
  if (!rand.linie) return;

  const col = (rol: RolColoana): number => m.roluri.indexOf(rol);
  const cUm = col("um");
  const cCantitate = col("cantitate") >= 0 ? col("cantitate") : col("cantitate_unitara");
  // Coloanele care descriu POZITIA, in ordinea lor din foaie.
  //
  // Nu doar denumirea: masurat pe fisierele reale, taierea la denumire lasa
  // `Oferta Matari` cu 0 pozitii din 53, fiindca dimensiunea golului
  // ("130/130") sta in coloana ei, iar pretul inchiderilor la foc vine din ea.
  // Pe `Book15` pierdea 4 pozitii din 9: fisierul are descrierea de doua ori,
  // in engleza si in romana, iar "vata minerala" apare doar in coloana romana.
  // De-aia exista `denumire_alt`.
  //
  // Ce ramane afara sunt numarul curent, cantitatea si preturile — adica exact
  // zgomotul din care euristica de azi ghiceste gresit.
  const cText = m.roluri
    .map((rol, i) => ({ rol, i }))
    .filter((x) => x.rol === "denumire" || x.rol === "denumire_alt"
      || x.rol === "dimensiune" || x.rol === "observatii")
    .map((x) => x.i);

  if (cText.length > 0) {
    const bucati = cText
      .map((i) => ({ i, v: laColoana(rand.celule, i) }))
      .filter((x): x is { i: number; v: string | number } => x.v !== null && String(x.v).trim() !== "")
      .map((x) => (m.roluri[x.i] === "dimensiune" ? textDimensiune(x.v, coloaneDN.has(x.i)) : String(x.v).trim()));
    // Randul fara nimic in coloanele descriptive e un subtotal sau o
    // continuare: acolo textul concatenat e tot ce avem si ramane cum era.
    if (bucati.join(" | ").length > 3) rand.linie.text = bucati.join(" | ");
  }

  if (cUm >= 0) {
    const v = laColoana(rand.celule, cUm);
    if (typeof v === "string" && UM_TOKEN.test(v.trim())) rand.linie.um = v.trim();
    else delete rand.linie.um;
  }

  if (cCantitate >= 0) {
    const q = numar(laColoana(rand.celule, cCantitate));
    // Cantitatea din coloana mapata BATE euristica, inclusiv cand lipseste:
    // o cantitate ghicita dintr-o coloana gresita e mai rea decat una absenta.
    // Celula goala pe un rand de date (cu UM, sau cu un numar gasit in alta coloana)
    // e 0, ca pe foile fara mapare: altfel oferta o lua 1 (Sun Plaza pe Render, „montat
    // la exterior … | m2 | ”: 1 m² la 79,73 €).
    const v = laColoana(rand.celule, cCantitate);
    const gol = v === null || String(v).trim() === "";
    if (q !== undefined) rand.linie.cantitate = q;
    else if (gol && (rand.linie.um || rand.linie.cantitate !== undefined)) rand.linie.cantitate = 0;
    else delete rand.linie.cantitate;
  }
}

export function aplicaMapare(foaie: FoaieBruta, m: MapareFoaie): number {
  let rafinate = 0;
  // Coloanele cu antet „DN”: cifra de acolo e DN-ul, nu diametrul exterior (`textDimensiune`).
  const antet = m.rand_antet !== null ? foaie.randuri[m.rand_antet] : undefined;
  const dn = new Set<number>();
  for (const [i, rol] of m.roluri.entries()) {
    const v = antet ? laColoana(antet.celule, i) : null;
    if (rol === "dimensiune" && typeof v === "string" && /^dn\b/i.test(v.trim())) dn.add(i);
  }
  for (const r of foaie.randuri.slice(m.rand_start)) {
    if (!r.linie) continue;
    rafinate++;
    aplicaMapareRand(r, m, dn);
  }
  return rafinate;
}

/**
 * Coloana de cantitate citita din antet, fara model: pentru foile fara mapare.
 *
 * Euristica din `construiesteLinie` ia primul numar de dupa UM. Pe doua
 * cereri primite pe 5 octombrie 2026 numarul ala nu e cantitatea:
 *  - SRU Craiova: „Cantitate | Cantitate AT | CANTITATE TOTALA”. Euristica lua
 *    prima coloana (32.199 m² din 64.379), adica jumatate din lucrare;
 *  - CET Constanta: „QTY. | Unit | Pcs. in Set | … | Price Unit (lei)”, cu UM
 *    dupa cantitate: lua pretul (5 lei) drept cantitate, pe fiecare rand.
 *
 * Regula: o singura coloana de cantitate in antet → ea; mai multe → cea cu
 * „total”. Cantitatea pe unitate („Cantitate / unitate”) nu e candidat. Unde
 * celula totalului e goala (SRU, r54 „idem DN300”: doar prima coloana), se
 * aduna celelalte coloane de cantitate, dar numai daca pe foaia asta totalul e
 * chiar suma lor pe toate randurile care le au pe toate. Altfel randul ramane pe
 * euristica.
 */
const RE_COL_CANTITATE = /^(?:cantit|cant\.?\b|qty|quantit|menge|anzahl)/i;
const RE_COL_PE_UNITATE = /unit|per\b|\/\s*buc/i;

export interface ColoaneCantitate {
  /** Coloana din care se citeste cantitatea. */
  coloana: number;
  /** Celelalte coloane de cantitate, daca totalul e suma lor (verificat pe foaie). */
  parti: number[];
}

export function coloaneCantitate(foaie: FoaieBruta): ColoaneCantitate | null {
  if (!foaie.antet) return null;
  const candidati: { col: number; eticheta: string }[] = [];
  let c = 0;
  for (const cel of foaie.antet.celule) {
    const t = typeof cel.v === "string" ? cel.v.trim() : "";
    if (RE_COL_CANTITATE.test(t) && !RE_COL_PE_UNITATE.test(t)) candidati.push({ col: c, eticheta: t });
    c += cel.span;
  }
  if (candidati.length === 0) {
    // „Pos | Description | Size | TOTAL” (Sun Plaza, N4): fără coloană numită cantitate,
    // „TOTAL” singur e cantitatea. Nu „Preț total”, „Total EUR”: doar cuvântul întreg.
    let k = 0;
    const total: number[] = [];
    for (const cel of foaie.antet.celule) {
      if (typeof cel.v === "string" && /^total$/i.test(cel.v.trim())) total.push(k);
      k += cel.span;
    }
    return total.length === 1 ? { coloana: total[0]!, parti: [] } : null;
  }
  if (candidati.length === 1) return { coloana: candidati[0]!.col, parti: [] };
  const totaluri = candidati.filter((x) => /total/i.test(x.eticheta));
  if (totaluri.length !== 1) return null;
  const coloana = totaluri[0]!.col;
  const parti = candidati.filter((x) => x.col !== coloana).map((x) => x.col);

  // Totalul e suma partilor? Pe fiecare rand care le are pe toate.
  const start = foaie.randuri.indexOf(foaie.antet) + 1;
  let verificate = 0;
  for (const r of foaie.randuri.slice(start)) {
    const t = numar(laColoana(r.celule, coloana));
    const p = parti.map((i) => numar(laColoana(r.celule, i)));
    if (t === undefined || p.some((x) => x === undefined)) continue;
    const suma = p.reduce<number>((s, x) => s + x!, 0);
    if (Math.abs(suma - t) > 0.01) return { coloana, parti: [] };
    verificate++;
  }
  return { coloana, parti: verificate > 0 ? parti : [] };
}

/** Cantitatea unui rand din coloanele de mai sus, sau undefined (ramane euristica). */
export function cantitateDinColoane(r: RandBrut, cc: ColoaneCantitate): number | undefined {
  const t = numar(laColoana(r.celule, cc.coloana));
  if (t !== undefined) return t;
  const p = cc.parti.map((i) => numar(laColoana(r.celule, i))).filter((x): x is number => x !== undefined);
  if (p.length > 0) return Math.round(p.reduce((s, x) => s + x, 0) * 1e6) / 1e6;
  // Un 0 scris in coloana de cantitate e cantitatea (SRU, „idem DN350 | m | 0”).
  // Lasat euristicii, randul lua numarul curent (15) drept metri.
  const zero = [cc.coloana, ...cc.parti].some((i) => laColoana(r.celule, i) === 0);
  return zero ? 0 : undefined;
}

/**
 * Dimensiunea scrisă singură în coloana ei: un număr simplu („100” sub „Size”, Sun
 * Plaza, N4 din demo-ul din 16 noiembrie 2026) e diametrul, deci intră în text ca
 * „Ø100”, ca regulile să-l citească. Restul („130/130” la un gol, „400x300”,
 * „Ø450 mm”) rămâne cum e scris.
 */
export function textDimensiune(v: string | number, dn = false): string {
  const t = String(v).trim();
  if (!/^\d{1,4}(?:[.,]\d+)?$/.test(t)) return t;
  // Sub un antet „DN” cifra e diametrul nominal (CET Constanța), nu exteriorul.
  return dn ? `DN${t.replace(",", ".")}` : `Ø${t.replace(",", ".")}`;
}

/**
 * Coloana de dimensiune din antet, fără model: „Size”, „Dimensiune”, „Diametru”,
 * „DN”, „Ø”. Nu „dimensiune gol” (Mătari): acolo e golul, cu regula lui.
 */
const RE_COL_DIMENSIUNE = /^(?:size|dimensiun|dimension|diametr|diameter|ø|dn\b|m[aă]rime)/i;

export function coloanaDimensiune(foaie: FoaieBruta): { col: number; dn: boolean } | null {
  if (!foaie.antet) return null;
  const gasite: { col: number; dn: boolean }[] = [];
  let c = 0;
  for (const cel of foaie.antet.celule) {
    const t = typeof cel.v === "string" ? cel.v.trim() : "";
    if (RE_COL_DIMENSIUNE.test(t) && !/gol|opening|wall/i.test(t)) gasite.push({ col: c, dn: /^dn\b/i.test(t) });
    c += cel.span;
  }
  return gasite.length === 1 ? gasite[0]! : null;
}

/**
 * Pune dimensiunea din coloana ei în textul rândurilor, pe foile fără mapare.
 * Doar numărul simplu și doar când textul nu-l are deja ca diametru.
 */
export function aplicaDimensiuneDinAntet(foaie: FoaieBruta): number {
  const d = coloanaDimensiune(foaie);
  if (d === null || !foaie.antet) return 0;
  let schimbate = 0;
  for (const r of foaie.randuri.slice(foaie.randuri.indexOf(foaie.antet) + 1)) {
    if (!r.linie) continue;
    const v = laColoana(r.celule, d.col);
    if (v === null || String(v).trim() === "") continue;
    const t = textDimensiune(v, d.dn);
    if (t === String(v).trim() || r.linie.text.includes(t)) continue;
    r.linie.text = `${r.linie.text} | ${t}`;
    schimbate++;
  }
  return schimbate;
}

/** Celula e goală de tot (nu un text, nu un număr). */
const golLa = (r: RandBrut, col: number): boolean => {
  const v = laColoana(r.celule, col);
  return v === null || String(v).trim() === "";
};

/** Pune cantitatea din antet pe randurile foii. Intoarce cate randuri s-au schimbat. */
export function aplicaCantitateDinAntet(foaie: FoaieBruta): number {
  const cc = coloaneCantitate(foaie);
  if (!cc || !foaie.antet) return 0;
  let schimbate = 0;
  for (const r of foaie.randuri.slice(foaie.randuri.indexOf(foaie.antet) + 1)) {
    if (!r.linie) continue;
    let q = cantitateDinColoane(r, cc);
    // Coloana de cantitate știută și celula goală: cantitatea e 0, nu numărul găsit de
    // euristică în altă coloană (Sun Plaza: „2 | Tubulatura … | m2 | ” ieșea 2 m², numărul
    // poziției; „Spiro … | 280 | ” ieșea 280 m, diametrul, 4.611,60 € care nu erau în cerere).
    // Rămâne poziție, cu 0, ca omul să scrie cantitatea (firma, 16 noiembrie: 0 e voie). Un
    // titlu fără niciun număr și fără UM rămâne titlu.
    if (q === undefined && golLa(r, cc.coloana) && (r.linie.um || r.linie.cantitate !== undefined)) q = 0;
    if (q === undefined || q === r.linie.cantitate) continue;
    r.linie.cantitate = q;
    schimbate++;
  }
  return schimbate;
}
