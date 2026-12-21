/**
 * Nucleul comun de import: acelasi drum L0-L4 pe care il parcurg si CLI-ul, si
 * ecranul. Testele de aici verifica exact cele trei bug-uri masurate ale
 * driftului ecran/pipeline (guardrails, `modelFaraRaspuns`, plafonul per
 * import) si `reevalueaza`, drumul de recalcul dupa o corectie in grila.
 *
 * Registrul se construieste in test cu ExcelJS, ca in `tests/pipeline.test.ts`:
 * fisierele clientilor nu sunt in repo, iar o suita care le-ar citi din
 * `../attachments/` ar deveni saritoare in CI. Fara retea: `Extractor`-ul e o
 * functie falsa, definita local.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { parseFoi } from "../src/import/parse-workbook.js";
import { scrieCelula, reconstruieste } from "../src/import/editare.js";
import {
  esteProtectieLaFocTubulatura, proceseazaRegistru, reevalueaza, tarifeazaExtras, type Extractor, type Rezultat,
} from "../src/import/nucleu.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { tarifeaza, tarifeazaSimplu } from "../src/pricing/engine.js";
import { DN_TO_OD_CUPRU } from "../src/pricing/dn-table.js";
import type { RezultatTarifare } from "../src/pricing/types.js";
import type { LinieExtrasa } from "../src/import/schema.js";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "izorep-nucleu-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

async function registru(randuri: (string | number | null)[][]): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lista");
  for (const r of randuri) ws.addRow(r);
  const cale = join(dir, "test.xlsx");
  await wb.xlsx.writeFile(cale);
  return cale;
}

const ANTET: (string | number | null)[] = ["Nr. crt.", "Denumire articol", "UM", "Cantitate"];

/** O linie extrasa completa, gata de tarifat, cu campurile date suprascrise. */
const extrasa = (p: Partial<LinieExtrasa> & { index: number }): LinieExtrasa => ({
  sistem: "elastomer", diametru_valoare: 50, diametru_tip: "DN", grosime_mm: 13,
  forma: "ml", gol_latime_mm: null, gol_inaltime_mm: null, straturi_extra: [],
  incredere: 0.9, motiv: "test",
  ...p,
});

describe("proceseazaRegistru cu un extractor fals", () => {
  it("da aceleasi statistici ca drumul determinist, pe liniile pe care le rezolva amandoua", async () => {
    const RANDURI = [
      ANTET,
      [1, "Izolatie elastomer 13 mm pe teava DN25 apa rece", "ml", 100],
      [2, "Izolatie elastomer 19 mm pe teava DN80 apa rece", "ml", 50],
    ];
    const cale = await registru(RANDURI);

    // Fara extractor: totul se rezolva determinist (regex-ul le prinde pe
    // amandoua). Cu un extractor fals care n-ar trebui niciodata chemat (nu
    // exista nicio linie reziduala): rezultatul trebuie sa fie IDENTIC.
    const foiA = await parseFoi(cale);
    const rezFaraModel = await proceseazaRegistru(foiA, { stoc: stocInMemorie() });

    const nutrebuieChemat: Extractor = () => { throw new Error("nu trebuia chemat"); };
    const foiB = await parseFoi(cale);
    const rezCuExtractor = await proceseazaRegistru(foiB, { stoc: stocInMemorie(), extrage: nutrebuieChemat });

    expect(rezCuExtractor.statistici).toEqual(rezFaraModel.statistici);
    expect(rezCuExtractor.linii.map((l) => l.extras)).toEqual(rezFaraModel.linii.map((l) => l.extras));
  });
});

describe("bugetul de linii trimise la model e PER IMPORT", () => {
  it("cu maxLiniiModel: 2 si 5 linii reziduale, se trimit maximum 2, restul e trunchiat", async () => {
    // Cinci texte fara nicio cifra si fara niciun cuvant de sistem: regexul nu
    // gaseste sistem (reziduale), iar sabloanele lor sunt toate DISTINCTE
    // (fara cifre de mascat), deci fiecare e reprezentantul propriului grup —
    // niciunul nu se poate deduce din altul, toate cinci ar pleca la model.
    const RANDURI = [
      ANTET,
      [1, "Alfa unu doi trei fara sistem cunoscut", "buc", 1],
      [2, "Beta patru cinci sase fara sistem cunoscut", "buc", 1],
      [3, "Gama sapte opt noua fara sistem cunoscut", "buc", 1],
      [4, "Delta zece unsprezece fara sistem cunoscut", "buc", 1],
      [5, "Epsilon doisprezece treisprezece fara sistem", "buc", 1],
    ];
    const cale = await registru(RANDURI);
    const foi = await parseFoi(cale);

    const primite: string[] = [];
    const extractor: Extractor = async (linii) => {
      primite.push(...linii.map((l) => l.text));
      return linii.map((l) => extrasa({ index: l.index }));
    };

    const rez = await proceseazaRegistru(foi, {
      stoc: stocInMemorie(), extrage: extractor, maxLiniiModel: 2,
    });

    expect(rez.statistici.reziduale).toBe(5);
    expect(rez.statistici.trimiseLaModel).toBe(2);
    expect(rez.statistici.trunchiat).toBe(3);
    // Fiecare linie se citește de două ori (Faza 6, punctul 4): aceleași 2 linii, nu 4.
    expect(new Set(primite).size).toBe(2);
    expect(primite.length).toBe(4);
  });
});

describe("modelFaraRaspuns", () => {
  it("extractorul care intoarce mai putine obiecte decat a primit: contorul e exact diferenta", async () => {
    const RANDURI = [
      ANTET,
      [1, "Alfa unu doi trei fara sistem cunoscut", "buc", 1],
      [2, "Beta patru cinci sase fara sistem cunoscut", "buc", 1],
      [3, "Gama sapte opt noua fara sistem cunoscut", "buc", 1],
    ];
    const cale = await registru(RANDURI);
    const foi = await parseFoi(cale);

    // Raspunde doar pentru primele doua din cele trei primite.
    const extractor: Extractor = async (linii) =>
      linii.slice(0, 2).map((l) => extrasa({ index: l.index }));

    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });

    expect(rez.statistici.trimiseLaModel).toBe(3);
    expect(rez.statistici.modelFaraRaspuns).toBe(1);
  });
});

