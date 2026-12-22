/**
 * Lista Pirorock (Techrock), 22 decembrie 2026. Adrian: „Pirorock EI40/60
 * (TechRock) … prețul pentru Pirorock se pune manual, deci îl poți trece și la
 * prețuri”; lămurit cu el: 40 / 60 e grosimea plăcii. Prețul pe m² pe grosime,
 * lista pornește goală, Conlit rămâne pe lista lui, pe clasă.
 */
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseFoiBuffer } from "../src/import/parse-workbook.js";
import { proceseazaRegistru, tarifeazaExtras, type LinieProcesata, type OptiuniNucleu } from "../src/import/nucleu.js";
import { stocInMemorie } from "../src/import/memorie.js";
import type { LinieExtrasa } from "../src/import/schema.js";
import {
  PIROROCK_IMPLICIT, estePirorock, grosimePirorock, pretPirorock, valideazaPirorock, type ListaPirorock,
} from "../src/pricing/pirorock.js";
import { CONLIT_IMPLICIT, clasaEI, valideazaConlit } from "../src/pricing/conlit.js";
import { cardConlit, cardPirorock } from "../web/conlit-vizual.js";
import { filePreturi } from "../web/liste-vizual.js";
import { listeleFolosite, numeListaFolosita } from "../web/preturi-oferta.js";
import { catalogActiv } from "../src/pricing/lists.js";
import { explicaRand } from "../web/import/explica.js";
import { intrebareFaraPret } from "../web/import/intrebari.js";

const CU_PRET: ListaPirorock = { valabil: "2026-12-22", pe_mp: { 40: 35, 60: null } };

async function importa(randuri: (string | number)[][], o: Partial<OptiuniNucleu> = {}): Promise<LinieProcesata[]> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lista");
  ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
  for (const r of randuri) ws.addRow(r);
  const rez = await proceseazaRegistru(await parseFoiBuffer((await wb.xlsx.writeBuffer()) as ArrayBuffer), { stoc: stocInMemorie(), ...o });
  return rez.linii.filter((l) => l.extras.sistem !== null);
}

const TECHROCK_40 = "Protectie la foc EI60 a tubulaturii de desfumare cu placi Techrock 40 mm";

describe("regulile pure", () => {
  it("Pirorock / Pyrorock / Techrock fără Conlit; cu amândouă, rămâne Conlit", () => {
    expect(["placi Pirorock", "PYROROCK", "Techrock 60"].map(estePirorock)).toEqual([true, true, true]);
    expect(estePirorock("placi Conlit sau Techrock")).toBe(false);
    expect(estePirorock("placi Conlit")).toBe(false);
  });

  it("grosimea plăcii: lângă nume, codul de pe factură, g40; nu clasa și nu tubulatura", () => {
    expect(grosimePirorock("placi Techrock 40 mm")).toBe(40);
    expect(grosimePirorock("Pirorock 60mm")).toBe(60);
    expect(grosimePirorock("TECHROCK 80 ALS 040/01000/0600")).toBe(40);
    expect(grosimePirorock("TECHROCK 80ALS 060/01000/0600 12 ST/PAC")).toBe(60);
    expect(grosimePirorock("tubulatura 400x300 mm, Pirorock g40")).toBe(40);
    expect(grosimePirorock("tubulatura 400x300 mm, Techrock 120 min")).toBeNull();
    expect(clasaEI("Pyrorock 120 min")).toBe("120");
  });

  it("prețul e pe grosime; lista de pornire e goală; validarea cere măcar un preț", () => {
    expect(pretPirorock(PIROROCK_IMPLICIT, 40)).toBeNull();
    expect(pretPirorock(CU_PRET, 40)).toBe(35);
    expect(pretPirorock(CU_PRET, 50)).toBeNull();
    expect(valideazaPirorock(CU_PRET)).toBeNull();
    expect(valideazaPirorock(PIROROCK_IMPLICIT)).toMatch(/măcar la o grosime/);
    expect(valideazaPirorock({ valabil: "2026-12-22", pe_mp: { 40: 0, 60: null } })).toMatch(/40 mm/);
    // Conlit spune la fel ca înainte.
    expect(valideazaConlit({ valabil: "2026-12-01", pe_mp: { 60: null, 120: null, 180: null } })).toBe("Scrie prețul măcar la o clasă.");
  });
});

