/**
 * Setări › Liste de prețuri (plan v2, Faza 8, D24, D25): o filă pe material, tipul
 * ofertei, și lista ca tabel în care se scrie direct. „Salvează lista” face o
 * versiune nouă; ofertele salvate rămân cu prețurile lor. Marcajul și regulile
 * ciornei sunt în `web/liste-vizual.ts`, fără DOM.
 */
import { esc, type Ecran } from "./tip.js";
import { DESTINATII, type Destinatie } from "../../src/pricing/lists.js";
import { esteGoluri, type ListaDeScris, type ListaFirma, type VersiuneVeche } from "../../src/pricing/liste-firma.js";
import type { Sistem } from "../../src/pricing/types.js";
import { valideazaConlit, type ListaPeMp } from "../../src/pricing/conlit.js";
import { valideazaPirorock } from "../../src/pricing/pirorock.js";
import { CARD_CONLIT, CARD_PIROROCK, cardListaFoc, type DefinitieCard, type StareCardLista } from "../conlit-vizual.js";
import {
  adaugaRand, cardLista, ciornaDin, ciornaNoua, eNesalvata, esteListaFoc, filePreturi, listaDinCiorna, panouFaraLista, scrieInCiorna,
  type Ciorna, type FilaPreturi, type Tabel,
} from "../liste-vizual.js";
import {
  citesteConlit, citestePirorock, listeFirmei, modDate, scrieConlit, scriePirorock, scrieLista, versiuniLista,
} from "../date.js";
import { legaCelule, numarScris } from "../celula.js";
import { inlocuiesteSchimbat } from "../inlocuire.js";

/*
 * Ce e deschis și ce s-a scris stau în modul, nu în ecran: schimbarea unui coleg
 * redesenează pagina, iar trecerea pe alt material sau pe altă filă din Setări
 * nu are voie să piardă prețurile scrise și nesalvate.
 */
let ales: FilaPreturi = "elastomer";
let dest: Destinatie = "rezidential";
const ciorne = new Map<string, Ciorna>();
let pazit = false;

const nouId = (): string => crypto.randomUUID();

/** Închiderea paginii cu prețuri nesalvate întreabă întâi: ciornele nu trec de reîncărcare. */
function pazesteCiornele(): void {
  if (pazit) return;
  pazit = true;
  window.addEventListener("beforeunload", (e) => { if ([...ciorne.values()].some(eNesalvata)) e.preventDefault(); });
}

