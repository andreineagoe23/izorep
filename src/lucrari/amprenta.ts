import { dimensiuniCutie, dimensiuniRectangulare, lungimeCot, type LinieProcesata } from "../import/nucleu.js";
import { MARCA_PRET_DUBLU } from "../santier/spre-cerere.js";

/**
 * „Vana” si „robinet” sunt aceeasi coloana din tabelul de echivalenta, deci
 * acelasi pret, iar regulile importului citesc amandoua „robinet”; modelul scrie
 * uneori „vana”. Fara asta, vana din carnet n-ar cadea pe vana din oferta.
 * Se aplica si pe amprentele deja tinute in planuri.
 */
const formaComuna = (a: string): string => a.replace(/^vana\|/, "robinet|");
export const aceeasiLucrare = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && formaComuna(a) === formaComuna(b);

/**
 * Tubulatura rectangulara in metri n-are diametru, deci straturile ei au randul
 * 0 in lista: fara laturi, 500 × 300 si 1000 × 600 cu aceeasi vata ar fi fost
 * aceeasi pozitie. Cea mare intai: 300 × 500 din carnet e 500 × 300 din oferta.
 * Doar unde pretul e chiar pe A × B (`suprafata_mp`); in m² laturile nu intra in pret.
 */
function laturi(l: LinieProcesata): string {
  if (!l.pret || !("suprafata_mp" in l.pret) || l.pret.suprafata_mp === undefined || l.extras.forma === "mp") return "";
  // Cutia: cele trei laturi, de la cea mare; cotul: si R, alt R e alta piesa.
  const c = dimensiuniCutie(l.bruta.text);
  if (c) return `|box:${[...c].sort((x, y) => y - x).join("x")}`;
  const d = dimensiuniRectangulare(l.extras, l.bruta.text);
  if (!d?.a || !d.b) return "";
  const R = l.extras.forma === "cot" ? lungimeCot(l.bruta.text) : null;
  return `|rect:${Math.max(d.a, d.b)}x${Math.min(d.a, d.b)}${R !== null ? `|R:${R}` : ""}`;
}

/**
 * Ce e aceeasi lucrare, indiferent cum a fost scrisa. Null = linia nu e
 * izolatie sau n-are din ce sa se compare (fara pret din liste). „Pret dublu”
 * din carnet e alta pozitie, cu alt pret, desi materialul e acelasi.
 */
export function amprenta(l: LinieProcesata): string | null {
  if (l.extras.sistem === null || !l.pret) return null;
  if ("straturi" in l.pret && l.pret.straturi.length > 0) {
    const straturi = l.pret.straturi
      .map((s) => `${s.sistem}:${s.grosime_mm ?? "-"}:${s.rand_lista || Math.round(s.diametru_geometric)}`)
      .join("+");
    return formaComuna(`${l.extras.forma ?? "ml"}|${straturi}${laturi(l)}${l.bruta.text.includes(MARCA_PRET_DUBLU) ? "|dublu" : ""}`);
  }
  if (l.extras.sistem === "goluri_foc") {
    const e = l.extras;
    return `goluri_foc|${e.diametru_valoare ?? "-"}|${e.gol_latime_mm ?? "-"}x${e.gol_inaltime_mm ?? "-"}`;
  }
  return null;
}
