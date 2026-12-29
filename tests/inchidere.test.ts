/**
 * Faza 7: închiderea șantierului (`src/lucrari/inchidere.ts`) și ce vede
 * directorul (`src/lucrari/rapoarte.ts`).
 *
 * Gata când: un șantier închis are stoc zero și un singur număr pentru costul
 * materialului față de ofertă. Pe TRANSAVIA (cererea reală, doar dacă fișierul
 * există, ca în restul suitei), plus un șantier mic care rulează mereu.
 *
 * Consumul îl scrie Faza 6 din situații; aici e scris de mână, ca mișcare
 * `consum`, cât cere necesarul.
 */
import { describe, it, expect } from "vitest";
import { CLIENTI, cuClienti } from "./conditii.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { necesarDinLinii, type MaterialNecesar } from "../src/stoc/necesar.js";
import { pastreazaEditari } from "../src/stoc/editari-necesar.js";
import { articolDin, cantitateNecesara, solduri, type Miscare } from "../src/stoc/registru.js";
import { comandatNesosit, deComandatSantier, inlocuiesteCuFactura, intrariDinReceptie, type Comanda } from "../src/stoc/comenzi.js";
import { imparte, planDinOferta } from "../web/oferta.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import {
  MOTIV_INVENTAR, cifreInchidere, materialSantier, miscariInchidere, stocSantier, stocZero, valideazaInchidere,
  type Destinatie, type Inchidere,
} from "../src/lucrari/inchidere.js";
import { alerte, listaSaptamanala, santiereInchise, ZILE_COMANDA } from "../src/lucrari/rapoarte.js";
import {
  cardInchis, cardMaterial, destinatieDin, formularInchidere, randuriInchidere, randuriLucrare, restulPeSantier,
  valoareDestinatie, type MaterialeLucrare,
} from "../web/inchidere-vizual.js";
import { alerteAtentie, cardInchise, cardSaptamana } from "../web/rapoarte-vizual.js";
import { consumSantier } from "../src/stoc/consum.js";
import { numeArticol } from "../web/stoc-vizual.js";

const numeArticolDin = (a: Parameters<typeof numeArticol>[0]): string => numeArticol(a);

const CALE = `${CLIENTI}/cerere-de-oferta-transavia-abur.xlsx`;
const ZI0 = "2026-07-13T08:00:00.000Z";

let n = 0;
const id = (): string => `m${++n}`;

/** Unde pleacă restul fiecărui material, pe rând: toate destinațiile firmei (S4, S8, S43). */
const DESTINATII: Destinatie[] = [
  { fel: "depozit", depozit: "central" },
  { fel: "depozit", depozit: "S-ALT" },
  { fel: "furnizor", furnizor: "Isoline" },
  { fel: "pierdut" },
  { fel: "reciclat" },
];

interface Scenariu {
  miscari: Miscare[];
  /** Ce s-ar aștepta să coste materialul șantierului, socotit separat de modul. */
  costAsteptat: number;
}

/**
 * Pe fiecare material: se aduce cu 10 % peste necesar și se pune cât cere
 * necesarul. Unul din trei vine din central, unde a intrat de două ori la
 * prețuri diferite (prețul mediu); restul vin direct pe șantier, cu prețul lor.
 * La inventar, la al doilea material lipsește 1 (ml sau m²).
 */
function scenariu(plan: PlanSantier, materiale: readonly MaterialNecesar[]): Scenariu & { inchidere: (m: Miscare[]) => Inchidere } {
  const miscari: Miscare[] = [];
  const pretPe: number[] = [];
  const adus: number[] = [];
  materiale.forEach((m, i) => {
    const a = articolDin(m);
    const q = Math.ceil(cantitateNecesara(m) * 1.1);
    adus.push(q);
    if (i % 3 === 0) {
      miscari.push({ id: id(), data: ZI0, tip: "intrare", articol: a, cantitate: q, spre: "central", pret: { valoare: 4 } });
      miscari.push({ id: id(), data: ZI0, tip: "intrare", articol: a, cantitate: q, spre: "central", pret: { valoare: 6 } });
      miscari.push({ id: id(), data: ZI0, tip: "transfer", articol: a, cantitate: q, din: "central", spre: plan.id });
      pretPe.push(5); // media celor două intrări în central
    } else {
      const pret = 3 + (i % 7) * 1.25;
      miscari.push({ id: id(), data: ZI0, tip: "intrare", articol: a, cantitate: q, spre: plan.id, lucrareId: plan.id, pret: { valoare: pret } });
      pretPe.push(pret);
    }
    miscari.push({ id: id(), data: ZI0, tip: "consum", articol: a, cantitate: cantitateNecesara(m), din: plan.id });
  });
  // Ce rămâne pe șantier: pus, pierdut, furat, reciclat și lipsa de la inventar.
  // Ce pleacă în depozit, pe alt șantier sau la furnizor nu e costul lui.
  let cost = 0;
  materiale.forEach((m, i) => {
    const rest = Math.round((adus[i]! - cantitateNecesara(m)) * 1000) / 1000;
    const numarat = i === 1 ? rest - 1 : rest;
    const pleaca = DESTINATII[i % DESTINATII.length]!.fel;
    const inapoi = pleaca === "depozit" || pleaca === "furnizor" ? numarat : 0;
    cost += (adus[i]! - inapoi) * pretPe[i]!;
  });
  const inchidere = (toate: Miscare[]): Inchidere => ({
    santier: plan.id,
    inventar: stocSantier(toate, plan.id).map((s) => {
      const i = materiale.findIndex((m) => articolDin(m).cheie === s.articol.cheie);
      const numarat = i === 1 ? Math.round((s.cantitate - 1) * 1000) / 1000 : s.cantitate;
      return {
        cheie: s.articol.cheie, scriptic: s.cantitate, numarat,
        destinatii: numarat > 0 ? [{ unde: DESTINATII[i % DESTINATII.length]!, cantitate: numarat }] : [],
      };
    }),
  });
  return { miscari, costAsteptat: cost, inchidere };
}