describe("raspunsul modelului se leaga doar de liniile trimise", () => {
  const RANDURI = [
    ANTET,
    [1, "Izolatie elastomer 13 mm pe teava DN25 apa rece", "ml", 100],
    [2, "Alfa unu doi trei fara sistem cunoscut", "buc", 1],
    [3, "Beta patru cinci sase fara sistem cunoscut", "buc", 1],
  ];

  it("un index care nu i s-a trimis nu suprascrie linia citita de reguli", async () => {
    const foi = await parseFoi(await registru(RANDURI));
    const regex = await proceseazaRegistru(await parseFoi(await registru(RANDURI)), { stoc: stocInMemorie() });
    const idxRegex = regex.linii.find((l) => l.extras.sistem === "elastomer")!.bruta.index;

    const extractor: Extractor = async (linii) => [
      ...linii.map((l) => extrasa({ index: l.index })),
      extrasa({ index: idxRegex, sistem: "vata_minerala", grosime_mm: 100, diametru_valoare: 200 }),
    ];
    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });

    const linie = rez.linii.find((l) => l.bruta.index === idxRegex)!;
    expect(linie.sursa).toBe("regex");
    expect(linie.extras.sistem).toBe("elastomer");
    expect(linie.extras.diametru_valoare).toBe(25);
  });

  it("un index intors de doua ori se arunca si linia se numara fara raspuns", async () => {
    const foi = await parseFoi(await registru(RANDURI));
    const extractor: Extractor = async (linii) => [
      extrasa({ index: linii[0]!.index, diametru_valoare: 50 }),
      extrasa({ index: linii[0]!.index, diametru_valoare: 80 }),
      ...linii.slice(1).map((l) => extrasa({ index: l.index })),
    ];
    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });

    expect(rez.statistici.trimiseLaModel).toBe(2);
    expect(rez.statistici.modelFaraRaspuns).toBe(1);
    expect(rez.linii.filter((l) => l.sursa === "model")).toHaveLength(1);
  });
});

describe("sectiunea ajunge la model, iar un null nu sterge ce stia determinismul", () => {
  // Antetul de sectiune e recunoscut fizic: acelasi text pe tot randul (celula
  // imbinata), fara UM si fara cantitate. Ca in Oferta Matari.
  const SECTIUNE = "Treceri prin pereti rezistenti la foc EI120";
  const RANDURI = [
    ANTET,
    [SECTIUNE, SECTIUNE, SECTIUNE, SECTIUNE],
    [1, "Teava OL/OLZN DN15", "buc", 3],
  ];

  it("modelul primeste antetul de sectiune al liniei", async () => {
    const foi = await parseFoi(await registru(RANDURI));
    let primite: { sectiune?: string }[] = [];
    const extractor: Extractor = async (linii) => {
      primite = linii;
      return [];
    };
    await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });

    expect(primite).toHaveLength(1);
    expect(primite[0]!.sectiune).toBe(SECTIUNE);
  });

  it("sistem null de la model nu scoate din lista o pozitie cu sistemul luat din sectiune", async () => {
    const foi = await parseFoi(await registru(RANDURI));
    const extractor: Extractor = async (linii) => linii.map((l) => extrasa({
      index: l.index, sistem: null, diametru_valoare: null, diametru_tip: null, grosime_mm: null,
    }));
    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });

    const pozitii = rez.linii.filter((l) => l.extras.sistem !== null);
    expect(pozitii).toHaveLength(1);
    const linie = pozitii[0]!;
    expect(linie.extras.sistem).toBe("goluri_foc");
    expect(linie.codEroare).toBe("gol_fara_dimensiuni");
    expect(linie.necesitaValidare).toBe(true);
    // A raspuns, deci nu e „fara raspuns", chiar daca raspunsul n-a fost luat.
    expect(rez.statistici.modelFaraRaspuns).toBe(0);
  });
});

describe("forma din text fata de UM", () => {
  const rand = (di: number): (string | number)[] =>
    [1, `Izolatii cu vata minerala si protectie cu tabla de aluminiu Di${di}, g50 - COT`, "ml", 2];

  it("„Di169, g50 - COT” cu UM ml se tarifeaza ca cot, ca in Oferta 284 semnata", async () => {
    // Oferta 284, r54–55: UM `ml`, dar oferta semnata are cotul, 102,88 € (2 din 2).
    const rez = await proceseazaRegistru(await parseFoi(await registru([ANTET, rand(169)])), {
      stoc: stocInMemorie(),
    });
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.extras.forma).toBe("cot");
    expect(l.pret!.pret_unitar).toBe(102.88);
    expect(l.pret!.note!.join(" ")).toContain("Oferta 284");
    expect(l.necesitaValidare).toBe(false);
  });

  it("o mentiune in trecere („inclusiv coturi”) lasa UM-ul, dar marcheaza pozitia cand pretul difera", async () => {
    const text = "Izolatii cu vata minerala 50 mm si protectie cu tabla de aluminiu Di169, inclusiv coturi";
    const rez = await proceseazaRegistru(await parseFoi(await registru([ANTET, [1, text, "ml", 2]])), {
      stoc: stocInMemorie(),
    });
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.pret!.pret_unitar).toBe(51.44);
    expect(l.pret!.motiveDeVerificat).toContain("forma_contrazisa");
    expect(l.necesitaValidare).toBe(true);
  });

  it("Di76 COT cu UM ml: coeficientul e 1, acelasi pret, nimic de marcat", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([ANTET, rand(76)])), {
      stoc: stocInMemorie(),
    });
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.pret!.motiveDeVerificat ?? []).not.toContain("forma_contrazisa");
    expect(l.necesitaValidare).toBe(false);
  });
});

