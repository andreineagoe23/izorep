/**
 * Oferta ca date (`web/document-oferta.ts`), față de ofertele semnate.
 *
 * Pasul 0 din `docs/plan-import.md`: orice cerere se traduce în cadrul
 * ofertelor firmei. Ce se apără aici:
 *
 * - **TRANSAVIA → Oferta 284**, rând cu rând: codul, UM-ul, cantitatea,
 *   prețul unitar, valoarea, totalul cu și fără discount, iar specificația
 *   noastră egală cu textul scris cu roșu de firmă pe casete.
 * - **Matari → 118.1**: capitolele EI30 … EI180, numerotarea, golul.
 * - **NISAL → 118**: cele două foi ca două capitole, codurile clientului.
 * - pe toate fișierele de client: documentul are aceleași poziții și același
 *   total ca registrul de azi și ca planul de șantier.
 *
 * Fișierele firmei nu sunt commit-uite: fără ele, testele care le citesc nu
 * verifică nimic despre ele (tiparul din `oferte-semnate.test.ts`), iar cele
 * pe linii construite aici rulează oricum.
 */
import { describe, it, expect } from "vitest";
import { CLIENTI, cuClienti } from "./conditii.js";
import ExcelJS from "exceljs";
import { readdirSync } from "node:fs";
import { documentOferta, faraMateriale, specificatie, NOTA, NOTA_FOC, type DocumentOferta } from "../web/document-oferta.js";
import { cuDenumiri, imparte, planDinOferta, valoareOferta, type AntetOferta, type CerereOferta, type Provenienta } from "../web/oferta.js";
import { registruOferta } from "../web/registru-oferta.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import type { LinieProcesata } from "../src/import/nucleu.js";
import type { LinieExtrasa } from "../src/import/schema.js";

const DIR = CLIENTI;

const ANTET: AntetOferta = {
  serie: "RAD", numar: "284", data: "27.05.2026", persoana: "Vlad Emil",
  client: "Grup Energoinstal SA", obiectiv: "TRANSAVIA ALBA-IULIA",
  firma: "RADOIA ISOLIRUNG SRL", localitate: "PALTINIS",
};
const PROV: Provenienta = {
  generatLa: "2026-10-11T00:00:00.000Z", destinatie: "rezidential",
  model: null, sesiune: "test", fisierSursa: "test.xlsx",
};

const importa = async (f: string): Promise<LinieProcesata[]> =>
  (await importaFisier(`${DIR}/${f}`, { faraModel: true, stoc: stocInMemorie() })).linii;

const cerere = (linii: LinieProcesata[], antet: Partial<AntetOferta> = {}, destinatie = "rezidential"): CerereOferta =>
  ({ linii, antet: { ...ANTET, ...antet }, provenienta: { ...PROV, destinatie } });

const pozitii = (d: DocumentOferta) => d.capitole.flatMap((c) => c.pozitii);

/** Valoarea unei celule, cu formula rezolvată și textul îmbogățit lipit. */
const valoare = (c: ExcelJS.Cell): unknown => {
  const v = c.value;
  if (v && typeof v === "object" && "result" in v) return v.result;
  if (v && typeof v === "object" && "richText" in v) return v.richText.map((p) => p.text).join("");
  return v;
};

/** Textul scris cu roșu în celulă (Oferta 284: ce ofertăm noi). */
const rosu = (c: ExcelJS.Cell): string => {
  const v = c.value;
  if (!v || typeof v !== "object" || !("richText" in v)) return "";
  return v.richText.filter((p) => p.font?.color?.argb === "FFFF0000").map((p) => p.text).join("").trim();
};

/* ------------------------------------------------- linii construite aici */

const extrasa = (p: Partial<LinieExtrasa> = {}): LinieExtrasa => ({
  index: 1, sistem: "elastomer", diametru_valoare: 50, diametru_tip: "DN",
  grosime_mm: 13, forma: "ml", gol_latime_mm: null, gol_inaltime_mm: null,
  straturi_extra: [], incredere: 0.99, motiv: "test", ...p,
});

