/**
 * Plan v2, Faza 3 (D11): oferta în lei. Prețul unitar în lei = prețul în euro ×
 * curs, rotunjit la ban; valoarea = preț unitar × cantitate, exactă; totalul,
 * adaosul de foc și discountul se socotesc în lei, ca în Excelul firmei. Oferta
 * ține moneda, cursul și ziua lui; planul de șantier le ia de la ea, iar
 * situațiile și recepția ies în lei la cursul ofertei.
 */
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { CLIENTI, cuClienti } from "./conditii.js";
import { bani } from "../src/pricing/engine.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import type { LinieProcesata } from "../src/import/nucleu.js";
import {
  cuMoneda, imparte, inLei, numeMoneda, planDinOferta, simbolMoneda, totalOferta, valoareInMoneda, valoareLinie, valoareOferta,
  type AntetOferta, type CerereOferta,
} from "../web/oferta.js";
import { documentOferta, NOTA, notaLei } from "../web/document-oferta.js";
import { registruOferta } from "../web/registru-oferta.js";
import { inMonedaPlanului, simbolPlan, situatieNoua, totalSituatie, valoareOferta as valoarePlan } from "../src/lucrari/situatii.js";
import { registruSituatie } from "../web/situatie.js";
import { exportPeEcran } from "../web/import/oferta-vizual.js";
import { ajutorCurs, cursScris, ecranOferta, simbolAntet, type OptiuniOferta } from "../web/import/vizual.js";

const CURS = 4.9771;
const ANTET: AntetOferta = {
  serie: "RAD", numar: "284", data: "27.05.2026", persoana: "Vlad Emil", client: "Grup Energoinstal SA",
  obiectiv: "TRANSAVIA ALBA-IULIA", firma: "RADOIA ISOLIRUNG SRL", localitate: "PALTINIS",
};
const LEI: Partial<AntetOferta> = { moneda: "RON", curs: CURS, dataCurs: "21.12.2026" };
const cerere = (linii: LinieProcesata[], antet: Partial<AntetOferta> = {}): CerereOferta => ({
  linii, antet: { ...ANTET, ...antet },
  provenienta: { generatLa: "2026-12-21T10:00:00.000Z", destinatie: "rezidential", model: null, sesiune: "s", fisierSursa: "transavia.xlsx" },
});

/** O linie cu preț, cât îi trebuie lui `cuMoneda` și totalului. */
const linie = (i: number, pret: number, cantitate: number): LinieProcesata => ({
  bruta: { foaie: "F", rand: i + 1, text: `poz ${i}` },
  extras: { index: i, sistem: "vata_minerala" },
  pret: { pret_unitar: pret, cantitate, total: bani(pret * cantitate), moneda: "EUR" },
  necesitaValidare: false,
} as unknown as LinieProcesata);

describe("cuMoneda: rotunjirea", () => {
  it("prețul unitar în lei rotunjit la ban; valoarea exactă; totalul rotunjit o dată", () => {
    const linii = [linie(0, 25.68, 187.5), linie(1, 7.9, 3.5), linie(2, 143.81, 1)];
    const lei = cuMoneda(linii, { moneda: "RON", curs: CURS });
    // 25,68 × 4,9771 = 127,812… → 127,81; 7,90 × 4,9771 = 39,319… → 39,32; 143,81 × 4,9771 = 715,756… → 715,76.
    expect(lei.map((l) => l.pret!.pret_unitar)).toEqual([127.81, 39.32, 715.76]);
    // Valoarea liniei e prețul unitar în lei × cantitatea, neatinsă de rotunjire.
    expect(lei.map((l) => valoareLinie(l))).toEqual([127.81 * 187.5, 39.32 * 3.5, 715.76]);
    // Totalul: suma valorilor exacte, rotunjită o singură dată.
    expect(totalOferta(lei)).toBe(bani(127.81 * 187.5 + 39.32 * 3.5 + 715.76));
    expect(totalOferta(lei)).not.toBe(bani(totalOferta(linii) * CURS));
  });

  it("euro, sau lei fără curs bun: aceleași linii, în euro", () => {
    const linii = [linie(0, 10, 2)];
    expect(cuMoneda(linii, {})).toBe(linii);
    expect(cuMoneda(linii, { moneda: "EUR", curs: CURS })).toBe(linii);
    expect(cuMoneda(linii, { moneda: "RON" })).toBe(linii);
    expect(cuMoneda(linii, { moneda: "RON", curs: 0 })).toBe(linii);
    expect(inLei({ moneda: "RON", curs: Number.NaN })).toBe(false);
    expect([simbolMoneda({ moneda: "RON" }), numeMoneda({ moneda: "RON", curs: CURS })]).toEqual(["€", "Lei"]);
  });
});

