/**
 * `web/date.ts`: ecranele scriu starea intreaga (`scriePlanuri`, `scrieDepozit`),
 * iar la server pleaca doar diferenta, in ordine. Aici se verifica ce cereri
 * pleaca, cu un `fetch` care le noteaza — serverul are testele lui.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import type { Miscare } from "../src/stoc/registru.js";
import type { FacturaDirecta } from "../src/stoc/factura-directa.js";
import { FacturaDirectaZ } from "../src/server/factura.js";

const cereri: string[] = [];
let date: unknown;

function raspuns(status: number, corp: unknown): Response {
  return new Response(JSON.stringify(corp), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  cereri.length = 0;
  date = { planuri: [], depozit: { miscari: [], necesare: [], ambalaje: {} }, oferte: {} };
  vi.resetModules();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metoda = init?.method ?? "GET";
    if (metoda !== "GET") cereri.push(`${metoda} ${url}`);
    expect(metoda === "GET" || (init?.headers as Record<string, string>)["x-izorep"] === "1").toBe(true);
    if (url === "/api/stare") return raspuns(200, { firma: "RADOIA", eu: { nume: "Test", email: "t@izorep.test", rol: "birou", parolaTemporara: false } });
    if (url === "/api/date") return raspuns(200, date);
    if (url.split("?")[0]!.endsWith("/situatii/1") && metoda === "DELETE") return raspuns(409, { eroare: "se șterge doar ultima" });
    return raspuns(200, { ok: true });
  }));
});

const plan = (situatii: PlanSantier["situatii"] = []): PlanSantier => ({
  id: "S-1", creat: "2026-10-09T08:00:00.000Z", denumire: "T", client: "C", firma: "RADOIA ISOLIRUNG SRL",
  oferta: "", fisier: "t.xlsx", destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [{ nr: 1, denumire: "p", um: "ml", cantitate: 10, pretUnitar: 5, foc: false }], situatii,
});
const sit = (nr: number) => ({ id: `s${nr}`, nr, data: "2026-10-09T08:00:00.000Z", cantitati: { 1: nr } });
const misc = (id: string, exemplu = false): Miscare => ({
  id, data: "2026-10-09T08:00:00.000Z", tip: "intrare", cantitate: 1, spre: "central",
  articol: { cheie: "vata_minerala|50|114", sistem: "vata_minerala", grosime_mm: 50, rand: 114, um: "m2" },
  ...(exemplu ? { exemplu: true as const } : {}),
});

describe("web/date.ts pe server: pleacă doar diferența", () => {
  it("șantier nou cu situație: întâi șantierul, apoi situația; a doua scriere identică nu trimite nimic", async () => {
    const d = await import("../web/date.js");
    expect(await d.porneste()).toBe("server");
    d.scriePlanuri([plan([sit(1)])]);
    await d.reimprospateaza();
    expect(cereri).toEqual(["PUT /api/santiere/S-1", "POST /api/santiere/S-1/situatii"]);

    // Serverul are acum ce s-a scris; o scriere fara schimbare nu pleaca.
    date = { ...(date as object), planuri: [plan([sit(1)])] };
    await d.reimprospateaza();
    cereri.length = 0;
    d.scriePlanuri(d.citestePlanuri());
    await d.reimprospateaza();
    expect(cereri).toEqual([]);
  });

  it("o mișcare nouă pleacă o dată; cele de exemplu deloc", async () => {
    const d = await import("../web/date.js");
    await d.porneste();
    const st = d.citesteDepozit();
    d.scrieDepozit({ ...st, miscari: [...st.miscari, misc("m1"), misc("ex", true)] });
    await d.reimprospateaza();
    expect(cereri).toEqual(["POST /api/miscari"]);
  });

  it("o scriere refuzată ajunge pe ecran, iar copia se ia din nou de pe server", async () => {
    const d = await import("../web/date.js");
    date = { ...(date as object), planuri: [plan([sit(1), sit(2)])] };
    await d.porneste();
    const mesaje: string[] = [];
    d.laEroare((m) => mesaje.push(m));
    // Ecranul scoate prima situatie (n-ar trebui): serverul refuza.
    d.scriePlanuri([plan([sit(2)])]);
    await d.reimprospateaza();
    expect(mesaje).toEqual(["Nu s-a salvat: se șterge doar ultima"]);
    expect(d.citestePlanuri()[0]!.situatii.map((s) => s.nr)).toEqual([1, 2]);
  });

  it("după un refuz, ecranul vechi nu mai poate șterge ce a scris un coleg", async () => {
    // Pe server: situatia 1. Ecranul lui A o citeste si tine lista la el.
    date = { ...(date as object), planuri: [plan([sit(1)])] };
    const d = await import("../web/date.js");
    await d.porneste();
    const mesaje: string[] = [];
    d.laEroare((m) => mesaje.push(m));
    let redesenari = 0;
    d.laReimprospatare(() => { redesenari++; });
    const peEcran = d.citestePlanuri();

    // Intre timp B scrie situatia 2; A scrie si el o situatie 2, refuzata.
    const aLuiB = { ...sit(2), id: "b2" };
    date = { ...(date as object), planuri: [plan([sit(1), aLuiB])] };
    vi.mocked(fetch).mockImplementationOnce(async () => raspuns(409, { eroare: "Situația 2 nu urmează după ultima" }));
    peEcran[0]!.situatii.push({ ...sit(2), id: "a2" });
    d.scriePlanuri(peEcran);
    await vi.waitFor(() => expect(redesenari).toBe(1));

    // Ecranul lui A, inca nedesenat din nou, mai scrie o data lista lui.
    cereri.length = 0;
    d.scriePlanuri(peEcran);
    await new Promise((r) => setTimeout(r, 0));
    expect(cereri).toEqual([]);
    expect(mesaje.at(-1)).toMatch(/fă din nou ultima modificare/);

    // Dupa redesenare (copia luata din nou), scrierile merg; stergerea poarta id-ul.
    await d.reimprospateaza();
    d.scriePlanuri([plan([sit(1)])]);
    await d.reimprospateaza();
    expect(cereri).toEqual(["DELETE /api/santiere/S-1/situatii/2?id=b2"]);
  });

  it("fără server (linkul demo), modul e „browser”", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>404</html>", { status: 404 })));
    const d = await import("../web/date.js");
    expect(await d.porneste()).toBe("browser");
  });
});

describe("comenzile pleacă la server ca operații, nu ca diferență", () => {
  const cochilie = { cheie: "vata_minerala|tub|50|140", sistem: "vata_minerala", grosime_mm: 50, rand: 140, forma: "tub" as const, um: "ml" as const };
  const comanda = { id: "C1", creat: "2026-07-13T00:00:00.000Z", furnizor: "Isoline", firma: "RADOIA ISOLIRUNG SRL",
    spre: "S-1", santier: "S-1", linii: [{ id: "L1", articol: cochilie, cantitate: 350 }] };

  it("ciornă, trimite, aviz, factură: câte o cerere fiecare, cu aceleași id-uri ca în copie", async () => {
    const d = await import("../web/date.js");
    await d.porneste();
    expect(d.puneComanda(comanda)).toBeNull();
    d.trimiteComanda("C1", "2026-07-13T10:40:00.000Z");
    expect(d.receptioneaza("C1", { document: { tip: "aviz", serie: "CS", numar: "20261262", data: "2026-07-17" },
      linii: [{ linie: "L1", cantitate: 350 }] })).toBeNull();
    expect(d.treceFactura("C1", "20261262", { document: { tip: "factura", numar: "202627295", data: "2026-07-20" },
      curs: 5.31, preturi: { L1: { valoare: 39.7719, moneda: "RON" } } })).toBeNull();
    // Copia se vede imediat: comanda trimisă, avizul înlocuit de factură.
    const s = d.citesteDepozit();
    expect(s.comenzi?.[0]?.trimisa).toBe("2026-07-13T10:40:00.000Z");
    expect(s.miscari.map((m) => (m.anuleaza ? "storno" : m.document?.tip))).toEqual(["aviz", "storno", "factura"]);
    // O scriere a ecranului cu lista veche nu rescrie comenzile și nu retrimite mișcările.
    d.scrieDepozit({ ...s, comenzi: [] });
    await d.reimprospateaza();
    expect(cereri).toEqual([
      "PUT /api/comenzi/C1", "POST /api/comenzi/C1/trimite", "POST /api/comenzi/C1/receptii", "POST /api/comenzi/C1/facturi",
    ]);
  });

  it("trimisă, comanda nu se mai schimbă nici din browser", async () => {
    const d = await import("../web/date.js");
    await d.porneste();
    d.puneComanda(comanda);
    d.trimiteComanda("C1");
    expect(d.puneComanda({ ...comanda, linii: [] })).toBe("Comanda a fost trimisă: nu se mai modifică.");
    expect(d.stergeComanda("C1")).toBe("Comanda a fost trimisă: nu se șterge, se anulează.");
  });
});

describe("listele de prețuri în pagină (plan v2, Faza 8)", () => {
  const pregateste = async () => {
    const { listeDePornire } = await import("../src/pricing/liste-firma.js");
    const { listaPe } = await import("../src/pricing/lists.js");
    const d = await import("../web/date.js");
    const stare = { semn: "v1", pret: 50, refuz: false, aduceri: 0 };
    const liste = () => ({
      semn: stare.semn,
      liste: listeDePornire().map((l) => (l.sistem === "pvc"
        ? { ...l, versiune: stare.semn, cand: "2026-12-21T10:00:00Z", cine: "Ana",
          continut: { ...l.continut, cells: { "22|-": stare.pret } } } : l)),
    });
    const vechi = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/liste") { stare.aduceri++; return raspuns(200, liste()); }
      if (url === "/api/date") return raspuns(200, { ...(date as object), liste: stare.semn });
      if (url.startsWith("/api/liste/") && init?.method === "PUT") {
        cereri.push(`PUT ${url}`);
        return stare.refuz ? raspuns(409, { eroare: "Ana a schimbat lista asta între timp." }) : raspuns(200, {});
      }
      return vechi(url, init);
    }));
    return { d, stare, pretul: () => listaPe("pvc", "rezidential")!.cells["22|-"] };
  };

  it("la pornire se instalează listele firmei; se aduc din nou doar când se schimbă semnul lor", async () => {
    const { d, stare, pretul } = await pregateste();
    expect(await d.porneste()).toBe("server");
    expect(pretul()).toBe(50);
    await d.reimprospateaza();
    expect(stare.aduceri).toBe(1);
    // Un coleg a salvat o listă: mesajul lui duce la `reimprospateaza`.
    Object.assign(stare, { semn: "v2", pret: 60 });
    await d.reimprospateaza();
    expect(pretul()).toBe(60);
    expect(d.listeFirmei().find((l) => l.sistem === "pvc")!.versiune).toBe("v2");
  });

  it("salvarea refuzată (409) întoarce mesajul și aduce lista colegului", async () => {
    const { d, stare, pretul } = await pregateste();
    await d.porneste();
    Object.assign(stare, { semn: "v2", pret: 61, refuz: true });
    const l = d.listeFirmei().find((x) => x.sistem === "pvc")!;
    expect(await d.scrieLista("pvc", "rezidential", { id: "x", baza: l.versiune, continut: l.continut })).toContain("Ana a schimbat");
    expect(pretul()).toBe(61);
    stare.refuz = false;
    expect(await d.scrieLista("pvc", "rezidential", { id: "x", baza: "v2", continut: l.continut })).toBeNull();
    expect(cereri).toEqual(["PUT /api/liste/pvc/rezidential", "PUT /api/liste/pvc/rezidential"]);
  });
});

describe("factura fără comandă (planul v2, Faza 6)", () => {
  const factura = (id: string): FacturaDirecta => ({
    id, creat: "2026-11-20T09:00:00.000Z", spre: "central", firma: "RADOIA ISOLIRUNG SRL", furnizor: "Isoline",
    document: { tip: "factura", serie: "DM", numar: "26110457", data: "2026-11-20" }, curs: 5,
    linii: [{ id: "L1", cantitate: 10, pret: { valoare: 20, moneda: "RON" },
      articol: { cheie: "vata_minerala|tub|40|60", sistem: "vata_minerala", forma: "tub", grosime_mm: 40, rand: 60, um: "ml" } }],
  });
  const pdf = { nume: "f.pdf", dataUrl: "data:application/pdf;base64,AA==" };

  it("pe server: o singură cerere, cu fișierul; a doua oară, refuz fără cerere", async () => {
    const d = await import("../web/date.js");
    await d.porneste();
    expect(d.treceFacturaDirecta(factura("fd-1"), pdf)).toBeNull();
    const local = d.citesteDepozit();
    expect([local.comenzi![0]!.trimisa, local.miscari[0]!.pret, local.documente!.length]).toEqual(
      ["2026-11-20T09:00:00.000Z", { valoare: 4, lei: 20, curs: 5 }, 1]);
    expect(d.treceFacturaDirecta(factura("fd-2"))).toContain("e deja trecută");
    await d.reimprospateaza();
    expect(cereri).toEqual(["POST /api/facturi"]);
    const apel = vi.mocked(fetch).mock.calls.find(([u]) => u === "/api/facturi")!;
    const corp = FacturaDirectaZ.parse(JSON.parse(String(apel[1]!.body)));
    expect([corp.id, corp.ids, corp.atasat?.nume]).toEqual(["fd-1", [local.miscari[0]!.id], "f.pdf"]);
  });

  it("pe un șantier închis nu pleacă nimic", async () => {
    date = { ...(date as object), planuri: [{ ...plan(), inchis: "2026-11-01T00:00:00.000Z" }] };
    const d = await import("../web/date.js");
    await d.porneste();
    expect(d.treceFacturaDirecta({ ...factura("fd-1"), santier: "S-1", spre: "S-1" })).toBe("Șantierul e închis: nu mai primește material.");
    await d.reimprospateaza();
    expect(cereri).toEqual([]);
  });

  it("în browser (linkul demo): comanda și marfa rămân, fișierul nu are unde sta", async () => {
    const tinut = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => tinut.get(k) ?? null, setItem: (k: string, v: string) => { tinut.set(k, v); }, removeItem: (k: string) => { tinut.delete(k); },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 404 })));
    try {
      const d = await import("../web/date.js");
      expect(await d.porneste()).toBe("browser");
      expect(d.treceFacturaDirecta(factura("fd-1"), pdf)).toBeNull();
      const s = d.citesteDepozit();
      expect([s.comenzi!.length, s.miscari.length, s.documente ?? []]).toEqual([1, 1, []]);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("redeschiderea șantierului (planul v2, Faza 7)", () => {
  const INCHIS = "2026-11-01T00:00:00.000Z";

  it("pe server: o singură cerere, cu închiderea văzută; mișcările rămân, iar situația nouă pleacă după ea", async () => {
    date = { ...(date as object), planuri: [{ ...plan(), inchis: INCHIS }] };
    const d = await import("../web/date.js");
    await d.porneste();
    const inainte = d.citesteDepozit().miscari;
    expect(d.redeschideSantier("S-1")).toBeNull();
    expect("inchis" in d.citestePlanuri()[0]!).toBe(false);
    expect(d.citesteDepozit().miscari).toEqual(inainte);
    // A doua apăsare: e deja deschis.
    expect(d.redeschideSantier("S-1")).toBeNull();
    expect(d.redeschideSantier("S-NU")).toBe("Șantierul nu mai există.");
    d.salveazaSituatie("S-1", sit(1));
    await d.reimprospateaza();
    expect(cereri).toEqual(["POST /api/santiere/S-1/redeschide", "POST /api/santiere/S-1/situatii"]);
    const corp = vi.mocked(fetch).mock.calls.find(([u]) => String(u).endsWith("/redeschide"))![1]!.body;
    expect(JSON.parse(String(corp))).toEqual({ inchis: INCHIS });
  });
});

// Proba Fazei 10 (22 decembrie 2026): după propria situație salvată, la următoarea
// navigare apărea „Un coleg a schimbat datele”: amprenta copiei era veche din cauza
// scrierii noastre, iar copia nouă de pe server se lua drept schimbarea altcuiva.
describe("copia nouă după scrierile noastre nu e „un coleg a schimbat datele”", () => {
  class EsFals {
    static ultima: EsFals | null = null;
    static readonly CLOSED = 2;
    readyState = 1;
    onerror: (() => void) | null = null;
    private asc = new Map<string, (m: { data: string }) => void>();
    constructor() { EsFals.ultima = this; }
    addEventListener(tip: string, f: (m: { data: string }) => void): void { this.asc.set(tip, f); }
    trimite(tip: string, corp: unknown): void { this.asc.get(tip)?.({ data: JSON.stringify(corp) }); }
  }

  it("doar scrierile noastre: nu; o scriere a altei sesiuni sau legătura ruptă: da", async () => {
    vi.stubGlobal("EventSource", EsFals);
    const d = await import("../web/date.js");
    expect(await d.porneste()).toBe("server");
    const straine: string[] = [];
    d.ascultaSchimbari((e, aMea) => { if (!aMea) straine.push(e.actiune); }, () => undefined);
    const es = EsFals.ultima!;
    es.trimite("eu", { sesiune: "A" });
    await d.reimprospateaza();

    // Situația noastră: serverul are acum ce am scris, copia vine din nou (altă amprentă).
    d.scriePlanuri([plan([sit(1)])]);
    date = { ...(date as object), planuri: [plan([sit(1)])] };
    es.trimite("schimbare", { sesiune: "A", cine: "Test", actiune: "a salvat o situație" });
    expect(await d.reimprospateaza()).toBe(false);

    // Altă sesiune a scris: copia nouă e o schimbare.
    es.trimite("schimbare", { sesiune: "B", cine: "Test", actiune: "a salvat o situație" });
    expect(straine).toEqual(["a salvat o situație"]);
    d.scriePlanuri([plan([sit(1), sit(2)])]);
    expect(await d.reimprospateaza()).toBe(true);

    // Legătura ruptă: nu știm ce s-a scris între timp, deci e schimbare.
    es.onerror?.();
    d.scriePlanuri([plan([sit(1), sit(2), sit(3)])]);
    expect(await d.reimprospateaza()).toBe(true);
    vi.unstubAllGlobals();
  });
});
