/**
 * Notitele de santier: de la termenii cititi din poza la pozitii tarifate.
 *
 * Modelul nu ruleaza aici. Se testeaza ce face codul cu ce a citit modelul —
 * suma, textul pentru motor, tarifarea — si ca referinta transcrisa a pozelor
 * Ecoterm trece integral prin motor. Pozele nu sunt in repo; comparatia intre
 * modele e `npm run compara-poze`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { agrega, formula, type RandSantier } from "../src/santier/agrega.js";
import { spreCerere, textRand, MARCA_PRET_DUBLU } from "../src/santier/spre-cerere.js";
import { registruCerere } from "../src/santier/registru.js";
import { scor, type RandRef } from "../src/santier/scor.js";
import { ELEMENTE, JSON_SCHEMA_POZA, RaspunsPoza, type TermenPoza } from "../src/santier/schema.js";
import { extrageDeterminist } from "../src/import/extract-regex.js";
import { parseFoiBuffer } from "../src/import/parse-workbook.js";
import { proceseazaRegistru } from "../src/import/nucleu.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { tarifeaza, tarifeazaPeMp } from "../src/pricing/engine.js";
import { dimensiuniCutie, lungimeCot, suprafataCutie } from "../src/import/nucleu.js";
import { necesarDinMasuratori } from "../src/stoc/din-masuratori.js";

const termen = (p: Partial<TermenPoza>): TermenPoza => ({
  zona: "A) Zona 1", diametru_valoare: 60, diametru_tip: "exterior", izolatie: "vata_minerala", grosime_mm: 50,
  jacheta: "aluminiu", element: "ml", cantitate: 1, multiplicator: 1, pret_dublu: false, text: "", nesigur: false, ...p,
});

describe("agrega", () => {
  it("aduna termenii aceluiasi element, cu multiplicatorul grupului", () => {
    const r = agrega([
      termen({ cantitate: 40, multiplicator: 2, text: "40 ml" }),
      termen({ cantitate: 1, multiplicator: 2, text: "1 ml" }),
      termen({ element: "cot", cantitate: 18, multiplicator: 2 }),
    ]);
    expect(r.map((x) => [x.element, x.cantitate])).toEqual([["ml", 82], ["cot", 36]]);
    expect(formula(r[0]!)).toBe("(40 + 1) × 2");
  });

  it("zecimalele nu lasa resturi: 1,50 × 2 = 3", () => {
    expect(agrega([termen({ cantitate: 1.5, multiplicator: 2 })])[0]!.cantitate).toBe(3);
  });

  it("pretul dublu si zona diferita fac randuri separate", () => {
    const r = agrega([
      termen({ element: "robinet", cantitate: 12 }),
      termen({ element: "robinet", cantitate: 3, pret_dublu: true }),
      termen({ element: "robinet", cantitate: 2, zona: "B) Zona 2" }),
    ]);
    expect(r.map((x) => x.cantitate)).toEqual([12, 3, 2]);
  });

  it("un termen nesigur face tot randul nesigur", () => {
    const r = agrega([termen({ cantitate: 6 }), termen({ cantitate: 4, nesigur: true })]);
    expect(r[0]!.nesigur).toBe(true);
    expect(formula(r[0]!)).toBe("6 + 4");
  });

  it("fara izolatie, grosimea se ignora: „doar Al” n-are strat de vata", () => {
    expect(agrega([termen({ izolatie: null, grosime_mm: 50 })])[0]!.grosime_mm).toBeNull();
  });
});

describe("textul pentru motor", () => {
  const STRATURI: Pick<RandSantier, "izolatie" | "grosime_mm" | "jacheta">[] = [
    { izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu" },
    { izolatie: null, grosime_mm: null, jacheta: "aluminiu" },
    { izolatie: "vata_minerala", grosime_mm: 50, jacheta: "inox" },
    { izolatie: "elastomer", grosime_mm: 19, jacheta: null },
    { izolatie: "vata_minerala", grosime_mm: 80, jacheta: null },
  ];
  const FORMA: Record<string, string | null> = {
    ml: "ml", cot: "cot", teu: "teu", robinet: "robinet", flansa: "flansa", reductie: "reductie", alt: null,
    // „Vana” se citește „robinet”: aceeași coloană din tabelul de echivalență.
    manseta: "manseta", vana: "robinet", contor: "contor", pompa: "pompa", filtru: "filtru", distribuitor: "distribuitor",
  };
  const SISTEM = { vata_minerala: "vata_minerala", elastomer: "elastomer" } as const;
  const JACHETA = { aluminiu: "tabla", inox: "tabla_inox", pvc: "pvc" } as const;

  it("fiecare element × straturi se citeste complet de regulile importului", () => {
    const gresite: string[] = [];
    for (const s of STRATURI) {
      for (const element of ELEMENTE.filter((e) => !["alt", "plenum", "schimbator"].includes(e))) {
        const campuri = { zona: "Z", diametru_valoare: 168, diametru_tip: "exterior" as const, element, pret_dublu: false, ...s };
        const { linie } = extrageDeterminist(1, textRand(campuri), element === "ml" ? "ml" : "buc");
        const straturi = [linie.sistem, ...linie.straturi_extra.map((x) => x.sistem)];
        const asteptat = [s.izolatie ? SISTEM[s.izolatie] : null, s.jacheta ? JACHETA[s.jacheta] : null].filter(Boolean);
        const bun = linie.diametru_valoare === 168 && linie.diametru_tip === "exterior" && linie.forma === FORMA[element]
          && JSON.stringify(straturi) === JSON.stringify(asteptat) && (!s.izolatie || linie.grosime_mm === s.grosime_mm);
        if (!bun) gresite.push(`${element} · ${s.izolatie ?? "-"} ${s.grosime_mm ?? ""} + ${s.jacheta ?? "-"}`);
      }
    }
    expect(gresite).toEqual([]);
  });

  it("fiecare piesă iese la multiplicatorul ei din tabelul de echivalență al motorului (D19)", async () => {
    // Diametre din amândouă benzile listelor: 60 (fără coeficient la cot) și 168.
    for (const od of [60, 168]) for (const s of STRATURI) {
      // Cutiile n-au diametru: le acopera „cutiile din carnet”, mai jos.
      const piese = ELEMENTE.filter((e) => !["alt", "plenum", "schimbator"].includes(e)) as Exclude<(typeof ELEMENTE)[number], "alt" | "plenum" | "schimbator">[];
      const randuri = piese.map((element): RandSantier => ({
        id: "", zona: "Z", diametru_valoare: od, diametru_tip: "exterior", element, pret_dublu: false, cantitate: 2, termeni: [], nesigur: false, ...s,
      }));
      const foi = await parseFoiBuffer(await registruCerere(spreCerere(randuri), "Piese"));
      const linii = (await proceseazaRegistru(foi, { stoc: stocInMemorie() })).linii.filter((l) => l.extras.sistem !== null);
      expect(linii).toHaveLength(piese.length);
      piese.forEach((element, i) => {
        const straturi = [
          ...(s.izolatie ? [{ sistem: SISTEM[s.izolatie], grosime_mm: s.grosime_mm! }] : []),
          ...(s.jacheta ? [{ sistem: JACHETA[s.jacheta] }] : []),
        ];
        let direct: number | null = null;
        try { direct = tarifeaza({ diametru: { valoare: od, tip: "exterior" }, forma: element, straturi, cantitate: 2 }).pret_unitar; } catch { /* nu se ofertează */ }
        expect([od, s, element, linii[i]!.pret?.pret_unitar ?? null]).toEqual([od, s, element, direct]);
      });
    }
  });

  it("DN ramane DN", () => {
    const text = textRand({ zona: "Z", diametru_valoare: 400, diametru_tip: "DN", izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu", element: "ml", pret_dublu: false });
    const { linie } = extrageDeterminist(1, text, "ml");
    expect([linie.diametru_tip, linie.diametru_valoare]).toEqual(["DN", 400]);
  });

  it("pretul dublu e scris pe rand, ca importul sa-l gaseasca", () => {
    const text = textRand({ zona: "Z", diametru_valoare: 168, diametru_tip: "exterior", izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu", element: "robinet", pret_dublu: true });
    expect(text).toContain(MARCA_PRET_DUBLU);
  });
});

interface Referinta { pagini: { fisier: string; note: string[]; randuri: (RandRef & { zona: string })[] }[] }
const referinta = JSON.parse(readFileSync("tests/fixtures-santier-ecoterm.json", "utf8")) as Referinta;

/** Referinta, ca randuri confirmate de om. */
const randuriReferinta = (): RandSantier[] => referinta.pagini.flatMap((p) => p.randuri.map((r) => ({
  ...r, id: "", termeni: [], nesigur: Boolean(r.nesigur),
})));

describe("pozele Ecoterm, transcrise, prin motor", () => {
  it("scorul referintei fata de ea insasi e complet", () => {
    for (const p of referinta.pagini) {
      const s = scor(p.randuri, p.randuri);
      expect(s.corecte).toBe(s.total);
    }
  });

  it("fiecare rand iese cu pret, determinist, fara model", async () => {
    const linii = spreCerere(randuriReferinta());
    const foi = await parseFoiBuffer(await registruCerere(linii, "Ecoterm — masuratori santier"));
    const rez = await proceseazaRegistru(foi, { stoc: stocInMemorie() });
    const izolatie = rez.linii.filter((l) => l.extras.sistem !== null);
    expect(izolatie).toHaveLength(linii.length);
    expect(izolatie.filter((l) => !l.pret)).toEqual([]);
    expect(izolatie.every((l) => l.sursa === "regex")).toBe(true);
    // Cantitatea ajunge neatinsa: suma de pe foaie, nu altceva.
    expect(izolatie.map((l) => l.bruta.cantitate)).toEqual(linii.map((l) => l.cantitate));
    // Zona e sectiunea randului, ca in registrul clientului.
    const sectiune = new Map(rez.brute.map((b) => [b.index, b.sectiune]));
    expect(new Set(izolatie.map((l) => sectiune.get(l.bruta.index)))).toEqual(new Set(linii.map((l) => l.zona)));
  });
});

describe("Măsurătorile în lucru, după reîncărcare (R4)", () => {
  it("pagina se reface cu rândurile ei; o citire întreruptă se poate porni din nou", async () => {
    const { paginaRefacuta } = await import("../web/masuratori-local.js");
    const baza = {
      id: "p1", nume: "santier1.jpeg", poza: new Blob(["x"], { type: "image/jpeg" }), eroare: "", note: [],
      randuri: [], verificata: true, faraModel: false,
    };
    expect(paginaRefacuta({ ...baza, stare: "gata" }, "blob:1")).toMatchObject({ stare: "gata", verificata: true, url: "blob:1" });
    const r = paginaRefacuta({ ...baza, stare: "citeste" }, "blob:2");
    expect(r.stare).toBe("eroare");
    expect(r.eroare).toMatch(/reîncărcat/);
  });
});

describe("Pozele, când modelul nu e pornit (14 octombrie 2026)", () => {
  it("ecranul spune ce ai de făcut când pozele nu se citesc, iar pagina necitită nu arată „De verificat”", async () => {
    const { cardIncarca, cardPagina, mesajModel } = await import("../web/santier-vizual.js");
    expect(mesajModel("pornit")).toBe("");
    // Ruta e `/api`, ca datele: sub `/izorep/` din `npm run dev`, „lângă pagină” dădea HTML-ul lui vite.
    const { rutaModel } = await import("../web/imagine.js");
    expect(rutaModel("poza")).toBe("/api/poza");
    // Pe ecran doar ce face omul, fără server, model sau cheie (18 octombrie 2026).
    for (const m of ["fara-cheie", "fara-server", "nu-raspunde"] as const) {
      expect(mesajModel(m).replace(/<[^>]*>/g, "")).not.toMatch(/server|OpenAI|cheia|demo|model/i);
    }
    expect(mesajModel("fara-server")).toMatch(/Adaugă rând/);
    expect(mesajModel("nu-raspunde")).toMatch(/Încearcă din nou/);
    const sus = cardIncarca({ eroare: "", model: "fara-cheie" });
    expect(sus).toMatch(/Scrii de mână/);
    // Nimic de ales înainte de poze: scopul și șantierul vin din fila lucrării (15 noiembrie 2026).
    expect(sus).not.toMatch(/name="scop"|name="segment"|name="plan"/);

    const p = { id: "p1", nume: "carnet.jpg", url: "blob:1", stare: "gata" as const, eroare: "", randuri: [], note: [], verificata: false, faraModel: true };
    const fara = cardPagina(p, 1, { destinatie: "rezidential" });
    expect(fara).toMatch(/Scrii de mână/);
    expect(fara).not.toMatch(/De verificat/);
    // Cheia pusă între timp: pagina se poate citi fără s-o încarci din nou.
    expect(cardPagina(p, 1, { destinatie: "rezidential", cuModel: true })).toMatch(/data-act="reciteste"/);
  });
});

/**
 * Tubulatura de ventilatie din carnet (Adrian, 22 decembrie 2026, „PROMENADA
 * AMERO”): „500/300 = 1,50” n-are diametru, are A × B, iar pretul e pe m² pe
 * metru, ca in oferta: 2 × (A + B + 2g) / 1000 × pretul pe m² (`mpPeMlRectangular`).
 */
describe("tubulatura rectangulară din carnet", () => {
  const rect = (p: Partial<RandSantier>): RandSantier => ({
    id: "", zona: "PARTER (VT 30)", diametru_valoare: 500, diametru_tip: "rectangular", latura_b_mm: 300,
    izolatie: "vata_minerala", grosime_mm: 30, jacheta: null, element: "ml", pret_dublu: false,
    cantitate: 1.5, termeni: [], nesigur: false, ...p,
  });
  const prinImport = async (randuri: RandSantier[]) => {
    const foi = await parseFoiBuffer(await registruCerere(spreCerere(randuri), "Ventilatie"));
    return (await proceseazaRegistru(foi, { stoc: stocInMemorie() })).linii.filter((l) => l.extras.sistem !== null);
  };

  it("schema citirii primește A × B, iar termenii vechi, fără latura B, se citesc la fel", () => {
    expect(JSON_SCHEMA_POZA.schema.properties.termeni.items.required).toContain("latura_b_mm");
    expect(JSON_SCHEMA_POZA.schema.properties.termeni.items.properties.diametru_tip.enum).toContain("rectangular");
    const citit = RaspunsPoza.parse({ note: [], termeni: [
      { ...termen({ diametru_tip: "rectangular", diametru_valoare: 500, text: "500/300 = 1,50", cantitate: 1.5 }), latura_b_mm: 300 },
      { ...termen({ element: "cot", diametru_tip: "rectangular", diametru_valoare: 900, cantitate: 1, text: "1 CT R=1,80" }), latura_b_mm: 600 },
    ] });
    expect(citit.termeni.map((t) => [t.diametru_tip, t.diametru_valoare, t.latura_b_mm])).toEqual([["rectangular", 500, 300], ["rectangular", 900, 600]]);
    // Fara campul nou (date de dinainte): nu crapa.
    expect(RaspunsPoza.parse({ note: [], termeni: [termen({})] }).termeni[0]!.latura_b_mm).toBeUndefined();
  });

  it("500 × 300, 500 × 400 și ø500 sunt rânduri separate; 300 × 500 e același cu 500 × 300", () => {
    const t = (p: Partial<TermenPoza>): TermenPoza => termen({ diametru_tip: "rectangular", izolatie: "vata_minerala", grosime_mm: 30, jacheta: null, ...p });
    const r = agrega([
      t({ diametru_valoare: 500, latura_b_mm: 300, cantitate: 1.5 }),
      t({ diametru_valoare: 500, latura_b_mm: 400, cantitate: 1.5 }),
      t({ diametru_valoare: 300, latura_b_mm: 500, cantitate: 2 }),
      termen({ diametru_valoare: 500, grosime_mm: 30, jacheta: null, cantitate: 7 }),
      t({ diametru_valoare: 500, latura_b_mm: 300, element: "cot", cantitate: 4, text: "4 CT R=0,55" }),
    ]);
    expect(r.map((x) => [x.diametru_tip, x.diametru_valoare, x.latura_b_mm ?? null, x.element, x.cantitate])).toEqual([
      ["rectangular", 500, 300, "ml", 3.5],
      ["rectangular", 500, 400, "ml", 1.5],
      ["exterior", 500, null, "ml", 7],
      ["rectangular", 500, 300, "cot", 4],
    ]);
    // „R=0,55” ramane doar in text: nu e cantitate.
    expect(r[3]!.termeni[0]!.text).toBe("4 CT R=0,55");
  });

  it("500 × 300, vată 30 mm, 1,5 ml: preț pe m² pe metru, din regulile importului", async () => {
    expect(textRand(rect({}))).toBe("Izolatie tubulatura rectangulara 500x300 cu vata minerala 30 mm");
    const [l] = await prinImport([rect({})]);
    // 2 × (500 + 300 + 2 × 30) / 1000 = 1,72 m²/ml; vata 30 mm pe m² (rezidential) = 16,17 €.
    const peMp = tarifeazaPeMp({ straturi: [{ sistem: "vata_minerala", grosime_mm: 30 }], cantitate: 1 }).pret_unitar;
    expect(peMp).toBe(16.17);
    expect(l!.sursa).toBe("regex");
    expect(l!.pret?.pret_unitar).toBe(27.81); // bani(16,17 × 1,72)
    expect(l!.pret?.total).toBe(41.72); // 27,81 × 1,5
    expect(l!.pret && "suprafata_mp" in l!.pret ? l!.pret.suprafata_mp : null).toBe(1.72);
    expect(l!.pret?.motiveDeVerificat).toEqual(["rectangular_pe_ml"]);
  });

  it("fiecare strat trece complet prin import; cotul rectangular fără R iese „Fără preț”, cu motivul", async () => {
    const randuri = STRATURI_RECT.flatMap((s) => [rect({ ...s }), rect({ ...s, element: "cot", cantitate: 1 })]);
    const linii = await prinImport(randuri);
    expect(linii).toHaveLength(randuri.length);
    randuri.forEach((r, i) => {
      const l = linii[i]!;
      const straturi = [l.extras.sistem, ...l.extras.straturi_extra.map((x) => x.sistem)];
      const asteptat = [r.izolatie, r.jacheta ? { aluminiu: "tabla", inox: "tabla_inox", pvc: "pvc" }[r.jacheta] : null].filter(Boolean);
      expect([r.element, straturi, l.extras.grosime_mm, l.extras.diametru_valoare]).toEqual([r.element, asteptat, r.grosime_mm, null]);
      if (r.element === "ml") {
        const g = r.grosime_mm ?? 0;
        const mp = Math.round(2 * (500 + 300 + 2 * g) / 1000 * 100) / 100;
        const peMp = tarifeazaPeMp({ straturi: [
          ...(r.izolatie ? [{ sistem: r.izolatie, grosime_mm: g }] : []),
          ...(r.jacheta ? [{ sistem: ({ aluminiu: "tabla", inox: "tabla_inox", pvc: "pvc" } as const)[r.jacheta] }] : []),
        ], cantitate: 1 });
        const unitar = Math.round(peMp.straturi.reduce((s, x) => s + Math.round(x.pret_unitar * mp * 100) / 100, 0) * 100) / 100;
        expect([textRand(r), l.pret?.pret_unitar]).toEqual([textRand(r), unitar]);
      } else {
        // Fara R (lungimea cotului) nu e niciun pret de luat: pozitia ramane omului.
        expect([textRand(r), l.pret ?? null, l.codEroare]).toEqual([textRand(r), null, "fara_diametru"]);
      }
    });
  });
});

const STRATURI_RECT: Pick<RandSantier, "izolatie" | "grosime_mm" | "jacheta">[] = [
  { izolatie: "vata_minerala", grosime_mm: 30, jacheta: null },
  { izolatie: "vata_minerala", grosime_mm: 50, jacheta: "aluminiu" },
  { izolatie: "elastomer", grosime_mm: 19, jacheta: null },
  { izolatie: null, grosime_mm: null, jacheta: "aluminiu" },
];

describe("tubulatura rectangulară pe ecran", () => {
  it("cere ambele laturi, nu „diametrul”, și are două casete A și B", async () => {
    const { lipsa, cardPagina } = await import("../web/santier-vizual.js");
    const r: RandSantier = {
      id: "r1", zona: "PARTER (VT 30)", diametru_valoare: 500, diametru_tip: "rectangular", latura_b_mm: null,
      izolatie: "vata_minerala", grosime_mm: 30, jacheta: null, element: "ml", pret_dublu: false, cantitate: 1.5, termeni: [], nesigur: false,
    };
    expect(lipsa(r)).toBe("lipsesc dimensiunile (A × B)");
    expect(lipsa({ ...r, latura_b_mm: 300 })).toBeNull();
    // Paginile vechi n-au campul: pe teava rotunda nu lipseste nimic in plus.
    const { latura_b_mm: _, ...vechi } = { ...r, diametru_tip: "exterior" as const };
    expect(lipsa(vechi)).toBeNull();
    const html = cardPagina({ id: "p", nume: "poza.jpg", url: "blob:x", stare: "gata", eroare: "", randuri: [r], note: [], verificata: false, faraModel: false },
      1, { destinatie: "rezidential" });
    expect(html).toContain('data-ed="diam"');
    expect(html).toContain('data-ed="latb"');
    expect(html).toContain('<option value="rectangular" selected>A × B</option>');
    expect(html).toContain("lipsesc dimensiunile (A × B)");
    expect(html).not.toContain('type="number"');
  });
});

/**
 * Cotul rectangular cu „R=1,80” (Adrian, 22 decembrie 2026: „scrie-l ca cot
 * R=1,8 metri, dar la calcul ca 1,8 metri liniari”) si cutiile paralelipipedice
 * (plenum, schimbator), cu formula lui: fiecare latura + g o data.
 */
describe("cotul rectangular cu R și cutiile din carnet", () => {
  const baza = { id: "", zona: "ET 1 (VT 30)", izolatie: "vata_minerala" as const, grosime_mm: 30, jacheta: null, pret_dublu: false, termeni: [], nesigur: false };
  const cot = (a: number, b: number, R: number | null, cantitate: number): RandSantier =>
    ({ ...baza, diametru_tip: "rectangular", diametru_valoare: a, latura_b_mm: b, lungime_cot_m: R, element: "cot", cantitate });
  const cutie = (element: "plenum" | "schimbator", d: [number, number, number], cantitate: number): RandSantier =>
    ({ ...baza, diametru_tip: "rectangular", diametru_valoare: d[0], latura_b_mm: d[1], latura_c_mm: d[2], element, cantitate });
  const prinImport = async (randuri: RandSantier[]) => {
    const foi = await parseFoiBuffer(await registruCerere(spreCerere(randuri), "Ventilatie"));
    return (await proceseazaRegistru(foi, { stoc: stocInMemorie() })).linii.filter((l) => l.extras.sistem !== null);
  };

  it("R se citește în metri, cu „m”, „mm” sau fără unitate", () => {
    expect([lungimeCot("1 CT R=1,80"), lungimeCot("R=1.8 m"), lungimeCot("R=550 mm"), lungimeCot("R=550"), lungimeCot("fara raza")])
      .toEqual([1.8, 1.8, 0.55, 0.55, null]);
  });

  it("coturile cu alt R sunt rânduri separate; „4 CT R=0,55” = 4 coturi de 0,55 m", () => {
    const t = (p: Partial<TermenPoza>): TermenPoza => termen({ diametru_tip: "rectangular", diametru_valoare: 400, latura_b_mm: 300,
      grosime_mm: 30, jacheta: null, element: "cot", ...p });
    const r = agrega([t({ cantitate: 4, lungime_cot_m: 0.55, text: "4 CT R=0,55" }), t({ cantitate: 1, lungime_cot_m: 1, text: "1 CT R=1" }),
      t({ cantitate: 2, lungime_cot_m: 0.55, diametru_valoare: 300, latura_b_mm: 400 })]);
    expect(r.map((x) => [x.lungime_cot_m, x.cantitate])).toEqual([[0.55, 6], [1, 1]]);
  });

  it("cotul R=1,8 m costă cât 1,8 ml din aceeași tubulatură", async () => {
    const r = cot(900, 600, 1.8, 1);
    expect(textRand(r)).toBe("Izolatie tubulatura rectangulara 900x600 R=1,8 m cu vata minerala 30 mm - COT");
    const [teava] = await prinImport([{ ...r, element: "ml", lungime_cot_m: null, cantitate: 1 }]);
    const [l] = await prinImport([r]);
    // 2 × (900 + 600 + 60) / 1000 = 3,12 m²/ml × 16,17 = 50,45 €/ml; × 1,8 = 90,81 € pe cot.
    expect(teava!.pret?.pret_unitar).toBe(50.45);
    expect([l!.extras.forma, l!.pret?.pret_unitar, l!.pret?.motiveDeVerificat]).toEqual(["cot", 90.81, ["rectangular_pe_ml"]]);
    // 4 coturi R=0,55 pe 400 × 300: 1,52 m²/ml × 16,17 = 24,58 €/ml; × 0,55 = 13,52 € pe cot.
    const [m] = await prinImport([cot(400, 300, 0.55, 4)]);
    expect([m!.pret?.pret_unitar, m!.pret?.total]).toEqual([13.52, 54.08]);
  });

  it("cutia 500/300/200 cu VM30: 0,53·0,33·2 + 0,53·0,23·2 + 0,33·0,23·2 = 0,7454 m² pe bucată", async () => {
    expect(suprafataCutie([500, 300, 200], 30)).toBe(0.7454);
    expect(dimensiuniCutie("plenum 500/300 h=200 VM30")).toEqual([500, 300, 200]);
    expect(dimensiuniCutie("gol 500/300/200")).toBeNull();
    const p = cutie("plenum", [500, 300, 200], 2);
    expect(textRand(p)).toBe("Izolatie cutie plenum 500x300x200 cu vata minerala 30 mm");
    expect(textRand(cutie("schimbator", [500, 300, 200], 1))).toBe("Izolatie schimbator de caldura 500x300x200 cu vata minerala 30 mm");
    const [l, s] = await prinImport([p, cutie("schimbator", [300, 200, 500], 1)]);
    // 0,7454 × 16,17 = 12,05 € pe cutie; 2 cutii = 24,10 €.
    expect([l!.pret?.pret_unitar, l!.pret?.total, l!.pret && "suprafata_mp" in l!.pret ? l!.pret.suprafata_mp : null, l!.pret?.motiveDeVerificat])
      .toEqual([12.05, 24.1, 0.7454, ["cutie_paralelipiped"]]);
    expect(s!.pret?.pret_unitar).toBe(12.05);
    // Necesarul ia m² din suprafata cutiei: 2 × 0,7454 de vata, inainte de pierderi.
    const n = await necesarDinMasuratori([p], "rezidential", { pierderi: { tabla: 0, placa: 0, saltea: 0, tub: 0 } });
    expect(n.materiale.map((x) => [x.sistem, x.grosime_mm, x.m2])).toEqual([["vata_minerala", 30, 1.49]]);
  });

  it("aceeași cutie în orice ordine e un rând; pe ecran trei casete, iar R la cot", async () => {
    const t = (d: [number, number, number]): TermenPoza => ({ ...termen({ element: "plenum", diametru_tip: "exterior", diametru_valoare: d[0],
      grosime_mm: 30, jacheta: null, cantitate: 1 }), latura_b_mm: d[1], latura_c_mm: d[2] });
    expect(agrega([t([500, 300, 200]), t([200, 500, 300])]).map((x) => x.cantitate)).toEqual([2]);
    const { lipsa, cardPagina } = await import("../web/santier-vizual.js");
    expect(lipsa(cot(900, 600, null, 1))).toBe("lipsește R (lungimea cotului, în m)");
    expect(lipsa({ ...cutie("plenum", [500, 300, 200], 1), latura_c_mm: null })).toBe("lipsesc dimensiunile (A × B × C)");
    const html = cardPagina({ id: "p", nume: "poza.jpg", url: "blob:x", stare: "gata", eroare: "", randuri: [cutie("plenum", [500, 300, 200], 1), cot(900, 600, 1.8, 1)],
      note: [], verificata: false, faraModel: false }, 1, { destinatie: "rezidential" });
    expect(html).toContain('data-ed="latc"');
    expect(html).toContain('data-ed="lcot"');
    expect(html).not.toContain('type="number"');
  });
});
