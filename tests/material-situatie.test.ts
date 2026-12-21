/**
 * Materialul față de executat (D17, plan v2, Faza 5), pe o poziție reală din
 * cererea TRANSAVIA: 50 ml în ofertă, 50 ml de vată veniți pe șantier.
 */
import { describe, expect, it } from "vitest";
import { CLIENTI, cuClienti } from "./conditii.js";
import { importaFisier } from "../src/import/pipeline.js";
import { stocInMemorie } from "../src/import/memorie.js";
import { necesarDinLinii, type MaterialNecesar } from "../src/stoc/necesar.js";
import { articolDin, type Miscare } from "../src/stoc/registru.js";
import { consumDinSituatie } from "../src/stoc/consum.js";
import { avertismenteMaterial } from "../src/lucrari/material-situatie.js";
import { situatieNoua, type PlanSantier, type Situatie } from "../src/lucrari/situatii.js";
import { imparte, planDinOferta, type AntetOferta } from "../web/oferta.js";
import { avertismente, textAvertisment } from "../web/situatie-vizual.js";

const zi = "2026-12-21T12:00:00.000Z";
const ANTET: AntetOferta = {
  serie: "RAD", numar: "284", data: "27.05.2026", persoana: "", client: "Energoinstal", obiectiv: "TRANSAVIA",
  firma: "RADOIA ISOLIRUNG SRL", localitate: "PALTINIS",
};

/** Țevile ø60 cu tub de vată din TRANSAVIA, prima la 50 ml, și necesarul lor fără pierderi la croit. */
async function transavia(cateLinii: number): Promise<{ plan: PlanSantier; materiale: MaterialNecesar[]; tub: MaterialNecesar }> {
  const f = await importaFisier(`${CLIENTI}/cerere-de-oferta-transavia-abur.xlsx`, { faraModel: true, stoc: stocInMemorie() });
  const linii = imparte(f.linii.map((l) => ({ ...l, necesitaValidare: false }))).oferta
    .filter((l) => l.extras.forma === "ml" && l.extras.diametru_valoare === 60).slice(0, cateLinii)
    .map((l) => ({ ...l, bruta: { ...l.bruta, cantitate: 50 }, pret: { ...l.pret!, cantitate: 50 } }));
  expect(linii).toHaveLength(cateLinii);
  const plan = planDinOferta({ linii, antet: ANTET, provenienta: { generatLa: zi, destinatie: "rezidential", model: null, sesiune: "s", fisierSursa: "t.xlsx" } }, "S-T");
  const { materiale } = necesarDinLinii(linii, { pierderi: { tub: 0, placa: 0, tabla: 0 } });
  return { plan, materiale, tub: materiale.find((m) => m.rand !== null)! };
}
const intrare = (m: MaterialNecesar, cantitate: number, plan: PlanSantier): Miscare =>
  ({ id: `i-${m.cheie}`, data: zi, tip: "intrare", articol: articolDin(m), cantitate, spre: plan.id });
const sit = (plan: PlanSantier, cantitati: Record<number, number>): Situatie => ({ ...situatieNoua(plan, `s-${plan.situatii.length + 1}`, zi), cantitati });

describe("TRANSAVIA: 50 ml în ofertă, 50 ml pe șantier", () => {
  cuClienti("60 din 50: spune cât trebuie și cât a venit", async () => {
    const { plan, tub } = await transavia(1);
    const a = avertismenteMaterial(plan, sit(plan, { 1: 60 }), [tub], [intrare(tub, 50, plan)]).get(1)!;
    expect(a).toMatchObject([{ fel: "lipsa", trebuie: 60, peSantier: 50, dejaConsumat: false }]);
    expect(textAvertisment(a[0]!, plan.pozitii[0]!, 60)).toMatch(/^Pentru 60 ml trebuie 60 ml de vată minerală .* tub ø60; pe șantier au venit 50 ml\.$/);
  });

  cuClienti("40 din 50, cu oferta de 50: rămân 10 ml, pentru ce mai e de executat (informație, nu problemă)", async () => {
    const { plan, tub } = await transavia(1);
    const a = avertismenteMaterial(plan, sit(plan, { 1: 40 }), [tub], [intrare(tub, 50, plan)]).get(1)!;
    expect(a).toMatchObject([{ fel: "pentru_restul", ramane: 10 }]);
    expect(avertismente(a, plan.pozitii[0]!, 40)).not.toContain("atentie");
  });

  cuClienti("40 din 50, cu oferta de 40: poziția e gata, iar cei 10 ml se mută", async () => {
    const { plan: p, tub: t } = await transavia(1);
    const plan = { ...p, pozitii: [{ ...p.pozitii[0]!, cantitate: 40 }] };
    const tub = { ...t, ml: 40 };
    const a = avertismenteMaterial(plan, sit(plan, { 1: 40 }), [tub], [intrare(tub, 50, plan)]).get(1)!;
    expect(a).toMatchObject([{ fel: "rest", ramane: 10 }]);
    const html = avertismente(a, plan.pozitii[0]!, 40, "#/lucrari/S-T/materiale");
    expect(html).toMatch(/Rămân 10 ml de vată minerală .*: îi muți în depozit sau pe alt șantier\./);
    expect(html).toContain('href="#/lucrari/S-T/materiale"');
  });

  cuClienti("50 din 50: tot materialul e pus, nimic de spus", async () => {
    const { plan, tub } = await transavia(1);
    expect(avertismenteMaterial(plan, sit(plan, { 1: 50 }), [tub], [intrare(tub, 50, plan)]).size).toBe(0);
  });

  cuClienti("a doua situație: se numără ce a mai rămas după prima", async () => {
    const { plan: p, tub } = await transavia(1);
    const s1: Situatie = { ...sit(p, { 1: 30 }), stare: "aprobata" };
    const plan = { ...p, situatii: [s1] };
    const venit = [intrare(tub, 50, plan)];
    const miscari = [...venit, ...consumDinSituatie(plan, [tub], venit, s1)];
    const a = avertismenteMaterial(plan, sit(plan, { 1: 30 }), [tub], miscari).get(1)!;
    expect(a).toMatchObject([{ fel: "lipsa", trebuie: 30, peSantier: 20, dejaConsumat: true }]);
    expect(textAvertisment(a[0]!, plan.pozitii[0]!, 30)).toContain("pe șantier mai sunt 20 ml");
  });

  cuClienti("același material pe două poziții: o singură dată, la cea la care nu mai ajunge", async () => {
    const { plan, tub } = await transavia(2);
    const a = avertismenteMaterial(plan, sit(plan, { 1: 40, 2: 40 }), [tub], [intrare(tub, 50, plan)]);
    expect([...a.keys()]).toEqual([2]);
    expect(textAvertisment(a.get(2)![0]!, plan.pozitii[1]!, 40)).toMatch(/^Pentru tot ce e scris în situație trebuie 80 ml/);
  });

  cuClienti("șantier fără nicio mișcare, material al clientului, text pe jumătate în casetă: tăcere", async () => {
    const { plan, materiale, tub } = await transavia(1);
    expect(avertismenteMaterial(plan, sit(plan, { 1: 60 }), materiale, []).size).toBe(0);
    expect(avertismenteMaterial(plan, sit(plan, { 1: 60 }), [{ ...tub, alClientului: true }], [intrare(tub, 5, plan)]).size).toBe(0);
    expect(avertismenteMaterial(plan, sit(plan, { 1: NaN }), materiale, [intrare(tub, 5, plan)]).size).toBe(0);
  });
});
