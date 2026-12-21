/**
 * Găsit la proba pe Render (21 decembrie 2026): simpla deschidere a unei cereri o
 * salva, deci îi urca versiunea, iar colegul care o avea deschisă primea 409 la prima
 * lui schimbare. Acum pleacă doar o cerere care diferă de ce e deja salvat.
 */
import { describe, expect, it } from "vitest";
import { aceeasiCerere } from "../web/cerere-neschimbata.js";

const c = {
  id: "a", nume: "x.xlsx", cand: "2026-12-21T20:08:41.256Z", valoare: 94575.0612, pozitii: 99, model: null,
  extrase: [{ index: 1, extras: { sistem: "elastomer", grosime_mm: 19 }, sursa: "model" }], editari: [], antet: undefined,
};
/** Cum se întoarce de la server: cheile în altă ordine, fără `undefined`, banii la două zecimale, câmpuri în plus. */
const deLaServer = {
  versiune: 4, valoare: 94575.06, editari: [], extrase: [{ sursa: "model", extras: { grosime_mm: 19, sistem: "elastomer" }, index: 1 }],
  model: null, pozitii: 99, cand: "2026-12-21T20:08:41.256Z", nume: "x.xlsx", id: "a",
};

describe("aceeasiCerere", () => {
  it("deschisă și neatinsă: aceeași", () => expect(aceeasiCerere(c, deLaServer)).toBe(true));
  it("orice schimbare a omului pleacă", () => {
    expect(aceeasiCerere({ ...c, valoare: 94575.07 }, deLaServer)).toBe(false);
    expect(aceeasiCerere({ ...c, editari: [{ rand: 1 }] }, deLaServer)).toBe(false);
    expect(aceeasiCerere({ ...c, antet: { client: "TEST" } }, deLaServer)).toBe(false);
    expect(aceeasiCerere({ ...c, extrase: [{ ...c.extrase[0], sursa: "om" }] }, deLaServer)).toBe(false);
  });
  it("un câmp scos de om (era pe server, acum lipsește) pleacă", () => {
    expect(aceeasiCerere(c, { ...deLaServer, antet: { client: "TEST" } })).toBe(false);
  });
  it("ordinea dintr-o listă contează", () => expect(aceeasiCerere({ ...c, x: [1, 2] }, { ...deLaServer, x: [2, 1] })).toBe(false));
});