describe("grosimea de la conducta de acelasi diametru", () => {
  const CASETA = "Caseta izolatie armaturi cu flanse DN100 din tabla aluminiu si vata minerala";

  it("caseta fara grosime o ia de la conducta Di114 din aceeasi lista, ca in Oferta 284", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET,
      [1, CASETA, "buc", 1],
      [2, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - ML", "ml", 27],
    ])), { stoc: stocInMemorie() });
    const l = rez.linii.find((x) => x.bruta.text.includes("Caseta"))!;
    expect(l.extras.grosime_mm).toBe(50);
    expect(l.pret!.pret_unitar).toBe(121.67);
    expect(l.necesitaValidare).toBe(false);
    expect(l.pret!.note!.join(" ")).toContain("conducta de acelasi diametru");
  });

  // Din 10 octombrie 2026 grosimea de la conducta e regula dovedita (`MOTIVE_DOVEDITE`):
  // nota ramane pe pozitie, dar pozitia e „Gata”.
  it("grosimea pusa de om pe o caseta ramane pe ea; celelalte casete o iau tot de la conducta", async () => {
    const foi = await parseFoi(await registru([
      ANTET,
      [1, CASETA, "buc", 1],
      [2, CASETA, "buc", 2],
      [3, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - ML", "ml", 27],
    ]));
    const opt = { stoc: stocInMemorie() };
    const rez = await proceseazaRegistru(foi, opt);
    const [prima, a2a] = rez.linii.filter((x) => x.bruta.text.includes("Caseta"));
    rez.rezolvate.set(prima!.extras.index, { extras: { ...prima!.extras, grosime_mm: 60 }, sursa: "om" });
    reevalueaza(rez, opt);
    expect(rez.linii.find((x) => x.extras.index === prima!.extras.index)!.extras.grosime_mm).toBe(60);
    expect(rez.linii.find((x) => x.extras.index === a2a!.extras.index)!.extras.grosime_mm).toBe(50);
  });

  it("grosimea pusa de om pe conducta trece pe casetele ei", async () => {
    const foi = await parseFoi(await registru([
      ANTET,
      [1, CASETA, "buc", 1],
      [2, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - ML", "ml", 27],
    ]));
    const opt = { stoc: stocInMemorie() };
    const rez = await proceseazaRegistru(foi, opt);
    const conducta = rez.linii.find((x) => x.bruta.text.includes("Di114"))!;
    rez.rezolvate.set(conducta.extras.index, { extras: { ...conducta.extras, grosime_mm: 60 }, sursa: "om" });
    reevalueaza(rez, opt);
    expect(rez.linii.find((x) => x.bruta.text.includes("Caseta"))!.extras.grosime_mm).toBe(60);
  });

  it("doua grosimi pe acelasi diametru: caseta ia grosimea mai mare, cu nota", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET,
      [1, CASETA, "buc", 1],
      [2, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - ML", "ml", 27],
      [3, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g80 - ML", "ml", 10],
    ])), { stoc: stocInMemorie() });
    const l = rez.linii.find((x) => x.bruta.text.includes("Caseta"))!;
    expect(l.extras.grosime_mm).toBe(80);
    expect(l.pret).toBeDefined();
    expect(l.pret!.motiveDeVerificat).toContain("grosime_propusa");
    // Din 23 noiembrie 2026 doua grosimi pe acelasi diametru sunt o alegere: „De verificat”.
    expect(l.necesitaValidare).toBe(true);
  });

  // Schimbat pe 15 noiembrie 2026 (auditul, exemplul 1 r14): dovada din Oferta
  // 284 e doar pentru ACELASI diametru. Fara el, tabelul firmei (DN150 → 100 mm),
  // iar pozitia merge la om fiindca vecina (Di140) are alta grosime (50 mm).
  // Din 23 noiembrie 2026 (firma: „intrebam clientul”, „nu exista grosimi
  // uzuale”): fara conducta de acelasi diametru, nici tabelul, nici vecina.
  it("nicio conducta de acelasi diametru: fara grosime, „Fara pret”", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET,
      [1, "Caseta izolatie armaturi cu flanse DN150 din tabla aluminiu si vata minerala", "buc", 1],
      [2, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di140, g50 - ML", "ml", 27],
      [3, "Izolatie elastomer pe teava DN350 apa rece", "ml", 10],
      [4, "Izolatie elastomer 25 mm pe teava DN300 apa rece", "ml", 50],
      [5, "Caseta izolatie armaturi cu flanse DN100 din tabla aluminiu si vata minerala", "buc", 1],
      [6, "Izolatie elastomer 19 mm pe teava DN100 apa rece", "ml", 50],
    ])), { stoc: stocInMemorie() });
    for (const cuv of ["DN150", "DN350", "DN100 din"]) {
      const l = rez.linii.find((x) => x.bruta.text.includes(cuv))!;
      expect([cuv, l.extras.grosime_mm, l.pret, Boolean(l.codEroare)]).toEqual([cuv, null, undefined, true]);
    }
  });
});

