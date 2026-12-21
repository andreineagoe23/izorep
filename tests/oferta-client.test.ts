/**
 * Oferta în fișierul clientului (Etapa 5, `docs/plan-dupa-demo.md`, N9–N10;
 * plan v2, Faza 3, D12 și D13). Pe fiecare fișier de client și pe cele două
 * exemple: fișierul se redeschide, celulele clientului ies identice (XML-ul
 * lor, nu doar valoarea; cele din grupurile partajate desfăcute, cu formula lor
 * întreagă), fișierele din arhivă pe care nu le atingem ies octet cu octet,
 * prețurile stau în coloanele lor de preț, în foile lor nu mai e niciun total,
 * iar totalul de pe foaia „Calcul” e totalul ofertei salvate, în euro și în lei.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { CLIENTI, areClienti, cuClienti } from "./conditii.js";
import { parseFoi } from "../src/import/parse-workbook.js";
import { proceseazaRegistru, reevalueaza, type LinieProcesata } from "../src/import/nucleu.js";
import { mapariStatice } from "../src/import/mapari-statice.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { confirma } from "../web/validare.js";
import { cuMoneda, imparte, totalOferta, valoareInMoneda, valoareLinie, type AntetOferta } from "../web/oferta.js";
import {
  FisierNeXlsx, coloanePretRegistru, indexColoana, literaColoana, mutaFormula, ofertaInFisierulClientului,
  type OptiuniOfertaClient,
} from "../web/oferta-client.js";

const EXEMPLE = [
  join(__dirname, "../exemple-AI/exemplu-1-abur-industrial/1-cerere-de-oferta-fabrica-demo-abur.xlsx"),
  join(__dirname, "../exemple-AI/exemplu-2-cladire-rezidential/1-cerere-de-oferta-ansamblu-demo-bloc-c2.xlsx"),
];
const fisiereClienti = (): string[] => (areClienti
  ? readdirSync(CLIENTI).filter((f) => f.endsWith(".xlsx") && !f.startsWith("~$")).map((f) => join(CLIENTI, f))
  : []);
const MAPARI = new Map([...mapariStatice()].map(([k, v]) => [k, v.mapare]));
/** Fișierele de la demo-ul din 16 noiembrie: nu sunt pe toate calculatoarele. */
const DEMO = join(CLIENTI, "demo-16-nov");
const areDemo = existsSync(DEMO);
const TRANSAVIA = join(CLIENTI, "cerere-de-oferta-transavia-abur.xlsx");
const LOGO = { base64: readFileSync(join(__dirname, "../web/public/logo-radoia.jpg")).toString("base64"), latime: 315, inaltime: 58 };

const ANTET: AntetOferta = {
  serie: "RAD", numar: "284", data: "21.12.2026", persoana: "d-lui Vlad Emil", client: "TRANSAVIA SA",
  obiectiv: "Abatorul Bucium", firma: "RADOIA ISOLIRUNG SRL", localitate: "Alba Iulia",
};

interface Pregatit { linii: LinieProcesata[]; original: ArrayBuffer }

/** Cererea citită ca în ecran: liniile din ofertă, cu toate confirmate dacă se cere (distribuitorul TRANSAVIA). */
async function pregateste(cale: string, destinatie: "rezidential" | "industrial", toateConfirmate = false, antet?: AntetOferta): Promise<Pregatit & { brute: LinieProcesata[]; randAntet: Map<string, number>; ultimulRand: Map<string, number> }> {
  const opt = { stoc: stocInMemorie(), mapari: mapariStatice(), destinatie };
  const rez = await proceseazaRegistru(await parseFoi(cale), opt);
  if (toateConfirmate) {
    confirma(rez.linii.filter((l) => l.pret).map((l) => l.extras.index), rez.rezolvate);
    reevalueaza(rez, opt);
  }
  const linii = imparte(antet ? cuMoneda(rez.linii, antet) : rez.linii).oferta;
  const randAntet = new Map(rez.foi.flatMap((f) => (f.antet ? [[f.nume, f.antet.rand] as const] : [])));
  const ultimulRand = new Map<string, number>();
  for (const l of rez.linii) if (l.extras.sistem !== null) ultimulRand.set(l.bruta.foaie, Math.max(ultimulRand.get(l.bruta.foaie) ?? 0, l.bruta.rand));
  const buf = readFileSync(cale);
  return { linii, brute: rez.linii, original: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), randAntet, ultimulRand };
}

