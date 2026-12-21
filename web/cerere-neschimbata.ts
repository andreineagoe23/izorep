/**
 * Are cererea ceva nou față de ce e deja salvat? (21 decembrie 2026, proba pe Render.)
 *
 * Importul se salvează la fiecare retarifare, deci și la simpla deschidere. Pe server
 * asta urca versiunea cererii: colegul care o avea deschisă primea 409 la prima lui
 * schimbare și banda „a salvat cererea”, deși nimeni nu schimbase nimic.
 *
 * Comparația e pe conținut, nu pe text: baza (`jsonb`) întoarce cheile în altă ordine
 * și fără `undefined`, iar valoarea o ține la două zecimale.
 */
const DOAR_PE_SERVER = new Set(["versiune", "fisier"]);

function canonic(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonic);
  if (v === null || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canonic(x)]));
}

const camp = (o: Record<string, unknown>, k: string): string => {
  const v = o[k];
  return JSON.stringify(k === "valoare" ? Number(v).toFixed(2) : canonic(v) ?? null);
};

export function aceeasiCerere(noua: object, salvata: object): boolean {
  const a = noua as Record<string, unknown>;
  const b = salvata as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .every((k) => DOAR_PE_SERVER.has(k) || camp(a, k) === camp(b, k));
}