describe("guardrails pe drumul ecranului", () => {
  it("un diametru necitat in text ajunge cu incredere 0, necesitaValidare true si avertisment", async () => {
    // Textul spune Di60, dar n-are nicio grosime plauzibila — regexul il lasa
    // deci incomplet (reziduala), desi gaseste sistemul si diametrul.
    // Extractorul falsifica diametrul la 76 la intoarcere — exact cazul
    // masurat pe cerere-de-oferta-transavia-inox.xlsx cu gpt-4.1-mini.
    const RANDURI = [
      ANTET,
      [1, "Izolatii cu vata minerala pentru teava Di60, fara alte detalii - COT", "buc", 2],
    ];
    const cale = await registru(RANDURI);
    const foi = await parseFoi(cale);

    const extractor: Extractor = async (linii) => linii.map((l) => extrasa({
      index: l.index, sistem: "vata_minerala", diametru_valoare: 76, diametru_tip: "interior",
      grosime_mm: 50, forma: "cot", incredere: 0.95,
    }));

    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });

    const linie = rez.linii.find((l) => l.extras.sistem === "vata_minerala");
    expect(linie).toBeDefined();
    expect(linie!.sursa).toBe("model");
    expect(linie!.extras.incredere).toBe(0);
    expect(linie!.necesitaValidare).toBe(true);
    expect(linie!.avertismente?.map((a) => a.cod)).toContain("diametru_necitat");
  });

  it("un DN citit de model lângă un Ø care nu-i corespunde ajunge marcat", async () => {
    // Același conflict ca NISAL 44–47, dar fără material în text, ca rândul să
    // plece la model. Regex-ul ar fi luat Ø-ul; modelul a ales DN-ul.
    const foi = await parseFoi(await registru([ANTET, [1, "Pozitie DN20, Dimensiuni: Ø20mm", "m", 10]]));
    const extractor: Extractor = async (linii) => linii.map((l) => extrasa({
      index: l.index, sistem: "elastomer", diametru_valoare: 20, diametru_tip: "DN", grosime_mm: 9,
    }));
    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor });
    const linie = rez.linii.find((l) => l.sursa === "model")!;
    expect(linie.avertismente?.map((a) => a.cod)).toContain("diametru_contrazis");
    expect(linie.necesitaValidare).toBe(true);
  });
});

describe("reevalueaza", () => {
  it("o corectie in grila (scrieCelula + reconstruieste) schimba pretul", async () => {
    const RANDURI = [
      ANTET,
      [1, "Izolatie elastomer 13 mm pe teava DN25 apa rece", "ml", 100],
    ];
    const cale = await registru(RANDURI);
    const foi = await parseFoi(cale);
    const opt = { stoc: stocInMemorie() };

    const rez: Rezultat = await proceseazaRegistru(foi, opt);
    // Randul de antet (index 0) e si el o "linie" (fara masura), asa ca
    // pozitia reala se cauta dupa text, nu se presupune primul index.
    const liniePret = rez.linii.find((l) => l.bruta.text.includes("DN25"))!;
    const inainte = liniePret.pret!.total;

    const rand = foi[0]!.randuri[1]!;
    const cCantitate = 3; // Nr | Denumire | UM | Cantitate, fara imbinari
    scrieCelula(rand, cCantitate, 250);
    reconstruieste(rand);

    reevalueaza(rez, opt);

    const dupa = rez.linii.find((l) => l.bruta.text.includes("DN25"))!.pret!.total;
    expect(dupa).not.toBeCloseTo(inainte, 2);
    expect(dupa).toBeCloseTo(tarifeazaSimplu("elastomer", 25, 13, "ml", 250).total, 2);
  });

  it("o linie cu sursa 'om' nu se re-extrage niciodata si isi pastreaza valorile", async () => {
    const RANDURI = [
      ANTET,
      [1, "Pozitie nerecunoscuta de regex, fara sistem in text", "ml", 10],
    ];
    const cale = await registru(RANDURI);
    const foi = await parseFoi(cale);
    const opt = { stoc: stocInMemorie() };

    const rez: Rezultat = await proceseazaRegistru(foi, opt);
    // Randul de antet (index 0) se rezolva singur ca "fara masura"; pozitia
    // noastra ramane reziduala, deci nerezolvata.
    const tinta = rez.brute.find((b) => b.text.includes("Pozitie nerecunoscuta"))!;
    expect(rez.rezolvate.has(tinta.index)).toBe(false);

    // Omul o corecteaza direct in coloanele extrase: sistem, diametru, grosime.
    const corectat = extrasa({ index: tinta.index, sistem: "elastomer", diametru_valoare: 25, grosime_mm: 13 });
    rez.rezolvate.set(tinta.index, { extras: corectat, sursa: "om" });

    reevalueaza(rez, opt);

    const linie = rez.linii.find((l) => l.extras.index === tinta.index);
    expect(linie).toBeDefined();
    expect(linie!.sursa).toBe("om");
    expect(linie!.extras).toEqual(corectat);
    expect(linie!.necesitaValidare).toBe(false);
    expect(linie!.avertismente).toBeUndefined();
    expect(linie!.pret!.total).toBeCloseTo(tarifeazaSimplu("elastomer", 25, 13, "ml", 10).total, 2);

    // O a doua reevaluare (ex: dupa alta editare in alta parte a fisierului)
    // nu se atinge de linia "om". Tine minte doar textul pe care l-a vazut omul.
    reevalueaza(rez, opt);
    expect(rez.rezolvate.get(tinta.index)).toEqual({ extras: corectat, sursa: "om", text: tinta.text });
  });

  const DN25 = "Izolatie elastomer 13 mm pe teava DN25 apa rece";

  it("descrierea schimbata dupa confirmare se reciteste si trece la verificat", async () => {
    // Verificat in browser pe 15 sep 2026: pozitia confirmata ramanea „Gata",
    // cu pretul descrierii vechi, orice s-ar fi scris in celula.
    const foi = await parseFoi(await registru([ANTET, [1, DN25, "ml", 100]]));
    const schimbate = new Set<number>();
    const opt = { stoc: stocInMemorie(), descrieriSchimbate: schimbate };
    const rez = await proceseazaRegistru(foi, opt);
    const idx = rez.linii.find((l) => l.bruta.text.includes("DN25"))!.extras.index;

    // Exact ce face `confirma` din web/validare.ts.
    rez.rezolvate.set(idx, { extras: rez.rezolvate.get(idx)!.extras, sursa: "om" });
    reevalueaza(rez, opt);
    expect(rez.linii.find((l) => l.extras.index === idx)!.necesitaValidare).toBe(false);

    const rand = foi[0]!.randuri[1]!;
    scrieCelula(rand, 1, DN25.replace("DN25", "DN50"));
    reconstruieste(rand);
    reevalueaza(rez, opt);

    const dupa = rez.linii.find((l) => l.extras.index === idx)!;
    expect(dupa.sursa).toBe("regex");
    expect(dupa.extras.diametru_valoare).toBe(50);
    expect(dupa.pret!.total).toBeCloseTo(tarifeazaSimplu("elastomer", 50, 13, "ml", 100).total, 2);
    expect(dupa.necesitaValidare).toBe(true);
    expect(dupa.pret!.motiveDeVerificat).toContain("descriere_schimbata");
    expect(schimbate.has(idx)).toBe(true);

    // O noua confirmare, pe textul nou, stinge marcajul.
    rez.rezolvate.set(idx, { extras: dupa.extras, sursa: "om" });
    reevalueaza(rez, opt);
    expect(rez.linii.find((l) => l.extras.index === idx)!.necesitaValidare).toBe(false);
    expect(schimbate.has(idx)).toBe(false);
  });

  it("o cantitate schimbata dupa confirmare nu pierde confirmarea", async () => {
    // Cantitatea nu e descriere: pretul se reface, verificarea omului ramane.
    const foi = await parseFoi(await registru([ANTET, [1, DN25, "ml", 100]]));
    const opt = { stoc: stocInMemorie(), descrieriSchimbate: new Set<number>() };
    const rez = await proceseazaRegistru(foi, opt);
    const idx = rez.linii.find((l) => l.bruta.text.includes("DN25"))!.extras.index;
    rez.rezolvate.set(idx, { extras: rez.rezolvate.get(idx)!.extras, sursa: "om" });
    reevalueaza(rez, opt);

    const rand = foi[0]!.randuri[1]!;
    scrieCelula(rand, 3, 250);
    reconstruieste(rand);
    reevalueaza(rez, opt);

    const dupa = rez.linii.find((l) => l.extras.index === idx)!;
    expect(dupa.sursa).toBe("om");
    expect(dupa.necesitaValidare).toBe(false);
    expect(dupa.pret!.total).toBeCloseTo(tarifeazaSimplu("elastomer", 25, 13, "ml", 250).total, 2);
  });

  it("extragerea modelului nu se pastreaza peste o descriere schimbata", async () => {
    // Fără diametru: regulile nu-l pot tarifa, deci pleacă la model (cu Di60 scris,
    // grosimea uzuală l-ar face „Gata” fără model și n-ar mai pleca).
    const TEXT = "Izolatii cu vata minerala pentru teava, fara alte detalii";
    const foi = await parseFoi(await registru([ANTET, [1, TEXT, "ml", 5]]));
    const extractor: Extractor = async (linii) => linii.map((l) => extrasa({
      index: l.index, sistem: "vata_minerala", diametru_valoare: 60, diametru_tip: "interior", grosime_mm: 50,
    }));
    const schimbate = new Set<number>();
    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie(), extrage: extractor, descrieriSchimbate: schimbate });
    const idx = rez.linii.find((l) => l.sursa === "model")!.extras.index;

    const rand = foi[0]!.randuri[1]!;
    scrieCelula(rand, 1, TEXT.replace("teava", "teava Di89"));
    reconstruieste(rand);
    reevalueaza(rez, { stoc: stocInMemorie(), descrieriSchimbate: schimbate });

    // Din 21 decembrie 2026 (D9, `docs/plan-v2.md`) recitirea completează: diametrul
    // scris acum (Di89) vine din text, grosimea pe care textul n-o spune rămâne cea
    // citită de model (50), iar rândul e „De verificat”, cu câmpul păstrat numit.
    // Înainte se recitea de la zero și pierdea grosimea, deci și prețul.
    const dupa = rez.linii.find((l) => l.extras.index === idx)!;
    expect(dupa.extras.diametru_valoare).toBe(89);
    expect(dupa.extras.grosime_mm).toBe(50);
    expect(dupa.pastrate).toEqual(["grosime"]);
    expect(dupa.pret).toBeDefined();
    expect(dupa.necesitaValidare).toBe(true);
    expect(schimbate.has(idx)).toBe(false);
  });
});

