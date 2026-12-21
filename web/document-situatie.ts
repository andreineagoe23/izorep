/**
 * Ce scrie pe situația de lucrări, înainte de Excel sau PDF: antetul firmei,
 * titlul, tabelele pe locuri (`src/lucrari/format-situatie.ts`), totalurile și
 * semnăturile, în formatul din poza 2. `web/situatie.ts` (Excel) și
 * `web/situatie-pdf.ts` (PDF) o desenează, fiecare în felul lui.
 *
 * Pentru aprobare nu există niciun preț aici, deci nu are cum să scape unul în
 * fișier; recepția are coloanele cu bani și totalurile.
 */
import { formatSituatie, type LocFormat, type RandFormat } from "../src/lucrari/format-situatie.js";
import { inMonedaPlanului, simbolPlan, totalSituatie, type PlanSantier, type Situatie } from "../src/lucrari/situatii.js";
import { dateFirmei } from "./date/firme.js";

export type FelSituatie = "aprobare" | "receptie";

export interface ColoanaSituatie {
  titlu: string;
  /** Lățimea, în părți; prima dată e „Diametru Ø” sau „Denumire”. */
  latime: number;
  bani?: true;
  valoare(r: RandFormat): string | number;
}

export interface DocumentSituatie {
  firma: string;
  /** Rândurile de sub logo. */
  dateFirma: readonly string[];
  titlu: string;
  detalii: string[];
  locuri: LocFormat[];
  /** Coloanele de după „Nr. crt.” și „Diametru Ø” / „Denumire”. */
  coloane: ColoanaSituatie[];
  totaluri: { eticheta: string; valoare: number }[];
  semnaturi: [string, string][];
}

export const ziRo = (iso: string): string =>
  new Date(iso).toLocaleDateString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Bucharest" });

export const numeColoana = (c: "diametru" | "denumire"): string => (c === "diametru" ? "Diametru Ø" : "Denumire");

export function documentSituatie(planOferta: PlanSantier, s: Situatie, fel: FelSituatie): DocumentSituatie {
  // În moneda ofertei: la o ofertă în lei, prețurile unitare în lei la cursul ei, ca în oferta trimisă.
  const plan = inMonedaPlanului(planOferta);
  const receptie = fel === "receptie";
  const moneda = simbolPlan(plan) === "lei" ? "Lei" : "Euro";
  const um: ColoanaSituatie = { titlu: "UM", latime: 14, valoare: (r) => r.um };
  const cantitate: ColoanaSituatie = { titlu: "Cantitate", latime: 13, valoare: (r) => r.cantitate };

  const totaluri: DocumentSituatie["totaluri"] = [];
  if (receptie) {
    const { curent, cumulat } = totalSituatie(plan, s);
    totaluri.push({ eticheta: "TOTAL LUCRARI (fara TVA)", valoare: curent.lucrari });
    if (plan.adaosFocProcent > 0) totaluri.push({ eticheta: `ADAOS INCHIDERI GOLURI LA FOC ${plan.adaosFocProcent} %`, valoare: curent.adaosFoc });
    if (plan.discountProcent > 0) totaluri.push({ eticheta: `DISCOUNT ${plan.discountProcent} %`, valoare: curent.discount });
    if (totaluri.length > 1) totaluri.push({ eticheta: "TOTAL DE FACTURAT (fara TVA)", valoare: curent.total });
    if (s.nr > 1) totaluri.push({ eticheta: `TOTAL CUMULAT, SITUATIILE 1 - ${s.nr} (fara TVA)`, valoare: cumulat.total });
  }

  return {
    firma: plan.firma,
    dateFirma: dateFirmei(plan.firma),
    titlu: `SITUATIE DE LUCRARI NR. ${s.nr} / ${ziRo(s.data)}${receptie ? " - RECEPTIE" : " - SPRE APROBARE"}`,
    detalii: [
      `Beneficiar : ${plan.client}`,
      `Obiectiv : ${plan.denumire}`,
      plan.oferta ? `Conform ofertei ${plan.oferta}` : `Conform ofertei din ${plan.fisier}`,
      ...(receptie && moneda === "Lei"
        ? [`Prețuri în lei, la cursul ofertei de ${String(plan.curs).replace(".", ",")} lei/euro${plan.dataCurs ? ` din ${plan.dataCurs}` : ""}`] : []),
      ...(receptie && s.aprobata ? [`Aprobată de beneficiar pe ${ziRo(s.aprobata)}`] : []),
      ...(s.nota ? [s.nota] : []),
    ],
    locuri: formatSituatie(plan, s),
    coloane: receptie
      ? [
        { titlu: `Pret unitar ${moneda} /elem`, latime: 14, bani: true, valoare: (r) => r.pretUnitar }, um, cantitate,
        { titlu: `Pret total ${moneda}`, latime: 17, bani: true, valoare: (r) => r.valoare },
      ]
      : [um, cantitate],
    totaluri,
    semnaturi: [
      ["Întocmit (executant)", plan.firma],
      [receptie ? "Beneficiar" : "Aprobat (beneficiar / șef de lucrări)", "Nume, semnătură, data"],
    ],
  };
}
