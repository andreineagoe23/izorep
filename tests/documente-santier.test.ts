/**
 * Istoricul facturilor pe fila Materiale a lucrării și „Șterge factura” (23 decembrie 2026): Adrian a trecut o
 * factură greșită și voia s-o poată scoate, cu marfa ei, și să vadă ce s-a trecut pe șantier.
 */
import { describe, expect, it } from "vitest";
import {
  anulareReceptie, deComandatSantier, intrariDinReceptie, receptiiPeComanda, stareComanda, type Comanda,
} from "../src/stoc/comenzi.js";
import { facturaDejaTrecuta, receptieDinFactura, valideazaFactura, type FacturaDirecta } from "../src/stoc/factura-directa.js";
import { comandaDeAnulat, documenteSantier, eDinFactura } from "../src/stoc/documente-santier.js";
import { articolDin, cheieBaza, type Miscare } from "../src/stoc/registru.js";
import { materialManual } from "../src/stoc/necesar.js";

const contor = (p: string): (() => string) => { let i = 0; return () => `${p}${String(++i).padStart(3, "0")}`; };
const nume = { loc: (d: string) => d, articol: () => "cochilie" };
const fara = new Set<string>();
const cochilie = articolDin({ sistem: "vata_minerala", categorie: "tub", grosime_mm: 40, rand: 60 });

function factura(peste: Partial<FacturaDirecta> = {}): FacturaDirecta {
  return {
    id: "fd-1", creat: "2026-12-22T09:00:00.000Z", santier: "S-1", spre: "S-1", firma: "RADOIA ISOLIRUNG SRL",
    furnizor: "Isoline", document: { tip: "factura", serie: "DM", numar: "0261", data: "2026-12-21" }, curs: 5,
    linii: [{ id: "l1", articol: cochilie, cantitate: 100, pret: { valoare: 20, moneda: "RON" } }],
    ...peste,
  };
}

/** Ce face `treceFacturaDirecta`: comanda din factură și intrările ei. */
function trece(f: FacturaDirecta, miscari: Miscare[], id: () => string): { c: Comanda; miscari: Miscare[] } {
  const r = receptieDinFactura(f);
  return { c: r.comanda, miscari: [...miscari, ...intrariDinReceptie(r, id, f.creat)] };
}

describe("facturile și avizele șantierului", () => {
  it("câte un rând pe document, cu valoarea în lei, cel mai nou sus; doar comenzile șantierului", () => {
    const id = contor("m");
    const a = trece(factura(), [], id);
    const b = trece(factura({ id: "fd-2", creat: "2026-12-22T10:00:00.000Z", document: { tip: "factura", numar: "77", data: "2026-12-22" } }), a.miscari, id);
    const alta = trece(factura({ id: "fd-3", santier: "S-2", spre: "S-2", document: { tip: "factura", numar: "9", data: "2026-12-22" } }), b.miscari, id);
    const docs = documenteSantier("S-1", [a.c, b.c, alta.c], alta.miscari,
      [{ id: "doc-1", comanda: "fd-1", tip: "factura", numar: "DM 261", nume: "factura.pdf" }]);
    expect(docs.map((d) => d.document.numar)).toEqual(["77", "0261"]);
    expect(docs[1]!.valoare).toEqual({ eur: 400, lei: 2000 });
    expect(docs[1]!.atasat?.id).toBe("doc-1");
    expect(docs.every((d) => d.activ && d.dinFactura)).toBe(true);
  });

  it("ștearsă: rămâne în istoric, cu data; materialul revine la „Lipsește”; comanda din factură se anulează", () => {
    const id = contor("m");
    const { c, miscari } = trece(factura(), [], id);
    const necesar = [materialManual("vata_minerala", 40, 60, 100, "x")];
    expect(cheieBaza(articolDin(necesar[0]!))).toBe(cheieBaza(cochilie));
    expect(deComandatSantier(necesar, miscari, [c], "S-1")[0]!.ramas).toBe(0);

    const [r] = receptiiPeComanda(c, miscari);
    const st = anulareReceptie(c, miscari, r!.cheie, id, "2026-12-23T08:00:00.000Z", fara, nume);
    if (typeof st === "string") throw new Error(st);
    const dupa = [...miscari, ...st];
    const [d] = documenteSantier("S-1", [c], dupa);
    expect([d!.activ, d!.anulat]).toEqual([false, "2026-12-23T08:00:00.000Z"]);

    // Comanda din factură, fără nimic primit, ar fi „comandat, vine”: de aceea se anulează.
    expect(stareComanda(c, dupa)).toBe("trimisa");
    expect(comandaDeAnulat(c, dupa)).toBe(true);
    const anulata = { ...c, anulata: "2026-12-23T08:00:00.000Z" };
    const rand = deComandatSantier(necesar, dupa, [anulata], "S-1")[0]!;
    expect([rand.adus, rand.comandat, rand.ramas]).toEqual([0, 0, 100]);
    expect(comandaDeAnulat(anulata, dupa)).toBe(false);

    // Aceeași factură se poate trece din nou.
    expect(facturaDejaTrecuta(dupa, "Isoline", factura().document)).toBeNull();
    expect(valideazaFactura(factura({ id: "fd-9" }), dupa)).toBeNull();
    const din = trece(factura({ id: "fd-9" }), dupa, id);
    expect(deComandatSantier(necesar, din.miscari, [anulata, din.c], "S-1")[0]!.ramas).toBe(0);
    expect(documenteSantier("S-1", [anulata, din.c], din.miscari).map((x) => x.activ)).toEqual([true, false]);
  });

  it("pe o comandă reală (din necesar) ștergerea lasă comanda deschisă", () => {
    const id = contor("m");
    const c: Comanda = {
      id: "C-1", creat: "2026-12-01T00:00:00.000Z", furnizor: "Isoline", firma: "RADOIA ISOLIRUNG SRL", santier: "S-1", spre: "S-1",
      linii: [{ id: "l1", articol: cochilie, cantitate: 100 }], trimisa: "2026-12-01T00:00:00.000Z",
    };
    const miscari = intrariDinReceptie({ comanda: c, document: { tip: "aviz", numar: "5", data: "2026-12-02" }, linii: [{ linie: "l1", cantitate: 100 }] },
      id, "2026-12-02T00:00:00.000Z");
    expect(eDinFactura(c, miscari)).toBe(false);
    const st = anulareReceptie(c, miscari, receptiiPeComanda(c, miscari)[0]!.cheie, id, "2026-12-03T00:00:00.000Z", fara, nume);
    if (typeof st === "string") throw new Error(st);
    expect(comandaDeAnulat(c, [...miscari, ...st])).toBe(false);
    const [d] = documenteSantier("S-1", [c], [...miscari, ...st]);
    expect([d!.document.tip, d!.activ, d!.dinFactura, d!.valoare]).toEqual(["aviz", false, false, undefined]);
  });

  it("marfa consumată: ștergerea e refuzată, documentul rămâne activ", () => {
    const id = contor("m");
    const { c, miscari } = trece(factura(), [], id);
    const consum: Miscare = { id: "z1", data: "2026-12-22T12:00:00.000Z", tip: "consum", articol: cochilie, cantitate: 30, din: "S-1" };
    const toate = [...miscari, consum];
    const st = anulareReceptie(c, toate, receptiiPeComanda(c, toate)[0]!.cheie, id, "2026-12-23T00:00:00.000Z", fara, nume);
    expect(typeof st).toBe("string");
    expect(documenteSantier("S-1", [c], toate)[0]!.activ).toBe(true);
  });
});
