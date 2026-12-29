/** Istoricul din Setări: ce se vede dintr-un rând al jurnalului (29 decembrie 2026). */
import { describe, expect, it } from "vitest";
import { numeObiect, strange } from "../web/ecrane/jurnal.js";
import type { RandJurnal } from "../src/server/jurnal.js";

const rand = (r: Partial<RandJurnal>): RandJurnal =>
  ({ cand: "2026-12-22T10:00:00.000Z", cine: "Tehnic", actiune: "a salvat cererea", obiect: "c1", ...r }) as RandJurnal;

describe("istoricul", () => {
  it("id-ul se arată cu numele lui; unul necunoscut nu se arată", () => {
    const nume = new Map([["c1", "cererea Hala.xlsx"]]);
    expect(numeObiect("c1", nume)).toBe("cererea Hala.xlsx");
    expect(numeObiect("6f1c2a34-0000-4000-8000-000000000000", nume)).toBe("");
    expect(numeObiect("1766400000000-LISTA BOQ.xlsx", nume)).toBe("cererea LISTA BOQ.xlsx");
    expect(numeObiect(null, nume)).toBe("");
  });

  it("aceeași faptă, una după alta, în aceeași zi, e un singur rând", () => {
    const r = strange([rand({}), rand({}), rand({ obiect: "c2" }), rand({}), rand({ cand: "2026-12-21T10:00:00.000Z" })]);
    expect(r.map((x) => [x.obiect, x.ori])).toEqual([["c1", 2], ["c2", 1], ["c1", 1], ["c1", 1]]);
  });
});