function verificaInchiderea(plan: PlanSantier, materiale: readonly MaterialNecesar[]): void {
  const s = scenariu(plan, materiale);
  const inc = s.inchidere(s.miscari);
  expect(stocZero(s.miscari, plan.id)).toBe(false);
  expect(valideazaInchidere(inc, s.miscari)).toBeNull();

  const noi = miscariInchidere(inc, s.miscari, id, "2026-10-11T12:00:00.000Z");
  const toate = [...s.miscari, ...noi];
  // Gata când: stoc zero …
  expect(stocZero(toate, plan.id)).toBe(true);
  // … materialul a ajuns unde a spus omul, iar lipsa de la inventar e o ajustare cu motiv …
  expect(noi.filter((m) => m.motiv === MOTIV_INVENTAR)).toHaveLength(1);
  expect(noi.some((m) => m.tip === "retur" && m.furnizor === "Isoline" && !m.spre)).toBe(true);
  expect(noi.some((m) => m.tip === "ajustare" && m.motiv === "reciclat" && m.cantitate < 0)).toBe(true);
  expect(solduri(toate).some((x) => x.depozit === "S-ALT" && x.cantitate > 0)).toBe(true);
  // … și un singur număr pentru costul materialului față de ofertă.
  const c = cifreInchidere({ ...plan, inchis: "2026-10-11T12:00:00.000Z" }, materiale, toate);
  expect(c.cost.faraPret).toBe(0);
  expect(c.cost.cost).toBeCloseTo(s.costAsteptat, 1);
  const inOferta = materiale.reduce((t, m) => t + m.valoareOferta, 0);
  expect(c.cost.inOferta).toBeCloseTo(inOferta, 1);
  expect(c.cost.procent).toBe(Math.round((c.cost.cost / c.cost.inOferta) * 1000) / 10);
  expect(c.pierderi).toBeGreaterThan(0);
}

const planMic: PlanSantier = {
  id: "S-MIC", creat: ZI0, denumire: "Hala test", client: "Client", firma: "RADOIA ISOLIRUNG SRL", oferta: "RAD1",
  fisier: "test.xlsx", destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [
    { nr: 1, denumire: "Vată 50 Di114", um: "ml", cantitate: 100, pretUnitar: 25.68, foc: false },
    { nr: 2, denumire: "Elastomer 19 Di48", um: "ml", cantitate: 200, pretUnitar: 8.84, foc: false },
  ],
  situatii: [],
};
const mat = (sistem: string, grosime: number, rand: number | null, cant: number, poz: number, valoare: number): MaterialNecesar => {
  const a = articolDin({ sistem, grosime_mm: grosime, rand });
  return {
    cheie: a.cheie, sistem, grosime_mm: grosime, rand, categorie: a.forma!, ml: a.um === "ml" ? cant : 0, m2: a.um === "m2" ? cant : 0,
    piese: 0, piesePresupuse: 0, pierdere: 0, pozitii: 1, pePozitie: [{ pozitie: poz, peUnitate: cant / (poz === 1 ? 100 : 200) }],
    valoareOferta: valoare,
  };
};
const materialeMici: MaterialNecesar[] = [
  mat("vata_minerala", 50, null, 55, 1, 1500),
  mat("tabla", 0.8, null, 70, 1, 1068),
  mat("elastomer", 19, 48, 200, 2, 1768),
  mat("elastomer", 13, 22, 40, 2, 0.01),
  mat("vata_minerala", 30, 60, 12, 1, 0.01),
];

