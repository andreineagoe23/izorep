/**
 * Pozele puse în dosare pleacă micșorate la 2048 px pe latura lungă (docs/plan-r2.md, Faza 3), iar Setări › Contul
 * meu spune cât ocupă datele, cu fișierele ținute în afara bazei. Desenatul pe canvas e al browserului; aici,
 * socoteala laturilor și ce rămâne neschimbat.
 */
import { describe, expect, it } from "vitest";
import { laturiMicsorate, micsoreazaPoza } from "../web/imagine.js";
import { textMarime } from "../web/beneficiari-vizual.js";

describe("laturile pozei micșorate", () => {
  it("telefonul (4032 × 3024), pe lat și pe înalt, ajunge la 2048 pe latura lungă, cu același raport", () => {
    expect(laturiMicsorate(4032, 3024)).toEqual({ latime: 2048, inaltime: 1536 });
    expect(laturiMicsorate(3024, 4032)).toEqual({ latime: 1536, inaltime: 2048 });
  });

  it("poza care încape (sau fix 2048) rămâne cum e", () => {
    expect(laturiMicsorate(2048, 1000)).toBeNull();
    expect(laturiMicsorate(800, 600)).toBeNull();
    expect(laturiMicsorate(0, 0)).toBeNull();
  });

  it("o bandă foarte lungă nu ajunge sub 1 px", () => {
    expect(laturiMicsorate(100_000, 10)).toEqual({ latime: 2048, inaltime: 1 });
  });
});

describe("ce nu se micșorează", () => {
  it("PDF-ul, Excel-ul și poza HEIC pleacă exact cum au venit (același fișier)", async () => {
    for (const [nume, tip] of [["aviz.pdf", "application/pdf"], ["lista.xlsx", ""], ["IMG_1.HEIC", "image/heic"], ["a.gif", "image/gif"]] as const) {
      const f = new File([new Uint8Array([1, 2, 3])], nume, { type: tip });
      expect(await micsoreazaPoza(f)).toBe(f);
    }
  });

  it("fără browser (Node, unde rulează testele), și poza JPEG rămâne neschimbată", async () => {
    const f = new File([new Uint8Array([0xff, 0xd8, 0xff])], "poza.jpg", { type: "image/jpeg" });
    expect(await micsoreazaPoza(f)).toBe(f);
  });
});

describe("propoziția din Contul meu", () => {
  it("cu fișierele ținute separat: totalul, fișierele puse și cele din dosare, fără să spună unde stau", () => {
    const t = textMarime({ total: 52_300_000, separat: 12_500_000, dosare: 900_000 });
    expect(t).toBe("Toate datele aplicației: 52,3 MB. Din ele, fișierele puse (Excel, poze, PDF): 12,5 MB, din care în dosare: 900 kB.");
    expect(t).not.toMatch(/R2|depozit|server/i);
  });

  it("fără fișiere ținute separat: ca înainte", () => {
    expect(textMarime({ total: 9_000_000, separat: 0, dosare: 0 })).toBe("Toate datele aplicației: 9,0 MB, din care fișierele din dosare: 0 B.");
  });
});