let contor = 0;
const linie = (p: {
  text?: string; foaie?: string; sectiune?: string; celule?: (string | number | null)[];
  unitar?: number; cantitate?: number; necesitaValidare?: boolean;
  codEroare?: LinieProcesata["codEroare"]; extras?: Partial<LinieExtrasa>;
} = {}): LinieProcesata => {
  const index = ++contor;
  const l: LinieProcesata = {
    bruta: {
      index, foaie: p.foaie ?? "Foaie1", rand: index, text: p.text ?? `Izolatie elastomer DN50 gr. 13 mm`,
      celule: p.celule ?? [], um: "ml", cantitate: p.cantitate ?? 10,
      ...(p.sectiune !== undefined ? { sectiune: p.sectiune } : {}),
    } as LinieProcesata["bruta"],
    extras: extrasa({ index, ...p.extras }),
    sursa: "regex",
    necesitaValidare: p.necesitaValidare ?? false,
  };
  if (p.unitar !== undefined) {
    const cant = p.cantitate ?? 10;
    l.pret = { pret_unitar: p.unitar, cantitate: cant, total: Math.round(p.unitar * cant * 100) / 100 } as NonNullable<LinieProcesata["pret"]>;
  }
  if (p.codEroare) l.codEroare = p.codEroare;
  return l;
};

describe("capitolele și numerotarea", () => {
  it("o singură foaie fără secțiuni: un capitol fără titlu", () => {
    const d = documentOferta(cerere([linie({ unitar: 5 }), linie({ unitar: 6 })]));
    expect(d.capitole.map((c) => c.titlu)).toEqual([null]);
    expect(pozitii(d).map((p) => p.nr)).toEqual([1, 2]);
  });

  it("secțiunile clientului devin capitole, iar antetul documentului nu", () => {
    const d = documentOferta(cerere([
      linie({ sectiune: "Obiectiv : XXXLutz", unitar: 5 }),
      linie({ sectiune: "OFERTA LUCRARI IZOLATII TERMICE", unitar: 5 }),
      linie({ sectiune: "Treceri EI30", unitar: 5 }),
      linie({ sectiune: "Treceri EI60", unitar: 5 }),
    ]));
    expect(d.capitole.map((c) => [c.titlu, c.pozitii.length])).toEqual([[null, 2], ["Treceri EI30", 1], ["Treceri EI60", 1]]);
  });

  it("mai multe foi: foaia e capitolul; doar pozițiile „Gata” au număr și intră în subtotal", () => {
    const d = documentOferta(cerere([
      linie({ foaie: "Termice", unitar: 10, cantitate: 2 }),
      linie({ foaie: "Termice", unitar: 10, necesitaValidare: true }),
      linie({ foaie: "Ventilatie", codEroare: "grosime_inexistenta" }),
      linie({ foaie: "Ventilatie", unitar: 1.5, cantitate: 3 }),
    ]));
    expect(d.capitole.map((c) => [c.titlu, c.subtotal])).toEqual([["Termice", 20], ["Ventilatie", 4.5]]);
    expect(pozitii(d).map((p) => [p.nr, p.stare])).toEqual([[1, "gata"], [null, "de_validat"], [null, "netarifate"], [2, "gata"]]);
    expect(d.numarate).toEqual({ gata: 2, de_validat: 1, netarifate: 1 });
    expect(d.total).toBe(24.5);
  });

  it("totalul e cel al ofertei salvate, cu ajustare, adaos de foc și discount", () => {
    const linii = [
      linie({ unitar: 10.33, cantitate: 3 }),
      linie({ unitar: 20, extras: { sistem: "goluri_foc", gol_latime_mm: 130, gol_inaltime_mm: 130 } }),
    ];
    const c = cerere(linii, { ajustareProcent: 10, discountProcent: 3 }, "industrial");
    const d = documentOferta(c);
    expect(d.totalGeneral).toBe(valoareOferta(c).valoare);
    expect(d.adaosFoc).toBeGreaterThan(0);
    expect(d.coloaneGol).toBe(true);
    expect(pozitii(d)[1]!.gol).toEqual({ dimensiune: "130/130", suprafata: 0.02 });
    expect(d.note.length).toBeGreaterThan(NOTA.length);
  });

  it("notele de foc sunt cele din 118.1, cuvânt cu cuvânt", () => {
    // Rândurile 90–96 din oferta semnată 118.1, cu rândul rupt de lățime (91–92) unit.
    expect(NOTA_FOC.join(" ")).toBe("Nota 1 : Preturile se refera la inchideri goluri la foc EI60 si EI90 pentru "
      + "conducte metalice si inchideri goluri la foc EI90 si EI120 pentru rosturi tubulatura de ventilatie . "
      + "In pretul inchiderilor golurilor la foc nu sunt incluse colierele si banda wrap Nota 2 : Daca inchiderile "
      + "golurilor la foc necesita banda wrap, pretul acestora va fi constituit din pretul inchiderii golului la foc "
      + "+ pretul benzii wrap.");
  });
});

