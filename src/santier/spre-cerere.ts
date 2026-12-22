import { esteCutie, esteRectangular, type CampuriRand, type RandSantier } from "./agrega.js";

/**
 * Randurile confirmate, scrise ca liniile unei cereri de oferta.
 *
 * Nu construim o a doua cale de tarifare: textul de aici e scris in forma pe
 * care stratul determinist al importului o citeste complet, deci pozitiile
 * trec prin acelasi motor, aceeasi verificare si aceeasi oferta ca un Excel de
 * la client. `tests/santier.test.ts` tine asta adevarat pentru fiecare
 * combinatie de element si straturi.
 */
export interface LinieCerere {
  zona: string;
  text: string;
  um: "ml" | "buc";
  cantitate: number;
}

/** Semnul dupa care importul recunoaste pozitiile cu pret dublu. */
export const MARCA_PRET_DUBLU = "(pret dublu)";

const IZOLATIE: Record<NonNullable<CampuriRand["izolatie"]>, string> = {
  vata_minerala: "vata minerala",
  elastomer: "elastomer",
};

const JACHETA: Record<NonNullable<CampuriRand["jacheta"]>, string> = {
  aluminiu: "tabla de aluminiu",
  inox: "tabla inox",
  pvc: "manta PVC",
};

function straturi(r: CampuriRand): string {
  const iz = r.izolatie ? `${IZOLATIE[r.izolatie]}${r.grosime_mm !== null ? ` ${r.grosime_mm} mm` : ""}` : "";
  const ja = r.jacheta ? JACHETA[r.jacheta] : "";
  if (iz && ja) return `cu ${iz} si protectie cu ${ja}`;
  return `cu ${iz || ja}`;
}

function diametru(r: CampuriRand): string {
  // „tubulatura” face randul rectangular pentru import (`RE_RECTANGULAR`), iar
  // „500x300” sunt laturile pe care le citeste `mpPeMlRectangular`: pretul iese
  // pe m² pe metru, cu regula firmei, ca la un rand din oferta clientului.
  // Cutia: cuvantul („plenum”, „schimbator”) si cele trei laturi le citeste
  // `dimensiuniCutie`; pretul e suprafata cutiei × pretul pe m².
  if (esteCutie(r)) {
    const v = [r.diametru_valoare, r.latura_b_mm ?? null, r.latura_c_mm ?? null];
    const cuvant = r.element === "plenum" ? "cutie plenum" : "schimbator de caldura";
    return v.every((x) => x !== null) ? `${cuvant} ${v.join("x")}` : cuvant;
  }
  if (esteRectangular(r)) {
    const b = r.latura_b_mm ?? null;
    // „R=1,8 m” pe cot: importul il ia ca 1,8 metri din aceeasi tubulatura (`lungimeCot`).
    const R = r.element === "cot" && r.lungime_cot_m ? ` R=${String(r.lungime_cot_m).replace(".", ",")} m` : "";
    return `tubulatura rectangulara${r.diametru_valoare !== null && b !== null ? ` ${r.diametru_valoare}x${b}` : ""}${R}`;
  }
  if (r.diametru_valoare === null) return "";
  return r.diametru_tip === "DN" ? `DN${r.diametru_valoare}` : `ø${r.diametru_valoare}`;
}

/**
 * Capul randului, pe piesa. Fiecare piesa e scrisa cu cuvantul pe care importul
 * il citeste ca forma ei, deci primeste multiplicatorul ei din tabelul de
 * echivalenta. „Vana” se citeste „robinet”: aceeasi coloana, acelasi pret.
 */
const CASETA: Partial<Record<CampuriRand["element"], string>> = {
  robinet: "Caseta izolatie robinet",
  vana: "Caseta izolatie vana",
  flansa: "Caseta izolatie flansa",
  contor: "Caseta izolatie contor",
  pompa: "Caseta izolatie pompa",
  filtru: "Caseta izolatie filtru",
  reductie: "Reductie",
  alt: "Element",
};
const COADA: Partial<Record<CampuriRand["element"], string>> = {
  cot: " - COT", teu: " - TEU", manseta: " - MANSETA", distribuitor: " - DISTRIBUITOR",
};

/**
 * Coturile si teurile se scriu ca in Oferta 284, „… - COT": forma dupa liniuta
 * e cea pe care importul o ia inaintea UM-ului (`formaExplicitaDinText`).
 */
export function textRand(r: CampuriRand): string {
  const d = diametru(r);
  const s = straturi(r);
  // Pe tubulatura nu e „conducta”: „Izolatie tubulatura rectangulara 500x300 …”.
  const pe = esteRectangular(r) || esteCutie(r) ? "" : " conducta";
  const conducta = r.izolatie ? `Izolatie${pe}` : `Protectie${pe}`;
  const text = [CASETA[r.element] ?? conducta, d, s].filter(Boolean).join(" ") + (COADA[r.element] ?? "");
  return r.pret_dublu ? `${text} ${MARCA_PRET_DUBLU}` : text;
}

export function spreCerere(randuri: readonly RandSantier[]): LinieCerere[] {
  return randuri
    .filter((r) => r.cantitate > 0)
    .map((r) => ({ zona: r.zona, text: textRand(r), um: r.element === "ml" ? "ml" : "buc", cantitate: r.cantitate }));
}