describe("TRANSAVIA în lei, la 4,9771", () => {
  /** Cererea TRANSAVIA cu distribuitorul confirmat de om (2.296,70 €), ca Oferta 284. */
  const transavia = async (): Promise<LinieProcesata[]> => {
    const cale = `${CLIENTI}/cerere-de-oferta-transavia-abur.xlsx`;
    const f = await importaFisier(cale, { faraModel: true, stoc: stocInMemorie() });
    const distribuitor = f.linii.find((l) => /DISTRIBUITOR ABUR/.test(l.bruta.text))!;
    const c = await importaFisier(cale, {
      faraModel: true, stoc: stocInMemorie(), preturiManuale: new Map([[distribuitor.extras.index, 2296.70]]),
    });
    return c.linii.map((l) => (l.pret ? { ...l, necesitaValidare: false } : l));
  };

  /** Socotit separat de `cuMoneda`: fiecare preț × curs la ban, apoi suma valorilor, rotunjită o dată. */
  const independent = (linii: LinieProcesata[], discount = 0): number => {
    const oferta = imparte(linii).oferta;
    const total = bani(oferta.reduce((s, l) => s + bani(l.pret!.pret_unitar * CURS) * l.pret!.cantitate, 0));
    return bani(total - bani(total * discount / 100));
  };

  cuClienti("euro 94.575,06 €; lei cu și fără discountul de 3 %, ca socoteala pe rând", async () => {
    const linii = await transavia();
    expect(valoareInMoneda(cerere(linii))).toEqual({ valoare: 94575.06, moneda: "EUR" });
    const fara = valoareInMoneda(cerere(linii, LEI));
    expect(fara.moneda).toBe("RON");
    expect(fara.valoare).toBe(independent(linii));
    expect(fara.valoare).toBe(470706.16);
    const cu = valoareInMoneda(cerere(linii, { ...LEI, discountProcent: 3 }));
    expect(cu.valoare).toBe(independent(linii, 3));
    expect(cu.valoare).toBe(456584.98);
    // Valoarea din bază rămâne în euro, oricare ar fi moneda.
    expect(valoareOferta(cerere(linii, { ...LEI, discountProcent: 3 })).valoare).toBe(91737.81);

    // Documentul: aceleași sume, nota în lei cu cursul și ziua lui.
    const d = documentOferta(cerere(linii, { ...LEI, discountProcent: 3 }));
    expect(d.totalGeneral).toBe(456584.98);
    expect(d.note[0]).toBe(notaLei(CURS, "21.12.2026"));
    expect(d.note[0]).toContain("4,9771 lei/euro din 21.12.2026");
    expect(d.note[1]).toBe(NOTA[1]);
    // „Cum iese oferta” pe ecran: capetele și sumele în lei.
    const ecran = exportPeEcran(d);
    expect(ecran).toContain("Pret unitar Lei");
    expect(ecran).toContain("456.584,98 lei");
    expect(ecran).not.toContain("€");
  });

  cuClienti("registrul: capetele de coloană și totalul în lei", async () => {
    const linii = await transavia();
    const buf = await registruOferta(cerere(linii, LEI));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0]!;
    const texte: string[] = [];
    ws.eachRow((r) => r.eachCell((c) => { if (typeof c.value === "string") texte.push(c.value); }));
    expect(texte).toContain("Pret unitar Lei");
    expect(texte).toContain("Pret total Lei");
    expect(texte.some((t) => t.includes("Euro"))).toBe(false);
    let total: unknown = null;
    ws.eachRow((r) => r.eachCell((c) => {
      if (typeof c.value === "string" && c.value.startsWith("TOTAL LUCRARI")) total = r.getCell(r.cellCount).value;
    }));
    expect(total).toBe(470706.16);
  });

  cuClienti("planul ține moneda și cursul; situația cu tot executat dă oferta în lei, iar recepția e în lei", async () => {
    const linii = await transavia();
    const c = cerere(linii, { ...LEI, discountProcent: 3 });
    const p = planDinOferta(c, "S-284");
    expect([p.moneda, p.curs, p.dataCurs]).toEqual(["RON", CURS, "21.12.2026"]);
    // Pozițiile rămân în euro; doar ce se arată se trece în lei.
    expect(valoarePlan(p).total).toBe(91737.81);
    expect(valoarePlan(inMonedaPlanului(p)).total).toBe(456584.98);
    expect(simbolPlan(p)).toBe("lei");
    expect(simbolPlan(planDinOferta(cerere(linii), "S-eur"))).toBe("€");

    const toata = { ...situatieNoua(p, "a", "x"), cantitati: Object.fromEntries(p.pozitii.map((x) => [x.nr, x.cantitate])) };
    const cuSituatie = { ...p, situatii: [toata] };
    expect(totalSituatie(inMonedaPlanului(cuSituatie), toata).cumulat.total).toBe(456584.98);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await registruSituatie(cuSituatie, toata, "receptie"));
    const ws = wb.worksheets[0]!;
    const texte: string[] = [];
    let deFacturat: unknown = null;
    ws.eachRow((r) => {
      r.eachCell((c) => { if (typeof c.value === "string") texte.push(c.value); });
      if (r.getCell(1).value === "TOTAL DE FACTURAT (fara TVA)") deFacturat = r.getCell(6).value;
    });
    expect(texte).toContain("Pret unitar Lei /elem");
    expect(texte.some((t) => t.includes("Euro"))).toBe(false);
    expect(texte.some((t) => t.includes("cursul ofertei de 4,9771 lei/euro din 21.12.2026"))).toBe(true);
    expect(deFacturat).toBe(456584.98);
    // Prima poziție: prețul unitar în lei la cursul ofertei, ca în ofertă.
    expect(wb.getWorksheet("Cumulat")!.getCell("H4").value).toBe(bani(p.pozitii[0]!.pretUnitar * CURS));
  });

  cuClienti("un plan fără monedă (de dinainte) rămâne în euro", async () => {
    const p = planDinOferta(cerere(await transavia()), "S-vechi");
    expect(p.moneda).toBeUndefined();
    expect(inMonedaPlanului(p)).toBe(p);
    const toata = { ...situatieNoua(p, "a", "x"), cantitati: Object.fromEntries(p.pozitii.map((x) => [x.nr, x.cantitate])) };
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await registruSituatie({ ...p, situatii: [toata] }, toata, "receptie"));
    expect(wb.getWorksheet("Cumulat")!.getRow(3).values as unknown[]).toContain("Pret unitar Euro");
  });
});