describe("grosimile propuse", () => {
  // Textul real de pe cererea Abur: clientul nu scrie grosimea vatei.
  const CASETA = "Caseta izolatie armaturi cu flanse DN50 din tabla aluminiu si vata minerala";

  it("fara nimic, „Fara pret”; propusa de om, intra in pret „De verificat”, dar nu devine a omului", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([ANTET, [1, CASETA, "buc", 6]])), { stoc: stocInMemorie() });
    // Fara nimic pe rand si fara conducte in lista: din 23 noiembrie 2026 nu se
    // mai pune singura grosimea uzuala (firma: „nu exista grosimi uzuale”).
    const fara = rez.linii.find((l) => l.bruta.text.includes("Caseta"))!;
    expect([fara.extras.grosime_mm, fara.pret, fara.codEroare]).toEqual([null, undefined, "grosime_ambigua"]);

    reevalueaza(rez, { stoc: stocInMemorie(), grosimiPropuse: new Map([[fara.extras.index, 40]]) });
    const cu = rez.linii.find((l) => l.bruta.text.includes("Caseta"))!;
    expect(cu.extras.grosime_mm).toBe(40);
    expect(cu.pret).toBeDefined();
    expect(cu.sursa).not.toBe("om");
    expect(cu.necesitaValidare).toBe(true);
    expect(cu.pret!.noteDeVerificat?.join(" ")).toContain("propusa");
    // Nimic scris in `rezolvate`: grosimea nu se da drept extrasa din text.
    expect(rez.rezolvate.get(cu.extras.index)!.extras.grosime_mm).toBeNull();
  });

  it("confirmarea o scoate de la validare si pastreaza pretul", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([ANTET, [1, CASETA, "buc", 6]])), { stoc: stocInMemorie() });
    const idx = rez.linii.find((l) => l.bruta.text.includes("Caseta"))!.extras.index;
    const opt = { stoc: stocInMemorie(), grosimiPropuse: new Map([[idx, 40]]) };
    reevalueaza(rez, opt);
    const pret = rez.linii.find((l) => l.extras.index === idx)!.pret!.pret_unitar;

    // Exact ce face `confirma` din web/validare.ts.
    rez.rezolvate.set(idx, { extras: rez.rezolvate.get(idx)!.extras, sursa: "om" });
    reevalueaza(rez, opt);
    const dupa = rez.linii.find((l) => l.extras.index === idx)!;
    expect(dupa.necesitaValidare).toBe(false);
    expect(dupa.pret!.pret_unitar).toBe(pret);
  });
});

