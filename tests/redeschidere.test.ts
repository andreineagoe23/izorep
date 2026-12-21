/**
 * Planul v2, Faza 7: „Nejustificat” în loc de „Furat” (D22) și redeschiderea
 * șantierului (D23). Partea pe server e în `tests/redeschidere-server.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { cifreInchidere, miscariInchidere, stocSantier, stocZero, valideazaInchidere, type Destinatie, type Inchidere } from "../src/lucrari/inchidere.js";
import type { PlanSantier } from "../src/lucrari/situatii.js";
import { MOTIVE_INVENTAR } from "../src/stoc/inventar.js";
import { motivAfisat, notaAfisata } from "../src/stoc/motiv.js";
import { articolDin, type Miscare } from "../src/stoc/registru.js";
import { actiuneDin } from "../src/server/jurnal.js";
import { panouRedeschidere } from "../web/confirmare.js";
import { evidentaSantier } from "../web/evidenta-santier.js";
import { cardInchis, formularInchidere, restulPeSantier } from "../web/inchidere-vizual.js";

const ZI = "2026-12-01T08:00:00.000Z";
const FINAL = "2026-12-20T12:00:00.000Z";
const vata = articolDin({ sistem: "vata_minerala", grosime_mm: 50, rand: 114 });
const plan: PlanSantier = {
  id: "S-R", creat: ZI, denumire: "Hala", client: "C", firma: "RADOIA ISOLIRUNG SRL", oferta: "", fisier: "t.xlsx",
  destinatie: "rezidential", ajustareProcent: 0, discountProcent: 0, adaosFocProcent: 0,
  pozitii: [{ nr: 1, denumire: "Vată 50 Di114", um: "ml", cantitate: 100, pretUnitar: 25.68, foc: false }], situatii: [],
};
const intrare: Miscare = { id: "i1", data: ZI, tip: "intrare", articol: vata, cantitate: 100, spre: plan.id, pret: { valoare: 7.5 } };
const consum = (id: string, cantitate: number): Miscare => ({ id, data: ZI, tip: "consum", articol: vata, cantitate, din: plan.id });

/** Închide șantierul cu un singur material: `numarat` pleacă la `unde`. */
function inchide(miscari: Miscare[], numarat: number, unde: Destinatie, id: string): Miscare[] {
  const inc: Inchidere = {
    santier: plan.id,
    inventar: stocSantier(miscari, plan.id).map((s) => ({
      cheie: s.articol.cheie, scriptic: s.cantitate, numarat, destinatii: numarat > 0 ? [{ unde, cantitate: numarat }] : [],
    })),
  };
  expect(valideazaInchidere(inc, miscari)).toBeNull();
  let k = 0;
  const toate = [...miscari, ...miscariInchidere(inc, miscari, () => `${id}${++k}`, FINAL)];
  expect(stocZero(toate, plan.id)).toBe(true);
  return toate;
}
const cifre = (m: Miscare[]) => cifreInchidere({ ...plan, inchis: FINAL }, [], m);