describe("închiderea șantierului", () => {
  it("un șantier mic: stoc zero și costul materialului față de ofertă", () => {
    verificaInchiderea(planMic, materialeMici);
  });

  cuClienti("TRANSAVIA: stoc zero și un singur număr pentru costul materialului față de ofertă", async () => {
    const l = (await importaFisier(CALE, { faraModel: true, stoc: stocInMemorie() })).linii
      .map((x) => (x.pret ? { ...x, necesitaValidare: false } : x));
    const plan = planDinOferta({
      linii: l,
      antet: { serie: "RAD", numar: "284", data: "27.05.2026", persoana: "", client: "Grup Energoinstal SA", obiectiv: "TRANSAVIA ALBA-IULIA", firma: "RADOIA ISOLIRUNG SRL", localitate: "PALTINIS", discountProcent: 3 },
      provenienta: { generatLa: ZI0, destinatie: "rezidential", model: null, sesiune: "s", fisierSursa: "cerere-de-oferta-transavia-abur.xlsx" },
    }, "S-TRANSAVIA");
    const necesar = necesarDinLinii(imparte(l).oferta, { discountProcent: 3 });
    expect(necesar.materiale.length).toBeGreaterThan(10);
    verificaInchiderea(plan, necesar.materiale);
  });

  it("nu se închide cu un rest fără destinație, pe un stoc numărat altfel, sau pe același șantier", () => {
    const s = scenariu(planMic, materialeMici);
    const inc = s.inchidere(s.miscari);
    const primul = inc.inventar[0]!;
    expect(valideazaInchidere({ ...inc, inventar: inc.inventar.slice(1) }, s.miscari)).toMatch(/^Numără/);
    expect(valideazaInchidere({ ...inc, inventar: [{ ...primul, destinatii: [] }, ...inc.inventar.slice(1)] }, s.miscari))
      .toMatch(/Alege unde pleacă/);
    expect(valideazaInchidere({ ...inc, inventar: [{ ...primul, scriptic: primul.scriptic + 1 }, ...inc.inventar.slice(1)] }, s.miscari))
      .toMatch(/numără din nou/);
    const peLoc = { ...primul, destinatii: [{ unde: { fel: "depozit" as const, depozit: planMic.id }, cantitate: primul.numarat }] };
    expect(valideazaInchidere({ ...inc, inventar: [peLoc, ...inc.inventar.slice(1)] }, s.miscari)).toMatch(/alt loc/);
  });

  it("un aviz fără factură oprește închiderea: prețul lui ar lipsi din cost", () => {
    const a = articolDin(materialeMici[0]!);
    const m: Miscare[] = [{
      id: "av", data: ZI0, tip: "intrare", articol: a, cantitate: 5, spre: planMic.id,
      document: { tip: "aviz", serie: "CS", numar: "20261262", data: "2026-07-17" },
    }];
    const inc: Inchidere = { santier: planMic.id, inventar: [{ cheie: a.cheie, scriptic: 5, numarat: 5, destinatii: [{ unde: { fel: "depozit", depozit: "central" }, cantitate: 5 }] }] };
    expect(valideazaInchidere(inc, m)).toMatch(/CS 20261262 așteaptă factura/);
  });
});

describe("ce vede directorul pe șantier (S9)", () => {
  it("comandat, venit, pus, rămas și ce lipsește pentru lucrarea rămasă", () => {
    const vata = articolDin(materialeMici[0]!);
    const comanda: Comanda = {
      id: "C1", creat: ZI0, trimisa: ZI0, furnizor: "Banda Tech", firma: "RADOIA ISOLIRUNG SRL", santier: planMic.id, spre: planMic.id,
      linii: [{ id: "L1", articol: vata, cantitate: 60 }],
    };
    const miscari: Miscare[] = [
      { id: "i1", data: ZI0, tip: "intrare", articol: vata, cantitate: 40, spre: planMic.id, pret: { valoare: 7.5 }, comanda: { id: "C1", linie: "L1" } },
      { id: "c1", data: ZI0, tip: "consum", articol: vata, cantitate: 30, din: planMic.id },
    ];
    // Executat jumătate din poziția 1: lucrarea rămasă cere 27,5 m²; pe șantier sunt 10, pe drum 20.
    const plan: PlanSantier = { ...planMic, situatii: [{ id: "s1", nr: 1, data: ZI0, cantitati: { 1: 50 } }] };
    const r = materialSantier(plan, materialeMici, miscari, [comanda]).randuri.find((x) => x.cheie === vata.cheie)!;
    expect(r).toMatchObject({ necesar: 55, comandat: 60, venit: 40, pus: 30, ramas: 10, lipsa: 0 });
    // Fără comanda pe drum, lipsesc 27,5 − 10 = 17,5.
    const fara = materialSantier(plan, materialeMici, miscari, []).randuri.find((x) => x.cheie === vata.cheie)!;
    expect(fara.lipsa).toBe(17.5);
    // Costul până acum: ce a venit, la prețul lui.
    expect(fara.cost).toBe(300);
  });
});