describe("cardul „Prețul”: Euro · Lei", () => {
  const optiuni = (antet: Partial<OptiuniOferta["antet"]>, inFisierulClientului = true): OptiuniOferta => ({
    gata: 99, valoare: 470706.16, adaosFoc: 0, ajustare: 0, deVerificat: 0, faraPret: 0, destinatie: "rezidential",
    antet: { firma: "radoia", numar: "284", data: "21.12.2026", client: "C", obiectiv: "O", persoana: "", localitate: "L", discount: 0, ...antet },
    firme: [{ id: "radoia", denumire: "RADOIA", serieOferta: "RAD" }], eroare: "", inFisierulClientului,
  });

  it("euro: fila Euro aleasă, fără casetă de curs", () => {
    const h = ecranOferta({ ...optiuni({}), valoare: 94575.06 });
    expect(h).toMatch(/data-moneda="EUR" aria-current="page"/);
    expect(h).toContain('name="moneda" value="EUR"');
    expect(h).not.toContain('name="curs"');
    expect(h).toContain("94.575,06 €");
  });

  it("lei: caseta cursului cu virgulă, ziua BNR, suma în lei", () => {
    const h = ecranOferta(optiuni({ moneda: "RON", curs: CURS, dataCurs: "21.12.2026" }));
    expect(h).toMatch(/data-moneda="RON" aria-current="page"/);
    expect(h).toMatch(/name="curs" value="4,9771"[^>]*inputmode="decimal"/);
    expect(h).toContain('name="dataCurs" value="21.12.2026"');
    expect(h).toContain("470.706,16 lei");
    expect(h).toContain("Cursul BNR din 21.12.2026");
  });

  it("lei fără curs: caseta goală și ce trebuie făcut", () => {
    const a = { moneda: "RON" as const };
    expect(cursScris(undefined)).toBe("");
    expect(simbolAntet(a)).toBe("€");
    expect(ajutorCurs({})).toContain("Fără curs, oferta nu se poate descărca în lei");
    expect(ajutorCurs({ curs: 5.1 })).toContain("Curs scris de tine");
  });

  it("descărcările: la .xlsx fișierul clientului e primul (albastru); fără .xlsx doar formatul nostru", () => {
    const x = ecranOferta(optiuni({}));
    expect(x.indexOf('value="client" class="primar"')).toBeGreaterThan(-1);
    expect(x.indexOf('value="client"')).toBeLessThan(x.indexOf('value="noi" class="secundar"'));
    expect(x).toContain("Descarcă oferta în formatul nostru");
    expect(x).toContain("foaia nouă „Calcul”");
    const dupa = ecranOferta({ ...optiuni({}), descarcata: true });
    expect(dupa).not.toContain("primar");
    const poze = ecranOferta(optiuni({}, false));
    expect(poze).not.toContain('value="client"');
    expect(poze).toContain('value="noi" class="primar">Descarcă oferta<');
  });
});