describe("denumirea scrisă de om în ofertă (15 octombrie 2026)", () => {
  it("ajunge în document, în Excel și pe șantier, fără să schimbe prețul sau totalul", async () => {
    const a = linie({ unitar: 12.5, cantitate: 4 });
    const b = linie({ unitar: 3, cantitate: 10 });
    const fara = cerere([a, b]);
    const cu = cerere(cuDenumiri([a, b], new Map([[a.extras.index, "Izolatie scrisa de birou"]])));
    const d = documentOferta(cu);
    expect(pozitii(d)[0]!.textClient).toBe("Izolatie scrisa de birou");
    // Denumirea e întreagă: n-o mai completăm cu specificația noastră.
    expect(pozitii(d)[0]!.specificatie).toBeNull();
    expect(pozitii(d)[1]!.textClient).toBe(pozitii(documentOferta(fara))[1]!.textClient);
    expect(d.totalGeneral).toBe(documentOferta(fara).totalGeneral);
    expect(planDinOferta(cu, "S-1").pozitii[0]!.denumire).toBe("Izolatie scrisa de birou");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await registruOferta(cu));
    const texte: unknown[] = [];
    wb.worksheets[0]!.eachRow((r) => r.eachCell((c) => { texte.push(valoare(c)); }));
    expect(texte).toContain("Izolatie scrisa de birou");
  });

  it("fără denumiri scrise, liniile rămân aceleași obiecte", () => {
    const l = [linie({ unitar: 1 })];
    expect(cuDenumiri(l, new Map())).toBe(l);
  });
});

describe("codul și specificația", () => {
  it("codul vine din text sau din prima celulă; numărul curent nu e cod", () => {
    const d = documentOferta(cerere([
      linie({ text: "IZOLATII | Caseta DN100", unitar: 1 }),
      linie({ celule: ["01.82.02.01A", "Z", "Kälteisolierung"], unitar: 1 }),
      linie({ celule: [7, "Teava OL DN15"], unitar: 1 }),
    ]));
    expect(pozitii(d).map((p) => [p.cod, p.textClient])).toEqual([
      ["IZOLATII", "Caseta DN100"],
      ["01.82.02.01A", "Izolatie elastomer DN50 gr. 13 mm"],
      [null, "Izolatie elastomer DN50 gr. 13 mm"],
    ]);
    expect(d.coloanaCod).toBe(true);
  });

  it("textul complet al clientului nu primește specificație; grosimea nescrisă da", () => {
    expect(specificatie(linie({ text: "Izolatii cu vata minerala si protectie cu tabla de aluminiu Di114, g50 - COT",
      extras: { sistem: "vata_minerala", grosime_mm: 50, straturi_extra: [{ sistem: "tabla", grosime_mm: null }] } }))).toBeNull();
    expect(specificatie(linie({ text: "Caseta izolatie armaturi cu flanse DN100 din tabla aluminiu si vata minerala",
      extras: { sistem: "vata_minerala", grosime_mm: 50, straturi_extra: [{ sistem: "tabla", grosime_mm: null }] } })))
      .toBe("vata minerala gr. 50 mm si protectie cu tabla de aluminiu");
  });

  it("alt material sau altă grosime decât cea scrisă se spune; inoxul cu grosimea lui", () => {
    expect(specificatie(linie({ text: "Kautschuk, S=20mm, DN100", extras: { grosime_mm: 19 } }))).toBe("elastomer gr. 19 mm");
    expect(specificatie(linie({ text: "Izolatie Ø50mm d=9mm cauciuc", extras: { grosime_mm: 9 } }))).toBeNull();
    expect(specificatie(linie({ text: "Izolatii vata DN50 g40 cu tabla de inox", extras: {
      sistem: "vata_minerala", grosime_mm: 40, straturi_extra: [{ sistem: "tabla_inox", grosime_mm: 0.4 }] } })))
      .toBe("vata minerala gr. 40 mm si protectie cu tabla de inox gr. 0,4 mm");
    expect(specificatie(linie({ extras: { sistem: "goluri_foc" } }))).toBeNull();
  });
});

