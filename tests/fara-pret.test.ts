/**
 * Nicio poziție dintr-o cerere de ofertă nu rămâne fără preț (8 octombrie
 * 2026, cerut de Andrei): avem toate listele firmei pe rezidențial și pe
 * industrial, iar restul se calculează după regulile firmei. Ce e calculat pe
 * o regulă cu o singură dovadă iese cu preț, dar la „De verificat”.
 *
 * Prima parte rulează pe cele 10 fișiere de client, pe ambele tipuri de
 * ofertă. Restul ține câte o regulă, pe rândul real din care a ieșit.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CLIENTI, cuClienti } from "./conditii.js";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { parseFoi } from "../src/import/parse-workbook.js";
import { proceseazaRegistru, tarifeazaExtras } from "../src/import/nucleu.js";
import { extrageDeterminist } from "../src/import/extract-regex.js";
import { mapariStatice } from "../src/import/mapari-statice.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { tarifeaza, tarifeazaPeMp } from "../src/pricing/engine.js";
import type { RezultatTarifare } from "../src/pricing/types.js";
import type { LinieExtrasa } from "../src/import/schema.js";

const DIR = CLIENTI;

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "izorep-fara-pret-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

async function linii(randuri: (string | number | null)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lista");
  ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
  for (const r of randuri) ws.addRow(r);
  const cale = join(dir, "test.xlsx");
  await wb.xlsx.writeFile(cale);
  return (await proceseazaRegistru(await parseFoi(cale), { stoc: stocInMemorie() })).linii;
}

const extrasa = (p: Partial<LinieExtrasa>): LinieExtrasa => ({
  index: 0, sistem: "vata_minerala", diametru_valoare: null, diametru_tip: null, grosime_mm: null,
  forma: "ml", gol_latime_mm: null, gol_inaltime_mm: null, straturi_extra: [],
  incredere: 0.9, motiv: "test", ...p,
});

const motive = (p: unknown): string[] => (p as RezultatTarifare | undefined)?.motiveDeVerificat ?? [];

describe("cererile de ofertă ale clienților", () => {
  for (const destinatie of ["rezidential", "industrial"] as const) {
    // Din 23 noiembrie 2026 (firma: „fără rând în ofertă, până răspunde
    // clientul”) o poziție poate rămâne „Fără preț”, dar doar cu o cauză care
    // se întreabă clientul sau se pune de mână; niciuna fără cauză.
    cuClienti(`pe ${destinatie}: o poziție fără preț are doar o cauză de întrebat clientul`, async () => {
      const DE_INTREBAT = new Set(["grosime_ambigua", "gol_fara_dimensiuni", "tabla_fara_material", "lipseste_materialul",
        "demontare", "fara_pret_pe_mp", "fara_diametru", "livrare_teava", "echipament", "grosime_inexistenta",
        // Lista Conlit (30 noiembrie 2026): fără clasă se întreabă clientul; clasa fără preț se pune de mână.
        "protectie_foc_fara_clasa", "protectie_foc_fara_pret"]);
      const fara: string[] = [];
      for (const f of readdirSync(DIR).filter((x) => x.endsWith(".xlsx") && !x.startsWith("~$"))) {
        const r = await importaFisier(join(DIR, f), { faraModel: true, destinatie, stoc: stocInMemorie() });
        for (const l of r.linii) {
          if (l.extras.sistem !== null && !l.pret && !DE_INTREBAT.has(l.codEroare ?? "")) {
            fara.push(`${f} r${l.bruta.rand}: ${l.codEroare} — ${l.bruta.text.slice(0, 80)}`);
          }
        }
      }
      expect(fara).toEqual([]);
    });

    // 16 octombrie 2026: pe Render, cu modelul pornit, TRANSAVIA ieșea 98 „Gata”
    // în loc de 99 (distribuitorul trecea prin model și regula dovedită nu mai
    // conta), Transavia inox 67 în loc de 69. Modelul de aici e cel mai rău caz:
    // întoarce citirea parțială a regulilor, cu încredere mică.
    cuClienti(`pe ${destinatie}: cu model nu ies mai puține „Gata” decât fără model`, async () => {
      const pierdute: string[] = [];
      for (const f of readdirSync(DIR).filter((x) => x.endsWith(".xlsx") && !x.startsWith("~$"))) {
        const foi = await parseFoi(join(DIR, f));
        const gata = async (cuModel: boolean): Promise<number> => {
          const extrage = async (l: { index: number; text: string; um?: string; sectiune?: string }[]) =>
            l.map((x) => ({ ...extrageDeterminist(x.index, x.text, x.um, x.sectiune).linie, index: x.index, incredere: 0.5, motiv: "test" }));
          const r = await proceseazaRegistru(structuredClone(foi), {
            stoc: stocInMemorie(), mapari: mapariStatice(), destinatie, ...(cuModel ? { extrage } : {}),
          });
          return r.linii.filter((l) => l.extras.sistem !== null && l.pret && !l.necesitaValidare).length;
        };
        const fara = await gata(false);
        const cu = await gata(true);
        if (cu < fara) pierdute.push(`${f}: ${fara} fără model, ${cu} cu model`);
      }
      expect(pierdute).toEqual([]);
    });
  }
});

describe("tabla fără grosime scrisă", () => {
  it("inoxul ia 0,4 mm (răspunsul firmei), fără să mai ceară ochi", () => {
    const r = tarifeaza({
      diametru: { valoare: 89, tip: "interior" },
      straturi: [{ sistem: "vata_minerala", grosime_mm: 50 }, { sistem: "tabla_inox" }],
      forma: "ml", cantitate: 1, destinatie: "industrial",
    });
    expect(r.straturi[1]!.grosime_mm).toBe(0.4);
    expect(r.motiveDeVerificat ?? []).not.toContain("grosime_jacheta_apropiata");
  });

  it("aluminiul pe mp, pe industrial (0,6 și 0,8 au amândouă preț), ia 0,8", () => {
    const r = tarifeazaPeMp({ straturi: [{ sistem: "vata_minerala", grosime_mm: 50 }, { sistem: "tabla" }], cantitate: 1, destinatie: "industrial" });
    expect(r.straturi[1]!.grosime_mm).toBe(0.8);
  });

  it("„min 0,5 mm” (spitalul) ia 0,6, cea mai subțire care o acoperă, de verificat", async () => {
    const l = (await linii([[1, "Sistem complet de protectie mecanica a izolatiilor din tabla zincata cu grosimea de min 0,5 mm", "mp", 290]]))
      .find((x) => x.extras.sistem !== null);
    expect(l!.pret!.pret_unitar).toBe(45);
    expect(motive(l!.pret)).toContain("grosime_apropiata");
  });
});

describe("Transavia inox pe rezidențial", () => {
  cuClienti("inoxul nu trimite nicio poziție la verificat; rămân doar cele cu motivul lor", async () => {
    const f = join(DIR, "cerere-de-oferta-transavia-inox.xlsx");
    const r = await importaFisier(f, { faraModel: true, destinatie: "rezidential", stoc: stocInMemorie() });
    const cuPret = r.linii.filter((l) => l.extras.sistem !== null && l.pret);
    // 71: caseta DN150 (r70) n-are conductă de același diametru, deci nici grosime
    // (23 noiembrie 2026: se întreabă clientul).
    expect(cuPret).toHaveLength(71);
    expect(cuPret.filter((l) => motive(l.pret).includes("segment_diferit"))).toEqual([]);
  });
});

describe("prețul pe mp, când lista segmentului nu-l are", () => {
  it("tablă 0,6 mm pe rezidențial: prețul pe mp din lista industrială (0,8 e identic în amândouă)", () => {
    const r = tarifeazaPeMp({ straturi: [{ sistem: "tabla", grosime_mm: 0.6 }], cantitate: 1 });
    expect(r.pret_unitar).toBe(45);
    expect(r.motiveDeVerificat).toContain("mp_din_celalalt_segment");
  });

  it("elastomer 40 mm pe mp (spitalul): fără preț, nu extrapolat (firma: „nu avem prețuri peste 32 mm”)", () => {
    expect(() => tarifeazaPeMp({ straturi: [{ sistem: "elastomer", grosime_mm: 40 }], cantitate: 1 })).toThrow(/pret pe mp/);
  });
});

describe("rândurile care nu se ofertează", () => {
  it("tubulatura flexibilă izolată și rezervorul izolat (Book15) vin izolate de la producător", async () => {
    const l = await linii([
      [1, "Supply, insulated flexible circular duct made of laminated aluminum with 25 mm fiberglass insulation, Ø125", "ml", 10],
      [2, "Storage tank for hot and chilled water, with 20 mm closed polyethylene cells insulation, with PVC outer protection", "pcs", 1],
    ]);
    const preizolate = l.filter((x) => x.preizolat);
    expect(preizolate).toHaveLength(2);
    expect(preizolate.every((x) => x.extras.sistem === null)).toBe(true);
  });
});

describe("rânduri fără tot ce cere lista, completate din același fișier", () => {
  it("golul EI180 fără dimensiuni (Matari) rămâne fără preț: golul e al lucrării, nu al țevii", async () => {
    // Ca în fișierul real: secțiunea e o celulă îmbinată, golul stă în coloana lui.
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Matari");
    ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate", "Dimensiune gol"]);
    for (const [sectiune, rand] of [
      ["Teceri prin pereti rezistenti la foc EI30", [1, "Teava OL/OLZN DN15", "buc", 6, "130/130"]],
      ["Teceri prin pereti rezistenti la foc EI180", [2, "Teava OL/OLZN DN15", "buc", 4, null]],
    ] as const) {
      const r = ws.addRow([sectiune]);
      ws.mergeCells(r.number, 1, r.number, 5);
      ws.addRow([...rand]);
    }
    const cale = join(dir, "matari.xlsx");
    await wb.xlsx.writeFile(cale);
    const l = (await proceseazaRegistru(await parseFoi(cale), { stoc: stocInMemorie() })).linii;
    const fara = l.find((x) => x.bruta.cantitate === 4)!;
    // Până pe 23 noiembrie 2026: 23,05 €, golul luat de la aceeași țeavă. Firma: „poate
    // să fie țeava DN15 și să aibă golul 500/500 sau 100/100” (și oferta Matari semnată
    // le-a lăsat fără preț).
    expect([fara.pret, fara.codEroare]).toEqual([undefined, "gol_fara_dimensiuni"]);
  });

  it("grosimea ca interval („20 to 50mm”, Book15) ia capătul de sus, de verificat", async () => {
    const l = (await linii([[1, "Rectangular duct insulated with 20 to 50mm mineral wool", "m2", 100]]))
      .find((x) => x.extras.sistem !== null);
    expect(l!.extras.grosime_mm).toBe(50);
    expect(motive(l!.pret)).toContain("grosime_interval");
  });
});

describe("lucrări fără listă proprie", () => {
  it("banda autoadezivă pe armături: elastomerul de 9 mm pe primul rând, de verificat", () => {
    const r = tarifeazaExtras(extrasa({ sistem: "elastomer" }), 45, "rezidential", "Izolatii armaturi banda autoadeziva");
    expect(r.pret!.pret_unitar).toBeGreaterThan(0);
    expect(motive(r.pret)).toContain("banda_armaturi");
  });

  // Rândul spitalului, cu vata scrisă: jacheta pe care textul n-o numește iese din preț.
  // Fără vata (cum e în cerere), din 1 decembrie 2026 e întrebare: materialul presupus
  // de model nu tarifează (firma: lipsa materialului se întreabă de fiecare dată).
  async function cuFolie(text: string) {
    return proceseazaRegistru(await parseFoi(await (async () => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Lista");
      ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
      ws.addRow([1, text, "ml", 100]);
      const cale = join(dir, "folie.xlsx");
      await wb.xlsx.writeFile(cale);
      return cale;
    })()), {
      stoc: stocInMemorie(),
      extrage: async (ls) => ls.map((x) => extrasa({
        index: x.index, diametru_valoare: 25, diametru_tip: "DN", grosime_mm: 20,
        straturi_extra: [{ sistem: "tabla", grosime_mm: null }],
      })),
    });
  }

  it("o jachetă pe care textul n-o numește nu intră în preț (spitalul, „protejată cu folie”)", async () => {
    const rez = await cuFolie("Teava din otel zincata serie medie, Dn 1\", imbinata prin cuplaje rapide, izolatie vata in grosime de 20 mm protejata cu folie");
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect((l.pret as RezultatTarifare).straturi.map((s) => s.sistem)).toEqual(["vata_minerala"]);
    expect(l.necesitaValidare).toBe(true);
  });

  it("fără material scris, citirea modelului nu-l presupune: întrebare pentru client", async () => {
    const rez = await cuFolie("Teava din otel zincata serie medie, Dn 1\", imbinata prin cuplaje rapide, izolatie in grosime de 20 mm protejata cu folie");
    const l = rez.linii.find((x) => x.extras.sistem !== null)!;
    expect(l.pret).toBeUndefined();
    expect(l.codEroare).toBe("lipseste_materialul");
  });
});