describe("o nota care cere ochi se stinge la confirmare", () => {
  it("PVC pe industrial: marcat inainte, nemarcat dupa confirmare", async () => {
    const opt = { stoc: stocInMemorie(), destinatie: "industrial" as const };
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET, [1, "Izolatie vata minerala 50 mm DN50 cu protectie PVC", "ml", 10],
    ])), opt);
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.pret?.noteDeVerificat?.length).toBeGreaterThan(0);
    expect(l.necesitaValidare).toBe(true);

    rez.rezolvate.set(l.extras.index, { extras: l.extras, sursa: "om" });
    reevalueaza(rez, opt);
    const dupa = rez.linii.find((x) => x.extras.index === l.extras.index)!;
    // Inainte ramanea marcata la nesfarsit: confirmarea n-avea niciun efect,
    // iar pozitia nu ajungea niciodata pe foaia Ofertă.
    expect(dupa.necesitaValidare).toBe(false);
    expect(dupa.pret?.noteDeVerificat?.length).toBeGreaterThan(0);
  });
});

describe("jacheta sta mereu peste izolatie", () => {
  it("tabla_inox pusa ca sistem principal se tarifeaza ca jacheta peste vata", () => {
    // Modelul, la temperature 0, a pus o data `tabla_inox` primul pe 14 casete
    // din Izolatii Transavia, iar la rularea urmatoare nu. Pretul nu are voie
    // sa depinda de care rulare a fost.
    const bun = extrasa({
      index: 1, sistem: "vata_minerala", diametru_valoare: 169, diametru_tip: "interior", grosime_mm: 50,
      straturi_extra: [{ sistem: "tabla_inox", grosime_mm: 0.5 }],
    });
    const inversat = extrasa({
      index: 1, sistem: "tabla_inox", diametru_valoare: 169, diametru_tip: "interior", grosime_mm: 0.5,
      straturi_extra: [{ sistem: "vata_minerala", grosime_mm: 50 }],
    });
    const a = tarifeazaExtras(bun, 1).pret!;
    const b = tarifeazaExtras(inversat, 1).pret!;
    expect(b.pret_unitar).toBe(a.pret_unitar);
    expect("straturi" in b && b.straturi.map((s) => s.sistem)).toEqual(["vata_minerala", "tabla_inox"]);
  });
});

describe("reguli din Oferta 27.04.2026 semnată", () => {
  it("tubulatura rectangulară în m², vată 50 + tablă: preț pe mp, 79,73", () => {
    const r = tarifeazaExtras(extrasa({
      index: 1, sistem: "vata_minerala", diametru_valoare: null, diametru_tip: null, grosime_mm: 50, forma: "mp",
      straturi_extra: [{ sistem: "tabla", grosime_mm: null }],
    }), 460);
    expect(r.pret!.pret_unitar).toBe(79.73);
  });

  it("elastomer „S=20mm” se tarifează ca 19 mm, cu notă", () => {
    const r = tarifeazaExtras(extrasa({ index: 1, diametru_valoare: 100, diametru_tip: "DN", grosime_mm: 20 }), 1);
    expect(r.pret!.pret_unitar).toBe(15.71);
    expect(r.pret!.note!.join(" ")).toContain("19 mm");
  });

  it("UM-ul „m²” e citit ca mp, nu ca m", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET, [1, "Izolarea termica a tubulaturilor cu saltele de vata minerala 50mm + jacketing de tabla", "m²", 460],
    ])), { stoc: stocInMemorie() });
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.extras.forma).toBe("mp");
    expect(l.pret!.pret_unitar).toBe(79.73);
  });
});

