/**
 * Situatia de lucrari in formatul firmei (poza 2, primita pe 21 decembrie 2026;
 * D16, D18, plan v2, Faza 5): pe locul executiei („M03”, „CAMERA POMPE NCS”),
 * apoi pe tipul izolatiei, numerotat de la 1 in fiecare loc, cu cate un tabel pe
 * diametre: „22 | 25,68 | ml | 4 | 102,72”.
 *
 * Doar structura, fara Excel si fara PDF: `web/situatie.ts` si
 * `web/situatie-pdf.ts` scriu amandoua din ea, deci nu pot arata altceva.
 *
 * Tipul izolatiei si diametrul vin din amprenta pozitiei (`amprenta.ts`), nu din
 * text: clientul scrie „Di60”, „DN50” sau „ø60”, firma scrie randul din lista ei.
 * Ce n-are diametru (golurile la foc, tubulatura pe m², lucrarea in plus scrisa
 * de mana, planurile vechi) are un tabel cu denumirea in locul lui.
 */
import { randuriSituatie, type PlanSantier, type PozitiePlan, type Situatie } from "./situatii.js";
import { locCurat } from "./locuri.js";

export interface RandFormat {
  /** „ml”, „cot”, „robinet”: coloana UM a firmei spune piesa. */
  um: string;
  pretUnitar: number;
  cantitate: number;
  /** Exact, ca in oferta: se rotunjeste doar la afisare. */
  valoare: number;
}

/** O pozitie numerotata din tabel: un diametru cu piesele lui, sau o lucrare scrisa intreaga. */
export interface LinieFormat {
  nr: number;
  /** Diametrul din lista („114”) sau denumirea. */
  text: string;
  randuri: RandFormat[];
}

export interface GrupFormat {
  nr: number;
  titlu: string;
  coloana: "diametru" | "denumire";
  linii: LinieFormat[];
}

export interface LocFormat {
  /** null = nicio pozitie din situatie n-are loc, deci nu se scrie niciun titlu. */
  titlu: string | null;
  grupuri: GrupFormat[];
}

const NUME: Record<string, string> = {
  elastomer: "elastomer", vata_minerala: "vata minerala",
  tabla: "tabla de aluminiu", tabla_inox: "tabla de inox", pvc: "folie PVC",
};
const PROTECTII = new Set(["tabla", "tabla_inox", "pvc"]);
/** Ordinea pieselor sub un diametru, ca in poza: ml, cot, … robinet. */
const PIESE = ["ml", "manseta", "cot", "teu", "reductie", "robinet", "flansa"];

interface Citita { grup: string; titlu: string; diametru: number; piesa: string; dublu: boolean }

/** Ce spune amprenta: tipul izolatiei, diametrul, piesa. null = nu e o izolatie pe diametru. */
function citeste(poz: PozitiePlan): Citita | null {
  const [forma, straturi, marca] = (poz.amprenta ?? "").split("|");
  if (!forma || !straturi || forma === "goluri_foc") return null;
  const s = straturi.split("+").map((x) => x.split(":"));
  if (s.some((x) => x.length !== 3 || !NUME[x[0]!])) return null;
  const diametru = Number(s[0]![2]);
  if (!(diametru > 0)) return null;
  const izolatii = s.filter((x) => !PROTECTII.has(x[0]!))
    .map(([sistem, g]) => NUME[sistem!]! + (g === "-" ? "" : ` gr. ${g!.replace(".", ",")} mm`));
  const protectii = [...new Set(s.filter((x) => PROTECTII.has(x[0]!)).map((x) => NUME[x[0]!]!))];
  const titlu = izolatii.length === 0
    ? `Protectie conducte cu ${protectii.join(" si ")}`
    : `Izolatii conducte cu ${izolatii.join(" si ")}` + (protectii.length ? ` si protectie cu ${protectii.join(" si ")}` : "");
  return {
    grup: titlu, titlu: `${titlu} (material + manopera) :`, diametru,
    // Izolatia dreapta pe bucati sau pe m² ramane pe unitatea ei.
    piesa: forma !== "ml" ? forma : /^(m|ml|m\.? ?l\.?|metri)\.?$/i.test(poz.um.trim()) ? "ml" : poz.um, dublu: marca === "dublu",
  };
}

