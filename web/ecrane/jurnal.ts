/**
 * Istoric (21 octombrie 2026; „Cine a schimbat ce” până pe 22): jurnalul scrierilor, cele mai noi
 * întâi, câte 50, cu „Mai vechi”. Id-urile din jurnal se arată cu numele lor
 * (șantierul, comanda, cererea), când pagina le știe; altfel nu se arată deloc.
 * Aceeași faptă, de același om, una după alta, e un singur rând: cererea se
 * salvează singură la fiecare schimbare (29 decembrie 2026: 871 din 1.150 de rânduri).
 */
import { cate, esc, tabel, type Ecran } from "./tip.js";
import { citesteDepozit, citesteDosare, citesteJurnal, citestePlanuri, listeaza, modDate } from "../date.js";
import { NUME_LISTA, TIP } from "../liste-vizual.js";
import { DESTINATII } from "../../src/pricing/lists.js";
import { SISTEME_LISTE } from "../../src/pricing/liste-firma.js";
import type { RandJurnal } from "../../src/server/jurnal.js";

const cand = (iso: string): string => new Date(iso).toLocaleString("ro-RO", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest",
});

const PE_PAGINA = 50;

/** Numele a ce a atins rândul. Un id fără nume (șters între timp) nu spune nimic omului; un fișier își are numele în id. */
export function numeObiect(obiect: string | null, nume: ReadonlyMap<string, string>): string {
  if (!obiect) return "";
  const stiut = nume.get(obiect);
  if (stiut) return stiut;
  const fisier = /^\d{13}-(.+\.\w{2,5})$/.exec(obiect);
  if (fisier) return `cererea ${fisier[1]}`;
  return /\s/.test(obiect) ? obiect : "";
}

/** Rândurile la fel, una după alta, strânse în cel mai nou, cu numărul lor. */
export function strange(randuri: readonly RandJurnal[]): (RandJurnal & { ori: number })[] {
  const r: (RandJurnal & { ori: number })[] = [];
  for (const x of randuri) {
    const u = r.at(-1);
    if (u && u.cine === x.cine && u.actiune === x.actiune && u.obiect === x.obiect && cand(u.cand).split(",")[0] === cand(x.cand).split(",")[0]) u.ori++;
    else r.push({ ...x, ori: 1 });
  }
  return r;
}

export const ecran: Ecran = {
  id: "jurnal",
  titlu: "Istoric",

  async render(root) {
    if (modDate() !== "server") {
      root.innerHTML = `<section class="imp-card"><p class="hint" style="margin:0">Pe linkul demo nu există jurnal: datele stau în acest browser.</p></section>`;
      return;
    }
    // Numele a ce a atins fiecare rând, din ce știe deja pagina.
    const nume = new Map<string, string>();
    for (const p of citestePlanuri()) nume.set(p.id, `șantierul ${p.denumire}`);
    const dep = citesteDepozit();
    for (const c of dep.comenzi ?? []) nume.set(c.id, `comanda ${c.furnizor}`);
    for (const n of dep.necesare) nume.set(n.id, `lista ${n.obiectiv || n.fisier}`);
    for (const b of citesteDosare()?.beneficiari ?? []) nume.set(b.id, `beneficiarul ${b.denumire}`);
    for (const d of citesteDosare()?.dosare ?? []) nume.set(d.id, `dosarul ${d.nume}`);
    for (const c of await listeaza()) nume.set(c.id, `cererea ${c.nume}`);
    // Listele de prețuri n-au id al lor în jurnal, ci „material/tip” (plan v2, Faza 8).
    for (const s of SISTEME_LISTE) {
      for (const d of DESTINATII) nume.set(`${s}/${d}`, s === "goluri_foc" ? NUME_LISTA[s] : `${NUME_LISTA[s]}, ${TIP[d].toLowerCase()}`);
    }

    let randuri: RandJurnal[] = [];
    let maiSunt = true;
    let catAratam = PE_PAGINA;
    const deseneaza = (): void => {
      const toate = strange(randuri);
      root.innerHTML = randuri.length === 0
        ? `<div class="imp"><section class="imp-card"><p class="hint" style="margin:0">Nimic scris încă.</p></section></div>`
        : `<div class="imp"><section class="imp-card">${tabel(["Când", "Cine", "Ce a făcut"], toate.slice(0, catAratam).map((r) => { const ce = numeObiect(r.obiect, nume); return `<tr>
            <td class="fix">${esc(cand(r.cand))}</td><td>${esc(r.cine)}</td>
            <td>${esc(r.actiune)}${r.ori > 1 ? ` <span class="hint">de ${cate(r.ori, "ori")}</span>` : ""}${ce ? `<br><span class="hint">${esc(ce)}</span>` : ""}</td>
          </tr>`; }), ["", "", ""])}
          ${maiSunt || toate.length > catAratam ? `<div class="imp-formular-butoane"><button type="button" class="secundar" id="mai-vechi">Mai vechi</button></div>` : ""}</section></div>`;
      root.querySelector("#mai-vechi")?.addEventListener("click", () => {
        catAratam += PE_PAGINA;
        if (maiSunt && strange(randuri).length < catAratam) void incarca(); else deseneaza();
      });
    };
    const incarca = async (): Promise<void> => {
      const noi = await citesteJurnal(randuri.at(-1)?.cand);
      randuri = [...randuri, ...noi];
      maiSunt = noi.length === 200;
      deseneaza();
    };
    await incarca();
  },
};