/* ---------------------------------------------- pe ofertele semnate */

describe("materialele clientului, înlocuite de specificație (faraMateriale)", () => {
  it("taie coada cu materiale de după „din”, ca pe casetele din 284; „cu flanse” nu e material", () => {
    expect(faraMateriale("Caseta izolatie armaturi cu flanse DN100 din tabla aluminiu si vata minerala"))
      .toBe("Caseta izolatie armaturi cu flanse DN100");
    expect(faraMateriale("Caseta izolatie armaturi cu flanse DN150din tabla inox 304 si vata minerala"))
      .toBe("Caseta izolatie armaturi cu flanse DN150");
  });

  it("nu taie o coadă cu dimensiuni, nici o listă de mărci fără „din”", () => {
    const di = "Izolatii cu vata minerala si protectie cu tabla de inox 304 Di21, g40 - ML";
    expect(faraMateriale(di)).toBe(di);
    const marci = "Izolatii armaturi banda autoadeziva | GOSPODARIE APA POTABILA / / Armacell, Kaiflex, K-flex";
    expect(faraMateriale(marci)).toBe(marci);
  });
});

describe("cererea TRANSAVIA în șablon = Oferta 284", () => {
  const CERERE = "cerere-de-oferta-transavia-abur.xlsx";
  const OFERTA = `${DIR}/oferta-284-transavia-abur.xlsx`;

  cuClienti("99 de poziții, rând cu rând, totalul cu discount și textul roșu de pe casete", async () => {
    // „E bine” pe distribuitor: din 23 noiembrie 2026 e „De verificat” (factorul 2,47, o singură ofertă).
    const linii = (await importa(CERERE)).map((l) => (/DISTRIBUITOR ABUR/.test(l.bruta.text) ? { ...l, necesitaValidare: false } : l));
    const d = documentOferta(cerere(linii, { discountProcent: 3 }));
    expect(d.capitole).toHaveLength(1);
    expect(d.capitole[0]!.titlu).toBeNull();
    expect(d.coloaneGol).toBe(false);
    expect(d.coloanaCod).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(OFERTA);
    const ws = wb.getWorksheet("Izolatii")!;
    const semnate: ExcelJS.Row[] = [];
    ws.eachRow((r, n) => { if (n >= 16 && typeof valoare(r.getCell(5)) === "number") semnate.push(r); });

    const poz = pozitii(d);
    expect(poz).toHaveLength(99);
    expect(semnate).toHaveLength(99);
    const diferite: string[] = [];
    poz.forEach((p, i) => {
      const s = semnate[i]!;
      const cum = `rândul ${s.number}`;
      if (p.nr !== i + 1) diferite.push(`${cum}: nr ${p.nr}`);
      if (p.cod !== valoare(s.getCell(1))) diferite.push(`${cum}: cod ${p.cod}`);
      if (p.um !== valoare(s.getCell(3))) diferite.push(`${cum}: UM ${p.um}`);
      if (p.cantitate !== valoare(s.getCell(4))) diferite.push(`${cum}: cantitate ${p.cantitate}`);
      if (p.pretUnitar !== valoare(s.getCell(5))) diferite.push(`${cum}: P.U. ${p.pretUnitar}`);
      if (Math.abs(p.valoare! - (valoare(s.getCell(6)) as number)) > 1e-4) diferite.push(`${cum}: valoare ${p.valoare}`);
      // Roșul din 284 e ce a ofertat firma. Pe casete, materialul și grosimea;
      // pe țevi doar cuvântul „aluminiu” (corectat), textul era deja complet.
      const r = rosu(s.getCell(2));
      const asteptat = /gr\. \d+ mm/.test(r) ? r : null;
      if (p.specificatie !== asteptat) diferite.push(`${cum}: specificația „${p.specificatie}”, semnat „${r}”`);
      const negru = String(valoare(s.getCell(2))).replace(r, "").replace(/\s+/g, " ").trim();
      // Negrul e textul clientului fără materialele, pe care le spune roșul.
      if (asteptat && p.textOferta !== negru) diferite.push(`${cum}: text „${p.textOferta}”, semnat „${negru}”`);
      if (!asteptat && p.textOferta !== p.textClient) diferite.push(`${cum}: text tăiat „${p.textOferta}”`);
    });
    expect(diferite).toEqual([]);
    expect(poz.filter((p) => p.specificatie !== null)).toHaveLength(24);

    expect(d.total).toBe(94575.06);
    expect(d.discount).toBe(2837.25);
    expect(d.totalGeneral).toBe(91737.81);
    expect(d.note).toEqual(NOTA);
  });
});