describe("protecția la foc a tubulaturii nu se tarifează din listele de izolație", () => {
  it("canalul de desfumare EI60 iese 48 €/m², ca in Oferta 27.04.2026, nu 22,22 din vata pe mp", () => {
    const text = "Entrauchungskanal | Sistem pentru presurizare, tubulatura rectangulara din otel zincat, "
      + "izolare termica la foc a tubulaturii pentru obtinerea clasificarii EI60min, cu vata minerala grosime 60mm";
    const r = tarifeazaExtras(extrasa({
      index: 1, sistem: "vata_minerala", diametru_valoare: null, diametru_tip: null, grosime_mm: 60, forma: "mp",
    }), 17, "rezidential", text);
    expect(r.pret!.pret_unitar).toBe(48);
    expect(r.pret!.total).toBe(816);
    expect((r.pret as RezultatTarifare).motiveDeVerificat).toContain("protectie_foc");
  });

  it("torcretul de la spital, citit de model „inchidere de gol”, iese tot protectie la foc", () => {
    const text = "Protectie la foc EI 60 pentru tubulaturile din tabla zincata - torcret Parafoc 20 mm";
    const r = tarifeazaExtras(extrasa({ index: 1, sistem: "goluri_foc" }), 1177, "rezidential", text);
    expect(r.pret!.pret_unitar).toBe(48);
    expect((r.pret as RezultatTarifare).motiveDeVerificat).toContain("protectie_foc");
  });

  it("tubulatura circulara in ml: prețul Conlit al clasei × suprafata pe metru; fără clasă, întrebare; clasă fără preț, de mână", () => {
    const duct = (ei: string) => `Circular duct insulated with basalt mineral wool with a thickness of 60 mm, fire-resistant${ei}, Ø450 mm`;
    const e = extrasa({ index: 1, sistem: "vata_minerala", diametru_valoare: 450, diametru_tip: "exterior", grosime_mm: 60, forma: "ml" });
    // (450 + 2 × 60) / 1000 × 3,14 = 1,79 m²/ml; EI60 = 48 €/m² în lista de pornire
    const r = tarifeazaExtras(e, 10, "rezidential", duct(" EI60"));
    expect(r.pret!.pret_unitar).toBe(85.92);
    expect(r.pret!.motiveDeVerificat).toEqual(["protectie_foc"]);
    expect(tarifeazaExtras(e, 10, "rezidential", duct(""))).toMatchObject({ codEroare: "protectie_foc_fara_clasa" });
    expect(tarifeazaExtras(e, 10, "rezidential", duct(" EI 120"))).toMatchObject({ codEroare: "protectie_foc_fara_pret" });
    // Lista firmei, cu EI120 scris: prețul ei.
    const lista = { valabil: "2026-12-01", pe_mp: { 60: 50, 120: 70, 180: null } };
    expect(tarifeazaExtras(e, 10, "rezidential", duct(" EI 120"), undefined, lista).pret!.pret_unitar).toBe(125.3);
    expect(tarifeazaExtras(e, 10, "rezidential", duct(" EI60"), undefined, lista).pret!.pret_unitar).toBe(89.5);
  });

  it("tubulatura izolată obișnuit, fără clasă de foc, se tarifează", () => {
    const text = "Izolarea termica a tubulaturilor cu saltele de vata minerala 50mm + jacketing de tabla";
    const r = tarifeazaExtras(extrasa({
      index: 1, sistem: "vata_minerala", diametru_valoare: null, diametru_tip: null, grosime_mm: 50, forma: "mp",
      straturi_extra: [{ sistem: "tabla", grosime_mm: null }],
    }), 1, "rezidential", text);
    expect(r.pret!.pret_unitar).toBe(79.73);
  });

  it("o țeavă izolată la temperatură înaltă nu e tubulatură", () => {
    expect(esteProtectieLaFocTubulatura("Teava de inox, izolatie vata 50 mm rezistenta la temperatura de peste 600°C")).toBe(false);
  });
});

describe("seria tevii dupa material", () => {
  const pe = async (text: string, um = "ml") => (await proceseazaRegistru(await parseFoi(await registru([
    ANTET, [1, text, um, 10],
  ])), { stoc: stocInMemorie() })).linii.find((x) => x.bruta.text.includes(text))!;

  it("seria de cupru e cea din registrul de conversie al firmei", () => {
    const json = JSON.parse(readFileSync("data/referinte/conversii-tevi.json", "utf8")) as {
      serii_diametre: { material: string; dn: number | null; diametru_exterior: number }[];
    };
    const cupru = Object.fromEntries(json.serii_diametre
      .filter((s) => s.material === "cupru").map((s) => [s.dn, s.diametru_exterior]));
    expect(DN_TO_OD_CUPRU).toEqual(cupru);
  });

  it("DN15 de cupru se cauta pe randul 18, nu pe 22 (seria din registrul firmei), cu nota", async () => {
    const l = await pe("Izolatie elastomer 13 mm pe teava de cupru DN15");
    const rand18 = tarifeaza({ diametru: { valoare: 18, tip: "exterior" }, straturi: [{ sistem: "elastomer", grosime_mm: 13 }], forma: "ml", cantitate: 1 });
    expect((l.pret as RezultatTarifare).straturi[0]!.rand_lista).toBe(18);
    expect(l.pret!.pret_unitar).toBe(rand18.pret_unitar);
    expect(l.pret!.motiveDeVerificat).toContain("serie_cupru");
    expect(l.necesitaValidare).toBe(false);
  });

  it("la DN80 seria cuprului e chiar ISO: nimic de schimbat, nimic de marcat", async () => {
    const l = await pe("Izolatie elastomer 19 mm pe teava de cupru DN80");
    expect((l.pret as RezultatTarifare).straturi[0]!.rand_lista).toBe(89);
    expect(l.necesitaValidare).toBe(false);
  });

  it("„cu vata minerala” nu e cupru", async () => {
    const l = await pe("Izolatie cu vata minerala 30 mm Cu folie DN15");
    expect((l.pret as RezultatTarifare).straturi[0]!.rand_lista).toBe(22);
    expect(l.pret!.motiveDeVerificat ?? []).not.toContain("serie_cupru");
  });

  it("teava de inox in DN ramane pe ISO, dar e marcata", async () => {
    const l = await pe("Izolatie elastomer 13 mm pe teava din inox DN15");
    expect((l.pret as RezultatTarifare).straturi[0]!.rand_lista).toBe(22);
    expect(l.pret!.motiveDeVerificat).toContain("serie_inox");
  });

  it("tabla de inox (jacheta) nu e teava de inox", async () => {
    const l = await pe("Izolatii cu vata minerala si protectie cu tabla de inox 0,5 mm DN50, g40 - ML");
    expect(l.pret!.motiveDeVerificat ?? []).not.toContain("serie_inox");
  });
});

describe("UM in bucati pe izolatie dreapta", () => {
  it("pretul ramane pe ml, dar pozitia merge la om (spital, randurile 26–28)", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET, [1, "Izolatie elastomer 19 mm Dn 100 (114,3 x 4,5)", "buc.", 750],
    ])), { stoc: stocInMemorie() });
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.pret!.pret_unitar).toBe(tarifeazaSimplu("elastomer", 100, 19, "ml").pret_unitar);
    expect(l.pret!.motiveDeVerificat).toContain("um_bucata");
    expect(l.necesitaValidare).toBe(true);
  });

  it("un cot in bucati e o piesa: nimic de marcat", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET, [1, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - COT", "buc", 9],
    ])), { stoc: stocInMemorie() });
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.pret!.motiveDeVerificat ?? []).not.toContain("um_bucata");
  });
});

