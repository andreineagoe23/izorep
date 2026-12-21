/**
 * Beneficiarii și dosarele (plan v2, Faza 4), partea fără bază: același
 * beneficiar scris altfel, ce fișiere se primesc, documentul cu aceiași octeți
 * la două descărcări, ștergerea lucrării, marcajul și păstrarea căzută.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  FARA_DOSARE, MARIME_MAXIMA, cheieBeneficiar, numeCurat, problemaFisier, tipFisier, type FisierDosar, type StareDosare,
} from "../src/lucrari/dosare.js";
import { ceSeSterge, rezumatStergere } from "../web/stergere.js";
import {
  NIMIC_DIN_APLICATIE, cautaBeneficiari, grupeDosar, listaBeneficiari, marimeText, paginaBeneficiar, paginaDosar,
} from "../web/beneficiari-vizual.js";
import { fisierStabil, legaturaComenzii } from "../web/pastrare.js";
import { MENIU, SETARI } from "../web/nav.js";
import type { Comanda } from "../src/stoc/comenzi.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";

const octeti = (...parti: (string | number[])[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parti.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p)))));

describe("același beneficiar, scris altfel", () => {
  it("litere mari, spații, diacritice, punctuație și forma juridică nu deosebesc", () => {
    for (const n of ["Nisal", "NISAL SRL", " nisal  s.r.l. ", "S.C. Nisal S.R.L.", "SC NISAL SRL", "Nisal S. R. L.", "Nisal SA", "Nisal S.A."]) {
      expect(cheieBeneficiar(n), n).toBe("NISAL");
    }
    expect(cheieBeneficiar("Construcții Șomeș SRL")).toBe(cheieBeneficiar("CONSTRUCTII SOMES"));
    expect(cheieBeneficiar("Construcţii Şomeş")).toBe("CONSTRUCTII SOMES");
  });

  it("nume diferite rămân diferite, iar o formă juridică singură nu dă cheie goală", () => {
    expect(cheieBeneficiar("Nisal Instal")).not.toBe(cheieBeneficiar("Nisal"));
    expect(cheieBeneficiar("Hala 1")).not.toBe(cheieBeneficiar("Hala 2"));
    expect(cheieBeneficiar("SA")).toBe("SA");
    expect(cheieBeneficiar("SRL")).toBe("SRL");
    expect(cheieBeneficiar("  ")).toBe("");
  });
});

describe("ce fișiere se primesc", () => {
  it("tipul vine din extensie, doar dacă și conținutul e de felul ei", () => {
    expect(tipFisier("a.PDF", octeti("%PDF-1.7 …"))).toBe("application/pdf");
    expect(tipFisier("a.jpg", octeti([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(tipFisier("a.eml", octeti("From: ion@izorep.test\r\nSubject: x\r\n\r\nSalut"))).toBe("message/rfc822");
    expect(tipFisier("a.xlsx", octeti([0x50, 0x4b, 3, 4], "....xl/workbook.xml"))).toContain("spreadsheetml");
    expect(tipFisier("a.docx", octeti([0x50, 0x4b, 3, 4], "....xl/workbook.xml"))).toBeNull();
  });

  it("fără pagini cu scripturi, oricum s-ar numi", () => {
    const html = octeti("<html><script>alert(1)</script></html>");
    const svg = octeti("<svg onload=alert(1)>");
    for (const n of ["x.html", "x.htm", "x.svg", "x.pdf", "x.jpg", "x.png", "x.eml", "x.xlsx", "x", "pdf"]) {
      expect(tipFisier(n, html), n).toBeNull();
      expect(tipFisier(n, svg), n).toBeNull();
    }
    expect(problemaFisier("x.svg", 10)).toContain("nu e un fel de fișier");
  });

  it("cel mult 15 MB, și nu gol", () => {
    expect(problemaFisier("a.pdf", MARIME_MAXIMA)).toBeNull();
    expect(problemaFisier("a.pdf", MARIME_MAXIMA + 1)).toContain("15 MB");
    expect(problemaFisier("a.pdf", 0)).toContain("gol");
  });

  it("numele nu poate purta cale sau rânduri noi, iar tăiat își păstrează extensia", () => {
    expect(numeCurat("../../etc/a.pdf")).not.toContain("/");
    expect(numeCurat("a\r\nSet-Cookie: x.pdf")).not.toMatch(/[\r\n]/);
    const lung = numeCurat(`${"a".repeat(400)}.xlsx`);
    expect(lung).toHaveLength(200);
    expect(lung.endsWith(".xlsx")).toBe(true);
  });
});

describe("același document, aceiași octeți", () => {
  const registru = async (creat: Date): Promise<ArrayBuffer> => {
    const wb = new ExcelJS.Workbook();
    wb.created = wb.modified = creat;
    wb.addWorksheet("Ofertă").addRow(["Vată 50", 25.68]);
    return await wb.xlsx.writeBuffer() as ArrayBuffer;
  };

  it("descărcat de două ori, la ore diferite, iese identic și se deschide", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-21T08:00:00Z"));
      const a = await fisierStabil(await registru(new Date("2026-12-21T08:00:00Z")));
      vi.setSystemTime(new Date("2026-12-22T17:31:12Z"));
      const b = await fisierStabil(await registru(new Date("2026-12-22T17:31:12Z")));
      expect(Buffer.from(b).equals(Buffer.from(a))).toBe(true);
      // Fără curățare chiar diferă: altfel testul ar trece degeaba.
      const crud = await registru(new Date("2026-12-22T17:31:12Z"));
      expect(Buffer.from(crud).equals(Buffer.from(await registru(new Date("2026-12-21T08:00:00Z"))))).toBe(false);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(a);
      expect(wb.worksheets[0]!.getCell("B1").value).toBe(25.68);
    } finally { vi.useRealTimers(); }
  });

  it("alt preț, alți octeți; fișierul clientului își păstrează data lui; ce nu e arhivă trece neatins", async () => {
    const wb = new ExcelJS.Workbook();
    wb.created = new Date("2020-05-06T07:08:09Z");
    wb.addWorksheet("F").addRow([1]);
    const client = await fisierStabil(await wb.xlsx.writeBuffer() as ArrayBuffer, false);
    const inapoi = new ExcelJS.Workbook();
    await inapoi.xlsx.load(client);
    expect(inapoi.created.toISOString()).toBe("2020-05-06T07:08:09.000Z");
    const pdf = octeti("%PDF-1.7").buffer as ArrayBuffer;
    expect(await fisierStabil(pdf)).toBe(pdf);
    const altul = await registru(new Date());
    expect(Buffer.from(await fisierStabil(altul)).equals(Buffer.from(client))).toBe(false);
  });
});

describe("lucrarea unei comenzi", () => {
  const c = (x: Partial<Comanda>): Comanda => ({ id: "K", creat: "", furnizor: "I", firma: "", spre: "central", linii: [], ...x }) as Comanda;
  it("șantierul pentru care se cumpără, sau cel unde vine; pentru depozit, niciuna", () => {
    expect(legaturaComenzii(c({ santier: "S-1" }), [{ id: "S-1" }])).toEqual({ lucrare: { santier: "S-1" }, fel: "comanda", document: "K" });
    expect(legaturaComenzii(c({ spre: "S-2" }), [{ id: "S-1" }, { id: "S-2" }])?.lucrare).toEqual({ santier: "S-2" });
    expect(legaturaComenzii(c({}), [{ id: "S-1" }])).toBeNull();
  });
});

const ZI = "2026-12-21T08:00:00.000Z";
const fis = (id: string, x: Partial<FisierDosar>): FisierDosar =>
  ({ id, beneficiar: "B1", nume: `${id}.xlsx`, marime: 1500, fel: "incarcat", cand: ZI, ...x });
const stare: StareDosare = {
  beneficiari: [
    { id: "B1", firma: "radoia", denumire: "NISAL SRL" }, { id: "B2", firma: "radoia", denumire: "Alt Client" },
    { id: "B3", firma: "isorad", denumire: "NISAL SRL" },
  ],
  dosare: [
    { id: "D1", beneficiar: "B1", cerere: "C-1", nume: "Hala Nord", creat: ZI },
    { id: "D2", beneficiar: "B1", cerere: "C-2", nume: "Depozit Iași", creat: ZI },
    { id: "D3", beneficiar: "B1", nume: "Contracte", creat: ZI },
    { id: "D4", beneficiar: "B1", parinte: "D1", nume: "Planuri", creat: ZI },
  ],
  fisiere: [
    fis("oferta1", { dosar: "D1", fel: "oferta", document: "1" }),
    fis("oferta2", { dosar: "D1", fel: "oferta_client", document: "2", cand: "2026-12-22T08:00:00.000Z" }),
    fis("situatie", { dosar: "D1", fel: "situatie", document: "s1" }),
    fis("comanda", { dosar: "D1", fel: "comanda", document: "K1" }),
    fis("poza", { dosar: "D1" }), fis("plan", { dosar: "D4" }), fis("liber", {}),
    fis("alta", { dosar: "D2", fel: "oferta", document: "1" }),
  ],
  poze: [],
};

describe("ștergerea lucrării și dosarul ei", () => {
  const plan = { id: "S-1", denumire: "Hala", cerere: "C-1", situatii: [{ id: "s1" }], pozitii: [] } as unknown as PlanSantier;
  const comanda = { id: "K1", furnizor: "I", santier: "S-1", spre: "S-1", linii: [] } as unknown as Comanda;
  const date = { planuri: [plan], depozit: { miscari: [], necesare: [], comenzi: [comanda] }, oferte: {}, dosare: stare };

  it("cererea: dosarul cu documentele aplicației pleacă, fișierele omului se mută, restul rămâne", () => {
    const s = ceSeSterge(date, { cerere: { id: "C-1", nume: "a.xlsx" } });
    expect(s.dosare?.map((d) => d.id)).toEqual(["D1"]);
    expect(s.documenteDosar?.sort()).toEqual(["comanda", "oferta1", "oferta2", "situatie"]);
    expect(s.dosare?.[0]?.aleOmului.sort()).toEqual(["plan.xlsx", "poza.xlsx"]);
    const r = rezumatStergere(s).join("\n");
    expect(r).toContain("dosarul „Hala Nord” de la NISAL SRL");
    expect(r).toContain("se mută");
    expect(r).toContain("„poza.xlsx”");
  });

  it("doar șantierul: dosarul rămâne, fără situația și comanda lui", () => {
    const s = ceSeSterge(date, { santier: "S-1" });
    expect(s.dosare).toBeUndefined();
    expect(s.documenteDosar?.sort()).toEqual(["comanda", "situatie"]);
  });

  it("fără dosare (linkul demo), ca înainte", () => {
    const { dosare: _, ...fara } = date;
    const s = ceSeSterge(fara, { cerere: { id: "C-1", nume: "a.xlsx" } });
    expect(s.dosare).toBeUndefined();
    expect(s.documenteDosar).toBeUndefined();
  });
});

describe("ecranul Beneficiari", () => {
  const link = (id: string): string => `/api/fisiere/${id}`;
  const b1 = stare.beneficiari[0]!;
  const d = (id: string) => stare.dosare.find((x) => x.id === id)!;

  it("meniul are Beneficiari între Lucrări și Materiale, iar Setări n-are Clienți", () => {
    expect(MENIU[0]!.itemi.map((i) => i.eticheta)).toEqual(["Acasă", "Lucrări", "Beneficiari", "Materiale", "Setări"]);
    expect(SETARI.map((i) => i.id)).not.toContain("clienti");
  });

  it("fiecare firmă cu ai ei; căutarea ia și numele lucrării, fără diacritice", () => {
    expect(cautaBeneficiari(stare, "radoia", "").map((b) => b.id)).toEqual(["B1", "B2"]);
    expect(cautaBeneficiari(stare, "isorad", "nisal").map((b) => b.id)).toEqual(["B3"]);
    expect(cautaBeneficiari(stare, "radoia", "iasi").map((b) => b.id)).toEqual(["B1"]);
    expect(cautaBeneficiari(stare, "radoia", "nimic așa")).toEqual([]);
    const h = listaBeneficiari(stare, "radoia", "");
    expect(h).toContain("RADOIA <b>2</b>");
    expect(h).toContain("ISORAD <b>1</b>");
    expect(h).toContain("2 lucrări, 8 fișiere");
  });

  it("dosarul lucrării pe grupe, în ordinea fluxului, oferta cea mai nouă prima; fără grupe goale", () => {
    const g = grupeDosar(stare.fisiere.filter((f) => f.dosar === "D1"), {
      ...NIMIC_DIN_APLICATIE, cerere: { nume: "cerere.xlsx", href: "/c", descarca: true },
    }, link);
    expect(g.map((x) => x.titlu)).toEqual(["Cererea clientului", "Oferte", "Comenzi, avize, facturi", "Situații și recepții"]);
    expect(g[1]!.randuri.map((r) => r.nume)).toEqual(["oferta2.xlsx", "oferta1.xlsx"]);
  });

  it("documentele aplicației nu au „Șterge”; fișierele omului da", () => {
    const h = paginaDosar(stare, b1, d("D1"), NIMIC_DIN_APLICATIE, {}, link);
    expect([...h.matchAll(/data-act="sterge-fisier" data-id="([^"]+)"/g)].map((m) => m[1])).toEqual(["poza"]);
    expect(h).not.toContain('data-act="sterge-dosar"');
    expect(paginaDosar(stare, b1, d("D3"), NIMIC_DIN_APLICATIE, {}, link)).toContain('data-act="sterge-dosar"');
  });

  it("un singur buton albastru pe pagină", () => {
    for (const h of [
      paginaBeneficiar(stare, b1, { formular: "dosar-nou" }, link), paginaDosar(stare, b1, d("D1"), NIMIC_DIN_APLICATIE, {}, link),
      paginaDosar(stare, b1, d("D3"), NIMIC_DIN_APLICATIE, { formular: "redenumeste", deSters: { fel: "dosar", id: "D3" } }, link),
    ]) expect(h.match(/class="primar"/g)).toHaveLength(1);
  });

  it("unirea se oferă doar cu beneficiarii aceleiași firme", () => {
    const h = paginaBeneficiar(stare, b1, {}, link);
    expect([...h.matchAll(/<option value="(B\d)"/g)].map((m) => m[1])).toEqual(["B2"]);
  });

  it("numele scrise de oameni nu pot injecta HTML", () => {
    const rau = `<img src=x onerror=alert(1)>"'`;
    const st: StareDosare = {
      beneficiari: [{ id: "B", firma: "radoia", denumire: rau }, { id: "B9", firma: "radoia", denumire: rau }],
      dosare: [{ id: "D", beneficiar: "B", cerere: "C", nume: rau, creat: ZI }, { id: "E", beneficiar: "B", nume: rau, creat: ZI }],
      fisiere: [fis("F", { beneficiar: "B", nume: rau }), fis("G", { beneficiar: "B", dosar: "D", nume: rau })], poze: [],
    };
    const b = st.beneficiari[0]!;
    const stari = { eroare: rau, info: rau, formular: "redenumeste" as const, deSters: { fel: "fisier" as const, id: "F" } };
    for (const h of [
      listaBeneficiari(st, "radoia", rau), listaBeneficiari(st, "radoia", ""), paginaBeneficiar(st, b, stari, link),
      paginaDosar(st, b, st.dosare[0]!, { avize: [{ nume: rau, href: "/a", descarca: false }], poze: [] }, stari, link),
      paginaDosar(st, b, st.dosare[1]!, NIMIC_DIN_APLICATIE, { ...stari, deSters: { fel: "dosar", id: "E" } }, link),
    ]) expect(h).not.toContain("<img");
  });

  it("mărimile, pe înțeles", () => {
    expect([marimeText(900), marimeText(850_400), marimeText(3_240_000)]).toEqual(["900 B", "850 kB", "3,2 MB"]);
  });

  it("fără niciun beneficiar, spune de unde apar", () => {
    expect(listaBeneficiari(FARA_DOSARE, "radoia", "")).toContain("Niciun beneficiar încă");
  });
});

describe("păstrarea în dosar (web/date.ts)", () => {
  const trimise: { url: string; corp: Record<string, unknown> }[] = [];
  let raspunde: () => { status: number; corp: unknown };
  beforeEach(() => {
    trimise.length = 0;
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const da = (corp: unknown, status = 200): Response => new Response(JSON.stringify(corp), { status, headers: { "content-type": "application/json" } });
      if (url === "/api/stare") return da({ firma: "RADOIA", eu: { nume: "T", email: "t@izorep.test", rol: "birou", parolaTemporara: false } });
      if (url === "/api/date") return da({ planuri: [], depozit: { miscari: [], necesare: [], ambalaje: {} }, oferte: {}, dosare: FARA_DOSARE });
      if (url === "/api/dosare" && (init?.method ?? "GET") === "GET") return da(stare);
      trimise.push({ url, corp: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
      const r = raspunde();
      return da(r.corp, r.status);
    }));
  });
  const deschide = async () => {
    const m = await import("../web/date.js");
    await m.porneste();
    const mesaje: string[] = [];
    m.laEroare((x) => mesaje.push(x));
    return { m, mesaje };
  };
  const leg = { lucrare: { cerere: "C-1" }, fel: "oferta" as const, document: "1" };
  const buf = octeti("PKabc").buffer as ArrayBuffer;

  it("trimite exact octeții descărcați și ia lista din nou", async () => {
    raspunde = () => ({ status: 200, corp: { rezultat: "pus" } });
    const { m, mesaje } = await deschide();
    await m.pastreazaInDosar(buf, "Oferta.xlsx", leg);
    expect(trimise[0]?.url).toBe("/api/dosare/pastreaza");
    expect(trimise[0]?.corp).toMatchObject({ cerere: "C-1", fel: "oferta", document: "1", nume: "Oferta.xlsx" });
    expect(Buffer.from(String(trimise[0]?.corp["fisier"]), "base64").equals(Buffer.from(buf))).toBe(true);
    expect(m.citesteDosare()?.dosare).toHaveLength(4);
    expect(mesaje).toEqual([]);
  });

  it("o păstrare căzută nu aruncă, dar omul află; la fel fără beneficiar scris", async () => {
    raspunde = () => ({ status: 500, corp: { eroare: "ceva" } });
    const { m, mesaje } = await deschide();
    await expect(m.pastreazaInDosar(buf, "Oferta.xlsx", leg)).resolves.toBeUndefined();
    expect(mesaje[0]).toContain("„Oferta.xlsx” s-a descărcat, dar copia lui nu a intrat");
    raspunde = () => ({ status: 200, corp: { rezultat: "fara-beneficiar" } });
    await m.pastreazaInDosar(buf, "Oferta.xlsx", leg);
    expect(mesaje[1]).toContain("nu are beneficiarul scris");
  });

  it("mai multe fișiere: cel refuzat nu le oprește pe celelalte", async () => {
    raspunde = () => ({ status: 200, corp: { rezultat: "pus" } });
    const { m } = await deschide();
    const r = await m.adaugaFisiere({ beneficiar: "B1" }, [new File(["x"], "rau.html"), new File(["%PDF-"], "bun.pdf")]);
    expect(r.puse).toBe(1);
    expect(r.gresite).toHaveLength(1);
    expect(trimise.map((t) => t.corp["nume"])).toEqual(["bun.pdf"]);
  });
});