describe("Matari în șablon = Oferta 118.1", () => {
  const F = "oferta-118-1-matari-goluri-foc.xlsx";

  cuClienti("capitolele EI30 … EI180, numerotarea, golul și totalul semnat", async () => {
    const d = documentOferta(cerere(await importa(F)));
    expect(d.capitole.map((c) => [/EI\d+/.exec(c.titlu ?? "")?.[0], c.pozitii.length]))
      .toEqual([["EI30", 16], ["EI60", 12], ["EI120", 25], ["EI180", 12]]);
    const poz = pozitii(d);
    // Oferta semnată numerotează 1 … 53 pozițiile cu preț; EI180 a rămas fără preț.
    expect(poz.filter((p) => p.nr !== null).map((p) => p.nr)).toEqual(Array.from({ length: 53 }, (_, i) => i + 1));
    expect(d.capitole[3]!.pozitii.every((p) => p.nr === null)).toBe(true);
    expect(d.coloaneGol).toBe(true);
    expect(d.coloanaCod).toBe(false);
    expect(poz[0]).toMatchObject({ textClient: "Teava OL/OLZN DN15 | 130/130", gol: { dimensiune: "130/130", suprafata: 0.02 } });
    expect(d.total).toBe(12692.04);
    expect(d.capitole.reduce((s, c) => s + c.subtotal, 0)).toBeCloseTo(12692.04, 2);
  });
});

describe("NISAL în șablon = Oferta 118", () => {
  const F = "oferta-118-nisal.xlsx";

  cuClienti("cele două foi sunt două capitole, cu codurile clientului pe fiecare rând", async () => {
    const d = documentOferta(cerere(await importa(F)));
    expect(d.capitole.map((c) => [c.titlu, c.pozitii.length])).toEqual([["Termice+Sanitare", 50], ["Ventilatie", 8]]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(`${DIR}/${F}`);
    const diferite = pozitii(d)
      .filter((p) => p.cod !== valoare(wb.getWorksheet(p.sursa.foaie)!.getRow(p.sursa.rand).getCell(1)))
      .map((p) => `${p.sursa.foaie} r${p.sursa.rand}: ${p.cod}`);
    expect(diferite).toEqual([]);
    expect(d.total).toBe(163979.93);
    // Oferta semnată spune deja tot ce s-a tarifat: „S=20mm” în germană, iar
    // firma a scris „S=19 mm” în descrierea română. Nimic de adăugat.
    expect(pozitii(d).filter((p) => p.specificatie !== null)).toEqual([]);
  });
});

/**
 * Tabelele de elemente speciale de sub notă, citite dintr-o foaie: titlul,
 * apoi rândurile până la primul gol. O celulă îmbinată se citește o dată.
 * Scrierea se aduce la una singură: firma scrie „X *2”, „X*1.5”, „˃  324”,
 * „140 – 273 ”, „urmatorul :”.
 */
function tabeleSpeciale(ws: ExcelJS.Worksheet): string[][][] {
  const curat = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim()
    .replace(/˃/g, ">").replace(/–/g, "-").replace(/\s*\*\s*/g, "*").replace(/X\*(\d+)\.(\d+)/g, "X*$1,$2").replace(/\s+:$/, ":");
  const celule = (r: ExcelJS.Row): string[] => {
    const out: string[] = [];
    for (let c = 1; c <= 9; c++) {
      const cel = r.getCell(c);
      if (cel.isMerged && cel.master !== cel) continue;
      out.push(curat(valoare(cel)));
    }
    while (out.length && out[out.length - 1] === "") out.pop();
    return out;
  };
  const tabele: string[][][] = [];
  for (let n = 1; n <= ws.rowCount; n++) {
    const titlu = curat(valoare(ws.getRow(n).getCell(1)));
    if (!titlu.startsWith("Pretul elementelor speciale")) continue;
    const t: string[][] = [[titlu]];
    for (let m = n + 1; celule(ws.getRow(m)).length > 0; m++) t.push(celule(ws.getRow(m)));
    tabele.push(t);
  }
  return tabele;
}

describe("elementele speciale de sub notă = ofertele semnate", () => {
  const LOGO = { base64: "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", latime: 315, inaltime: 58 };
  const semnate = async (f: string): Promise<string[][][]> => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(`${DIR}/${f}`);
    return tabeleSpeciale(wb.worksheets[0]!);
  };
  const aleNoastre = async (c: CerereOferta): Promise<ExcelJS.Worksheet> => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await registruOferta(c, { logo: LOGO }));
    return wb.worksheets[0]!;
  };

  cuClienti("TRANSAVIA: vată (fără manșetă) și tablă de aluminiu, ca în 284; Excelul are logo și „Pagina X din Y”", async () => {
    const c = cerere(await importa("cerere-de-oferta-transavia-abur.xlsx"), { discountProcent: 3 });
    const ws = await aleNoastre(c);
    expect(tabeleSpeciale(ws)).toEqual(await semnate("oferta-284-transavia-abur.xlsx"));
    expect(ws.getImages()).toHaveLength(1);
    expect(ws.headerFooter.oddFooter).toBe("&CPagina &P din &N");
    expect(ws.pageSetup.paperSize).toBe(9);
  });

  cuClienti("NISAL: elastomer și vată, cu manșetă, și tablă de aluminiu, ca în 118", async () => {
    const ws = await aleNoastre(cerere(await importa("oferta-118-nisal.xlsx")));
    expect(tabeleSpeciale(ws)).toEqual(await semnate("oferta-118-nisal.xlsx"));
  });

  it("fără izolație sau tablă (doar închideri la foc), niciun tabel", () => {
    const d = documentOferta(cerere([linie({ unitar: 20, extras: { sistem: "goluri_foc", gol_latime_mm: 130, gol_inaltime_mm: 130 } })]));
    expect(d.speciale).toEqual([]);
  });
});

