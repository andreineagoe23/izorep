/**
 * `schimbatDeOm` (web/inlocuire.ts): ce ține un ecran „în lucru”. Reparat în
 * `0a58252` fără test: o listă neatinsă, fără opțiune `selected`, părea schimbată de
 * om, deci pe Comenzi și „Trecut de mână” venea banda colegului în locul redesenării.
 *
 * Suita n-are DOM: funcția citește doar clasa elementului și câteva proprietăți,
 * deci ajung niște clase cu aceleași nume.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schimbatDeOm } from "../web/inlocuire.js";

class Baza { constructor(p: object) { Object.assign(this, p); } }
class Lista extends Baza {}
class Caseta extends Baza {}
class Text extends Baza {}

beforeAll(() => {
  vi.stubGlobal("HTMLSelectElement", Lista);
  vi.stubGlobal("HTMLInputElement", Caseta);
  vi.stubGlobal("HTMLTextAreaElement", Text);
});
afterAll(() => { vi.unstubAllGlobals(); });

const schimbat = (el: object): boolean => schimbatDeOm(el as Element);
/** `implicite`: opțiunile cu `selected` în marcaj; `alese`: cele alese acum. */
const lista = (n: number, implicite: number[], alese: number[], p: object = {}): Lista => new Lista({
  multiple: false, size: 0, selectedIndex: alese[0] ?? -1,
  options: Array.from({ length: n }, (_, i) => ({ defaultSelected: implicite.includes(i), selected: alese.includes(i) })), ...p,
});
const caseta = (p: object): Caseta => new Caseta({ type: "text", value: "", defaultValue: "", checked: false, defaultChecked: false, ...p });

describe("schimbatDeOm", () => {
  it("lista fără opțiune `selected`: prima, aleasă singură, nu e o schimbare; alta e", () => {
    expect(schimbat(lista(3, [], [0]))).toBe(false);
    expect(schimbat(lista(3, [], [2]))).toBe(true);
  });

  it("lista cu opțiune `selected`: schimbată doar cu alta, și când omul o alege pe prima", () => {
    expect(schimbat(lista(3, [1], [1]))).toBe(false);
    expect(schimbat(lista(3, [1], [0]))).toBe(true);
  });

  it("lista goală, cea pe mai multe rânduri și cea cu mai multe alegeri", () => {
    expect(schimbat(lista(0, [], []))).toBe(false);
    expect(schimbat(lista(3, [], [], { size: 4 }))).toBe(false);
    expect(schimbat(lista(3, [], [0], { size: 4 }))).toBe(true);
    expect(schimbat(lista(3, [0, 2], [0, 2], { multiple: true }))).toBe(false);
    expect(schimbat(lista(3, [0, 2], [0], { multiple: true }))).toBe(true);
  });

  it("casetele: valoarea scrisă, bifa; fișierul și câmpul ascuns nu se numără", () => {
    expect(schimbat(caseta({ value: "12", defaultValue: "12" }))).toBe(false);
    expect(schimbat(caseta({ value: "12,5", defaultValue: "12" }))).toBe(true);
    expect(schimbat(caseta({ type: "checkbox", checked: true }))).toBe(true);
    expect(schimbat(caseta({ type: "checkbox", checked: true, defaultChecked: true, value: "x" }))).toBe(false);
    expect(schimbat(caseta({ type: "hidden", value: "x" }))).toBe(false);
    expect(schimbat(caseta({ type: "file", value: "C:\\fakepath\\a.xlsx" }))).toBe(false);
  });

  it("textul lung; restul elementelor nu se schimbă de om", () => {
    expect(schimbat(new Text({ value: "a", defaultValue: "" }))).toBe(true);
    expect(schimbat(new Text({ value: "a", defaultValue: "a" }))).toBe(false);
    expect(schimbat({})).toBe(false);
  });
});