async function oferta(cale: string, o: Partial<OptiuniOfertaClient> & { destinatie?: "rezidential" | "industrial"; confirmate?: boolean } = {}) {
  const destinatie = o.destinatie ?? "rezidential";
  const p = await pregateste(cale, destinatie, o.confirmate, o.antet);
  const coloane = coloanePretRegistru(await parseFoi(cale), MAPARI);
  const r = await ofertaInFisierulClientului(p.original, {
    oferta: p.linii, destinatie, randAntet: p.randAntet, ultimulRand: p.ultimulRand, coloane, ...o,
  });
  return { ...p, coloane, r };
}

const celuleCuContinut = (xml: string): string[] =>
  [...xml.matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map((m) => m[0]).filter((c) => /<(?:v|is|f)\b/.test(c));
const refCel = (c: string): string => /\sr="([A-Z]+\d+)"/.exec(c)![1]!;

/** Calea fiecărei foi în arhivă, după nume. */
async function caiFoi(z: JSZip): Promise<Map<string, string>> {
  const wb = await z.file("xl/workbook.xml")!.async("string");
  const rels = await z.file("xl/_rels/workbook.xml.rels")!.async("string");
  const out = new Map<string, string>();
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const nume = /name="([^"]*)"/.exec(m[0])![1]!.replace(/&amp;/g, "&");
    const id = /r:id="([^"]*)"/.exec(m[0])![1];
    const tinta = new RegExp(`<Relationship\\b[^>]*Id="${id}"[^>]*>`).exec(rels)![0];
    const t = /Target="([^"]*)"/.exec(tinta)![1]!;
    out.set(nume, t.startsWith("/") ? t.slice(1) : `xl/${t}`);
  }
  return out;
}

/** Valoarea afișată de ExcelJS: numărul, sau rezultatul formulei. */
const valoare = (v: ExcelJS.CellValue): unknown =>
  v !== null && typeof v === "object" && "result" in v ? (v as { result: unknown }).result : v;