describe("pe toate cererile: documentul, registrul și planul spun același lucru", () => {
  cuClienti("aceleași poziții, același total, aceeași numerotare ca planul de șantier", async () => {
    for (const f of readdirSync(DIR).filter((x) => x.endsWith(".xlsx") && !x.startsWith("~$"))) {
      const c = cerere(await importa(f), { discountProcent: 3, ajustareProcent: 5 });
      const d = documentOferta(c);
      const { oferta, deValidat, netarifate } = imparte(c.linii);
      expect(d.numarate, f).toEqual({ gata: oferta.length, de_validat: deValidat.length, netarifate: netarifate.length });
      expect(d.totalGeneral, f).toBe(valoareOferta(c).valoare);
      expect(d.capitole.every((cap) => cap.pozitii.length > 0), f).toBe(true);
      const plan = planDinOferta(c, "x");
      const gata = pozitii(d).filter((p) => p.nr !== null);
      expect(gata.map((p) => [p.nr, p.cantitate, p.pretUnitar]), f)
        .toEqual(plan.pozitii.map((p) => [p.nr, p.cantitate, p.pretUnitar]));
    }
  });
});

// Proba Fazei 10 (22 decembrie 2026): pe Sun Plaza, foaia „Spiro” are descrierea într-o
// celulă unită peste trei coloane, citită de trei ori. Planul (și registrul ofertei)
// scriau „X | X | X | Ø100”; documentul ofertei o scria deja o singură dată.
describe("denumirea din plan, fără segmente repetate", () => {
  const SUN = `${CLIENTI}/demo-16-nov/1. I-OFFER REQUEST_OFM_P&C Sun Plaza_ izolatii.xlsx`;
  cuClienti("Sun Plaza, foaia Spiro: descrierea o singură dată", async () => {
    const linii = (await importaFisier(SUN, { faraModel: true, stoc: stocInMemorie() })).linii;
    const plan = planDinOferta(cerere(linii), "S-SUN");
    const spiro = plan.pozitii.filter((p) => /spiro/i.test(p.denumire));
    expect(spiro.length).toBeGreaterThan(0);
    for (const p of spiro) {
      const parti = p.denumire.split(" | ");
      expect(new Set(parti).size).toBe(parti.length);
    }
    expect(spiro[0]!.denumire).toMatch(/^Tubulatura spiro \[m\] - {1,2}Vata minerala 30 mm \| Ø100/);
  });
});