describe("grosimea scrisa de client nu se completeaza de la conducta", () => {
  it("„Di76, g48 - COT” nu primeste 50 mm de la „Di76, g50 - ML”", async () => {
    const rez = await proceseazaRegistru(await parseFoi(await registru([
      ANTET,
      [1, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di76, g48 - COT", "buc", 1],
      [2, "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di76, g50 - ML", "ml", 20],
    ])), { stoc: stocInMemorie() });
    const cot = rez.linii.find((x) => x.bruta.text.includes("g48"))!;
    // 48 ramane cum l-a scris clientul; pretul e pe cea mai apropiata grosime din lista, marcat.
    expect(cot.extras.grosime_mm).toBe(48);
    expect((cot.pret as RezultatTarifare).straturi[0]!.grosime_mm).toBe(50);
    expect(cot.pret!.motiveDeVerificat).toContain("grosime_apropiata");
    expect(cot.pret!.note!.join(" ")).not.toContain("conducta de acelasi diametru");
  });
});

describe("livrarea de teava, cu izolatia in pret", () => {
  it("„Teava din otel zincata ... imbinata ... izolatie 20 mm” (spital): doar izolatia, de verificat", () => {
    const r = tarifeazaExtras(extrasa({ index: 0, sistem: "vata_minerala", diametru_valoare: 25, grosime_mm: 20 }), 1,
      "rezidential", "Teava din otel zincata serie medie, Dn 1\", imbinata prin cuplaje rapide,inclusiv fitinguri, "
        + "treceri prin pereti si plansee, sistem complet de sustinere, izolatie in grosime de 20 mm protejata cu folie");
    expect(r.pret!.pret_unitar).toBe(tarifeazaSimplu("vata_minerala", 25, 20, "ml").pret_unitar);
    expect((r.pret as RezultatTarifare).motiveDeVerificat).toContain("doar_izolatia");
  });

  it("„Izolatie ... pe teava DN25” ramane izolatie", () => {
    const r = tarifeazaExtras(extrasa({ index: 0, sistem: "vata_minerala", diametru_valoare: 25, grosime_mm: 20 }), 1,
      "rezidential", "Izolatie vata minerala 20 mm pe teava din otel zincat DN25, inclusiv fitinguri");
    expect(r.pret).toBeDefined();
  });
});

describe("grosimea de la conductă nu trimite linia la model", () => {
  // Cererea TRANSAVIA: casetele n-au grosime în text, dar conducta de același
  // diametru o are. Cu model, încrederea lui (0,85 într-o rulare, sub prag în
  // alta) scotea toate 24 de casete „De verificat” fără motiv.
  const RANDURI = [
    ANTET,
    [1, "IZOLATII | Caseta izolatie armaturi cu flanse DN100 din tabla aluminiu si vata minerala", "buc", 1],
    [2, "IZOLATII | Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - ML", "ml", 20],
  ];

  it("caseta rămâne a regulilor, „Gata”, la fel cu și fără model", async () => {
    const trimise: string[] = [];
    const nesigur: Extractor = async (linii) => {
      trimise.push(...linii.map((l) => l.text));
      return linii.map((l) => extrasa({
        index: l.index, sistem: "vata_minerala", diametru_valoare: 100, diametru_tip: "DN", grosime_mm: null,
        forma: "flansa", straturi_extra: [{ sistem: "tabla", grosime_mm: null }], incredere: 0.6,
      }));
    };
    const cuModel = await proceseazaRegistru(await parseFoi(await registru(RANDURI)), {
      stoc: stocInMemorie(), extrage: nesigur,
    });
    const faraModel = await proceseazaRegistru(await parseFoi(await registru(RANDURI)), { stoc: stocInMemorie() });

    expect(trimise).toEqual([]);
    for (const rez of [cuModel, faraModel]) {
      const caseta = rez.linii.find((l) => l.bruta.text.includes("Caseta"))!;
      expect(caseta.sursa).toBe("regex");
      expect(caseta.necesitaValidare).toBe(false);
      expect(caseta.pret!.pret_unitar).toBe(121.67); // Oferta 284, DN100
    }
  });
});

describe("izolarea unui echipament", () => {
  it("distribuitorul de abur iese 2.296,70, ca in Oferta 284, din suprafata lui, nu pe metru de țeavă", () => {
    const text = "IZOLATII | Izolare echipament DISTRIBUITOR ABUR cu vata minerala si protectie cu tabla de aluminiu, "
      + "g100 D=500, L=4500, 10 racorduri";
    // Ce citea modelul: D=500 ca țeavă, deci 191,83 € prin formula pe mp.
    const r = tarifeazaExtras(extrasa({
      index: 0, sistem: "vata_minerala", diametru_valoare: 500, diametru_tip: "exterior", grosime_mm: 100,
      straturi_extra: [{ sistem: "tabla", grosime_mm: null }],
    }), 1, "rezidential", text);
    expect(r.pret!.pret_unitar).toBe(2296.7);
    expect((r.pret as RezultatTarifare).motiveDeVerificat).toContain("echipament_suprafata");
  });

  it("echipament fara D si L pe rand: ramane fara pret, cu motivul", () => {
    const r = tarifeazaExtras(extrasa({ index: 0, sistem: "vata_minerala", grosime_mm: 100 }), 1,
      "rezidential", "Izolare echipament boiler cu vata minerala 100 mm");
    expect(r.codEroare).toBe("echipament");
  });

  it("„distribuitor” singur rămâne formă de pe țeavă", () => {
    const r = tarifeazaExtras(extrasa({ index: 0, sistem: "vata_minerala", diametru_valoare: 50, grosime_mm: 50 }), 1,
      "rezidential", "Izolatie vata minerala 50 mm distribuitor DN50");
    expect(r.pret).toBeDefined();
  });
});
