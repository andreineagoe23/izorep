/**
 * Plan v2, Faza 8: listele scrise de mână. Verificarea (ce refuză și serverul),
 * ciorna din Setări, cardul, proveniența din ofertă și prețurile ofertei salvate.
 */
import { describe, expect, it } from "vitest";
import { catalogDePornire, type ListaGoluriFoc, type ListaPreturi } from "../src/pricing/lists.js";
import {
  catePreturiSchimbate, copiaListei, listaDePornire, listaGoala, listeDePornire, preturiDin, verificaLista,
  type ListaFirma,
} from "../src/pricing/liste-firma.js";
import type { LinieProcesata } from "../src/import/nucleu.js";
import { CONLIT_IMPLICIT } from "../src/pricing/conlit.js";
import { cuPreturileOfertei, listeleFolosite, numeListaFolosita } from "../web/preturi-oferta.js";
import type { CerereOferta } from "../web/oferta.js";
import {
  adaugaRand, cardLista, cateSchimbate, ciornaDin, ciornaNoua, eNesalvata, filePreturi, listaDinCiorna, panouFaraLista, panouVersiuni,
  scrieInCiorna,
} from "../web/liste-vizual.js";

const ela = (): ListaPreturi => structuredClone(listaDePornire("elastomer", "rezidential")) as ListaPreturi;
const goluri = (): ListaGoluriFoc => structuredClone(listaDePornire("goluri_foc", "rezidential")) as ListaGoluriFoc;
const problema = (r: ReturnType<typeof verificaLista>): string => ("problema" in r ? r.problema : "");
const deLa = (sistem: ListaFirma["sistem"], destinatie: ListaFirma["destinatie"], x: Partial<ListaFirma> = {}): ListaFirma =>
  ({ sistem, destinatie, versiune: "v1", cand: null, cine: null, continut: listaDePornire(sistem, destinatie)!, ...x });
let k = 0;
const id = (): string => `id${++k}`;

describe("verificarea unei liste", () => {
  it("toate listele de pornire trec, cu aceleași prețuri", () => {
    const toate = listeDePornire();
    expect(toate.length).toBeGreaterThanOrEqual(9);
    for (const l of toate) {
      const r = verificaLista(l.sistem, l.destinatie, l.continut);
      expect(problema(r), `${l.sistem} ${l.destinatie}`).toBe("");
      if ("lista" in r) expect(catePreturiSchimbate(l.continut, r.lista)).toBe(0);
    }
  });

  it("cheia grosimii se scrie cum o caută motorul: „600|1”, nu „600|1.0”", () => {
    const t = structuredClone(listaDePornire("tabla", "rezidential")) as ListaPreturi;
    // Fișierele o au „600|1” din 22 decembrie 2026; o listă venită altfel se normalizează tot.
    t.cells["600|1.0"] = t.cells["600|1"]!;
    delete t.cells["600|1"];
    const r = verificaLista("tabla", "rezidential", t);
    expect("lista" in r && Object.keys((r.lista as ListaPreturi).cells).some((x) => x.endsWith("|1.0"))).toBe(false);
  });

  it("refuză 0, negativ, text, infinit, prea mult, grosimi străine, alt material, altă monedă", () => {
    const cu = (f: (l: ListaPreturi) => void): string => { const l = ela(); f(l); return problema(verificaLista("elastomer", "rezidential", l)); };
    const [c] = Object.keys(ela().cells);
    for (const v of [0, -1, NaN, Infinity, 10_001, "12", null]) expect(cu((l) => { l.cells[c!] = v as number; }), String(v)).toContain("Prețul la");
    expect(cu((l) => { l.cells["22|999"] = 5; })).toContain("Grosimea");
    expect(cu((l) => { l.cells["<b>"] = 5; })).not.toBe("");
    expect(cu((l) => { l.cells = {}; })).toContain("cel puțin un preț");
    expect(cu((l) => { l.per_mp["999"] = 5; })).toContain("m²");
    expect(cu((l) => { l.multiplicatori[0]!.manseta = -2; })).toContain("De câte ori");
    expect(cu((l) => { l.sistem = "pvc"; })).toContain("alt");
    expect(cu((l) => { (l as { moneda: string }).moneda = "RON"; })).toContain("euro");
    for (const x of [null, 5, [], "x"]) expect(problema(verificaLista("elastomer", "rezidential", x))).not.toBe("");
  });

  it("golurile la foc: doar o listă, praguri și coliere complete", () => {
    expect(problema(verificaLista("goluri_foc", "industrial", goluri()))).toContain("o singură listă");
    const g = goluri();
    g.praguri_suprafata[0]!.pret_buc = 0;
    expect(problema(verificaLista("goluri_foc", "rezidential", g))).toContain("golul");
  });

  it("câmpurile străine nu intră în listă", () => {
    const r = verificaLista("elastomer", "rezidential", { ...ela(), altceva: "<script>" });
    expect(JSON.stringify(r)).not.toContain("altceva");
  });

  it("lista nouă: copia are aceleași prețuri, cea goală niciunul", () => {
    expect(catePreturiSchimbate(ela(), copiaListei(ela(), "rafinarie"))).toBe(0);
    expect(copiaListei(ela(), "rafinarie").denumire).toContain("(rafinarie)");
    expect(preturiDin(listaGoala(ela(), "rafinarie")).size).toBe(0);
  });
});

