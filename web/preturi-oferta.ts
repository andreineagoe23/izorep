/**
 * Prețurile din oferta salvată, față de listele de azi (plan v2, Faza 8). Pur.
 *
 * O cerere redeschisă se tarifează din nou, pe listele de acum. Cât listele stăteau
 * în cod, asta nu muta nimic; de când le schimbă firma din Setări, un preț
 * schimbat între trimiterea ofertei și „Clientul a acceptat” ar fi ajuns în planul
 * șantierului, deci pe situații și pe factură, în locul celui acceptat.
 */
import type { LinieProcesata } from "../src/import/nucleu.js";
import type { LinieExtrasa } from "../src/import/schema.js";
import { bani } from "../src/pricing/engine.js";
import { DESTINATII, type CatalogActiv, type Destinatie, type VersiuneLista } from "../src/pricing/lists.js";
import type { ListaConlit } from "../src/pricing/conlit.js";
import type { ListaPirorock } from "../src/pricing/pirorock.js";
import type { MotivVerificare, SistemMatrice } from "../src/pricing/types.js";
import { imparte, type CerereOferta } from "./oferta.js";
import { MATERIAL } from "./import/text.js";
import { SEGMENT } from "./import/vizual.js";

const eManual = (l: LinieProcesata): boolean => Boolean(l.pret && "manual" in l.pret && l.pret.manual);

/** Ce hotărăște prețul din listă: aceeași poziție, scrisă la fel. Ordinea câmpurilor din bază nu contează. */
const pozitia = (l: LinieProcesata): string => {
  const e: LinieExtrasa = l.extras;
  return JSON.stringify([
    l.bruta.text, e.sistem, e.diametru_valoare, e.diametru_tip, e.grosime_mm, e.forma, e.gol_latime_mm, e.gol_inaltime_mm,
    e.straturi_extra.map((s) => [s.sistem, s.grosime_mm]),
  ]);
};

/**
 * Liniile cererii, cu prețul copiat din oferta salvată unde poziția e aceeași și
 * prețul venea din listă. Ce a schimbat omul după ofertă (poziția, prețul pus de
 * mână, tipul ofertei) rămâne cum e acum; cantitatea e mereu cea de acum.
 */
export function cuPreturileOfertei(linii: LinieProcesata[], destinatie: Destinatie, salvata: CerereOferta | null): LinieProcesata[] {
  if (!salvata?.linii?.length || salvata.provenienta.destinatie !== destinatie) return linii;
  const trimise = new Map(imparte(salvata.linii).oferta.filter((l) => !eManual(l)).map((l) => [l.extras.index, l]));
  return linii.map((l) => {
    const v = trimise.get(l.extras.index);
    if (!v?.pret || eManual(l) || pozitia(v) !== pozitia(l) || l.pret?.pret_unitar === v.pret.pret_unitar) return l;
    const cantitate = l.pret?.cantitate ?? v.pret.cantitate;
    const { eroare: _e, codEroare: _c, ...rest } = l;
    return { ...rest, necesitaValidare: false, pret: { ...v.pret, cantitate, total: bani(v.pret.pret_unitar * cantitate) } } as LinieProcesata;
  });
}

/** O listă din care s-au luat prețuri, cum o ține oferta. */
export interface ListaFolosita extends Omit<VersiuneLista, "sistem"> {
  /** `protectie_foc` = lista Conlit, `protectie_foc_pirorock` = lista Pirorock, cu `cand` = ziua de la care se aplică. */
  sistem: VersiuneLista["sistem"] | "protectie_foc" | "protectie_foc_pirorock";
}

/** Prețul s-a luat și din lista altui tip de ofertă: se scriu toate listele materialului. */
const DIN_ALTE_LISTE = new Set<MotivVerificare>(["segment_diferit", "mp_din_celalalt_segment", "celula_din_rezidential", "grosime_apropiata"]);

/**
 * Din ce versiuni de liste vin prețurile ofertei. Catalogul vine ca argument: cel
 * cu care s-au calculat liniile, nu cel de acum (un coleg poate schimba o listă
 * chiar înainte de „Descarcă oferta”).
 */
export function listeleFolosite(
  linii: LinieProcesata[], destinatie: Destinatie, c: CatalogActiv, conlit: ListaConlit, pirorock?: ListaPirorock,
): ListaFolosita[] {
  const perechi = new Set<string>();
  let cuConlit = false;
  let cuPirorock = false;
  for (const l of imparte(linii).oferta) {
    if (!l.pret || eManual(l)) continue;
    const motive = l.pret.motiveDeVerificat ?? [];
    if (motive.includes("protectie_foc")) { cuConlit = true; continue; }
    if (motive.includes("protectie_foc_pirorock")) { cuPirorock = true; continue; }
    if (!("straturi" in l.pret)) { perechi.add("goluri_foc|rezidential"); continue; }
    for (const s of l.pret.straturi) {
      if (!s.inclus) continue;
      const sistem = s.sistem as SistemMatrice;
      const are = DESTINATII.filter((d) => c.peDestinatie[d][sistem]);
      const luate = motive.some((m) => DIN_ALTE_LISTE.has(m)) ? are : [are.includes(destinatie) ? destinatie : are[0]!];
      for (const d of luate) perechi.add(`${sistem}|${d}`);
    }
  }
  const out: ListaFolosita[] = [...perechi].sort().map((k) => {
    const [sistem, d] = k.split("|") as [VersiuneLista["sistem"], Destinatie];
    return c.versiuni.find((v) => v.sistem === sistem && v.destinatie === d)
      ?? { sistem, destinatie: d, versiune: null, cand: null, cine: null };
  });
  if (cuConlit) out.push({ sistem: "protectie_foc", destinatie: "rezidential", versiune: null, cand: conlit.implicita ? null : conlit.valabil, cine: null });
  // Un pret Pirorock vine doar dintr-o lista scrisa de firma: cea de pornire e goala.
  if (cuPirorock) out.push({ sistem: "protectie_foc_pirorock", destinatie: "rezidential", versiune: null, cand: pirorock && !pirorock.implicita ? pirorock.valabil : null, cine: null });
  return out;
}

/** „Elastomer, rezidențială: lista de pornire”, pentru foaia „Pentru noi” a ofertei. */
export function numeListaFolosita(l: ListaFolosita): string {
  const de = l.cand === null ? "lista de pornire"
    : l.sistem === "protectie_foc" || l.sistem === "protectie_foc_pirorock" ? `prețurile de la ${l.cand.split("-").reverse().join(".")}`
    : `versiunea din ${candScris(l.cand)}${l.cine ? `, de ${l.cine}` : ""}`;
  return l.sistem === "protectie_foc" ? `Conlit: ${de}`
    : l.sistem === "protectie_foc_pirorock" ? `Pirorock (Techrock): ${de}`
    : l.sistem === "goluri_foc" ? `Închideri de goluri la foc: ${de}`
    : `${MATERIAL[l.sistem]}, ${SEGMENT[l.destinatie]}: ${de}`;
}

/** „21.12.2026, 14:05”, ora României oriunde s-ar deschide. */
export const candScris = (iso: string): string => new Date(iso).toLocaleString("ro-RO", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest",
});