describe("„Nejustificat” în loc de „Furat”", () => {
  it("cheia din bază rămâne `furat`; omul vede cuvântul nou, și pe mișcările vechi", () => {
    expect(MOTIVE_INVENTAR).toContain("furat");
    expect(motivAfisat("furat")).toBe("nejustificat");
    expect(motivAfisat("Furat")).toBe("nejustificat");
    expect(motivAfisat("pierdut")).toBe("pierdut");
    // Ce a scris omul cu mâna lui nu se rescrie.
    expect(motivAfisat("furat de pe schelă")).toBe("furat de pe schelă");
    expect(notaAfisata("rest de la închiderea șantierului: furat")).toBe("rest de la închiderea șantierului: nejustificat");
    expect(notaAfisata("vecinii zic că s-a furat")).toBe("vecinii zic că s-a furat");
  });

  it("închiderea scrie cheia, cu nota în cuvintele noi, iar cifrele o numără ca înainte", () => {
    const m = inchide([intrare, consum("c1", 90)], 10, { fel: "furat" }, "x");
    expect(m.at(-1)).toMatchObject({ tip: "ajustare", motiv: "furat", cantitate: -10, nota: "rest de la închiderea șantierului: nejustificat" });
    expect(cifre(m).randuri[0]!.pierdut).toEqual({ pierdut: 0, furat: 10, reciclat: 0 });
    expect(cifre(m).pierderi).toBe(75);
  });

  it("formularul, cardul șantierului închis și Excelul nu mai spun „furat”", () => {
    const dep = { miscari: [intrare, consum("c1", 90)], necesare: [], ambalaje: {} };
    const f = formularInchidere({ ...restulPeSantier(plan, [plan], dep), scris: {}, eroare: "", confirma: true, deschis: true });
    expect(f).toContain('<option value="furat">Nejustificat</option>');
    expect(f.replace('value="furat"', "")).not.toMatch(/furat/i);
    // Se poate redeschide: formularul nu mai spune că e definitiv.
    expect(f).not.toContain("nu se mai deschide");
    const inchis = inchide(dep.miscari, 10, { fel: "furat" }, "x");
    const card = cardInchis(cifre(inchis));
    expect(card).toContain("nejustificat");
    expect(card).not.toMatch(/furat/i);
    // O mișcare scrisă înainte de schimbare, cu nota veche.
    const vechi = inchis.map((m) => (m.motiv === "furat" ? { ...m, nota: "rest de la închiderea șantierului: furat" } : m));
    const foaie = JSON.stringify(evidentaSantier(vechi, plan.id, "Hala", (x) => x));
    expect(foaie).toContain("nejustificat");
    expect(foaie).not.toMatch(/furat/i);
  });
});

describe("închis, redeschis, închis iar (Gata când)", () => {
  const inapoi = { fel: "depozit" as const, depozit: "central" };
  // Prima închidere: 40 de metri înapoi în central. Redeschis: vin iar pe șantier, se mai pun 30.
  const prima = inchide([intrare, consum("c1", 60)], 40, inapoi, "a");
  const adus: Miscare = { id: "t1", data: ZI, tip: "transfer", articol: vata, cantitate: 40, din: "central", spre: plan.id };
  const aDoua = inchide([...prima, adus, consum("c2", 30)], 8, { fel: "furat" }, "b");

  it("costul, pierderile și ce s-a pus sunt ca la șantierul închis o singură dată, la sfârșit", () => {
    const deDouaOri = cifre(aDoua);
    const oData = cifre(inchide([intrare, consum("c1", 60), consum("c2", 30)], 8, { fel: "furat" }, "c"));
    expect(deDouaOri.cost).toEqual(oData.cost);
    expect(deDouaOri.pierderi).toBe(oData.pierderi);
    const [x, y] = [deDouaOri.randuri[0]!, oData.randuri[0]!];
    expect([x.pus, x.pierdut, x.inventar, x.cost, x.costUnitar]).toEqual([y.pus, y.pierdut, y.inventar, y.cost, y.costUnitar]);
    // Drumul până în central și înapoi se vede, dar nu costă nimic: 100 aduși, nimic rămas în central.
    expect(x.venit - x.inapoi).toBe(y.venit - y.inapoi);
    expect(deDouaOri.cost.cost).toBe(750);
  });

  it("după redeschidere șantierul pornește cu stocul gol, iar o închidere fără material nou nu cere nicio numărătoare", () => {
    expect(stocSantier(prima, plan.id)).toEqual([]);
    expect(valideazaInchidere({ santier: plan.id, inventar: [] }, prima)).toBeNull();
    expect(miscariInchidere({ santier: plan.id, inventar: [] }, prima, () => "z", FINAL)).toEqual([]);
  });
});

describe("panoul „Redeschide șantierul”", () => {
  it("întreabă „Sigur”, spune ce se întâmplă, are un singur buton albastru și nu lasă HTML din nume", () => {
    const p = panouRedeschidere({ nume: "Hala <b>1</b>", inchis: FINAL });
    expect(p).toContain("Sigur redeschizi șantierul „Hala &lt;b&gt;1&lt;/b&gt;”?");
    expect(p).toContain("rămâne unde a plecat");
    expect(p).toContain("stocul gol");
    expect(p.match(/class="primar"/g)).toHaveLength(1);
    expect(p).not.toContain('role="alert"');
    expect(panouRedeschidere({ nume: "X", inchis: FINAL, eroare: "a < b" })).toContain('role="alert">a &lt; b<');
  });

  it("intră în istoric", () => {
    expect(JSON.stringify(actiuneDin("POST", "/api/santiere/S-R/redeschide"))).toContain("a redeschis șantierul");
  });
});
