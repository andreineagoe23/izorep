/**
 * Tabelul de echivalență din subsolul listelor firmei (22 decembrie 2026,
 * întrebările 70 și 71 din `docs/intrebari-firma-3.md`): „prețurile le găsești
 * în tabelul de echivalență, sunt scrise acolo pentru fiecare”.
 *
 * - „Preț / manșetă” (X*0,25 pe 18–60, X*0,5 de la 76) e doar în lista de
 *   elastomer. Vata și tabla n-au coloana, deci manșeta pe vată + tablă nu are
 *   preț în tabel: „Fără preț”, preț de mână. Până acum vata primea coeficientul
 *   elastomerului (ø168: 8,84 €, doar vata).
 * - Tabla de 1,0 mm de la ø600 (industrial ø610) la ø710 are prețuri în listă;
 *   cheile erau scrise „600|1.0”, iar motorul caută „600|1”.
 */
import { describe, it, expect } from "vitest";
import { tarifeaza, multiplicator } from "../src/pricing/engine.js";
import { PozitieNetarifata } from "../src/pricing/types.js";

describe("manșeta, din tabelul de echivalență", () => {
  it("elastomerul o are: X*0,25 pe 18–60, X*0,5 de la 76", () => {
    expect(multiplicator("elastomer", 42, "manseta")).toBe(0.25);
    expect(multiplicator("elastomer", 168, "manseta")).toBe(0.5);
  });

  it("vata și tabla n-o au, nici pe industrial", () => {
    for (const destinatie of ["rezidential", "industrial"] as const) {
      expect(() => tarifeaza({
        diametru: { valoare: 168.3, tip: "exterior" },
        straturi: [{ sistem: "vata_minerala", grosime_mm: 50 }, { sistem: "tabla", grosime_mm: 0.8 }],
        forma: "manseta", cantitate: 1,
        destinatie,
      })).toThrow(PozitieNetarifata);
    }
  });

  it("pe elastomer + tablă, manșeta ia doar elastomerul", () => {
    const r = tarifeaza({
      diametru: { valoare: 88.9, tip: "exterior" },
      straturi: [{ sistem: "elastomer", grosime_mm: 19 }, { sistem: "tabla", grosime_mm: 0.8 }],
      forma: "manseta", cantitate: 1,
    });
    const ml = tarifeaza({
      diametru: { valoare: 88.9, tip: "exterior" },
      straturi: [{ sistem: "elastomer", grosime_mm: 19 }],
      forma: "ml", cantitate: 1,
    });
    expect(r.pret_unitar).toBe(Math.round(ml.pret_unitar * 0.5 * 100) / 100);
  });
});

describe("tabla de 1,0 mm la diametre mari", () => {
  it("rezidențial ø600: prețul din listă", () => {
    const r = tarifeaza({
      diametru: { valoare: 600, tip: "exterior" },
      straturi: [{ sistem: "tabla", grosime_mm: 1 }],
      forma: "ml", cantitate: 1,
    });
    expect(r.pret_unitar).toBe(64.45);
  });

  it("industrial ø710: prețul din listă", () => {
    const r = tarifeaza({
      diametru: { valoare: 710, tip: "exterior" },
      straturi: [{ sistem: "tabla", grosime_mm: 1 }],
      forma: "ml", cantitate: 1,
      destinatie: "industrial",
    });
    expect(r.pret_unitar).toBeGreaterThan(0);
  });
});