describe("cumpărat față de pus (N15, demo-ul din 16 noiembrie)", () => {
  const vata = articolDin(materialeMici[0]!);
  // Venit tot (55 m²), executat jumătate din poziția 1 și pus 27,5: mai trebuie 27,5, pe șantier 27,5, nimic în plus.
  // Venit 80: pe șantier 52,5, în plus 25. Fără situații, nimic „în plus” (încă nu s-a început).
  const miscari = (venit: number): Miscare[] => [
    { id: "i1", data: ZI0, tip: "intrare", articol: vata, cantitate: venit, spre: planMic.id, pret: { valoare: 7.5 } },
    { id: "c1", data: ZI0, tip: "consum", articol: vata, cantitate: 27.5, din: planMic.id, situatieId: "s1" },
  ];
  const aprobata = { id: "s1", nr: 1, data: ZI0, cantitati: { 1: 50 }, stare: "aprobata" as const };
  const r = (plan: PlanSantier, venit: number) =>
    materialSantier(plan, materialeMici, miscari(venit)).randuri.find((x) => x.cheie === vata.cheie)!;

  it("în plus = pe șantier − ce mai trebuie pentru lucrarea neexecutată", () => {
    expect(r({ ...planMic, situatii: [aprobata] }, 55)).toMatchObject({ ramas: 27.5, maiTrebuie: 27.5, inPlus: 0 });
    expect(r({ ...planMic, situatii: [aprobata] }, 80)).toMatchObject({ ramas: 52.5, maiTrebuie: 27.5, inPlus: 25 });
    expect(r({ ...planMic, situatii: [] }, 80).inPlus).toBe(0);
  });

  it("doar situațiile aprobate: una de trimis nu face materialul ei „în plus”", () => {
    const deTrimis = { id: "s2", nr: 2, data: ZI0, cantitati: { 1: 50 }, stare: "de_trimis" as const };
    expect(r({ ...planMic, situatii: [aprobata, deTrimis] }, 80)).toMatchObject({ maiTrebuie: 27.5, inPlus: 25 });
  });

  it("pe card: „în plus” cu „Mută … în depozit”, iar materialul nu se strânge printre cele care au tot", () => {
    const plan = { ...planMic, situatii: [aprobata] };
    const html = cardMaterial(lucrareX(plan, materialeMici, miscari(80)));
    expect(html).toContain('data-act="muta-in-plus"');
    expect(html).toContain("Mută 25 m² în depozit");
  });
});

describe("lista schimbată de om ajunge peste tot (audit 16 octombrie)", () => {
  const vata = articolDin(materialeMici[0]!);
  const miscari: Miscare[] = [
    { id: "i1", data: ZI0, tip: "intrare", articol: vata, cantitate: 40, spre: planMic.id, pret: { valoare: 7.5 } },
    { id: "c1", data: ZI0, tip: "consum", articol: vata, cantitate: 30, din: planMic.id },
  ];
  const plan: PlanSantier = { ...planMic, situatii: [{ id: "s1", nr: 1, data: ZI0, cantitati: { 1: 50 } }] };

  it("„Lipsește” urmează cantitatea scrisă de om, nu calculul", () => {
    // Calculat 55 m², omul a scris 66 (+20 %): lucrarea rămasă cere 33, nu 27,5; pe șantier sunt 10.
    const scris = [{ ...materialeMici[0]!, m2: 66, calculat: 55 }, ...materialeMici.slice(1)];
    expect(materialSantier(plan, scris, miscari).randuri.find((x) => x.cheie === vata.cheie)!.lipsa).toBe(23);
    expect(materialSantier(plan, materialeMici, miscari).randuri.find((x) => x.cheie === vata.cheie)!.lipsa).toBe(17.5);
  });

  it("scos cu ✕, materialul rămâne în „În ofertă”: clientul îl plătește oricum", () => {
    const [scos, ...ramase] = materialeMici;
    const tot = materialSantier(plan, materialeMici, miscari).cost.inOferta;
    expect(materialSantier(plan, ramase, miscari, [], [scos!]).cost.inOferta).toBe(tot);
    expect(materialSantier(plan, ramase, miscari).cost.inOferta).toBeCloseTo(tot - 1500, 2);
    expect(cifreInchidere({ ...plan, inchis: ZI0 }, ramase, miscari, [scos!]).cost.inOferta).toBe(tot);
  });

  it("„Creează șantierul” din nou păstrează cantitățile scrise, ✕, „Îl dă clientul” și materialul de mână", () => {
    const [vataM, tabla, elastomer, ...rest] = materialeMici;
    const manual: MaterialNecesar = { ...mat("elastomer", 9, null, 5, 1, 0), manual: "goluri la foc" };
    const vechi = {
      materiale: [{ ...vataM!, m2: 66, calculat: 55 }, { ...tabla!, alClientului: true as const }, ...rest, manual],
      scoase: [elastomer!],
    };
    // Oferta s-a schimbat: vata calculată acum 60, nu 55.
    const nou = [{ ...vataM!, m2: 60 }, tabla!, elastomer!, ...rest];
    const r = pastreazaEditari(vechi, nou);
    expect(r.materiale.find((m) => m.cheie === vataM!.cheie)).toMatchObject({ m2: 66, calculat: 60 });
    expect(r.materiale.find((m) => m.cheie === tabla!.cheie)?.alClientului).toBe(true);
    expect(r.materiale.some((m) => m.cheie === elastomer!.cheie)).toBe(false);
    expect(r.scoase?.map((m) => m.cheie)).toEqual([elastomer!.cheie]);
    expect(r.materiale.at(-1)?.manual).toBe("goluri la foc");
    // Fără listă veche, lista nouă neatinsă.
    expect(pastreazaEditari(undefined, nou).materiale).toEqual(nou);
  });
});

