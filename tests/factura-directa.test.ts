/**
 * Factura fără comandă (planul v2, Faza 6, D15), pe factura din `exemple-AI/exemplu-1`
 * (`6-factura-cochilii-DM-26110457.pdf`): același stoc și aceleași prețuri ca pe drumul
 * cu comanda, factura trecută o singură dată, nimic pierdut pe drum.
 */
import { describe, expect, it } from "vitest";
import { CitireAviz, receptieDinCitire } from "../src/stoc/aviz.js";
import { intrariDinReceptie, stareComanda, type Comanda, type Receptie } from "../src/stoc/comenzi.js";
import {
  articoleDinEvidenta, comandaDinFactura, comenziInAsteptare, facturaDejaTrecuta, furnizorCitit, randuriDinCitire, receptieDinFactura,
  valideazaFactura, type FacturaDirecta,
} from "../src/stoc/factura-directa.js";
import { articolDin, esteAccesoriu, solduri, type Articol, type Miscare } from "../src/stoc/registru.js";
import {
  formularFactura, liniiDinFormular, notaRand, randDinCitire, textAsteptare, textTotal, totaluri, type FormularFactura,
} from "../web/factura-vizual.js";
import { actiuneDin } from "../src/server/jurnal.js";
import { FacturaDirectaZ } from "../src/server/factura.js";

/** Factura din exemplu, cum o citește modelul (transcrisă de mână din PDF). */
const citire = CitireAviz.parse({
  tip: "factura", serie: "DM", numar: "26110457", data: "2026-11-20", furnizor: "FURNIZOR DEMO IZOLATII S.R.L.",
  moneda: "RON", curs: 5.325, transport: 250,
  linii: [
    { cod: "CCA060040", denumire: "COCHILTECH AL. 60 X 40", cantitate: 100, um: "ML", pret_unitar: 22.078 },
    { cod: "CCA089050", denumire: "COCHILTECH AL. 89 X 50", cantitate: 172, um: "ML", pret_unitar: 32.7712 },
    { cod: "CCA076050", denumire: "COCHILTECH AL. 76 X 50", cantitate: 40, um: "ML", pret_unitar: 29.7388 },
    { cod: null, denumire: "COCHILII VATA CASERATE 48/40", cantitate: 18, um: "ML", pret_unitar: 19.3116 },
    { cod: "CCA035040", denumire: "COCHILTECH AL. 35 X 40", cantitate: 22, um: null, pret_unitar: 15.96 },
    { cod: "CCA028040", denumire: "COCHILTECH AL. 28 X 40", cantitate: 30, um: "ML", pret_unitar: 14.522 },
    { cod: null, denumire: "BANDA ALUMINIU ADEZIVA 50MM X 50M", cantitate: 12, um: "BUC", pret_unitar: 18.5 },
  ],
});
const tub = (rand: number, g: number): Articol => articolDin({ sistem: "vata_minerala", categorie: "tub", grosime_mm: g, rand });
const necesar = [tub(60, 40), tub(89, 50), tub(76, 50), tub(48, 40), tub(35, 40), tub(28, 40)];
const contor = (p: string): (() => string) => { let i = 0; return () => `${p}${++i}`; };
const CAND = "2026-11-20T09:00:00.000Z";

function factura(peste: Partial<FacturaDirecta> = {}): FacturaDirecta {
  const randuri = randuriDinCitire(citire, necesar, [], contor("r"));
  return {
    id: "fd-1", creat: CAND, santier: "S-1", spre: "S-1", firma: "RADOIA ISOLIRUNG SRL", furnizor: citire.furnizor!,
    document: { tip: "factura", serie: "DM", numar: "26110457", data: "2026-11-20" }, curs: 5.325,
    transport: { valoare: 250, moneda: "RON" },
    // Doar izolatia: banda adeziva (accesoriu din lista de produse) n-are linie pe comanda din necesar.
    linii: randuri.filter((r) => r.articol && !esteAccesoriu(r.articol)).map((r) => ({
      id: r.id, articol: r.articol!, cantitate: r.cantitate!, pret: { valoare: r.pret!, moneda: "RON" },
    })),
    ...peste,
  };
}