describe("importul ofertei", () => {
  it("lista goală: „Fără preț”, cu mesajul spre Setări", async () => {
    const [l] = await importa([[1, TECHROCK_40, "mp", 20]]);
    expect(l!.pret).toBeUndefined();
    expect(l!.codEroare).toBe("pirorock_fara_pret");
    expect(l!.eroare).toBe("Lista Pirorock n-are preț pentru 40 mm: scrie-l în Setări › Liste de prețuri, sau pune prețul de mână.");
  });

  it("cu preț la 40 mm: „Gata”, prețul × suprafața, ca la Conlit", async () => {
    const [l] = await importa([[1, TECHROCK_40, "mp", 20]], { pirorock: CU_PRET });
    expect(l!.pret!.pret_unitar).toBe(35);
    expect(l!.pret!.total).toBe(700);
    expect(l!.pret!.motiveDeVerificat).toEqual(["protectie_foc_pirorock"]);
    expect(l!.necesitaValidare).toBe(false);
    expect(explicaRand({ ...l!, necesitaValidare: true })?.text).toBe("Prețul e din lista Pirorock, pe grosimea plăcii (40 mm): 35,00 €.");
  });

  it("pe ml, circulară: × suprafața pe metru cu grosimea plăcii", () => {
    const e: LinieExtrasa = {
      index: 1, sistem: "vata_minerala", diametru_valoare: 450, diametru_tip: "exterior", grosime_mm: null, forma: "ml",
      gol_latime_mm: null, gol_inaltime_mm: null, straturi_extra: [], incredere: 0.97, motiv: "model",
    };
    const text = "Circular duct fire-resistant EI60, Pyrorock 40 mm, Ø450 mm";
    // (450 + 2 × 40) / 1000 × 3,14 = 1,66 m²/ml × 35 €/m²
    const r = tarifeazaExtras(e, 10, "rezidential", text, undefined, CONLIT_IMPLICIT, CU_PRET);
    expect(r.pret!.pret_unitar).toBe(58.1);
  });

  it("altă grosime: „Fără preț”, nu cea mai apropiată; fără grosime: întrebare", async () => {
    const [cinzeci, fara] = await importa([
      [1, "Protectie la foc EI60 a tubulaturii cu placi Pirorock 50 mm", "mp", 20],
      [2, "Protectie la foc EI60 a tubulaturii cu placi Pirorock", "mp", 20],
    ], { pirorock: { valabil: "2026-12-22", pe_mp: { 40: 35, 60: 42 } } });
    expect(cinzeci!.codEroare).toBe("pirorock_fara_pret");
    expect(cinzeci!.eroare).toContain("doar pe 40 și 60 mm");
    expect(fara!.codEroare).toBe("pirorock_fara_grosime");
    expect(intrebareFaraPret(fara!)).toBe("Ce grosime au plăcile Pirorock: 40 sau 60 mm?");
  });

  it("Conlit neschimbat: aceeași listă, același preț, chiar cu lista Pirorock plină", async () => {
    const [l] = await importa([[1, "Protectie la foc EI60 a tubulaturii de desfumare cu placi Conlit", "mp", 20]], { pirorock: CU_PRET });
    expect(l!.pret!.pret_unitar).toBe(48);
    expect(l!.pret!.motiveDeVerificat).toEqual(["protectie_foc"]);
    const [ei120] = await importa([[1, "Protectie la foc EI120 a tubulaturii cu placi Conlit", "mp", 20]], { pirorock: CU_PRET });
    expect(ei120!.codEroare).toBe("protectie_foc_fara_pret");
  });

  it("oferta scrie lista Pirorock printre listele folosite", async () => {
    const linii = await importa([[1, TECHROCK_40, "mp", 20]], { pirorock: CU_PRET });
    const f = listeleFolosite(linii, "rezidential", catalogActiv(), CONLIT_IMPLICIT, CU_PRET);
    expect(f.map(numeListaFolosita)).toEqual(["Pirorock (Techrock): prețurile de la 22.12.2026"]);
  });
});

describe("cardul din Setări › Liste de prețuri", () => {
  it("fila Pirorock lângă Conlit, fără tip de ofertă", () => {
    const html = filePreturi("pirorock", "rezidential", new Set());
    expect(html).toContain('data-material="conlit"');
    expect(html).toContain('data-material="pirorock" aria-current="page"');
    expect(html).not.toContain("data-dest");
  });

  it("goală: cele două grosimi fără preț; formularul cu casetele g40 / g60", () => {
    const html = cardPirorock({ lista: PIROROCK_IMPLICIT, editare: false, poateSchimba: true });
    expect(html).toContain("40 mm");
    expect(html).toContain("60 mm");
    expect(html.match(/fără preț: se pune de mână/g)).toHaveLength(2);
    expect(html).toContain('data-act="pirorock-schimba"');
    const f = cardPirorock({ lista: CU_PRET, editare: true, poateSchimba: true });
    expect(f).toContain('name="g40"');
    expect(f).toContain('value="35"');
    // Cardul Conlit, același marcaj ca înainte.
    expect(cardConlit({ lista: CONLIT_IMPLICIT, editare: true, poateSchimba: true })).toContain('name="ei60"');
  });
});