describe("rapoartele (S49)", () => {
  const azi = "2026-10-11T12:00:00.000Z";

  it("lista săptămânală: doar șantierele cu ceva în ultimele 7 zile", () => {
    const vata = articolDin(materialeMici[0]!);
    const plan: PlanSantier = { ...planMic, situatii: [{ id: "s1", nr: 1, data: "2026-10-09T12:00:00.000Z", cantitati: { 1: 10 } }] };
    const vechi: PlanSantier = { ...planMic, id: "S-VECHI", situatii: [{ id: "s0", nr: 1, data: "2026-09-01T12:00:00.000Z", cantitati: { 1: 10 } }] };
    const l = listaSaptamanala([plan, vechi], {
      miscari: [{ id: "i1", data: "2026-10-10T08:00:00.000Z", tip: "intrare", articol: vata, cantitate: 10, spre: plan.id, pret: { valoare: 7.5 } }],
      necesare: [],
    }, azi);
    expect(l.randuri).toHaveLength(1);
    expect(l.randuri[0]).toMatchObject({ santier: "S-MIC", situatii: 1, executat: 256.8, livrari: 1, valoareVenita: 75 });
  });

  it("comanda trimisă de 7 zile și nevenită e alertă; una de ieri nu", () => {
    const vata = articolDin(materialeMici[0]!);
    const c = (id: string, trimisa: string): Comanda => ({
      id, creat: trimisa, trimisa, furnizor: "Isoline", firma: "RADOIA ISOLIRUNG SRL", santier: planMic.id, spre: planMic.id,
      linii: [{ id: "L", articol: vata, cantitate: 10 }],
    });
    const a = alerte([planMic], { miscari: [], necesare: [], comenzi: [c("veche", "2026-10-01T08:00:00.000Z"), c("noua", "2026-10-10T08:00:00.000Z")] }, azi);
    expect(a).toEqual([{ fel: "comanda", comanda: "veche", furnizor: "Isoline", pentru: "Hala test", trimisa: "2026-10-01T08:00:00.000Z", zile: 10, partial: false }]);
    expect(ZILE_COMANDA).toBe(7);
    // Acasă le vrea din prima zi.
    const toate = alerte([planMic], { miscari: [], necesare: [], comenzi: [c("veche", "2026-10-01T08:00:00.000Z"), c("noua", "2026-10-10T08:00:00.000Z")] }, azi, 0);
    expect(toate.map((x) => x.fel === "comanda" && [x.comanda, x.zile])).toEqual([["veche", 10], ["noua", 1]]);
  });

  it("comanda deschisă pe un șantier închis nu mai e alertă (13 octombrie 2026, starea de demo)", () => {
    const vata = articolDin(materialeMici[0]!);
    const c: Comanda = {
      id: "veche", creat: "2026-10-01T08:00:00.000Z", trimisa: "2026-10-01T08:00:00.000Z", furnizor: "Isoline",
      firma: "RADOIA ISOLIRUNG SRL", santier: planMic.id, spre: planMic.id, linii: [{ id: "L", articol: vata, cantitate: 10 }],
    };
    expect(alerte([{ ...planMic, inchis: "2026-10-05T08:00:00.000Z" }], { miscari: [], necesare: [], comenzi: [c] }, azi)).toEqual([]);
    // Fără șantier, comanda pentru central rămâne alertă.
    const central: Comanda = { ...c, id: "central", spre: "central" };
    delete (central as Partial<Comanda>).santier;
    expect(alerte([], { miscari: [], necesare: [], comenzi: [central] }, azi).map((a) => a.fel)).toEqual(["comanda"]);
  });

  it("factura care înlocuiește avizul nu e material venit: materialul a venit cu avizul", () => {
    const vata = articolDin(materialeMici[0]!);
    const c: Comanda = {
      id: "C1", creat: "2026-09-25T08:00:00.000Z", trimisa: "2026-09-25T08:00:00.000Z", furnizor: "Isoline",
      firma: "RADOIA ISOLIRUNG SRL", santier: planMic.id, spre: planMic.id, linii: [{ id: "L1", articol: vata, cantitate: 20 }],
    };
    let k = 0;
    const nou = (): string => `r${++k}`;
    const aviz = intrariDinReceptie({ comanda: c, document: { tip: "aviz", serie: "CS", numar: "20261262", data: "2026-10-01" },
      linii: [{ linie: "L1", cantitate: 20 }] }, nou, "2026-10-01T09:00:00.000Z");
    const factura = inlocuiesteCuFactura(c, aviz, "20261262", {
      document: { tip: "factura", serie: "CS", numar: "202627295", data: "2026-10-09" }, preturi: { L1: { valoare: 7.49, moneda: "EUR" } },
    }, nou, "2026-10-09T09:00:00.000Z");
    const miscari = [...aviz, ...factura];
    // Avizul e în afara celor 7 zile, factura înăuntru: nimic venit în perioadă.
    expect(listaSaptamanala([planMic], { miscari, necesare: [] }, azi).randuri).toEqual([]);
    // Cu avizul în perioadă, o singură livrare, la prețul facturii.
    const r = listaSaptamanala([planMic], { miscari, necesare: [] }, "2026-10-05T12:00:00.000Z").randuri[0]!;
    expect(r).toMatchObject({ livrari: 1, valoareVenita: 149.8 });
  });

  it("ciorna netrimisă nu e comandată: lipsa pe șantier se vede, dar nu se face a doua ciornă", () => {
    const vata = articolDin(materialeMici[0]!);
    const ciorna: Comanda = {
      id: "C2", creat: ZI0, furnizor: "Banda Tech", firma: "RADOIA ISOLIRUNG SRL", santier: planMic.id, spre: planMic.id,
      linii: [{ id: "L1", articol: vata, cantitate: 55 }],
    };
    const r = materialSantier(planMic, materialeMici, [], [ciorna]).randuri.find((x) => x.cheie === vata.cheie)!;
    expect(r).toMatchObject({ comandat: 0, lipsa: 55 });
    const d = deComandatSantier([materialeMici[0]!], [], [ciorna], planMic.id)[0]!;
    expect(d).toMatchObject({ comandat: 0, inCiorna: 55, ramas: 0 });
    expect(comandatNesosit([ciorna], [], planMic.id, vata.cheie)).toBe(0);
    expect(comandatNesosit([{ ...ciorna, trimisa: ZI0 }], [], planMic.id, vata.cheie)).toBe(55);
  });

  it("lipsa pe șantier: doar când necesarul e adus tot și tot nu ajunge", () => {
    const vata = articolDin(materialeMici[0]!);
    const necesare = [{ santier: planMic.id, materiale: [materialeMici[0]!] }];
    const plan: PlanSantier = { ...planMic, situatii: [{ id: "s1", nr: 1, data: ZI0, cantitati: { 1: 50 } }] };
    // Nimic adus: e „de comandat”, nu lipsă.
    expect(alerte([plan], { miscari: [], necesare }, azi)).toEqual([]);
    // Tot necesarul adus (55), dar s-au pus 50 pe jumătate de lucrare: mai trebuie 27,5, sunt 5.
    const miscari: Miscare[] = [
      { id: "i1", data: ZI0, tip: "intrare", articol: vata, cantitate: 55, spre: plan.id, pret: { valoare: 7.5 } },
      { id: "c1", data: ZI0, tip: "consum", articol: vata, cantitate: 50, din: plan.id },
    ];
    // Cei 50 puși pe 27,5 calculați sunt și pierdere peste 10 % (Faza 6): amândouă alertele.
    expect(alerte([plan], { miscari, necesare }, azi)).toEqual([
      { fel: "lipsa", santier: "S-MIC", denumire: "Hala test", materiale: 1 },
      { fel: "pierdere", santier: "S-MIC", denumire: "Hala test", procent: 81.8 },
    ]);
    // Închis, nu mai alertează: cifrele lui stau la „Șantiere închise”.
    expect(alerte([{ ...plan, inchis: ZI0 }], { miscari, necesare }, azi)).toEqual([]);
  });

  it("pus fără să fi venit: avertisment înainte de închidere, iar costul spune că materialul lipsește din el", () => {
    // 16 octombrie 2026, pe Render: închis fără recepții, costul ieșea „0,00 €, 0 %” fără nicio explicație.
    const vata = articolDin(materialeMici[0]!);
    const miscari: Miscare[] = [{ id: "c1", data: ZI0, tip: "consum", articol: vata, cantitate: 30, din: planMic.id }];
    const f = restulPeSantier(planMic, [planMic], { miscari });
    expect(f.atentie.join(" ")).toMatch(/Un material e în registru cu minus/);
    const c = cifreInchidere({ ...planMic, inchis: ZI0 }, materialeMici, miscari);
    expect(c.cost).toMatchObject({ cost: 0, faraPret: 1 });
    expect(cardInchis(c)).toContain("un material n-are preț și nu intră în cost");
  });

  it("rotunjirea nu e lipsă: comandat tot, cu câțiva centimetri sub necesar, fără alertă", () => {
    // 16 octombrie 2026: tabla comandată în kg și primită înapoi în m² lăsa 0,02 m² „lipsă” pe TRANSAVIA.
    const vata = articolDin(materialeMici[0]!);
    const necesare = [{ santier: planMic.id, materiale: [materialeMici[0]!] }];
    const comanda = (cantitate: number): Comanda => ({
      id: "C1", creat: ZI0, trimisa: ZI0, furnizor: "Banda Tech", firma: "RADOIA ISOLIRUNG SRL", santier: planMic.id, spre: planMic.id,
      linii: [{ id: "L1", articol: vata, cantitate }],
    });
    // Necesarul e 55: 54,98 pe drum nu e lipsă, 54 da.
    expect(materialSantier(planMic, materialeMici, [], [comanda(54.98)]).randuri.find((x) => x.cheie === vata.cheie)!.lipsa).toBe(0);
    expect(alerte([planMic], { miscari: [], necesare, comenzi: [comanda(54.98)] }, azi).filter((x) => x.fel === "lipsa")).toEqual([]);
    expect(materialSantier(planMic, materialeMici, [], [comanda(54)]).randuri.find((x) => x.cheie === vata.cheie)!.lipsa).toBe(1);
  });

  it("cifrele la închidere, pe fiecare șantier închis", () => {
    const s = scenariu(planMic, materialeMici);
    const toate = [...s.miscari, ...miscariInchidere(s.inchidere(s.miscari), s.miscari, id, azi)];
    const inchise = santiereInchise([{ ...planMic, inchis: azi }, { ...planMic, id: "S-DESCHIS" }],
      { miscari: toate, necesare: [{ santier: planMic.id, materiale: materialeMici }] });
    expect(inchise).toHaveLength(1);
    expect(inchise[0]!.cifre.cost.cost).toBeCloseTo(s.costAsteptat, 1);
  });
});