describe("ciorna din Setări", () => {
  it("neatinsă, dă înapoi exact lista", () => {
    for (const l of listeDePornire()) {
      const c = ciornaDin(l, id());
      expect(eNesalvata(c)).toBe(false);
      const r = listaDinCiorna(c, l.sistem, l.destinatie);
      expect("lista" in r && r.lista, `${l.sistem} ${l.destinatie}`).toEqual((verificaLista(l.sistem, l.destinatie, l.continut) as { lista: unknown }).lista);
    }
  });

  it("un preț scris, golit, și pus la loc; id-ul versiunii se schimbă odată cu ea", () => {
    const c = ciornaDin(deLa("elastomer", "rezidential"), "a");
    const [cheie, vechi] = [...c.start].find(([x]) => x.startsWith("ml|"))!;
    expect(scrieInCiorna(c, cheie, "1.234,5", id)).toBe("schimbat");
    expect(c.id).not.toBe("a");
    expect(c.valori.get(cheie)).toBe(1234.5);
    expect(cateSchimbate(c)).toBe(1);
    expect(scrieInCiorna(c, cheie, " ", id)).toBe("schimbat");
    const r = listaDinCiorna(c, "elastomer", "rezidential") as { lista: ListaPreturi };
    expect(Object.keys(r.lista.cells)).not.toContain(cheie.slice(3));
    // Cum se vede în celulă (trei zecimale) = prețul exact de dinainte, cu toate zecimalele.
    expect(scrieInCiorna(c, cheie, vechi.toLocaleString("ro-RO", { useGrouping: false, maximumFractionDigits: 3 }), id)).toBe("schimbat");
    expect(c.valori.get(cheie)).toBe(vechi);
    expect(cateSchimbate(c)).toBe(0);
  });

  it("0 și textul greșit nu intră, cu mesaj", () => {
    const c = ciornaDin(deLa("elastomer", "rezidential"), "a");
    const [cheie] = [...c.start.keys()];
    for (const t of ["0", "abc", "-3", "99999"]) expect(typeof scrieInCiorna(c, cheie!, t, id), t).toBe("object");
    expect(cateSchimbate(c)).toBe(0);
  });

  it("diametru și grosime în plus: intră în listă doar cu preț", () => {
    const c = ciornaDin(deLa("elastomer", "rezidential"), "a");
    expect(adaugaRand(c, "ml", "777")).toBeNull();
    expect(adaugaRand(c, "ml", "777")).toContain("deja");
    expect(adaugaRand(c, "ml", "x")).toContain("milimetri");
    expect(adaugaRand(c, "grosimi", "77")).toBeNull();
    expect(adaugaRand(c, "grosimi", "88")).toBeNull();
    scrieInCiorna(c, "ml|777|77", "10", id);
    const r = listaDinCiorna(c, "elastomer", "rezidential") as { lista: ListaPreturi };
    expect(r.lista.cells["777|77"]).toBe(10);
    expect(r.lista.grosimi_mm).toContain(77);
    expect(r.lista.grosimi_mm).not.toContain(88);
  });

  it("lista nouă goală: nu se salvează fără niciun preț, apoi doar cu ce a scris omul", () => {
    const c = ciornaNoua(ela(), "rafinarie", true, "a");
    expect(eNesalvata(c)).toBe(true);
    expect(listaDinCiorna(c, "elastomer", "rafinarie")).toEqual({ problema: "Scrie cel puțin un preț în listă." });
    scrieInCiorna(c, `ml|${c.randuri.ml[0]}|${c.randuri.grosimi[0]}`, "12,5", id);
    const r = listaDinCiorna(c, "elastomer", "rafinarie") as { lista: ListaPreturi };
    expect(Object.values(r.lista.cells)).toEqual([12.5]);
    expect(Object.keys(r.lista.per_mp)).toEqual([]);
  });

  it("goluri: pragul gol și colierul pe jumătate opresc salvarea; rândul de bandă gol iese", () => {
    const c = ciornaDin(deLa("goluri_foc", "rezidential"), "a");
    const g = goluri();
    const prag = `gol|${g.praguri_suprafata[0]!.pana_la_mp}`;
    const pretPrag = String(c.start.get(prag)).replace(".", ",");
    scrieInCiorna(c, prag, "", id);
    expect(listaDinCiorna(c, "goluri_foc", "rezidential")).toHaveProperty("problema");
    scrieInCiorna(c, prag, pretPrag, id);
    const d = g.colier_promastop[0]!.diametru;
    scrieInCiorna(c, `colier|${d}|1`, "", id);
    expect(listaDinCiorna(c, "goluri_foc", "rezidential")).toEqual({ problema: expect.stringContaining("Colierul") });
    scrieInCiorna(c, `colier|${d}|2`, "", id);
    const b = g.banda_wrap.otel[0]!.diametru;
    scrieInCiorna(c, `banda|otel|${b}`, "", id);
    const r = listaDinCiorna(c, "goluri_foc", "rezidential") as { lista: ListaGoluriFoc };
    expect(r.lista.colier_promastop.some((x) => x.diametru === d)).toBe(false);
    expect(r.lista.banda_wrap.otel.some((x) => x.diametru === b)).toBe(false);
    expect(r.lista.banda_wrap.plastic).toEqual(g.banda_wrap.plastic);
  });
});

