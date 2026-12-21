/**
 * Unde s-a executat fiecare pozitie dintr-o situatie (D16, plan v2, Faza 5):
 * „centrala”, „etajul 1”. Un text liber pe numarul pozitiei, tinut pe situatie
 * (coloana `locuri`, migrarea 0022), fiindca aceeasi pozitie din oferta se
 * executa luna asta la parter si luna viitoare la etaj.
 *
 * Se schimba cat situatia nu e aprobata; la aprobare raman cum au fost trimise.
 * Pur, fara I/O: aceleasi reguli in browser si pe server.
 */
import type { PlanSantier, Situatie } from "./situatii.js";

/** Cat de lung poate fi un loc: incape in celula din Excel si nu e o descriere. */
export const LUNGIME_LOC = 120;

/** Un loc cum se tine: fara spatii duble, taiat la lungime. Gol = "". */
export const locCurat = (t: unknown): string =>
  typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, LUNGIME_LOC).trim() : "";

/**
 * Locurile de pastrat pe o situatie: doar cele scrise, doar pe pozitiile cu
 * ceva executat. Un loc ramas pe o pozitie golita ar aparea in urmatoarea
 * modificare ca si cum s-ar fi lucrat acolo.
 */
export function locuriCurate(locuri: unknown, cantitati: Readonly<Record<number, number>>): Record<number, string> {
  const out: Record<number, string> = {};
  if (!locuri || typeof locuri !== "object") return out;
  for (const [nr, t] of Object.entries(locuri)) {
    const loc = locCurat(t);
    if (loc && /^\d+$/.test(nr) && (cantitati[Number(nr)] ?? 0) > 0) out[Number(nr)] = loc;
  }
  return out;
}

/** Situatia cu locurile curatate; fara niciunul, campul lipseste (ca pe situatiile vechi). */
export function cuLocuriCurate(s: Situatie): Situatie {
  const { locuri, ...rest } = s;
  const curate = locuriCurate(locuri, s.cantitati);
  return Object.keys(curate).length ? { ...rest, locuri: curate } : rest;
}

const cheie = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Propunerile din caseta „Unde s-a executat”: ce s-a scris deja in situatia
 * asta, apoi locurile situatiilor de dinainte, cele mai noi intai, apoi zonele
 * cererii (capitolele ofertei). Acelasi loc scris altfel („Etajul 1”, „etajul
 * 1”) apare o data.
 */
export function propuneriLocuri(plan: Pick<PlanSantier, "pozitii" | "situatii">, s?: Pick<Situatie, "id" | "locuri">, cate = 30): string[] {
  const vazute = new Set<string>();
  const out: string[] = [];
  const adauga = (t: unknown): void => {
    const loc = locCurat(t);
    if (!loc || vazute.has(cheie(loc)) || out.length >= cate) return;
    vazute.add(cheie(loc));
    out.push(loc);
  };
  Object.values(s?.locuri ?? {}).forEach(adauga);
  for (const v of [...plan.situatii].reverse()) if (v.id !== s?.id) Object.values(v.locuri ?? {}).forEach(adauga);
  plan.pozitii.forEach((p) => adauga(p.zona));
  return out;
}

/** Locurile unei situatii, o data fiecare, in ordinea pozitiilor: „centrala, etajul 1”. */
export const locuriPeScurt = (s: Pick<Situatie, "locuri">): string => {
  const vazute = new Map<string, string>();
  for (const l of Object.values(s.locuri ?? {})) if (!vazute.has(cheie(l))) vazute.set(cheie(l), l);
  return [...vazute.values()].join(", ");
};

/** Un loc in plus pe o pozitie care are deja unul: „parter, etajul 1”, fara dubluri. */
export function adaugaLoc(vechi: string | undefined, nou: string): string {
  const loc = locCurat(nou);
  const parti = (vechi ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!loc || parti.some((x) => cheie(x) === cheie(loc))) return parti.join(", ");
  return locCurat([...parti, loc].join(", "));
}
