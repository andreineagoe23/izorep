/**
 * Pozele pentru situație, cu prețul pe rând (D19, D20, plan v2, Faza 5): o
 * pagină de carnet cu manșete și vane ajunge în situație; prețul vine din
 * poziția găsită în plan, iar ce nu e în ofertă intră la prețul scris de om.
 */
import { describe, expect, it } from "vitest";
import { parseFoiBuffer } from "../src/import/parse-workbook.js";
import { proceseazaRegistru } from "../src/import/nucleu.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { agrega, FARA_ZONA, type RandSantier } from "../src/santier/agrega.js";
import { RaspunsPoza } from "../src/santier/schema.js";
import { registruCerere } from "../src/santier/registru.js";
import { spreCerere, type LinieCerere } from "../src/santier/spre-cerere.js";
import {
  cuLucrariInPlus, executatDinMasuratori, locuriDinPoze, potriveste, preturiPeRanduri,
} from "../src/lucrari/potrivire.js";
import { aceeasiLucrare } from "../src/lucrari/amprenta.js";
import { cuPozitiePeste, situatieNoua, totalSituatie, valideazaSituatie, type PlanSantier } from "../src/lucrari/situatii.js";
import { planDinOferta, type AntetOferta } from "../web/oferta.js";
import { celulaPret, randuriFaraPret } from "../web/pret-rand-vizual.js";
import { cardPagina } from "../web/santier-vizual.js";

const ANTET: AntetOferta = {
  serie: "RAD", numar: "1", data: "21.12.2026", persoana: "", client: "Client", obiectiv: "Test", firma: "RADOIA ISOLIRUNG SRL", localitate: "PALTINIS",
};
async function planDin(linii: LinieCerere[]): Promise<PlanSantier> {
  const rez = await proceseazaRegistru(await parseFoiBuffer(await registruCerere(linii, "Cerere")), { stoc: stocInMemorie() });
  return planDinOferta({
    linii: rez.linii.map((l) => ({ ...l, necesitaValidare: false })), antet: ANTET,
    provenienta: { generatLa: "2026-12-21T10:00:00.000Z", destinatie: "rezidential", model: null, sesiune: "s", fisierSursa: "c.xlsx" },
  }, "S-1", new Map(rez.brute.map((b) => [b.index, b.sectiune ?? ""])));
}
const ELASTOMER = "elastomer 19 mm";
const oferta = (): Promise<PlanSantier> => planDin([
  { zona: "Centrală", text: `Izolatie conducta ø60 cu ${ELASTOMER}`, um: "ml", cantitate: 50 },
  { zona: "Centrală", text: `Izolatie conducta ø60 cu ${ELASTOMER} - MANSETA`, um: "buc", cantitate: 12 },
  { zona: "Centrală", text: `Caseta izolatie vana ø60 cu ${ELASTOMER}`, um: "buc", cantitate: 4 },
]);

/** Ce ar da citirea unei pagini: termenii, prin aceeași schemă ca răspunsul real. */
const pagina = (): RandSantier[] => {
  const t = (element: string, cantitate: number, p: object = {}) => ({
    zona: "Centrală", diametru_valoare: 60, diametru_tip: "exterior", izolatie: "elastomer", grosime_mm: 19, jacheta: null,
    element, cantitate, multiplicator: 1, pret_dublu: false, text: `${cantitate} ${element}`, nesigur: false, ...p,
  });
  const { termeni } = RaspunsPoza.parse({ note: [], termeni: [
    t("ml", 20), t("manseta", 5), t("manseta", 3), t("vana", 2),
    t("filtru", 1), t("alt", 3, { zona: null }),
  ] });
  return agrega(termeni).map((r, i) => ({ ...r, id: `r${i}` }));
};