async function verifica(cale: string): Promise<void> {
  const { linii, original, r } = await oferta(cale, { antet: ANTET });
  const z0 = await JSZip.loadAsync(original);
  const z1 = await JSZip.loadAsync(r.fisier);
  const cai0 = await caiFoi(z0);
  const cai1 = await caiFoi(z1);
  const atinse = new Set(r.foi.map((f) => cai0.get(f.nume)!));
  const voie = new Set(["xl/styles.xml", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "[Content_Types].xml", "xl/calcChain.xml", ...atinse]);
  // Ce nu atingem: octet cu octet.
  for (const nume of Object.keys(z0.files)) {
    if (voie.has(nume) || z0.files[nume]!.dir) continue;
    const a = await z0.file(nume)!.async("uint8array");
    const b = await z1.file(nume)!.async("uint8array");
    expect(Buffer.from(b).equals(Buffer.from(a)), `${cale}: ${nume}`).toBe(true);
  }
  // Ordinea de calcul veche a plecat, iar Excel recalculează la deschidere.
  expect(z1.file("xl/calcChain.xml")).toBeNull();
  expect(await z1.file("[Content_Types].xml")!.async("string")).not.toContain("calcChain");
  expect(await z1.file("xl/_rels/workbook.xml.rels")!.async("string")).not.toContain("calcChain");
  expect(await z1.file("xl/workbook.xml")!.async("string")).toMatch(/<calcPr\b[^>]*fullCalcOnLoad="1"/);
  expect(cai1.get(r.foaieCalcul)).toBeDefined();

  // Pe foile atinse: ce scriem noi e doar pe rândurile ofertei (și eticheta coloanelor noi);
  // orice altă celulă a clientului e acolo neschimbată, sau, într-un grup partajat desfăcut, cu formula ei întreagă.
  for (const f of r.foi) {
    const cale0 = cai0.get(f.nume)!;
    const x0 = await z0.file(cale0)!.async("string");
    const x1 = await z1.file(cale0)!.async("string");
    const scrise = new Set(linii.filter((l) => l.bruta.foaie === f.nume).flatMap((l) => f.coloane.map((c) => `${c}${l.bruta.rand}`)));
    const mame = new Map<string, { f: string; ref: string }>();
    for (const c of celuleCuContinut(x0)) {
      const m = /<f t="shared" ref="[^"]*" si="(\d+)">([^<]*)<\/f>/.exec(c);
      if (m) mame.set(m[1]!, { f: m[2]!, ref: refCel(c) });
    }
    // Grupurile partajate care ating o celulă scrisă de noi: doar ele se pot desface.
    const grupuriAtinse = new Set(celuleCuContinut(x0).filter((c) => scrise.has(refCel(c)))
      .flatMap((c) => /<f t="shared"[^>]*si="(\d+)"/.exec(c)?.[1] ?? []));
    const dupa = new Map(celuleCuContinut(x1).map((c) => [refCel(c), c]));
    for (const c of celuleCuContinut(x0)) {
      const ref = refCel(c);
      if (scrise.has(ref)) continue;
      const d = dupa.get(ref);
      expect(d, `${cale}: ${f.nume} ${ref} a dispărut`).toBeDefined();
      if (d === c) continue;
      // Doar o formulă partajată poate arăta altfel: aceeași celulă, cu `<f>` explicit.
      const si = /<f t="shared"[^>]*si="(\d+)"/.exec(c)?.[1];
      expect(si, `${cale}: ${f.nume} ${c.slice(0, 80)} → ${d!.slice(0, 80)}`).toBeDefined();
      expect(grupuriAtinse.has(si!), `${cale}: ${f.nume} ${ref}: grupul ${si} nu era atins`).toBe(true);
      const mama = mame.get(si!)!;
      const col = (s: string): number => indexColoana(/[A-Z]+/.exec(s)![0]);
      const rnd = (s: string): number => Number(/\d+/.exec(s)![0]);
      const asteptata = mutaFormula(mama.f.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"'),
        rnd(ref) - rnd(mama.ref), col(ref) - col(mama.ref));
      const fDupa = /<f>([^<]*)<\/f>/.exec(d!)?.[1]?.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
      expect(fDupa, `${cale}: ${f.nume} ${ref}`).toBe(asteptata);
      expect(d!.replace(/<f>[^<]*<\/f>/, ""), `${cale}: ${f.nume} ${ref}`).toBe(c.replace(/<f\b[^>]*?(?:\/>|>[^<]*<\/f>)/, ""));
    }
    // Nimic nou în afara celulelor noastre: nici totaluri, nici etichete pe coloanele lor.
    const inainte = new Set(celuleCuContinut(x0).map(refCel));
    const noi = [...dupa.keys()].filter((ref) => !inainte.has(ref) && !scrise.has(ref));
    if (f.noi) {
      expect(noi.length, `${cale}: ${f.nume} ${noi.join(", ")}`).toBeLessThanOrEqual(2);
      for (const ref of noi) expect(f.coloane).toContain(/[A-Z]+/.exec(ref)![0]);
    } else {
      expect(noi, `${cale}: ${f.nume}`).toEqual([]);
    }
  }

  // Se redeschide, iar prețurile sunt pe rândurile lor, în coloanele spuse.
  const wb1 = new ExcelJS.Workbook();
  await wb1.xlsx.load(r.fisier);
  for (const l of linii) {
    const f = r.foi.find((x) => x.nume === l.bruta.foaie)!;
    const ws = wb1.getWorksheet(l.bruta.foaie)!;
    expect(ws.getCell(`${f.coloane[0]}${l.bruta.rand}`).value).toBe(l.pret!.pret_unitar);
    expect(valoare(ws.getCell(`${f.coloane[1]}${l.bruta.rand}`).value)).toBe(valoareLinie(l));
  }
  expect(r.total).toBe(totalOferta(linii));
  expect(r.totalGeneral).toBe(r.total);
  const calc = wb1.getWorksheet(r.foaieCalcul)!;
  const randTotal = calc.getColumn(1).values.findIndex((v) => v === "TOTAL GENERAL");
  expect(calc.getCell(`D${randTotal}`).value).toBe(r.totalGeneral);
}

/** Ce a scris „Calcul”, ca text pe rânduri, pentru citit în teste. */
async function foaiaCalcul(fisier: ArrayBuffer, nume: string): Promise<{ randuri: unknown[][]; ws: ExcelJS.Worksheet }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(fisier);
  const ws = wb.getWorksheet(nume)!;
  const randuri: unknown[][] = [];
  ws.eachRow((row, i) => { randuri[i] = (row.values as unknown[]).slice(1); });
  return { randuri, ws };
}