describe("randurile citite de pe factură", () => {
  const randuri = randuriDinCitire(citire, necesar, [], contor("r"));

  it("fiecare rând are materialul lui; banda adezivă, din lista de produse, de verificat", () => {
    expect(randuri.map((r) => [r.articol?.rand ?? null, r.articol?.grosime_mm ?? null, r.semn ?? ""])).toEqual([
      [60, 40, ""], [89, 50, ""], [76, 50, ""], [48, 40, "dupa_dimensiuni"], [35, 40, "fara_um"], [28, 40, ""],
      [null, null, "dupa_denumire"],
    ]);
    // 22 decembrie 2026: banda era „de ales”; acum e accesoriul „BANDA ADEZIVA ALU 50MMX50M”, în bucăți.
    expect([randuri[6]!.articol?.sistem, randuri[6]!.articol?.denumire, randuri[6]!.articol?.um]).toEqual(
      ["accesoriu", "BANDA ADEZIVA ALU 50MMX50M", "buc"]);
  });

  it("după dimensiuni doar când e un singur tub potrivit", () => {
    const una = (lista: Articol[]) => randuriDinCitire({ linii: [citire.linii[3]!] }, lista, [], contor("x"))[0]!;
    expect(una([tub(40, 48), tub(48, 40)]).articol).toBeNull();
    expect(una([]).articol).toBeNull();
    // Elastomerul cu aceleași cifre nu e cochilie de vată.
    expect(una([articolDin({ sistem: "elastomer", categorie: "tub", grosime_mm: 40, rand: 48 })]).articol).toBeNull();
    // Nici pe toată evidența firmei banda adezivă nu devine material de izolație: e accesoriu.
    expect(randuriDinCitire({ linii: [citire.linii[6]!] }, [], articoleDinEvidenta(), contor("y"))[0]!.articol?.sistem).toBe("accesoriu");
  });

  it("altă unitate decât a materialului: cantitatea o scrie omul", () => {
    const [r] = randuriDinCitire({ linii: [{ cod: null, denumire: "TABLA AL. 0,8*1000", cantitate: 50, um: "MP", pret_unitar: 60 }] }, [], [], contor("t"));
    expect([r!.articol?.sistem, r!.cantitate, r!.semn]).toEqual(["tabla", null, "alt_um"]);
  });
});

describe("același stoc și aceleași prețuri ca pe drumul cu comanda", () => {
  /** Drumul vechi: comanda din necesar, trimisă, apoi factura citită pe ea; rândul 48/40 completat de om. */
  function peComanda(): Miscare[] {
    const c: Comanda = {
      id: "co-1", creat: CAND, furnizor: citire.furnizor!, firma: "RADOIA ISOLIRUNG SRL", santier: "S-1", spre: "S-1", trimisa: CAND,
      linii: [[60, 40, 127], [89, 50, 172], [76, 50, 40], [48, 40, 18], [35, 40, 22], [28, 40, 30]]
        .map(([d, g, q], i) => ({ id: `L${i}`, articol: tub(d!, g!), cantitate: q! })),
    };
    const r = receptieDinCitire(c, citire);
    r.linii["L3"] = { cantitate: 18, pret: { valoare: 19.3116, moneda: "RON" } };
    const receptie: Receptie = {
      comanda: c, document: { tip: "factura", serie: "DM", numar: "26110457", data: "2026-11-20" }, curs: r.curs!,
      transport: { valoare: r.transport!, moneda: "RON" },
      linii: c.linii.map((l) => ({ linie: l.id, ...r.linii[l.id]! })),
    };
    return intrariDinReceptie(receptie, contor("a"), CAND);
  }
  const f = factura();
  const intrari = intrariDinReceptie(receptieDinFactura(f), contor("b"), f.creat);
  const esenta = (m: Miscare) => [m.articol.cheie, m.cantitate, m.spre, m.lucrareId, m.pret, m.document, m.furnizor, m.nota];

  it("intrările sunt aceleași, cu cursul și transportul facturii", () => {
    expect(intrari.map(esenta)).toEqual(peComanda().map(esenta));
    expect(solduri(intrari)).toEqual(solduri(peComanda()));
    // Suma în euro: 10.168,39 lei materiale + 250 transport, la 5,325.
    const materiale = citire.linii.slice(0, 6).reduce((t, l) => t + l.cantitate * l.pret_unitar!, 0);
    expect(intrari.reduce((t, m) => t + m.pret!.valoare * m.cantitate, 0)).toBeCloseTo((materiale + 250) / 5.325, 1);
  });

  it("comanda e trimisă, cu nota facturii, și iese primită întreagă", () => {
    const c = comandaDinFactura(f);
    expect([c.nota, c.trimisa, c.santier, c.linii.length]).toEqual(["din factura DM 26110457", CAND, "S-1", 6]);
    expect(stareComanda(c, intrari)).toBe("primita");
  });

  it("tabla vine la kg și intră în m², iar comanda tot primită iese", () => {
    const tabla = articolDin({ sistem: "tabla", categorie: "tabla", grosime_mm: 0.8, rand: null });
    const t = factura({ linii: [{ id: "t", articol: tabla, cantitate: 333.33, pret: { valoare: 24.7, moneda: "RON" } }] });
    const m = intrariDinReceptie(receptieDinFactura(t), contor("k"), CAND);
    expect(m[0]!.articol.um).toBe("m2");
    expect(m[0]!.cantitate).toBeLessThan(333.33);
    expect(stareComanda(comandaDinFactura(t), m)).toBe("primita");
  });
});

