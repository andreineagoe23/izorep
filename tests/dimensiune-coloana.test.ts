/**
 * Etapa 3 din `docs/plan-v1.md` (N4 din demo-ul din 16 noiembrie 2026): diametrul
 * în coloana lui. Sun Plaza, foaia „Spiro”: „Pos | Description | Size | TOTAL”, sub
 * două rânduri de antet de proiect. Importul lua „Size” drept cantitate, iar
 * rândurile rămâneau fără diametru.
 */
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { existsSync } from "node:fs";
import { CLIENTI, areClienti } from "./conditii.js";
import { parseFoiBuffer } from "../src/import/parse-workbook.js";
import { proceseazaRegistru } from "../src/import/nucleu.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { amprentaFoaie, coloanaDimensiune, coloaneCantitate, textDimensiune } from "../src/import/mapare.js";
import { coloaneCitite, mapareAleasa } from "../src/import/coloane.js";

/** Foaia „Spiro”, cu forma ei: antetul proiectului, antetul dublat, „Size” și „TOTAL”. */
async function foaieSpiro(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Spiro");
  ws.getRow(2).values = ["Project: ", "Sala test", null, "OFFER REQUEST", "OFFER REQUEST"];
  ws.getRow(3).values = ["Date", "07,09,2026", null, "OFFER REQUEST", "OFFER REQUEST"];
  ws.getRow(6).values = ["Pos", "Description", null, null, "Size", "TOTAL"];
  ws.getRow(7).values = ["Pos", "Description", null, null, "Size", "TOTAL"];
  ws.mergeCells("B6:D6");
  ws.mergeCells("B7:D7");
  const randuri: [number, number | null][] = [[100, 50], [125, 20], [250, 285], [280, null], [400, 13]];
  randuri.forEach(([size, total], i) => {
    const r = 8 + i;
    ws.getRow(r).values = [i + 1, "Tubulatura spiro [m] -  Vata minerala 30 mm", null, null, size, total];
    ws.mergeCells(`B${r}:D${r}`);
  });
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

describe("diametrul în coloana lui (N4)", () => {
  it("antetul e rândul cu etichetele de coloană, nu cel al proiectului; „Size” e diametrul, „TOTAL” cantitatea", async () => {
    const [f] = await parseFoiBuffer(await foaieSpiro());
    expect(f!.antet?.rand).toBe(6);
    expect(coloanaDimensiune(f!)).toEqual({ col: 4, dn: false });
    expect(coloaneCantitate(f!)).toEqual({ coloana: 5, parti: [] });
  });

  it("fără model: fiecare rând cu diametrul și cantitatea lui, „[m]” e unitatea", async () => {
    const r = await proceseazaRegistru(await parseFoiBuffer(await foaieSpiro()), { stoc: stocInMemorie() });
    const p = r.linii.filter((l) => l.extras.sistem !== null);
    // Ø280 fără „TOTAL”: 0, nu diametrul.
    expect(p.map((l) => [l.extras.diametru_valoare, l.bruta.cantitate])).toEqual([[100, 50], [125, 20], [250, 285], [280, 0], [400, 13]]);
    expect(p.every((l) => l.pret !== undefined)).toBe(true);
    // „Tubulatura spiro [m]”: unitatea e în text, deci nu mai e „De verificat” pentru UM.
    expect(p.flatMap((l) => l.pret?.motiveDeVerificat ?? [])).not.toContain("um_lipsa");
  });

  it("numărul singur e diametrul; sub „DN”, DN-ul; restul rămâne cum e scris", () => {
    expect([textDimensiune(100), textDimensiune("125"), textDimensiune(" 88,9 "), textDimensiune(50, true)])
      .toEqual(["Ø100", "Ø125", "Ø88.9", "DN50"]);
    expect([textDimensiune("130/130"), textDimensiune("400x300"), textDimensiune("Ø450 mm")]).toEqual(["130/130", "400x300", "Ø450 mm"]);
  });

  it("cu coloanele alese (mapare), celula goală de cantitate e 0, nu 1, iar „Size” intră ca Ø", async () => {
    const foi = await parseFoiBuffer(await foaieSpiro());
    const m = mapareAleasa(foi[0]!, undefined, { cantitate: 5, denumire: 1, dimensiune: 4 });
    const mapari = new Map([[amprentaFoaie(foi[0]!), { amprenta: amprentaFoaie(foi[0]!), mapare: m, fisier: "x", foaie: "Spiro", model: "om", generat: "" }]]);
    const r = await proceseazaRegistru(foi, { stoc: stocInMemorie(), mapari: mapari as never });
    const p = r.linii.filter((l) => l.extras.sistem !== null);
    expect(p.map((l) => [l.extras.diametru_valoare, l.bruta.cantitate])).toEqual([[100, 50], [125, 20], [250, 285], [280, 0], [400, 13]]);
  });

  it("alegerea omului: „Diametrul e în coloana E” pune rolul, „în descriere” îl scoate", async () => {
    const [f] = await parseFoiBuffer(await foaieSpiro());
    const m = mapareAleasa(f!, undefined, { cantitate: 5, denumire: 1, dimensiune: 4 });
    expect(coloaneCitite(m)).toEqual({ cantitate: 5, denumire: 1, dimensiune: 4 });
    expect(coloaneCitite(mapareAleasa(f!, m, { cantitate: 5, denumire: 1, dimensiune: null })).dimensiune).toBeNull();
    // Fără `dimensiune` în alegere, rămâne ce era.
    expect(coloaneCitite(mapareAleasa(f!, m, { cantitate: 5, denumire: 1 })).dimensiune).toBe(4);
  });
});

const SUN = `${CLIENTI}/demo-16-nov/1. I-OFFER REQUEST_OFM_P&C Sun Plaza_ izolatii.xlsx`;

describe("Sun Plaza, fișierul de la demo", () => {
  // Fișierul demo-ului stă lângă celelalte fișiere ale clienților (`../attachments`), nu în repo.
  it.skipIf(!areClienti || !existsSync(SUN))("Spiro: 9 diametre din „Size”; Rectang: Conlit pe clasă, plenumul, cantitatea goală e 0", async () => {
    const r = await importaFisier(SUN, { faraModel: true, stoc: stocInMemorie() });
    const pe = (foaie: string) => r.linii.filter((l) => l.bruta.foaie === foaie && l.extras.sistem !== null);
    expect(pe("Spiro").map((l) => [l.extras.diametru_valoare, l.bruta.cantitate])).toEqual([
      // Ø280: „TOTAL” gol în fișier. Era citit 280 (diametrul), adică 4.611,60 € în plus.
      [100, 50], [125, 20], [160, 30], [200, 25], [250, 285], [280, 0], [315, 90], [355, 2], [400, 13],
    ]);
    const rect = Object.fromEntries(pe("Rectang").map((l) => [l.bruta.rand, l]));
    // „Conlit 60 min” = EI60 din lista Conlit; „Conlit 120 min”, fără preț în lista de pornire.
    expect(rect[11]!.pret?.pret_unitar).toBe(48);
    expect(rect[11]!.necesitaValidare).toBe(false);
    expect(rect[10]!.codEroare).toBe("protectie_foc_fara_pret");
    // „Izolatie plenum … vata 30 mm”: izolarea plenumului, nu altă meserie.
    expect(rect[12]!.pret?.pret_unitar).toBe(16.17);
    // Fără cantitate scrisă: 0, nu numărul poziției.
    expect([rect[9]!.bruta.cantitate, rect[10]!.bruta.cantitate]).toEqual([0, 0]);
  });
});
