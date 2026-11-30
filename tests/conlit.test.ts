/**
 * Lista Conlit (Etapa 2 din `docs/plan-v1.md`, N7 din demo-ul din 16 noiembrie 2026):
 * clasa citită de pe rând, validarea listei scrise de om, cardul din Setări.
 */
import { describe, expect, it } from "vitest";
import { CONLIT_IMPLICIT, clasaEI, pretConlit, valideazaConlit } from "../src/pricing/conlit.js";
import { cardConlit } from "../web/conlit-vizual.js";

describe("clasa de foc de pe rând", () => {
  it("EI în minute, desfumarea E600 în minute sau ore; altfel nimic", () => {
    expect(["EI60", "EI 120", "EI-180 min", "EI60min", "E600 120 (ho)", "E600 2h", "EI 90"].map(clasaEI))
      .toEqual(["60", "120", "180", "60", "120", "120", "90"]);
    expect(["fire-resistant", "E 600", "IE90", "DN60", "teava EI"].map(clasaEI)).toEqual([null, null, null, null, null]);
  });

  it("prețul doar pe clasele listei: EI90 n-are, EI120 gol n-are", () => {
    expect(pretConlit(CONLIT_IMPLICIT, "60")).toBe(48);
    expect(pretConlit(CONLIT_IMPLICIT, "120")).toBeNull();
    expect(pretConlit(CONLIT_IMPLICIT, "90")).toBeNull();
  });
});

describe("lista scrisă de om", () => {
  const buna = { valabil: "2026-12-01", pe_mp: { 60: 50, 120: null, 180: 99.9 } };
  it("bună: o clasă cu preț ajunge, golul e voie", () => expect(valideazaConlit(buna)).toBeNull());
  it("refuzată, cu motivul în cuvinte", () => {
    expect(valideazaConlit({ ...buna, valabil: "" })).toMatch(/data/);
    expect(valideazaConlit({ ...buna, pe_mp: { 60: 0, 120: null, 180: null } })).toMatch(/EI60/);
    expect(valideazaConlit({ ...buna, pe_mp: { 60: Number.NaN, 120: null, 180: null } })).toMatch(/EI60/);
    expect(valideazaConlit({ ...buna, pe_mp: { 60: null, 120: null, 180: null } })).toMatch(/măcar/);
    expect(valideazaConlit(null)).toBeTruthy();
  });
});

describe("cardul din Setări › Liste de prețuri", () => {
  it("arată prețurile și clasa fără preț; „Schimbă” doar pe server", () => {
    const html = cardConlit({ lista: CONLIT_IMPLICIT, editare: false, poateSchimba: true });
    expect(html).toContain("EI60");
    expect(html).toContain("48,00 €");
    expect(html).toContain("fără preț: se pune de mână");
    expect(html).toContain('data-act="conlit-schimba"');
    expect(cardConlit({ lista: CONLIT_IMPLICIT, editare: false, poateSchimba: false })).not.toContain("conlit-schimba");
  });

  it("formularul: prețurile scrise românește, golul gol, data de la care se aplică", () => {
    const html = cardConlit({ lista: { valabil: "2027-06-01", pe_mp: { 60: 52.5, 120: null, 180: 90 } }, editare: true, poateSchimba: true });
    expect(html).toContain('value="52,5"');
    expect(html).toContain('name="ei120"');
    expect(html).toContain('value="2027-06-01"');
    expect(cardConlit({ lista: CONLIT_IMPLICIT, editare: false, poateSchimba: true, eroare: "<b>x</b>" })).not.toContain("<b>x</b>");
  });
});
