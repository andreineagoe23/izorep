import { z } from "zod";

/**
 * Ce citeste modelul dintr-o poza cu notite de santier.
 *
 * Pe foaie, o linie arata asa: `ø60 (v.50 + Al) = 6 CT + 14 ml + 10 ml + 4 CT`.
 * Modelul NU aduna. Da cate un termen pentru fiecare cantitate scrisa (`6 CT`,
 * `14 ml`...), cu diametrul si straturile liniei din care face parte. Suma o
 * face codul, in `agrega.ts`: o adunare gresita de model ar arata ca o cifra
 * citita corect, iar omul n-ar avea cum s-o prinda.
 *
 * Aceeasi regula ca la import: schema mica si inchisa, domenii enumerate.
 */

export const IZOLATII = ["vata_minerala", "elastomer"] as const;
export const JACHETE = ["aluminiu", "inox", "pvc"] as const;
/**
 * Piesele din tabelul de echivalenta al listelor (D19, plan v2, Faza 5), nu doar
 * cele din carnetul Ecoterm: fiecare primeste multiplicatorul ei din motor
 * (`CAMP_MULTIPLICATOR` in `src/pricing/engine.ts`), prin textul din `spre-cerere.ts`.
 */
export const ELEMENTE = [
  "ml", "manseta", "cot", "teu", "reductie", "robinet", "vana", "flansa",
  "contor", "pompa", "filtru", "distribuitor",
  // Cutiile paralelipipedice (22 decembrie 2026): A × B × C, pe bucata.
  "plenum", "schimbator", "alt",
] as const;

export type Izolatie = (typeof IZOLATII)[number];
export type Jacheta = (typeof JACHETE)[number];
export type Element = (typeof ELEMENTE)[number];

export const TermenPoza = z.object({
  /**
   * Antetul zonei de deasupra, cum e scris: „A) Zona ...", „Soda 1". Null pe
   * termenii de deasupra primului antet: pagina continua locul paginii de
   * dinainte, iar locul il pune codul (`continuaLocurile`), nu modelul.
   */
  zona: z.string().nullable(),
  /** La tubulatura rectangulara: latura A, in mm. */
  diametru_valoare: z.number().nullable(),
  /**
   * `ø` = diametrul exterior al tevii, `DN` = diametrul nominal, `rectangular` =
   * tubulatura de ventilatie A × B („500/300”): n-are diametru, are doua laturi,
   * iar pretul e pe m² pe metru, ca in oferta (`mpPeMlRectangular`). Fara tipul
   * asta, „500/300 = 1,5” iesea „lipseste diametrul” si omul n-avea unde scrie B.
   */
  diametru_tip: z.enum(["exterior", "DN", "rectangular"]).nullable(),
  /**
   * Latura B a tubulaturii rectangulare, in mm; null pe teava rotunda. Modelul
   * il da mereu (schema stricta de mai jos), dar aici e optional: termenii scrisi
   * inainte de 22 decembrie 2026 nu-l au.
   */
  latura_b_mm: z.number().nullable().optional(),
  /** A treia latura (inaltimea) a unei cutii plenum / schimbator; null in rest. Optional: date vechi. */
  latura_c_mm: z.number().nullable().optional(),
  /**
   * „R=1,80” langa un cot de tubulatura rectangulara: lungimea cotului, in metri
   * (Adrian, 22 decembrie 2026: „la calcul ca 1,8 metri liniari”). Null in rest.
   */
  lungime_cot_m: z.number().nullable().optional(),
  /** null = fara izolatie, doar jacheta („doar Al"). */
  izolatie: z.enum(IZOLATII).nullable(),
  grosime_mm: z.number().nullable(),
  jacheta: z.enum(JACHETE).nullable(),
  element: z.enum(ELEMENTE),
  /** Cantitatea scrisa in dreptul termenului, nu suma. `1,50` -> 1.5. */
  cantitate: z.number(),
  /** `× 2` scris langa un grup incadrat; altfel 1. */
  multiplicator: z.number(),
  /**
   * „(pret dublu)" scris langa termen. Nu mai e coloana in tabel (D20), dar se
   * citeste in continuare: pe foaia clientului schimba pretul ofertei, iar o
   * citire care nu-l mai vede ar injumatati pretul pe tacute.
   */
  pret_dublu: z.boolean(),
  /** Exact ce scrie pe foaie pentru termenul asta: „6 CT", „1 ROB (pret dublu)". */
  text: z.string(),
  /** Cifra corectata peste alta, greu de citit, sau ghicita. */
  nesigur: z.boolean(),
});
export type TermenPoza = z.infer<typeof TermenPoza>;