/** Ce primește fila Materiale a lucrării, din lista, mișcările și comenzile șantierului. */
const lucrareX = (p: PlanSantier, materiale: MaterialNecesar[], miscari: Miscare[], cuConsum = false, comenzi: Comanda[] = []): MaterialeLucrare => ({
  materiale, ramas: deComandatSantier(materiale, miscari, comenzi, p.id),
  santier: materialSantier(p, materiale, miscari, comenzi), ...(cuConsum ? { consum: consumSantier(p, materiale, miscari) } : {}),
});

describe("fila Materiale a lucrării (planul UX, Faza 4)", () => {
  const p = planMic;
  const [vata, tabla, elastomer, el13, vata30] = materialeMici.map((m) => articolDin(m));
  const intrare = (a: typeof vata, q: number): Miscare => ({ id: id(), data: ZI0, tip: "intrare", articol: a!, cantitate: q, spre: p.id, pret: { valoare: 2 } });

  it("ce are tot se strânge; ce lipsește și ce vine rămân la vedere", () => {
    const miscari = [intrare(vata, 55), intrare(tabla, 70), intrare(el13, 40), intrare(elastomer, 50)];
    const { vazute, strinse } = randuriLucrare(lucrareX(p, materialeMici, miscari));
    expect(strinse.map((r) => r.articol.cheie)).toEqual([vata!.cheie, tabla!.cheie, el13!.cheie]);
    expect(vazute.map((r) => r.articol.cheie)).toEqual([elastomer!.cheie, vata30!.cheie]);
    // Elastomerul a venit în parte: scrie deja în „Adus”, deci nimic sub nume; vata de 30 n-a venit deloc.
    expect(vazute[0]!.intamplat).toEqual([]);
    expect(vazute[1]!.intamplat).toEqual([]);
  });

  it("un singur material cu tot nu se strânge: un rând strâns n-ar economisi nimic", () => {
    const { vazute, strinse } = randuriLucrare(lucrareX(p, materialeMici, [intrare(vata, 55)]));
    expect(strinse).toEqual([]);
    expect(vazute).toHaveLength(5);
  });

  it("materialul venit fără să fie pe listă apare la coadă, „Nu e pe listă”", () => {
    const strain = articolDin({ sistem: "elastomer", grosime_mm: 32, rand: 89 });
    const x = lucrareX(p, materialeMici, [intrare(strain, 3)]);
    const { vazute } = randuriLucrare(x);
    expect(vazute.at(-1)!.material).toBeUndefined();
    expect(vazute.at(-1)!.intamplat).toEqual([]);
    expect(vazute.at(-1)!.venit).toBe(3);
    expect(cardMaterial(x)).toContain("Nu e pe listă");
    expect(cardMaterial(x)).toMatch(/<td[^>]*>3 ml<\/td>/);
  });

  it("pus fără intrare: „Lipsește intrarea”, iar cât lipsește se scrie doar când a venit ceva", () => {
    const consum = (a: typeof vata, q: number): Miscare => ({ id: id(), data: ZI0, tip: "consum", articol: a!, cantitate: q, din: p.id });
    const sub = (m: Miscare[]) => randuriLucrare(lucrareX(p, materialeMici, m)).vazute.find((r) => r.articol.cheie === vata!.cheie)!;
    expect(sub([consum(vata, 5)])).toMatchObject({ cuMinus: true, intamplat: ["pus 5 m²"] });
    expect(sub([intrare(vata, 2), consum(vata, 5)]).intamplat).toEqual(["pus 5 m², fără intrare pentru 3 m²"]);
    expect(cardMaterial(lucrareX(p, materialeMici, [consum(vata, 5)]))).toContain("Lipsește intrarea");
  });

  it("cardul: patru coloane, rândul strâns se desface, butonul de comandă doar când e cerut", () => {
    const miscari = [intrare(vata, 55), intrare(tabla, 70), intrare(el13, 40)];
    const strans = cardMaterial(lucrareX(p, materialeMici, miscari), { comanda: "primar" });
    expect(strans).toContain("<th scope=\"col\" class=\"n\">Adus pe șantier</th>");
    expect(strans).not.toContain(">Pus<");
    expect(strans).toContain("Încă 3 materiale, toate pe șantier");
    expect(strans).not.toContain(numeArticolDin(vata!));
    expect(strans).toContain('class="primar" data-act="comanda-lipsa"');
    const desfacut = cardMaterial(lucrareX(p, materialeMici, miscari), { desfacut: true });
    expect(desfacut).toContain(numeArticolDin(vata!));
    expect(desfacut).toContain("Strânge materialele care au tot");
    expect(desfacut).not.toContain("comanda-lipsa");
    // Toate au tot: nu „Încă”, fiindcă deasupra nu e nimic.
    const tot = [intrare(vata, 55), intrare(tabla, 70), intrare(el13, 40), intrare(elastomer, 200), intrare(vata30, 12)];
    expect(cardMaterial(lucrareX(p, materialeMici, tot))).toContain("Toate cele 5 materiale sunt pe șantier");
  });

  it("costul: cu nimic venit, o propoziție în loc de „0,00 €, 0 %”", () => {
    const gol = cardMaterial(lucrareX(p, materialeMici, []));
    expect(gol).toContain("după ce vine primul material pe șantier");
    expect(gol).not.toContain("Costul materialului, până acum");
    expect(cardMaterial(lucrareX(p, materialeMici, [intrare(vata, 55)]))).toContain("Costul materialului, până acum");
  });
});

