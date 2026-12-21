/**
 * Faza 1 din `docs/plan-v2.md` (notițele firmei din 21 decembrie 2026):
 * verificarea fără surprize. D7 și D8 sunt bugurile ecranului (văzute în
 * browser); aici, ce ține de nucleu și de sesiunea salvată.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { parseFoi } from "../src/import/parse-workbook.js";
import { proceseazaRegistru, recitesteNecitite, reevalueaza, type LinieProcesata, type Rezultat } from "../src/import/nucleu.js";
import { redeschideImport } from "../src/import/redeschide.js";
import { reconstruieste, scrieCelula } from "../src/import/editare.js";
import { extrageDeterminist } from "../src/import/extract-regex.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { anuleaza, confirma, potrivit, vazute } from "../web/validare.js";
import { explicaRand } from "../web/import/explica.js";

const stare = (l: LinieProcesata): string =>
  potrivit(l, "gata") ? "gata" : potrivit(l, "de_validat") ? "verif" : potrivit(l, "netarifate") ? "fara" : "alt";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "izorep-v2-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

async function fisier(randuri: (string | number | null)[][]): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lista");
  ws.addRow(["Nr. crt.", "Denumire articol", "UM", "Cantitate"]);
  for (const r of randuri) ws.addRow(r);
  const cale = join(dir, "cerere.xlsx");
  await wb.xlsx.writeFile(cale);
  return cale;
}

const opt = () => ({ stoc: stocInMemorie(), destinatie: "rezidential" as const });
const rand = (rez: Rezultat, nr: number): LinieProcesata => rez.linii.find((l) => l.bruta.rand === nr)!;

describe("D5: „E bine” confirmă rândul văzut; o schimbare după îl judecă iar", () => {
  // Fără UM: „De verificat” (`um_lipsa`), cu preț.
  const RANDURI = [[1, "Izolatie conducta DN50 cu vata minerala 50 mm", null, 10]];

  it("confirmat → Gata; schimbat după → „De verificat”, cu propoziția; iar „E bine” → Gata", async () => {
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(await fisier(RANDURI)), o);
    const l0 = rand(rez, 2);
    expect(stare(l0)).toBe("verif");
    const idx = l0.extras.index;

    confirma([idx], rez.rezolvate, vazute(rez));
    reevalueaza(rez, o);
    expect(stare(rand(rez, 2))).toBe("gata");

    // Omul schimbă grosimea după „E bine”: rândul rămâne al lui, dar e judecat iar.
    const l1 = rand(rez, 2);
    rez.rezolvate.set(idx, { extras: { ...l1.extras, grosime_mm: 40 }, sursa: "om", confirmat: false, dupaConfirmare: true });
    reevalueaza(rez, o);
    const l2 = rand(rez, 2);
    expect([stare(l2), l2.extras.grosime_mm, l2.dupaConfirmare]).toEqual(["verif", 40, true]);
    expect(explicaRand(l2)?.text).toMatch(/^Ai schimbat rândul după „E bine”\. /);

    const inst = confirma([idx], rez.rezolvate, vazute(rez));
    reevalueaza(rez, o);
    expect([stare(rand(rez, 2)), rand(rez, 2).extras.grosime_mm]).toEqual(["gata", 40]);

    // „Anulează” pune înapoi rândul neconfirmat, cu tot cu semnul lui.
    anuleaza(inst, rez.rezolvate);
    reevalueaza(rez, o);
    expect([stare(rand(rez, 2)), rand(rez, 2).dupaConfirmare]).toEqual(["verif", true]);
  });

  it("o schimbare a omului fără „E bine” nu mai stinge singură motivul regulilor", async () => {
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(await fisier(RANDURI)), o);
    const l = rand(rez, 2);
    rez.rezolvate.set(l.extras.index, { extras: { ...l.extras, grosime_mm: 40 }, sursa: "om", confirmat: false });
    reevalueaza(rez, o);
    const dupa = rand(rez, 2);
    expect([stare(dupa), dupa.dupaConfirmare]).toEqual(["verif", undefined]);
    expect(explicaRand(dupa)?.text).not.toMatch(/E bine/);
  });

  it("rândul omului fără semn (salvat înainte) rămâne confirmat: Gata, ca până acum", async () => {
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(await fisier(RANDURI)), o);
    const l = rand(rez, 2);
    rez.rezolvate.set(l.extras.index, { extras: { ...l.extras, grosime_mm: 40 }, sursa: "om" });
    reevalueaza(rez, o);
    expect(stare(rand(rez, 2))).toBe("gata");
  });

  it("sesiunea salvată ține semnul: neconfirmat rămâne „De verificat” după redeschidere; fără semn, Gata", async () => {
    const cale = await fisier(RANDURI);
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(cale), o);
    const l = rand(rez, 2);
    const buf = readFileSync(cale);
    const fisierBuf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const extras = { ...l.extras, grosime_mm: 40 };
    const neconf = await redeschideImport({
      fisier: fisierBuf, editari: [],
      extrase: [{ index: l.extras.index, extras, sursa: "om", confirmat: false, dupaConfirmare: true }],
    }, opt());
    expect([stare(rand(neconf, 2)), rand(neconf, 2).dupaConfirmare]).toEqual(["verif", true]);
    const vechi = await redeschideImport({
      fisier: fisierBuf, editari: [], extrase: [{ index: l.extras.index, extras, sursa: "om" }],
    }, opt());
    expect(stare(rand(vechi, 2))).toBe("gata");
  });
});

describe("D9: descrierea schimbată completează rândul, nu-l citește de la zero", () => {
  const TEXT = "Izolatie conducta cu vata minerala 30 mm";

  async function cuDiametrulOmului(cale: string) {
    const o = opt();
    const foi = await parseFoi(cale);
    const rez = await proceseazaRegistru(foi, o);
    const l = rand(rez, 2);
    expect(stare(l)).toBe("fara");
    // Omul scrie diametrul pe care rândul nu-l are.
    rez.rezolvate.set(l.extras.index, {
      extras: { ...l.extras, diametru_valoare: 50, diametru_tip: "DN" }, sursa: "om", confirmat: false,
    });
    reevalueaza(rez, o);
    expect(stare(rand(rez, 2))).toBe("gata");
    return { rez, foi, o, idx: l.extras.index };
  }

  it("„material K flex”: izolația din text, diametrul omului păstrat, „De verificat” cu propoziția", async () => {
    const { rez, foi, o } = await cuDiametrulOmului(await fisier([[1, TEXT, "ml", 10]]));
    const r = foi[0]!.randuri[1]!;
    scrieCelula(r, 1, "Izolatie conducta cu material K flex 19 mm");
    reconstruieste(r);
    reevalueaza(rez, o);
    const l = rand(rez, 2);
    expect([l.extras.sistem, l.extras.diametru_tip, l.extras.diametru_valoare, l.extras.grosime_mm])
      .toEqual(["elastomer", "DN", 50, 19]);
    expect(l.pret?.pret_unitar).toBeGreaterThan(0);
    expect([stare(l), l.pastrate]).toEqual(["verif", ["diametru"]]);
    expect(explicaRand(l)?.text).toBe("Descrierea s-a schimbat: am păstrat diametrul DN50 de dinainte.");
    expect(explicaRand(l)?.camp).toBe("diam");

    // „E bine” → Gata, cu tot cu diametrul păstrat; încă o tastă nu-l mai mută.
    confirma([l.extras.index], rez.rezolvate, vazute(rez));
    reevalueaza(rez, o);
    expect([stare(rand(rez, 2)), rand(rez, 2).extras.diametru_valoare]).toEqual(["gata", 50]);
  });

  it("textul care scrie el diametrul îl ia pe al lui: nimic păstrat, recitirea de până acum", async () => {
    const { rez, foi, o } = await cuDiametrulOmului(await fisier([[1, TEXT, "ml", 10]]));
    const r = foi[0]!.randuri[1]!;
    scrieCelula(r, 1, "Izolatie conducta DN80 cu vata minerala 30 mm");
    reconstruieste(r);
    reevalueaza(rez, o);
    const l = rand(rez, 2);
    expect([l.extras.diametru_valoare, l.pastrate]).toEqual([80, undefined]);
  });

  it("după reîncărcare: descrierea scrisă și diametrul păstrat ies la fel", async () => {
    const cale = await fisier([[1, TEXT, "ml", 10]]);
    const { rez, foi, o } = await cuDiametrulOmului(cale);
    const r = foi[0]!.randuri[1]!;
    const nou = "Izolatie conducta cu material K flex 19 mm";
    scrieCelula(r, 1, nou);
    reconstruieste(r);
    reevalueaza(rez, o);
    const buf = readFileSync(cale);
    const redeschis = await redeschideImport({
      fisier: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
      editari: [{ foaie: "Lista", rand: 2, cel: 1, v: nou }],
      extrase: [...rez.rezolvate].map(([index, x]) => ({ index, ...x })),
    }, opt());
    const l = rand(redeschis, 2);
    expect([l.bruta.text.includes("K flex"), l.extras.sistem, l.extras.diametru_valoare, stare(l), l.pastrate])
      .toEqual([true, "elastomer", 50, "verif", ["diametru"]]);
  });

  // Găsit la proba pe Render (21 decembrie 2026): modelul citește doar textul nou, deci
  // întorcea diametrul gol, iar rândul pierdea DN50 abia păstrat și ajungea „Fără preț”.
  it.each([false, true])("recitit de model fără diametru (două citiri: %s): DN50 rămâne, cu prețul și propoziția lui", async (douaCitiri) => {
    const o = { ...opt(), necitite: new Set<number>() };
    const foi = await parseFoi(await fisier([[1, TEXT, "ml", 10]]));
    const rez = await proceseazaRegistru(foi, o);
    const l0 = rand(rez, 2);
    rez.rezolvate.set(l0.extras.index, {
      extras: { ...l0.extras, diametru_valoare: 50, diametru_tip: "DN" }, sursa: "model", text: l0.bruta.text,
    });
    reevalueaza(rez, o);
    const r = foi[0]!.randuri[1]!;
    scrieCelula(r, 1, "Izolatie conducta cu material K flex 19 mm");
    reconstruieste(r);
    reevalueaza(rez, o);
    o.necitite.add(l0.extras.index);
    await recitesteNecitite(rez, {
      ...o, douaCitiri,
      extrage: async (linii) => linii.map((x) => ({
        ...l0.extras, index: x.index, sistem: "elastomer" as const, grosime_mm: 19, forma: null, straturi_extra: [],
        diametru_valoare: null, diametru_tip: null, incredere: 0.85, motiv: "nu specifica diametrul",
      })),
    });
    const l = rand(rez, 2);
    expect([l.extras.sistem, l.extras.diametru_tip, l.extras.diametru_valoare, l.extras.grosime_mm]).toEqual(["elastomer", "DN", 50, 19]);
    expect(l.pret?.pret_unitar).toBeGreaterThan(0);
    expect([stare(l), l.pastrate?.includes("diametru")]).toEqual(["verif", true]);
    expect(explicaRand(l)?.text).toContain("am păstrat diametrul DN50");
    expect(o.necitite.size).toBe(0);
  });

  it("rândul citit de model, recitit la ieșirea din casetă: ce păstra pleacă, rămâne citirea nouă", async () => {
    const o = { ...opt(), necitite: new Set<number>() };
    const foi = await parseFoi(await fisier([[1, TEXT, "ml", 10]]));
    const rez = await proceseazaRegistru(foi, o);
    const l0 = rand(rez, 2);
    // Ca o citire a modelului care a dat diametrul.
    rez.rezolvate.set(l0.extras.index, {
      extras: { ...l0.extras, diametru_valoare: 50, diametru_tip: "DN" }, sursa: "model", text: l0.bruta.text,
    });
    reevalueaza(rez, o);
    const r = foi[0]!.randuri[1]!;
    scrieCelula(r, 1, "Izolatie conducta cu material K flex 19 mm");
    reconstruieste(r);
    reevalueaza(rez, o);
    expect([rez.rezolvate.get(l0.extras.index)?.sursa, rand(rez, 2).pastrate]).toEqual(["model", ["diametru"]]);

    // Ieșirea din casetă: rândul pleacă la model, care îl citește întreg.
    o.necitite.add(l0.extras.index);
    let trimise: string[] = [];
    await recitesteNecitite(rez, {
      ...o,
      douaCitiri: false,
      extrage: async (linii) => {
        trimise = linii.map((x) => x.text);
        return linii.map((x) => ({ ...rand(rez, 2).extras, index: x.index, diametru_valoare: 65, diametru_tip: "DN" as const, incredere: 1 }));
      },
    });
    const l = rand(rez, 2);
    expect(trimise).toEqual([rand(rez, 2).bruta.text]);
    expect([l.extras.diametru_valoare, l.pastrate, o.necitite.size]).toEqual([65, undefined, 0]);
  });

  it("mărcile de elastomer, cu sau fără spațiu și cratimă", () => {
    for (const marca of ["K flex", "K Flex", "K-Flex", "Kflex", "Kaiflex", "Kai flex", "Kai-Flex", "Armaflex", "Arma flex", "Arma-flex"]) {
      const r = extrageDeterminist(0, `Izolatie conducta DN50 cu ${marca} 19 mm`, "ml");
      expect([marca, r.linie.sistem]).toEqual([marca, "elastomer"]);
    }
  });
});

describe("D6: prețul 0 scris e preț, nu „fără preț de mână”", () => {
  it("pe un rând „Fără preț”: Gata, 0,00 la preț și la valoare, straturile rămân pentru necesar", async () => {
    // Grosime fără material: „Fără preț” (lipsește diametrul).
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(await fisier([
      [1, "Izolatie conducta cu vata minerala 30 mm", "ml", 10],
      [2, "Izolatie conducta DN50 cu vata minerala 30 mm", "ml", 10],
    ])), o);
    const fara = rand(rez, 2);
    const cu = rand(rez, 3);
    expect([stare(fara), stare(cu)]).toEqual(["fara", "gata"]);

    reevalueaza(rez, { ...o, preturiManuale: new Map([[fara.extras.index, 0], [cu.extras.index, 0]]) });
    const z1 = rand(rez, 2);
    const z2 = rand(rez, 3);
    expect([stare(z1), z1.pret?.pret_unitar, z1.pret?.total]).toEqual(["gata", 0, 0]);
    expect([stare(z2), z2.pret?.pret_unitar, z2.pret?.total]).toEqual(["gata", 0, 0]);
    // Rândul cu listă își ține straturile: necesarul comandă materialul lui.
    expect(z2.pret && "straturi" in z2.pret ? z2.pret.straturi.length : 0).toBeGreaterThan(0);
  });
});

describe("D7: tubulatura rectangulară în metri primește A × B în verificare", () => {
  const TEXT = "Izolatie tubulatura rectangulara cu vata minerala 50 mm";

  it("fără A × B: „Fără preț”; scrise de om (câmpurile golului): prețul pe regula firmei, 2 × (A + B + 2g)", async () => {
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(await fisier([
      [1, TEXT, "ml", 30],
      [2, `${TEXT} 500x400`, "ml", 30],
    ])), o);
    const fara = rand(rez, 2);
    const dinText = rand(rez, 3);
    expect([stare(fara), fara.codEroare]).toEqual(["fara", "fara_diametru"]);
    expect(dinText.pret?.pret_unitar).toBeGreaterThan(0);

    rez.rezolvate.set(fara.extras.index, {
      extras: { ...fara.extras, gol_latime_mm: 500, gol_inaltime_mm: 400 }, sursa: "om", confirmat: false,
    });
    reevalueaza(rez, o);
    const scrise = rand(rez, 2);
    // Aceleași dimensiuni, scrise în text sau de om: același preț.
    expect(scrise.pret?.pret_unitar).toBe(rand(rez, 3).pret?.pret_unitar);
    expect(scrise.pret && "suprafata_mp" in scrise.pret ? scrise.pret.suprafata_mp : null).toBe(2 * (500 + 400 + 100) / 1000);
  });

  it("piesa „m²”: prețul pe m² al straturilor, fără A × B", async () => {
    const o = opt();
    const rez = await proceseazaRegistru(await parseFoi(await fisier([[1, TEXT, "ml", 30]])), o);
    const l = rand(rez, 2);
    rez.rezolvate.set(l.extras.index, { extras: { ...l.extras, forma: "mp" }, sursa: "om", confirmat: false });
    reevalueaza(rez, o);
    expect([stare(rand(rez, 2)), rand(rez, 2).pret?.pret_unitar]).toEqual(["gata", expect.any(Number)]);
  });
});