describe("ce nu trece", () => {
  const f = factura();
  const intrari = intrariDinReceptie(receptieDinFactura(f), contor("m"), f.creat);

  it("aceeași factură a doua oară, oricum ar fi scrisă; nu și altă factură", () => {
    expect(valideazaFactura(f, [])).toBeNull();
    expect(valideazaFactura({ ...f, id: "fd-2" }, intrari)).toMatch(/^Factura DM 26110457 de la FURNIZOR DEMO IZOLATII S\.R\.L\. e deja trecută, pe 20\.11\.2026/);
    const da = (serie: string | undefined, numar: string, furnizor = f.furnizor) =>
      facturaDejaTrecuta(intrari, furnizor, { ...(serie ? { serie } : {}), numar }) !== null;
    expect([da("dm", "026110457"), da(undefined, "DM 26110457"), da(undefined, "26110457")]).toEqual([true, true, true]);
    expect([da("DM", "26110458"), da("XX", "26110457"), da("DM", "26110457", "Isoline")]).toEqual([false, false, false]);
    // Anulată cu storno: se poate trece din nou.
    const storno = intrari.map((m, i): Miscare => ({ ...m, id: `s${i}`, anuleaza: m.id }));
    expect(valideazaFactura({ ...f, id: "fd-2" }, [...intrari, ...storno])).toBeNull();
  });

  it("fără curs la lei, fără număr, fără rânduri, fără furnizor", () => {
    const { curs: _c, ...fara } = f;
    expect(valideazaFactura(fara, [])).toBe("Prețul e în lei: scrie cursul de pe factură.");
    expect(valideazaFactura({ ...f, document: { ...f.document, numar: " " } }, [])).toBe("Scrie numărul facturii.");
    expect(valideazaFactura({ ...f, linii: [] }, [])).toBe("Pune cel puțin un material de pe factură.");
    expect(valideazaFactura({ ...f, furnizor: "" }, [])).toBe("Scrie furnizorul de pe factură.");
    const { transport: _t, ...euro } = fara;
    expect(valideazaFactura({ ...euro, linii: f.linii.map((l) => ({ ...l, pret: { valoare: 4, moneda: "EUR" } })) }, [])).toBeNull();
  });

  it("comanda aceluiași furnizor care așteaptă marfa se vede înainte", () => {
    const c: Comanda = { ...comandaDinFactura(f), id: "alta", furnizor: "Isoline" };
    expect(comenziInAsteptare([c], [], "S.C. ISOLINE S.R.L.")).toHaveLength(1);
    expect([furnizorCitit("SC BANDATECH SRL"), furnizorCitit("SCANDIA SRL")]).toEqual(["Banda Tech", "SCANDIA SRL"]);
    expect(comenziInAsteptare([c], [], "Banda Tech")).toHaveLength(0);
    expect(comenziInAsteptare([comandaDinFactura(f)], intrari, f.furnizor)).toHaveLength(0);
    expect([textAsteptare("Isoline", 0), textAsteptare("Isoline", 1)]).toEqual(["", expect.stringContaining("o comandă în așteptare")]);
  });
});

