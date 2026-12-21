/**
 * Plan v2, Faza 8, punctul 1: motorul tarifează pe catalogul instalat. Fără
 * nimic instalat sunt listele din fișiere, deci toată suita motorului rămâne cum
 * era; după fiecare test de aici catalogul se scoate.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { tarifeaza, tarifeazaSimplu } from "../src/pricing/engine.js";
import { tarifeazaGolFoc } from "../src/pricing/goluri-foc.js";
import {
  catalogActiv, catalogDePornire, grosimiOferite, instaleazaCatalog, listaPe, scoateCatalogul, sistemePe,
  type Destinatie, type ListaGoluriFoc, type ListaPreturi,
} from "../src/pricing/lists.js";
import { catalogDin, copiaListei, listaDePornire, type ContinutLista, type ListaFirma } from "../src/pricing/liste-firma.js";
import { PozitieNetarifata, type Sistem } from "../src/pricing/types.js";
import { tipuriOferta } from "../web/import/vizual.js";

afterEach(scoateCatalogul);

const pornire = (s: Sistem, d: Destinatie): ListaPreturi => structuredClone(listaDePornire(s, d)) as ListaPreturi;
const scrisa = (sistem: Sistem, destinatie: Destinatie, continut: ContinutLista): ListaFirma =>
  ({ sistem, destinatie, versiune: "v1", cand: "2026-12-21T10:00:00Z", cine: "Ana", continut });
const elastomer = (destinatie?: Destinatie) => tarifeaza({
  diametru: { valoare: 50, tip: "DN" }, straturi: [{ sistem: "elastomer", grosime_mm: 25 }], forma: "ml", cantitate: 1,
  ...(destinatie ? { destinatie } : {}),
});

describe("catalogul instalat", () => {
  it("fără nimic instalat: listele din fișiere, și la fel cu lista firmei neschimbată", () => {
    expect(catalogActiv()).toBe(catalogDePornire());
    const inainte = elastomer().pret_unitar;
    expect(inainte).toBe(16.42);
    instaleazaCatalog(catalogDin([]));
    expect(catalogActiv().peDestinatie).toEqual(catalogDePornire().peDestinatie);
    expect(elastomer().pret_unitar).toBe(inainte);
  });

  it("o celulă schimbată schimbă prețul; scoasă, poziția nu se mai ofertează; catalogul scos pune totul la loc", () => {
    const l = pornire("elastomer", "rezidential");
    const cheie = Object.keys(l.cells).find((k) => l.cells[k] && k.endsWith("|25") && Math.abs(Number(k.split("|")[0]) - 60) < 3)!;
    l.cells[cheie] = 99.5;
    instaleazaCatalog(catalogDin([scrisa("elastomer", "rezidential", l)]));
    expect(elastomer().pret_unitar).toBe(99.5);
    // Lista industrială e alta: nu se mișcă.
    const industrial = elastomer("industrial").pret_unitar;
    expect(industrial).not.toBe(99.5);

    const fara = structuredClone(l);
    delete fara.cells[cheie];
    instaleazaCatalog(catalogDin([scrisa("elastomer", "rezidential", fara)]));
    let pret: number | null = null;
    try { pret = elastomer().pret_unitar; } catch (e) { expect(e).toBeInstanceOf(PozitieNetarifata); }
    expect(pret).not.toBe(0);
    expect(pret).not.toBe(16.42);

    scoateCatalogul();
    expect(elastomer().pret_unitar).toBe(16.42);
  });

  it("golurile la foc iau și ele lista instalată", () => {
    const g = structuredClone(listaDePornire("goluri_foc", "rezidential")) as ListaGoluriFoc;
    g.praguri_suprafata = g.praguri_suprafata.map((p) => ({ ...p, pret_buc: 77 }));
    instaleazaCatalog(catalogDin([scrisa("goluri_foc", "rezidential", g)]));
    expect(tarifeazaGolFoc({ gol: { latime_mm: 200, inaltime_mm: 200 }, cantitate: 1 }).pret_unitar).toBe(77);
  });

  it("instalarea nu schimbă listele de pornire", () => {
    const l = pornire("pvc", "rezidential");
    for (const k of Object.keys(l.cells)) l.cells[k] = 1;
    instaleazaCatalog(catalogDin([scrisa("pvc", "rezidential", l)]));
    expect(Object.values((listaDePornire("pvc", "rezidential") as ListaPreturi).cells).every((v) => v === 1)).toBe(false);
  });
});

describe("rafinăria (D24)", () => {
  it("tipul ofertei apare doar când există o listă, sau când cererea îl are deja", () => {
    expect(JSON.stringify(tipuriOferta())).not.toContain("rafinarie");
    expect(JSON.stringify(tipuriOferta("rafinarie"))).toContain("rafinarie");
    instaleazaCatalog(catalogDin([scrisa("elastomer", "rafinarie", copiaListei(pornire("elastomer", "industrial"), "rafinarie"))]));
    expect(JSON.stringify(tipuriOferta())).toContain("rafinarie");
  });

  it("materialul cu listă ia prețul ei; cel fără listă ia prețul altui tip, „De verificat”", () => {
    const l = copiaListei(pornire("elastomer", "rezidential"), "rafinarie");
    for (const k of Object.keys(l.cells)) l.cells[k] = l.cells[k]! + 100;
    instaleazaCatalog(catalogDin([scrisa("elastomer", "rafinarie", l)]));
    expect(sistemePe("rafinarie")).toEqual(["elastomer"]);
    const cu = elastomer("rafinarie");
    expect(cu.pret_unitar).toBe(116.42);
    expect(cu.motiveDeVerificat ?? []).not.toContain("segment_diferit");
    const fara = tarifeaza({
      diametru: { valoare: 50, tip: "DN" }, straturi: [{ sistem: "vata_minerala", grosime_mm: 30 }], forma: "ml", cantitate: 1, destinatie: "rafinarie",
    });
    expect(fara.motiveDeVerificat).toContain("segment_diferit");
  });

  it("o grosime care e doar în lista scrisă de om se oferă la completare", () => {
    const l = pornire("elastomer", "rezidential");
    l.grosimi_mm = [...l.grosimi_mm, 77];
    expect(grosimiOferite("elastomer")).not.toContain(77);
    instaleazaCatalog(catalogDin([scrisa("elastomer", "rezidential", l)]));
    expect(grosimiOferite("elastomer")).toContain(77);
    expect(listaPe("elastomer", "rezidential")!.grosimi_mm).toContain(77);
  });
});

it("serverul nu instalează niciodată un catalog: starea modulului ar amesteca firmele", () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  const cu = (readdirSync(src, { recursive: true }) as string[])
    .filter((f) => f.endsWith(".ts") && /instaleazaCatalog\s*\(/.test(readFileSync(src + f, "utf8")));
  expect(cu).toEqual([]);
  expect(tarifeazaSimplu("elastomer", 50, 25, "ml").pret_unitar).toBe(16.42);
});