export const ecran: Ecran = {
  id: "preturi",
  titlu: "Liste de prețuri",
  subtitlu: "Prețurile firmei, pe material și pe tip de ofertă. Scrii direct în tabel, apoi salvezi lista.",
  render(root) {
    pazesteCiornele();
    root.innerHTML = `<div class="imp liste-pagina"><div id="liste-file"></div><div id="liste-corp"></div><div id="conlit"></div><div id="pirorock"></div></div>`;
    const file = root.querySelector<HTMLElement>("#liste-file")!;
    const corp = root.querySelector<HTMLElement>("#liste-corp")!;
    const conlit = root.querySelector<HTMLElement>("#conlit")!;
    const pirorock = root.querySelector<HTMLElement>("#pirorock")!;
    const poate = modDate() === "server";
    let eroare = "";
    let info = "";
    let salveaza = false;
    /** Lipsă = panoul „Versiunile” e închis; null = se aduc. */
    let versiuni: VersiuneVeche[] | null | undefined;
    let desenari = 0;

    // Închiderile la foc au o singură listă, oricare ar fi tipul ofertei.
    const tip = (): Destinatie => (ales === "goluri_foc" ? "rezidential" : dest);
    const cheie = (): string => `${ales}|${tip()}`;
    const activa = (k = cheie()): ListaFirma | undefined => listeFirmei().find((l) => `${l.sistem}|${l.destinatie}` === k);

    /** Ciorna listei deschise. Neatinsă, urmează lista activă; cu prețuri scrise, rămâne până le salvează omul. */
    const ciorna = (): Ciorna | undefined => {
      const l = activa();
      const c = ciorne.get(cheie());
      if (c && (eNesalvata(c) || (l && c.baza === l.versiune))) return c;
      if (!l) return undefined;
      const noua = ciornaDin(l, nouId());
      ciorne.set(cheie(), noua);
      return noua;
    };

    const deseneaza = (): void => {
      desenari++;
      inlocuiesteSchimbat(file, filePreturi(ales, dest, new Set([...ciorne].filter(([, c]) => eNesalvata(c)).map(([k]) => k))));
      conlit.hidden = ales !== "conlit";
      pirorock.hidden = ales !== "pirorock";
      corp.hidden = esteListaFoc(ales);
      if (esteListaFoc(ales)) return;
      const c = ciorna();
      inlocuiesteSchimbat(corp, c
        ? cardLista({ sistem: ales, dest: tip(), lista: activa(), ciorna: c, poate, salveaza, eroare, info, versiuni })
        : panouFaraLista(ales, dest, DESTINATII.filter((d) => activa(`${ales}|${d}`)), poate));
    };

    const curata = (): void => { eroare = ""; info = ""; versiuni = undefined; };
    /** Mesajul e jos, lângă „Salvează”: pe un tabel lung, omul n-ar vedea de ce n-a mers. */
    const arataEroarea = (m: string): void => {
      eroare = m;
      deseneaza();
      corp.querySelector('[role="alert"]')?.scrollIntoView({ block: "nearest" });
    };

    const aduVersiunile = async (): Promise<void> => {
      if (esteListaFoc(ales)) return;
      const k = cheie();
      const asteptate = versiuni = null;
      deseneaza();
      try {
        const v = await versiuniLista(ales, tip());
        // Între timp omul a închis panoul sau a trecut pe alt material.
        if (k !== cheie() || versiuni !== asteptate) return;
        versiuni = v;
        deseneaza();
      } catch (e) {
        if (k !== cheie()) return;
        versiuni = undefined;
        arataEroarea(e instanceof Error ? e.message : String(e));
      }
    };

    const trimite = async (x: ListaDeScris, bine: string): Promise<void> => {
      if (esteListaFoc(ales) || salveaza) return;
      const k = cheie();
      const c = ciorne.get(k);
      curata();
      salveaza = true;
      deseneaza();
      const refuz = await scrieLista(ales, tip(), x);
      salveaza = false;
      if (refuz === null && c && ciorne.get(k) === c) {
        const l = activa(k);
        // Ce a mai scris omul cât se salva rămâne, peste versiunea lui abia salvată.
        if (c.id !== x.id && "continut" in x && l) ciorne.set(k, { ...ciornaDin(l, c.id), valori: c.valori, randuri: c.randuri });
        else ciorne.delete(k);
      }
      if (k !== cheie()) { deseneaza(); return; }
      if (refuz !== null) { arataEroarea(refuz); return; }
      info = bine;
      deseneaza();
    };

    legaCelule(corp, {
      scrie: (el, peLoc) => {
        const c = ciorna();
        const k = el.dataset["k"];
        if (!c || !k || !(el instanceof HTMLInputElement)) return false;
        const r = scrieInCiorna(c, k, el.value, nouId);
        if (typeof r === "object") {
          if (peLoc) return false;
          eroare = r.problema;
          return true;
        }
        if (r === "neschimbat" && !eroare) return false;
        eroare = "";
        info = "";
        return true;
      },
      deseneaza,
      desenari: () => desenari,
    });

    corp.addEventListener("submit", (e) => {
      const f = (e.target as HTMLElement).closest<HTMLFormElement>("form[data-adauga]");
      const c = ciorna();
      if (!f || !c) return;
      e.preventDefault();
      const caseta = f.querySelector<HTMLInputElement>("input")!;
      const problema = adaugaRand(c, f.dataset["adauga"] as Tabel, caseta.value);
      if (problema) { arataEroarea(problema); return; }
      caseta.value = "";
      eroare = "";
      deseneaza();
    });

    root.querySelector(".liste-pagina")!.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
      if (!b || conlit.contains(b) || pirorock.contains(b)) return;
      switch (b.dataset["act"]) {
        case "material": ales = b.dataset["material"] as FilaPreturi; curata(); break;
        case "tip": dest = b.dataset["dest"] as Destinatie; curata(); break;
        case "lista-noua": {
          const sursa = activa(`${ales}|${b.dataset["din"]}`)?.continut;
          if (!sursa || esteGoluri(sursa)) return;
          ciorne.set(cheie(), ciornaNoua(sursa, dest, b.dataset["goala"] === "da", nouId()));
          curata();
          break;
        }
        case "renunta": case "ia-noua": ciorne.delete(cheie()); curata(); break;
        case "versiuni":
          if (versiuni === undefined) { void aduVersiunile(); return; }
          versiuni = undefined;
          break;
        case "pune-la-loc":
          void trimite({ id: nouId(), baza: activa()?.versiune ?? null, versiune: b.dataset["versiune"]! },
            "Prețurile vechi sunt la loc. Cererile noi și cele redeschise le folosesc.");
          return;
        case "salveaza": {
          const c = ciorne.get(cheie());
          if (!c || esteListaFoc(ales)) return;
          const r = listaDinCiorna(c, ales, tip());
          if ("problema" in r) { arataEroarea(r.problema); return; }
          void trimite({ id: c.id, baza: c.baza, continut: r.lista }, "Lista e salvată. Cererile noi și cele redeschise o folosesc.");
          return;
        }
        default: return;
      }
      deseneaza();
    });

    deseneaza();
    void montezaListaFoc(conlit, CARD_CONLIT, citesteConlit, scrieConlit, valideazaConlit);
    void montezaListaFoc(pirorock, CARD_PIROROCK, citestePirorock, scriePirorock, valideazaPirorock);
  },
};

