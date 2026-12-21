/**
 * Avizul sau factura furnizorului, alese de om: fisierul pregatit de trimis si
 * citirea lui. Folosit la receptie, la factura unui aviz si la factura fara
 * comanda, ca verificarile (tipul, marimea) si mesajele sa fie aceleasi.
 */
import { CitireAviz } from "../src/stoc/aviz.js";
import { caDataUrl, micsoreaza, PlafonModel, rutaModel } from "./imagine.js";

export interface FisierAles { nume: string; dataUrl: string }

/** Fisierul gata de atasat (poza micsorata), sau de ce nu se poate folosi. */
export async function pregatesteFisier(f: File): Promise<FisierAles | { gresit: string }> {
  if (!f.type.startsWith("image/") && f.type !== "application/pdf") return { gresit: "Aici merg doar poze și PDF-uri." };
  if (f.size > 12 * 1024 * 1024 && f.type === "application/pdf") return { gresit: "PDF-ul e prea mare (peste 12 MB)." };
  return { nume: f.name, dataUrl: f.type === "application/pdf" ? await caDataUrl(f) : await micsoreaza(f) };
}

export async function citesteDocument(fisier: FisierAles): Promise<CitireAviz> {
  const r = await fetch(rutaModel("aviz"), {
    method: "POST", headers: { "Content-Type": "application/json", "X-Izorep": "1" },
    body: JSON.stringify({ fisier: fisier.dataUrl, nume: fisier.nume }), signal: AbortSignal.timeout(300_000),
  });
  const corp = (await r.json()) as unknown;
  const eroare = (corp as { eroare?: string }).eroare;
  if (r.status === 429 && eroare) throw new PlafonModel(eroare);
  if (!r.ok) throw new Error(eroare ?? `HTTP ${r.status}`);
  // Ce vine de la server trece prin aceeasi schema inca o data.
  return CitireAviz.parse(corp);
}

/** Mesajul pentru om: al plafonului zilnic asa cum e, altfel unul singur. */
export const mesajCitire = (e: unknown): string => (e instanceof PlafonModel ? e.message : "Documentul nu s-a putut citi.");