const cheie = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const exact = (n: number): number => Math.round(n * 10000) / 10000;
const FARA_LOC = "Fără loc precizat";

/**
 * Situatia pe locuri, tipuri si diametre; doar pozitiile cu ceva executat in
 * perioada. Locul e cel scris pe pozitie; nescris, capitolul cererii din care
 * vine. Aceeasi piesa pe acelasi diametru, cu acelasi pret, e un singur rand,
 * cu cantitatile adunate. `plan` e deja in moneda ofertei (`inMonedaPlanului`).
 */
export function formatSituatie(plan: PlanSantier, s: Situatie): LocFormat[] {
  interface G { rang: number; titlu: string; coloana: GrupFormat["coloana"]; linii: Map<string, { text: string; ordine: number; randuri: RandFormat[] }> }
  const locuri = new Map<string, { titlu: string; grupuri: Map<string, G> }>();
  for (const { poz, curent } of randuriSituatie(plan, s)) {
    if (!(curent > 0)) continue;
    const loc = locCurat(s.locuri?.[poz.nr]) || locCurat(poz.zona);
    const l = locuri.get(cheie(loc)) ?? { titlu: loc, grupuri: new Map<string, G>() };
    locuri.set(cheie(loc), l);

    const c = citeste(poz);
    const foc = !c && (poz.foc || (poz.amprenta ?? "").startsWith("goluri_foc|"));
    const kg = c ? c.grup : foc ? "foc" : "alte";
    const g: G = l.grupuri.get(kg) ?? {
      rang: c ? 0 : foc ? 1 : 2, titlu: c ? c.titlu : foc ? "Inchideri goluri la foc (material + manopera) :" : "Alte lucrari :",
      coloana: c ? "diametru" : "denumire", linii: new Map(),
    };
    l.grupuri.set(kg, g);

    const kl = c ? String(c.diametru) : `poz ${poz.nr}`;
    const linie = g.linii.get(kl) ?? {
      text: c ? String(c.diametru) : poz.denumire + (poz.peste ? " (lucrare în plus față de ofertă)" : ""),
      ordine: c ? c.diametru : poz.nr, randuri: [],
    };
    g.linii.set(kl, linie);

    const um = (c ? c.piesa : poz.um) + (c?.dublu ? " (preț dublu)" : "") + (c && poz.peste ? " (în plus)" : "");
    const acelasi = linie.randuri.find((r) => r.um === um && r.pretUnitar === poz.pretUnitar);
    if (acelasi) {
      acelasi.cantitate = Math.round((acelasi.cantitate + curent) * 1000) / 1000;
      acelasi.valoare = exact(acelasi.valoare + exact(poz.pretUnitar * curent));
    } else {
      linie.randuri.push({ um, pretUnitar: poz.pretUnitar, cantitate: curent, valoare: exact(poz.pretUnitar * curent) });
    }
  }

  const rang = (um: string): number => {
    const i = PIESE.indexOf(um.split(" (")[0]!);
    return i < 0 ? PIESE.length : i;
  };
  const ordonate = [...locuri.entries()].sort(([a], [b]) => Number(a === "") - Number(b === ""));
  return ordonate.map(([k, l]) => ({
    titlu: k !== "" ? l.titlu : ordonate.length > 1 ? FARA_LOC : null,
    // Izolatiile intai, in ordinea ofertei; apoi golurile la foc, apoi restul.
    grupuri: [...l.grupuri.values()]
      .sort((a, b) => a.rang - b.rang)
      .map((g, i) => ({
        nr: i + 1, titlu: g.titlu, coloana: g.coloana,
        linii: [...g.linii.values()].sort((a, b) => a.ordine - b.ordine)
          .map((x, j) => ({ nr: j + 1, text: x.text, randuri: [...x.randuri].sort((a, b) => rang(a.um) - rang(b.um)) })),
      })),
  }));
}