describe("formularul", () => {
  const formular = (peste: Partial<FormularFactura> = {}): FormularFactura => ({
    deschis: true, stare: "gata", fisier: { nume: "factura.pdf", dataUrl: "" }, spre: "S-1", furnizor: "F", serie: "DM", numar: "1",
    data: "2026-11-20", moneda: "RON", curs: "5,325", transport: "250",
    randuri: randuriDinCitire(citire, necesar, [], contor("r")).map(randDinCitire), ...peste,
  });
  const alegeri = { locuri: [{ id: "central", nume: "Depozit" }, { id: "S-1", nume: "Șantier" }], furnizori: ["Isoline"], necesar, altele: [] };
  const optiuni = { citeste: true, pastreaza: true, asteptare: "" };

  it("un rând fără material oprește salvarea până îl hotărăște omul; lăsat afară, totalul o spune", () => {
    const f = formular();
    f.randuri[6] = { ...f.randuri[6]!, articol: null, semn: "de_ales" };
    expect(liniiDinFormular(f)).toEqual({ gresit: "Alege materialul la „BANDA ALUMINIU ADEZIVA 50MM X 50M” sau „Nu e material de stoc”." });
    f.randuri[6]!.afara = true;
    const r = liniiDinFormular(f);
    expect("linii" in r && r.linii.map((l) => [l.cantitate, l.pret.valoare])).toEqual(
      citire.linii.slice(0, 6).map((l) => [l.cantitate, l.pret_unitar]));
    // 10.640,39 pe factură, din care 222 banda.
    expect(totaluri(f)).toEqual({ trecut: 10418.39, afara: 222 });
    expect(textTotal(f)).toContain("10.418,39 lei");
    f.randuri[0]!.pret = "";
    expect(liniiDinFormular(f)).toEqual({ gresit: "Scrie prețul la Cochilii caserate Ø60 x 40 mm." });
  });

  it("marcajul: valorile puse de cod sunt implicite, un singur buton albastru, fără casete de numere", () => {
    const html = formularFactura(formular(), alegeri, optiuni);
    expect(html).toContain('value="22,078"');
    expect(html).toMatch(/<option value="S-1" selected>/);
    expect(html).toContain('<option value="vata_minerala|tub|40|60" selected>');
    expect(html.match(/class="primar"/g)).toHaveLength(1);
    expect(html).not.toContain('type="number"');
    // Denumirile din lista de produse („Cap cheie tubulara”) sunt date, nu jargon.
    expect(html.replace(/<datalist id="fd-produse">[\s\S]*?<\/datalist>/, "")).not.toMatch(/server|model|cheie/i);
    expect(notaRand(formular().randuri[3]!)).toContain("verifică materialul");
    // Fără citire și fără loc de păstrat (linkul demo), zona de fișier lipsește.
    expect(formularFactura(formular({ stare: "gol" }), alegeri, { ...optiuni, citeste: false, pastreaza: false })).not.toContain('type="file"');
  });

  it("textul facturii nu poate injecta HTML", () => {
    const rau = '"><img src=x onerror=alert(1)>';
    const f = formular({ furnizor: rau, numar: rau, gresit: rau, mesaj: rau, trecut: rau, stare: "eroare", fisier: { nume: rau, dataUrl: "" } });
    f.randuri[0] = { ...f.randuri[0]!, text: rau, um: rau, pret: rau };
    expect(formularFactura(f, alegeri, { ...optiuni, asteptare: rau })).not.toContain("<img");
  });
});

it("ce pleacă la server trece prin schema lui, iar jurnalul are textul lui", () => {
  const corp = JSON.parse(JSON.stringify({ ...factura(), ids: ["1"], atasat: { id: "d", nume: "f.pdf", fisier: "data:application/pdf;base64,AA==" } }));
  expect(FacturaDirectaZ.safeParse(corp).success).toBe(true);
  expect(FacturaDirectaZ.safeParse({ ...corp, atasat: { ...corp.atasat, fisier: "data:image/svg+xml;base64,AA==" } }).success).toBe(false);
  expect(actiuneDin("POST", "/api/facturi")?.actiune).toBe("a trecut o factură fără comandă");
});