/**
 * Un antet de loc de pe pagina („PARTER (VT 30)”, „ET 1 (VT 30)”), cu straturile
 * scrise in el; null unde antetul nu le scrie. Din el codul stie ce izolatie
 * continua pe paginile fara antet (`src/santier/pagini.ts`): pe carnetul lui
 * Adrian (22 decembrie 2026) doar prima pagina a fiecarui loc are antet.
 */
export const AntetPagina = z.object({
  zona: z.string(),
  izolatie: z.enum(IZOLATII).nullable(),
  grosime_mm: z.number().nullable(),
  jacheta: z.enum(JACHETE).nullable(),
});
export type AntetPagina = z.infer<typeof AntetPagina>;

export const RaspunsPoza = z.object({
  /**
   * Cifra incercuita din coltul paginii (①, ②…): ordinea paginilor. Null cand
   * nu e scrisa. Optional: citirile de dinainte de 22 decembrie 2026 n-o au.
   */
  numar_pagina: z.number().nullable().optional(),
  /** Anteturile de loc, in ordinea de pe pagina; gol = pagina continua locul de pe pagina de dinainte. */
  antete: z.array(AntetPagina).optional(),
  termeni: z.array(TermenPoza),
  /** Ce scrie pe pagina si nu e masuratoare: „se vor calcula preturi industriale". */
  note: z.array(z.string()),
});
export type RaspunsPoza = z.infer<typeof RaspunsPoza>;

/** Acelasi contract, pentru structured outputs: strict, totul in `required`. */
export const JSON_SCHEMA_POZA = {
  name: "notite_santier",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["numar_pagina", "antete", "termeni", "note"],
    properties: {
      numar_pagina: { type: ["number", "null"] },
      antete: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["zona", "izolatie", "grosime_mm", "jacheta"],
          properties: {
            zona: { type: "string" },
            izolatie: { type: ["string", "null"], enum: [...IZOLATII, null] },
            grosime_mm: { type: ["number", "null"] },
            jacheta: { type: ["string", "null"], enum: [...JACHETE, null] },
          },
        },
      },
      termeni: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "zona", "diametru_valoare", "diametru_tip", "latura_b_mm", "latura_c_mm", "lungime_cot_m", "izolatie", "grosime_mm", "jacheta",
            "element", "cantitate", "multiplicator", "pret_dublu", "text", "nesigur",
          ],
          properties: {
            zona: { type: ["string", "null"] },
            diametru_valoare: { type: ["number", "null"] },
            diametru_tip: { type: ["string", "null"], enum: ["exterior", "DN", "rectangular", null] },
            latura_b_mm: { type: ["number", "null"] },
            latura_c_mm: { type: ["number", "null"] },
            lungime_cot_m: { type: ["number", "null"] },
            izolatie: { type: ["string", "null"], enum: [...IZOLATII, null] },
            grosime_mm: { type: ["number", "null"] },
            jacheta: { type: ["string", "null"], enum: [...JACHETE, null] },
            element: { type: "string", enum: [...ELEMENTE] },
            cantitate: { type: "number" },
            multiplicator: { type: "number" },
            pret_dublu: { type: "boolean" },
            text: { type: "string" },
            nesigur: { type: "boolean" },
          },
        },
      },
      note: { type: "array", items: { type: "string" } },
    },
  },
} as const;