describe("marcajul (web/inchidere-vizual.ts, web/rapoarte-vizual.ts)", () => {
  const INJECTIE = `<img src=x onerror="alert(1)">`;

  it("textul din date nu injectează HTML: marca, furnizorul, numele șantierului", () => {
    const a = articolDin(materialeMici[0]!, INJECTIE);
    const p: PlanSantier = { ...planMic, denumire: INJECTIE, client: INJECTIE };
    const miscari: Miscare[] = [{ id: "i", data: ZI0, tip: "intrare", articol: a, cantitate: 5, spre: p.id, furnizor: INJECTIE, pret: { valoare: 2 } }];
    const d = { miscari, necesare: [{ santier: p.id, materiale: materialeMici }] };
    const f = restulPeSantier(p, [p, { ...planMic, id: "S-2", denumire: INJECTIE }], d);
    const html = [
      cardMaterial(lucrareX(p, materialeMici, miscari)),
      cardMaterial(lucrareX(p, materialeMici, miscari, true), { desfacut: true }),
      formularInchidere({ ...f, scris: {}, eroare: INJECTIE, confirma: true, deschis: true }),
      cardInchis(cifreInchidere({ ...p, inchis: ZI0 }, materialeMici, miscari)),
      cardSaptamana(listaSaptamanala([p], d, "2026-07-14T08:00:00.000Z"), true),
      cardInchise(santiereInchise([{ ...p, inchis: ZI0 }], d), true),
      ...alerteAtentie([{ fel: "comanda", comanda: "c", furnizor: INJECTIE, pentru: INJECTIE, trimisa: ZI0, zile: 9, partial: false },
        { fel: "lipsa", santier: "s", denumire: INJECTIE, materiale: 2 }]).map((x) => x.html),
    ].join("");
    expect(html).not.toContain(INJECTIE);
    expect(html).toContain("Înapoi la &lt;img");
    // Acasă (Faza 5): comanda nevenită de 7 zile duce în Comenzi, unde se primește marfa.
    const [c] = alerteAtentie([{ fel: "comanda", comanda: "c", furnizor: "Isoline", pentru: "Hala", trimisa: ZI0, zile: 9, partial: false }]);
    expect([c!.actiune, c!.href]).toEqual(["A venit marfa?", "#/comenzi"]);
  });

  it("un singur card de material: cu consumul Fazei 6 are pierderea și consumul de mână", () => {
    const a = articolDin(materialeMici[0]!);
    const p: PlanSantier = { ...planMic, situatii: [{ id: "s1", nr: 1, data: ZI0, cantitati: { 1: 50 } }] };
    const miscari: Miscare[] = [
      { id: "i1", data: ZI0, tip: "intrare", articol: a, cantitate: 55, spre: p.id, pret: { valoare: 7.5 } },
      { id: "c1", data: ZI0, tip: "consum", articol: a, cantitate: 50, din: p.id },
    ];
    const fara = cardMaterial(lucrareX(p, materialeMici, miscari));
    // Doar vata a venit și s-a pus: pierderea pe șantier e a ei (50 puși pe 27,5 din situație).
    const cu = cardMaterial({ ...lucrareX(p, materialeMici, miscari), consum: consumSantier(p, [materialeMici[0]!], miscari) });
    expect(fara).not.toContain("Pierdere");
    expect(fara).toContain("pus 50 m² · pe șantier 5 m²");
    expect(cu).toContain("pierdere +");
    expect(cu).toContain("pierdere peste 10 %");
    expect(cu.match(/<h2>/g)).toHaveLength(1);
    expect(cu).toContain("Pierdere pe tot șantierul");
    expect(cu).toContain("peste prag");
    expect(cu).toContain('id="consum-mana"');
  });

  it("formularul dă inventarul: numărat implicit cât e în registru, înapoi în central", () => {
    const a = articolDin(materialeMici[0]!);
    const stoc = [{ cheie: a.cheie, articol: a, nume: "vată", scriptic: 7, furnizori: ["Isoline"] }];
    expect(randuriInchidere(stoc, {})).toEqual([
      { cheie: a.cheie, scriptic: 7, numarat: 7, destinatii: [{ unde: { fel: "depozit", depozit: "central" }, cantitate: 7 }] },
    ]);
    expect(randuriInchidere(stoc, { [a.cheie]: { numarat: "6,5", unde: "furnizor:Isoline" } })[0]!.destinatii)
      .toEqual([{ unde: { fel: "furnizor", furnizor: "Isoline" }, cantitate: 6.5 }]);
    expect(randuriInchidere(stoc, { [a.cheie]: { numarat: "0" } })[0]!.destinatii).toEqual([]);
    // Caseta trimisă neatinsă, la 1,875: exact cât e în registru, nu 1.875 (o mie opt sute).
    const trei = [{ ...stoc[0]!, scriptic: 1.875 }];
    expect(randuriInchidere(trei, { [a.cheie]: { numarat: "1,875" } })[0]!.numarat).toBe(1.875);
    for (const d of DESTINATII) expect(destinatieDin(valoareDestinatie(d))).toEqual(d);
  });
});