/**
 * Listele de protecție la foc (Conlit pe clasă, Etapa 2, N7; Pirorock pe
 * grosime, 22 decembrie 2026): se citesc de pe server, se schimbă pe loc. O
 * schimbare e o versiune nouă (ofertele salvate rămân cu prețurile lor).
 */
async function montezaListaFoc<K extends string>(
  loc: HTMLElement, d: DefinitieCard<K>, citeste: () => Promise<ListaPeMp<K>>,
  scrie: (l: ListaPeMp<K>) => Promise<string | null>, valideaza: (x: unknown) => string | null,
): Promise<void> {
  const st: StareCardLista<K> = { lista: await citeste(), editare: false, poateSchimba: modDate() === "server" };
  const deseneaza = (): void => { loc.innerHTML = cardListaFoc(d, st); };
  loc.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]")?.dataset["act"];
    if (act === `${d.id}-schimba`) { st.editare = true; delete st.eroare; delete st.info; deseneaza(); loc.querySelector<HTMLInputElement>("input")?.focus(); }
    if (act === `${d.id}-renunta`) { st.editare = false; delete st.eroare; deseneaza(); }
  });
  loc.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    const pret = (c: K): number | null => {
      const t = String(f.get(`${d.camp}${c}`) ?? "").trim();
      return t === "" ? null : numarScris(t) ?? NaN;
    };
    const pe_mp = Object.fromEntries(d.trepte.map((c) => [c, pret(c)])) as Record<K, number | null>;
    const noua: ListaPeMp<K> = { valabil: String(f.get("valabil") ?? ""), pe_mp };
    // La refuz se schimbă doar mesajul: ce a scris omul rămâne în casete.
    const arataEroarea = (m: string): void => {
      loc.querySelector('[role="alert"]')?.remove();
      loc.querySelector(".imp-formular-butoane")?.insertAdjacentHTML("beforebegin", `<p class="alerta" role="alert">${esc(m)}</p>`);
    };
    const problema = valideaza(noua);
    if (problema) { arataEroarea(problema); return; }
    const refuz = await scrie(noua);
    if (refuz) { arataEroarea(refuz); return; }
    st.lista = await citeste();
    st.editare = false;
    delete st.eroare;
    st.info = "Prețurile sunt salvate. Cererile deschise de acum le folosesc.";
    deseneaza();
  });
  deseneaza();
}