describe("ecranul", () => {
  const stare = (x: Partial<Parameters<typeof cardLista>[0]> = {}) => {
    const lista = deLa("elastomer", "rezidential");
    return { sistem: "elastomer" as const, dest: "rezidential" as const, lista, ciorna: ciornaDin(lista, "a"), poate: true, ...x };
  };
  const primare = (h: string): number => (h.match(/class="primar"/g) ?? []).length;

  it("„Salvează lista” apare odată cu prima schimbare, și e singurul buton albastru", () => {
    const s = stare();
    expect(primare(cardLista(s))).toBe(0);
    const [cheie] = [...s.ciorna.start.keys()];
    scrieInCiorna(s.ciorna, cheie!, "55", id);
    const h = cardLista(s);
    expect(primare(h)).toBe(1);
    expect(h).toContain("Un preț schimbat");
    expect(h).toContain("cel-ed schimbat");
    expect(h).toContain("Înainte: ");
    expect(h).not.toContain('type="number"');
  });

  it("un coleg a salvat între timp: nu se mai poate salva peste, se poate lua lista nouă", () => {
    const s = stare();
    scrieInCiorna(s.ciorna, [...s.ciorna.start.keys()][0]!, "55", id);
    const h = cardLista({ ...s, lista: deLa("elastomer", "rezidential", { versiune: "v2", cine: "<Ana>", cand: "2026-12-21T10:00:00Z" }) });
    expect(primare(h)).toBe(0);
    expect(h).toContain('data-act="ia-noua"');
    expect(h).toContain("&lt;Ana&gt;");
    expect(h).not.toContain("<Ana>");
  });

  it("linkul demo: doar de citit", () => {
    const h = cardLista(stare({ poate: false }));
    expect(h).not.toContain("<input");
    expect(h).not.toContain("<button");
    const f = panouFaraLista("elastomer", "rafinarie", ["rezidential"], false);
    expect(f).not.toContain("<button");
  });

  it("fără listă: spune de unde vine prețul până atunci și de unde se poate porni", () => {
    const h = panouFaraLista("elastomer", "rafinarie", ["rezidential", "industrial"], true);
    expect(h).toContain("De verificat");
    expect(h).toContain('data-din="industrial"');
    expect(h).toContain('data-goala="da"');
    // Inoxul are o singură listă a firmei: prețul ei nu e de verificat.
    expect(panouFaraLista("tabla_inox", "rezidential", ["industrial"], true)).not.toContain("De verificat");
  });

  it("filele: materialul ales, tipul ofertei, ce e nesalvat; goluri și Conlit n-au tip", () => {
    const h = filePreturi("elastomer", "rezidential", new Set(["pvc|rezidential"]));
    expect(h.match(/aria-current="page"/g)).toHaveLength(1);
    expect(h).toContain("nesalvat");
    expect(filePreturi("goluri_foc", "rezidential", new Set())).not.toContain("data-dest");
    expect(filePreturi("conlit", "rezidential", new Set())).not.toContain("data-dest");
  });

  it("„Versiunile”: „Pune la loc” doar pe cele vechi și doar fără schimbări nesalvate", () => {
    const v = [
      { id: "b", cand: "2026-12-21T10:00:00Z", cine: "Ana", activa: true, pusaLaLoc: false, schimbate: 3 },
      { id: "a", cand: null, cine: null, activa: false, pusaLaLoc: false, schimbate: null },
    ];
    const h = panouVersiuni(v, true);
    expect(h.match(/pune-la-loc/g)).toHaveLength(1);
    expect(h).toContain('data-versiune="a"');
    expect(h).toContain("21.12.2026, 12:00");
    expect(panouVersiuni(v, false)).not.toContain("pune-la-loc");
  });

  it("pe ecran nu apar „server”, „model” sau „cheie”", () => {
    const text = [cardLista(stare()), panouFaraLista("pvc", "rafinarie", ["rezidential"], true), filePreturi("pvc", "industrial", new Set())]
      .join(" ").replace(/<[^>]*>/g, " ");
    expect(text).not.toMatch(/server|model|chei[ea]/i);
  });
});

