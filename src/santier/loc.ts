/**
 * Numele locului scris in carnet, adus la aceeasi forma: „PARTER”, „Parter”,
 * „P” sunt parterul; „ET 1”, „ET1”, „ETAJ 1”, „Et. 1”, „E1” sunt etajul 1
 * (Adrian, 22 decembrie 2026: dupa sapte pagini de parter mai apare o pagina
 * de etaj 1, si trebuie sa se adune cu etajul 1 de la inceput).
 *
 * Ce se scoate: straturile din paranteza („(VT 30)”), care sunt ale randurilor,
 * nu ale locului, si numele proiectului din fata unui etaj („PROMENADA AMERO /
 * PARTER”): proiectul e santierul, nu locul. Un nume care nu e etaj („A) Zona
 * Amaschelo”, „SODA 1”) ramane cum e scris, doar fara spatii duble.
 *
 * Pur, fara I/O: acelasi loc in browser, in teste si in potrivirea pe plan.
 */

/** O paranteza cu straturi: vata, elastomer, tabla, „VT 30”, „doar Al”, grosimi in mm. */
const PARANTEZA_STRATURI = /\(([^()]*)\)/g;
const SUNT_STRATURI = /\b(?:vt|vm|v\s*\.?\s*\d+|vata|elastomer|al|alu|aluminiu|inox|pvc|tabla|doar|izolat\w*)\b|\d\s*mm\b/i;

const faraDiacritice = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "");

const ROMANE: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

/** Etajul, subsolul, parterul... recunoscute in text; null cand textul nu numeste un nivel al cladirii. */
function nivel(t: string): string | null {
  const s = faraDiacritice(t).toLowerCase();
  const gasite = new Set<string>();
  for (const m of s.matchAll(/\b(?:etaj(?:ul)?|et)\s*\.?\s*(\d{1,2}|[ivx]{1,4})\b/g)) {
    const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : ROMANE[m[1]!];
    if (n) gasite.add(`Etaj ${n}`);
  }
  // „E1”, „E 2”: doar urmat de cifra, ca „e” dintr-un cuvant sa nu fie etaj.
  for (const m of s.matchAll(/(?<![\p{L}\d])e\s*(\d{1,2})(?![\p{L}\d])/gu)) gasite.add(`Etaj ${Number(m[1])}`);
  for (const m of s.matchAll(/\bsubsol(?:ul)?\s*(\d)?\b/g)) gasite.add(m[1] ? `Subsol ${m[1]}` : "Subsol");
  if (/\bparter(?:ul)?\b/.test(s)) gasite.add("Parter");
  // „P” singur (sau dupa proiect, „AMERO / P”) e parterul; „P+4” nu e un loc.
  if (s.split(/\s\/\s/).some((x) => x.trim() === "p")) gasite.add("Parter");
  if (/\bdemisol\b/.test(s)) gasite.add("Demisol");
  if (/\bmansard[ae]?\b/.test(s)) gasite.add("Mansardă");
  if (/\bterasa\b/.test(s)) gasite.add("Terasă");
  if (/\bacoperis\b/.test(s)) gasite.add("Acoperiș");
  // Doua niveluri pe acelasi antet („Parter + Etaj 1”) nu sunt unul singur: ramane textul.
  return gasite.size === 1 ? [...gasite][0]! : null;
}

/** Locul cum se arata si cum se tine pe rand. Gol = "" (randul e „Fără zonă”). */
export function numeLoc(text: string | null | undefined): string {
  if (!text) return "";
  const fara = text.replace(PARANTEZA_STRATURI, (tot, din: string) => (SUNT_STRATURI.test(faraDiacritice(din)) ? " " : tot));
  const curat = fara.replace(/\s+/g, " ").replace(/^[\s:–-]+|[\s:–-]+$/g, "").trim();
  if (!curat) return "";
  const n = nivel(curat);
  if (n) return n;
  // Proiectul din fata locului: „PROMENADA AMERO / ZONA A” e zona A.
  const parti = curat.split(/\s\/\s/);
  return (parti.at(-1) ?? curat).trim();
}

/** Cheia pe care se unesc locurile: fara diacritice, litere mici. */
export const cheieLoc = (text: string | null | undefined): string =>
  faraDiacritice(numeLoc(text)).toLowerCase();