describe("pagina de carnet cu manșete și vane", () => {
  it("prețul fiecărui rând vine din poziția lui; ce nu e în ofertă îl așteaptă pe om", async () => {
    const plan = await oferta();
    const randuri = pagina();
    const preturi = await preturiPeRanduri(plan, randuri);
    const pe = (element: string) => preturi.get(randuri.find((r) => r.element === element)!.id);
    expect(pe("ml")).toEqual({ fel: "din_plan", pozitie: 1, pret: plan.pozitii[0]!.pretUnitar, peste: false });
    expect(pe("manseta")).toEqual({ fel: "din_plan", pozitie: 2, pret: plan.pozitii[1]!.pretUnitar, peste: false });
    expect(pe("vana")).toEqual({ fel: "din_plan", pozitie: 3, pret: plan.pozitii[2]!.pretUnitar, peste: false });
    expect(plan.pozitii.map((p) => p.pretUnitar)).toEqual([12.58, 3.15, 18.87]);
    expect(pe("filtru")).toEqual({ fel: "in_plus" });
    // O piesă nenumită nu e un metru de țeavă, deși are același material.
    expect(pe("alt")).toEqual({ fel: "in_plus" });
    expect(randuriFaraPret(randuri, preturi)).toBe(2);
  });

  it("ajunge în situație: cantitățile pe poziții, zona ca loc, rândul cu preț ca lucrare în plus", async () => {
    let plan = await oferta();
    const randuri = pagina();
    randuri.find((r) => r.element === "filtru")!.pret = 30;
    const adauga = (x: Parameters<typeof cuPozitiePeste>[1]): number | string => {
      const nou = cuPozitiePeste(plan, x);
      if (typeof nou === "string") return nou;
      plan = nou;
      return nou.pozitii.at(-1)!.nr;
    };
    const { potrivire, erori } = cuLucrariInPlus(plan, potriveste(plan, await executatDinMasuratori(randuri, "rezidential")), adauga);
    expect(erori).toEqual([]);
    expect(potrivire.cantitati).toEqual({ 1: 20, 2: 8, 3: 2, 4: 1 });
    // Fără preț scris, rândul rămâne omului.
    expect(potrivire.nepotrivite.map((x) => x.cantitate)).toEqual([3]);
    expect(plan.pozitii[3]).toMatchObject({ nr: 4, um: "buc", cantitate: 0, pretUnitar: 30, peste: true });
    expect(locuriDinPoze(potrivire)).toEqual({ 1: "Centrală", 2: "Centrală", 3: "Centrală", 4: "Centrală" });
    const s = { ...situatieNoua(plan, "x", "2026-12-21T12:00:00.000Z"), cantitati: potrivire.cantitati };
    expect(valideazaSituatie(plan, s)).toBeNull();
    // 20 × 12,58 + 8 × 3,15 + 2 × 18,87 + 1 × 30.
    expect(totalSituatie(plan, s).curent.total).toBe(344.54);

    // Pozele de luna viitoare: filtrul cade pe poziția adăugată, cu prețul ei, fără să se facă alta.
    const iar = pagina();
    expect((await preturiPeRanduri(plan, iar)).get(iar.find((r) => r.element === "filtru")!.id))
      .toEqual({ fel: "din_plan", pozitie: 4, pret: 30, peste: true });
  });

  it("aceeași lucrare în plus de două ori, la același preț: o singură poziție", async () => {
    const plan = await oferta();
    const alt = (zona: string): RandSantier => ({ ...pagina().find((r) => r.element === "alt")!, zona, pret: 15 });
    const ex = await executatDinMasuratori([alt("Etaj"), alt(FARA_ZONA)], "rezidential");
    const cereri: string[] = [];
    const r = cuLucrariInPlus(plan, potriveste(plan, ex), (x) => { cereri.push(x.denumire); return 4; });
    expect(cereri).toHaveLength(1);
    expect(r.potrivire.cantitati).toEqual({ 4: 6 });
    expect(locuriDinPoze(r.potrivire)).toEqual({ 4: "Etaj" });
    // Nu se poate adăuga (șantier închis): rândul rămâne la „Nu sunt în oferta șantierului”.
    const refuzat = cuLucrariInPlus(plan, potriveste(plan, ex), () => "Șantierul e închis.");
    expect(refuzat).toMatchObject({ erori: ["Șantierul e închis."], potrivire: { cantitati: {} } });
    expect(refuzat.potrivire.nepotrivite).toHaveLength(2);
  });

  it("planul vechi, fără amprente: nimic nu devine lucrare în plus", async () => {
    const p = await oferta();
    const vechi = { ...p, pozitii: p.pozitii.map(({ amprenta: _a, ...x }) => x) };
    const randuri = pagina().map((r) => ({ ...r, pret: 9 }));
    expect([...(await preturiPeRanduri(vechi, randuri)).values()].every((x) => x.fel === "plan_vechi")).toBe(true);
    const r = cuLucrariInPlus(vechi, potriveste(vechi, await executatDinMasuratori(randuri, "rezidential")), () => { throw new Error("nu se adaugă"); });
    expect(r.potrivire.cantitati).toEqual({});
  });

  it("vana din ofertele vechi, citită de model, e aceeași lucrare cu robinetul", () => {
    expect(aceeasiLucrare("vana|elastomer:19:60", "robinet|elastomer:19:60")).toBe(true);
    expect(aceeasiLucrare("flansa|elastomer:19:60", "robinet|elastomer:19:60")).toBe(false);
    expect(aceeasiLucrare(undefined, null)).toBe(false);
  });
});

describe("coloana „Preț”", () => {
  const r = pagina()[0]!;
  const p = { id: "p1", nume: "c.jpg", url: "blob:x", stare: "gata" as const, eroare: "", randuri: [r], note: [], verificata: false, faraModel: false };
  const date = { pag: "p1", rand: r.id };

  it("doar la pozele pentru situație; la ofertă și la comandă lipsește", () => {
    expect(cardPagina(p, 1, { destinatie: "rezidential" })).not.toContain("Preț (€)");
    const html = cardPagina(p, 1, { destinatie: "rezidential", preturi: new Map([[r.id, { fel: "in_plus" as const }]]) });
    expect(html).toContain("Preț (€)");
    expect(html).toContain('data-ed="pret"');
    expect(html.match(/<col /g)).toHaveLength(html.match(/<th /g)!.length);
  });

  it("prețul din ofertă nu se scrie; al rândului din afara ei, da", () => {
    const dinPlan = celulaPret(r, { fel: "din_plan", pozitie: 3, pret: 18.87, peste: false }, "x", date);
    expect(dinPlan).toContain("18,87");
    expect(dinPlan).not.toContain("<input");
    expect(celulaPret({ ...r, pret: 15 }, { fel: "in_plus" }, "x", date)).toContain("lucrare în plus");
    expect(celulaPret(r, { fel: "in_plus" }, "x", date)).toContain("nu e în ofertă");
  });

  it("„preț dublu” scris pe foaie rămâne pe rând ca notă, cu drum înapoi", () => {
    const html = cardPagina({ ...p, randuri: [{ ...r, pret_dublu: true }] }, 1, { destinatie: "rezidential" });
    expect(html).toContain("Pe foaie scrie „preț dublu”");
    expect(html).toContain('data-act="fara-dublu"');
    expect(html).not.toContain('type="checkbox"');
    expect(spreCerere([{ ...r, pret_dublu: true }])[0]!.text).toContain("(pret dublu)");
  });
});
