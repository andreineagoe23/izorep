/**
 * De unde vine o listă din `lista_preturi.sursa`: din fișierele aplicației
 * (`db:seed`) sau scrisă de firmă în Setări. După asta știe `db:seed` ce are voie
 * să refacă, iar serverul ce versiuni sunt ale omului.
 */
import { and, notInArray, sql, type SQL } from "drizzle-orm";
import { SISTEM_CONLIT } from "../pricing/conlit.js";
import { SISTEM_PIROROCK } from "../pricing/pirorock.js";
import { listaPreturi } from "./schema.js";

export const SURSA_FISIERE = "data/price-lists/";
export const SURSA_OM = "scrisă în aplicație";
/** Tot a omului: o versiune veche, pusă la loc. */
export const SURSA_LA_LOC = "scrisă în aplicație, dintr-o versiune mai veche";

export const dinFisiere = (sursa: string | null): boolean => sursa?.startsWith(SURSA_FISIERE) ?? false;

/** Materialul și tipul de ofertă, ca o singură cheie. */
export const pereche = (sistem: string, destinatie: string): string => `${sistem}|${destinatie}`;

/**
 * Rândurile pe care `db:seed` le reface: listele la care firma n-a scris nimic.
 * Una schimbată de om rămâne cu toate versiunile ei, și cu cea de pornire, care
 * se poate pune la loc. Listele Conlit și Pirorock sunt mereu ale firmei.
 */
export const refacuteDeSeed = (): SQL => and(
  notInArray(listaPreturi.sistem, [SISTEM_CONLIT, SISTEM_PIROROCK]),
  sql`not exists (select 1 from lista_preturi as a_omului
    where a_omului.tenant_id = ${listaPreturi.tenantId} and a_omului.sistem = ${listaPreturi.sistem}
      and a_omului.destinatie = ${listaPreturi.destinatie} and a_omului.sursa like ${`${SURSA_OM}%`})`,
)!;