/** Pythonul cu openpyxl: `IZOREP_PYTHON` sau `python3`; fără el, citirea cu openpyxl se sare (și se spune). */
function pythonCuOpenpyxl(): string | null {
  for (const p of [process.env.IZOREP_PYTHON, "python3"]) {
    if (!p) continue;
    try { execFileSync(p, ["-c", "import openpyxl"], { stdio: "ignore" }); return p; } catch { /* următorul */ }
  }
  return null;
}

describe("oferta în fișierul clientului", () => {
  it("literele coloanelor, dus-întors", () => {
    expect([1, 26, 27, 52, 703].map(literaColoana)).toEqual(["A", "Z", "AA", "AZ", "AAA"]);
    expect(["A", "Z", "AA", "AZ", "AAA"].map(indexColoana)).toEqual([1, 26, 27, 52, 703]);
  });

  it("formula partajată mutată: trimiterile relative se mută, $, textul, funcțiile și #REF! nu", () => {
    expect(mutaFormula("F16+G16", 3, 0)).toBe("F19+G19");
    expect(mutaFormula("$B$3*E10", 2, 1)).toBe("$B$3*F12");
    expect(mutaFormula("A$1+$A1", 1, 1)).toBe("B$1+$A2");
    expect(mutaFormula('IF(A1>0,"A1",LOG10(B2))', 1, 0)).toBe('IF(A2>0,"A1",LOG10(B3))');
    expect(mutaFormula("I8+#REF!", 1, 0)).toBe("I9+#REF!");
    expect(mutaFormula("'Foaia 1'!C3*2", 1, 0)).toBe("'Foaia 1'!C4*2");
    expect(mutaFormula("SUM(A1:A9)", 5, 0)).toBe("SUM(A6:A14)");
  });

  it.each(EXEMPLE)("exemplul lui Adrian: %s", async (cale) => { await verifica(cale); });

  cuClienti("toate fișierele clienților", async () => {
    const fisiere = fisiereClienti();
    expect(fisiere.length).toBeGreaterThan(8);
    for (const f of fisiere) await verifica(f);
  }, 120_000);

  it.skipIf(!areDemo)("fișierele de la demo-ul din 16 noiembrie (Sun Plaza, LISTA BOQ)", async () => {
    for (const f of readdirSync(DEMO).filter((x) => x.endsWith(".xlsx"))) await verifica(join(DEMO, f));
  }, 120_000);

  const verificaColoanele = async (asteptat: Record<string, Record<string, string | null>>): Promise<void> => {
    const text = (c: { unitar: number; valoare: number | null } | null): string | null =>
      c ? `${literaColoana(c.unitar)},${c.valoare ? literaColoana(c.valoare) : "-"}` : null;
    for (const [fisier, foi] of Object.entries(asteptat)) {
      const c = coloanePretRegistru(await parseFoi(join(CLIENTI, fisier)), MAPARI);
      for (const [foaie, cols] of Object.entries(foi)) expect(text(c.get(foaie) ?? null), `${fisier} ${foaie}`).toBe(cols);
    }
  };

  cuClienti("coloanele de preț, pe fiecare fișier, cum le-am măsurat", async () => {
    const asteptat: Record<string, Record<string, string | null>> = {
      "cerere-de-oferta-book15.xlsx": { "E3 Mechanical": "H,I" },
      "cerere-de-oferta-flower-city.xlsx": { "ITV-Casa A+B": "H,I", "ITV-Casa C": "H,I" },
      "oferta-118-1-matari-goluri-foc.xlsx": { Matari: "G,H" },
      "oferta-118-nisal.xlsx": { "Termice+Sanitare": "G,H", Ventilatie: "G,H" },
      "oferta-284-transavia-abur.xlsx": { Izolatii: "E,F" },
      "oferta-manopera-anexa-contract-2024.xlsx": { Foaie1: "C,F" },
      "cerere-de-oferta-cet-constanta-specificatie-izolatie.xlsx": { Tabelle1: null },
      "cerere-de-oferta-sru-craiova-hvac.xlsx": { Sheet1: null },
      "cerere-de-oferta-transavia-abur.xlsx": { Izolatii: null },
      "cerere-de-oferta-transavia-inox.xlsx": { Sheet1: null },
      // „Price Unit (lei)” / „Value (lei)” pe foile de țevi (fără poziții), „Valoare (lei)” singură pe CENT.
      "cerere-de-oferta-cet-constanta-motoare-termice.xlsx": { CENT: null, GSS: "N,O", OMS: "M,N", CCS: "M,N", HWS: "N,O" },
    };
    await verificaColoanele(asteptat);
    // Spitalul (7 foi) și exemplele n-au nicio coloană de preț.
    for (const cale of [join(CLIENTI, "cerere-de-oferta-spital.xlsx"), ...EXEMPLE]) {
      expect([...coloanePretRegistru(await parseFoi(cale), MAPARI).values()].every((c) => c === null), cale).toBe(true);
    }
  });

  it.skipIf(!areDemo)("coloanele de preț pe fișierele de la demo-ul din 16 noiembrie", async () => {
    await verificaColoanele({
      "demo-16-nov/1. I-OFFER REQUEST_OFM_P&C Sun Plaza_ izolatii.xlsx": { Rectang: null, Spiro: null },
      // Preț pe material și pe manoperă: coloane noi.
      "demo-16-nov/LISTA BOQ.xlsx": { "LB_40.20_Incalzire CTA A-B-C Et": null, "LB_40.35_Racire Etaj 3_IMC_Rev ": null },
    });
  });

  cuClienti("Book15: prețul în RATE (H), iar formula lor E × H din TOTAL (I) rămâne, cu valoarea noastră", async () => {
    const { linii, r } = await oferta(join(CLIENTI, "cerere-de-oferta-book15.xlsx"));
    expect(r.foi).toEqual([{ nume: "E3 Mechanical", coloane: ["H", "I"], pozitii: linii.length, noi: false }]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.fisier);
    const ws = wb.getWorksheet("E3 Mechanical")!;
    let pastrate = 0;
    for (const l of linii) {
      const v = ws.getCell(`I${l.bruta.rand}`).value as { formula?: string; result?: number };
      // Pe Book15 cantitatea noastră e din coloana E, deci fiecare formulă E × H a rămas.
      expect(v.formula, `I${l.bruta.rand}`).toBe(`E${l.bruta.rand}*H${l.bruta.rand}`);
      expect(v.result).toBe(valoareLinie(l));
      pastrate++;
    }
    expect(pastrate).toBeGreaterThan(0);
    // RATE pe rândurile noastre: valoarea, fără SUPPLY + INSTALL.
    expect(ws.getCell(`H${linii[0]!.bruta.rand}`).value).toBe(linii[0]!.pret!.pret_unitar);
    // Grupul partajat H16:H79 (F + G) desfăcut: pe un rând care nu e în ofertă formula e întreagă.
    const ale = new Set(linii.map((l) => l.bruta.rand));
    const liber = [...Array(64).keys()].map((i) => i + 16).find((n) => !ale.has(n))!;
    expect((ws.getCell(`H${liber}`).value as { formula?: string }).formula).toBe(`F${liber}+G${liber}`);
    // Subtotalurile lor rămân formule, recalculate de Excel la deschidere.
    expect((ws.getCell("I3").value as { formula?: string }).formula).toBe("SUBTOTAL(9,I4:I415)");
  });

  cuClienti("Flower City: E × H înmulțește „Cantitate / unitate”, nu cantitatea noastră: valoarea înlocuiește formula", async () => {
    const { linii, r } = await oferta(join(CLIENTI, "cerere-de-oferta-flower-city.xlsx"));
    expect(linii.length).toBeGreaterThan(0);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.fisier);
    let inlocuite = 0;
    for (const l of linii) {
      const ws = wb.getWorksheet(l.bruta.foaie)!;
      const v = ws.getCell(`I${l.bruta.rand}`).value;
      const e = valoare(ws.getCell(`E${l.bruta.rand}`).value);
      if (e !== l.pret!.cantitate) { expect(v, `${l.bruta.foaie} I${l.bruta.rand}`).toBe(valoareLinie(l)); inlocuite++; }
      expect(ws.getCell(`H${l.bruta.rand}`).value).toBe(l.pret!.pret_unitar);
    }
    expect(inlocuite).toBeGreaterThan(0);
  });

  cuClienti("TRANSAVIA în euro: „Calcul” are totalul ofertei salvate, cu discount, și nimic în foaia lor sub poziții", async () => {
    const antet = { ...ANTET, discountProcent: 3, discountConditie: "plata in 30 de zile" };
    const { brute, r } = await oferta(TRANSAVIA, { confirmate: true, antet });
    // Distribuitorul confirmat, ca în ecran: Oferta 284.
    expect(r.total).toBe(94575.06);
    expect(r.discount).toBe(2837.25);
    expect(r.totalGeneral).toBe(91737.81);
    // Aceeași socoteală ca oferta salvată: din liniile cererii, nu din cele scrise.
    const cerere = { linii: brute, antet, provenienta: { generatLa: "", destinatie: "rezidential", model: null, sesiune: "t", fisierSursa: "t" } };
    expect(r.totalGeneral).toBe(valoareInMoneda(cerere).valoare);
    // Foaia n-are antet: coloanele noi, cu etichetele sub ultima poziție, și nimic altceva.
    expect(r.foi).toEqual([{ nume: "Izolatii", coloane: [expect.any(String), expect.any(String)], pozitii: 99, noi: true }]);
    const { randuri } = await foaiaCalcul(r.fisier, r.foaieCalcul);
    const gasit = (t: string): unknown[] => randuri.find((x) => x?.[0] === t) ?? [];
    expect(gasit("RADOIA ISOLIRUNG SRL")).toBeDefined();
    expect(randuri.some((x) => x?.[0] === "Oferta nr. RAD284 din 21.12.2026")).toBe(true);
    expect(randuri.some((x) => x?.[0] === "Beneficiar : TRANSAVIA SA")).toBe(true);
    expect(gasit("Izolatii").slice(1)).toEqual([99, r.foi[0]!.coloane.join(", "), 94575.06]);
    expect(gasit("Total")[3]).toBe(94575.06);
    expect(gasit("Discount 3 % (plata in 30 de zile)")[3]).toBe(-2837.25);
    expect(gasit("TOTAL GENERAL")[3]).toBe(91737.81);
    expect(randuri.some((x) => typeof x?.[0] === "string" && (x[0] as string).startsWith("Preturile sunt exprimate in Euro"))).toBe(true);
    // Tabelele de echivalență: vată și tablă de aluminiu.
    expect(randuri.filter((x) => typeof x?.[0] === "string" && (x[0] as string).startsWith("Pretul elementelor speciale")).length).toBeGreaterThan(0);
    expect(randuri.some((x) => x?.[0] === "Diametru Ø")).toBe(true);
  });

  cuClienti("TRANSAVIA în lei (curs 4,9771): totalul din „Calcul” = valoarea ofertei în lei, cu și fără discount", async () => {
    for (const discountProcent of [0, 3]) {
      const antet: AntetOferta = { ...ANTET, moneda: "RON", curs: 4.9771, dataCurs: "21.12.2026", discountProcent };
      const { linii, brute, r } = await oferta(TRANSAVIA, { confirmate: true, antet });
      const cerere = { linii: brute, antet, provenienta: { generatLa: "", destinatie: "rezidential", model: null, sesiune: "t", fisierSursa: "t" } };
      expect(r.totalGeneral).toBe(valoareInMoneda(cerere).valoare);
      expect(valoareInMoneda(cerere).moneda).toBe("RON");
      expect(r.total).toBeGreaterThan(94575.06 * 4.9);
      const { randuri } = await foaiaCalcul(r.fisier, r.foaieCalcul);
      expect(randuri.find((x) => x?.[0] === "TOTAL GENERAL")?.[3]).toBe(r.totalGeneral);
      expect(randuri.some((x) => x?.[3] === "Valoare (lei)")).toBe(true);
      expect(randuri.some((x) => typeof x?.[0] === "string" && (x[0] as string).includes("4,9771 lei/euro din 21.12.2026"))).toBe(true);
      // Prețul în foaia lor e în lei, iar eticheta coloanei noi o spune.
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(r.fisier);
      const ws = wb.getWorksheet("Izolatii")!;
      const [cp, cv] = r.foi[0]!.coloane;
      expect(ws.getCell(`${cp}${linii[0]!.bruta.rand}`).value).toBe(linii[0]!.pret!.pret_unitar);
      const etichete: unknown[] = [];
      ws.eachRow((row) => { if (row.getCell(cv).value === "Valoare (lei)") etichete.push(row.number); });
      expect(etichete).toHaveLength(1);
    }
  });

  cuClienti("Matari: prețul în „P.U. / elem” (G) și valoarea în „pret total” (H), fără coloane noi", async () => {
    const { linii, r } = await oferta(join(CLIENTI, "oferta-118-1-matari-goluri-foc.xlsx"), { destinatie: "industrial", antet: ANTET });
    expect(r.foi[0]).toMatchObject({ coloane: ["G", "H"], noi: false });
    expect(r.adaos).toBeGreaterThan(0);
    const { randuri } = await foaiaCalcul(r.fisier, r.foaieCalcul);
    expect(randuri.find((x) => x?.[0] === "Adaos închideri la foc 20 %")?.[3]).toBe(r.adaos);
    expect(r.totalGeneral).toBe(Math.round((totalOferta(linii) + r.adaos) * 100) / 100);
  });

  cuClienti("logo, „Lăsate afară”, notele; „Calcul 2” când clientul are deja o foaie „Calcul”", async () => {
    const p = await pregateste(TRANSAVIA, "rezidential", true);
    const r = await ofertaInFisierulClientului(p.original, {
      oferta: p.linii, destinatie: "rezidential", antet: ANTET, logo: LOGO, lasateAfara: 4, note: ["Termen de executie: 30 de zile."],
    });
    const z = await JSZip.loadAsync(r.fisier);
    const media = Object.keys(z.files).filter((k) => k.startsWith("xl/media/") && !z.files[k]!.dir);
    expect(media).toHaveLength(1);
    expect(Buffer.from(await z.file(media[0]!)!.async("uint8array")).equals(Buffer.from(LOGO.base64, "base64"))).toBe(true);
    const { randuri, ws } = await foaiaCalcul(r.fisier, r.foaieCalcul);
    expect(ws.getImages()).toHaveLength(1);
    expect(randuri.some((x) => x?.[0] === "4 poziții din fișier nu sunt în ofertă (fără preț sau încă de verificat).")).toBe(true);
    expect(randuri.some((x) => x?.[0] === "Termen de executie: 30 de zile.")).toBe(true);
    // Încă o dată, peste fișierul care are deja „Calcul”.
    const r2 = await ofertaInFisierulClientului(r.fisier, { oferta: p.linii, destinatie: "rezidential", antet: ANTET, logo: LOGO });
    expect(r2.foaieCalcul).toBe("Calcul 2");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r2.fisier);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Izolatii", "Calcul", "Calcul 2"]);
  });

  cuClienti("se citește și cu openpyxl: foile lor, prețurile și foaia „Calcul”", async () => {
    const py = pythonCuOpenpyxl();
    if (!py) { console.warn("openpyxl lipsește (IZOREP_PYTHON): citirea cu openpyxl sărită"); return; }
    const dir = mkdtempSync(join(tmpdir(), "oferta-client-"));
    try {
      for (const [cale, antet] of [
        [join(CLIENTI, "cerere-de-oferta-book15.xlsx"), ANTET],
        [join(CLIENTI, "cerere-de-oferta-flower-city.xlsx"), ANTET],
        [TRANSAVIA, { ...ANTET, moneda: "RON", curs: 4.9771, dataCurs: "21.12.2026", discountProcent: 3 } as AntetOferta],
      ] as const) {
        const { r } = await oferta(cale, { confirmate: true, antet, logo: LOGO });
        const f = join(dir, "o.xlsx");
        writeFileSync(f, Buffer.from(r.fisier));
        const iesire = execFileSync(py, ["-I", "-c", [
          "import sys, openpyxl",
          "wb = openpyxl.load_workbook(sys.argv[1])",
          "ws = wb[sys.argv[2]]",
          "tg = [r[3] for r in ws.iter_rows(values_only=True) if r[0] == 'TOTAL GENERAL']",
          // Fără Pillow, openpyxl nu încarcă pozele: atunci nu le numărăm.
          "try:\n  import PIL\n  n = len(ws._images)\nexcept ImportError:\n  n = 1",
          "print(wb.sheetnames[-1], tg[0], n)",
        ].join("\n"), f, r.foaieCalcul]).toString().trim();
        expect(iesire).toBe(`${r.foaieCalcul} ${r.totalGeneral} 1`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un fișier care nu e .xlsx: spune că doar în formatul nostru", async () => {
    await expect(ofertaInFisierulClientului(new TextEncoder().encode("nu e zip").buffer, { oferta: [], destinatie: "rezidential" }))
      .rejects.toBeInstanceOf(FisierNeXlsx);
  });
});