describe("oferta și listele", () => {
  const linie = (index: number, pret: number, x: { cantitate?: number; manual?: boolean; text?: string } = {}): LinieProcesata => ({
    bruta: { foaie: "F", rand: index, text: x.text ?? `teava ${index}` },
    extras: { index, sistem: "elastomer", diametru_valoare: 50, diametru_tip: "DN", grosime_mm: 25, forma: "ml", gol_latime_mm: null, gol_inaltime_mm: null, straturi_extra: [] },
    pret: {
      pret_unitar: pret, cantitate: x.cantitate ?? 2, total: pret * (x.cantitate ?? 2), moneda: "EUR",
      straturi: [{ sistem: "elastomer", inclus: true }], ...(x.manual ? { manual: true } : {}),
    },
    necesitaValidare: false,
  } as unknown as LinieProcesata);
  const salvata = (linii: LinieProcesata[]): CerereOferta =>
    ({ linii, antet: {}, provenienta: { destinatie: "rezidential" } }) as unknown as CerereOferta;

  it("prețul acceptat de client rămâne și după ce lista s-a schimbat; cantitatea e cea de acum", () => {
    const [l] = cuPreturileOfertei([linie(1, 20, { cantitate: 3 })], "rezidential", salvata([linie(1, 16.42)]));
    expect(l!.pret).toMatchObject({ pret_unitar: 16.42, cantitate: 3, total: 49.26 });
  });

  it("ce a schimbat omul după ofertă rămâne: prețul de mână, altă poziție, alt tip de ofertă", () => {
    const s = salvata([linie(1, 16.42)]);
    expect(cuPreturileOfertei([linie(1, 20, { manual: true })], "rezidential", s)[0]!.pret!.pret_unitar).toBe(20);
    expect(cuPreturileOfertei([linie(1, 20, { text: "altă țeavă" })], "rezidential", s)[0]!.pret!.pret_unitar).toBe(20);
    expect(cuPreturileOfertei([linie(1, 20)], "industrial", s)[0]!.pret!.pret_unitar).toBe(20);
    expect(cuPreturileOfertei([linie(1, 20)], "rezidential", null)[0]!.pret!.pret_unitar).toBe(20);
  });

  it("oferta scrie versiunea listei din care vine prețul", () => {
    const c = { ...catalogDePornire(), versiuni: [deLa("elastomer", "rezidential", { cand: "2026-12-21T10:00:00Z", cine: "Ana" })] };
    const f = listeleFolosite([linie(1, 16.42), linie(2, 5, { manual: true })], "rezidential", c, CONLIT_IMPLICIT);
    expect(f.map(numeListaFolosita)).toEqual([expect.stringMatching(/21\.12\.2026, 12:00, de Ana$/)]);
    expect(numeListaFolosita(listeleFolosite([linie(1, 16.42)], "rezidential", catalogDePornire(), CONLIT_IMPLICIT)[0]!)).toContain("lista de pornire");
    expect(listeleFolosite([linie(2, 5, { manual: true })], "rezidential", c, CONLIT_IMPLICIT)).toEqual([]);
  });
});
