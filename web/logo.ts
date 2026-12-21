import { logoFirmei } from "./date/firme.js";
import type { LogoRegistru } from "./registru-oferta.js";

/**
 * Logo-ul firmei din `web/public`, ca base64 pentru Excel și PDF. Adresa e relativă
 * la pagină, deci merge și sub `/izorep/`, și pe server. Lipsă: documentul pleacă
 * fără logo, nu cade.
 */
async function logoBase64(fisier: string): Promise<string | null> {
  try {
    const r = await fetch(fisier);
    if (!r.ok) return null;
    const octeti = new Uint8Array(await r.arrayBuffer());
    let s = "";
    for (let i = 0; i < octeti.length; i += 0x8000) s += String.fromCharCode(...octeti.subarray(i, i + 0x8000));
    return btoa(s);
  } catch {
    return null;
  }
}

/** Sigla firmei emitente, după denumirea de pe antet, cum o primesc oferta, situația și recepția. */
export async function logoPentru(firma: string): Promise<LogoRegistru | undefined> {
  const logo = logoFirmei(firma);
  const base64 = logo ? await logoBase64(logo.fisier) : null;
  return logo && base64 ? { base64, latime: logo.latime, inaltime: logo.inaltime } : undefined;
}
