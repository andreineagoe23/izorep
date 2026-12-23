/**
 * Unde stau datele: pe server (Faza 3, 9 octombrie 2026) sau, pe linkul demo de
 * pe GitHub Pages, in browser, ca pana acum.
 *
 * Ecranele citesc sincron (`citestePlanuri()`, `citesteDepozit()`) si scriu
 * starea intreaga (`scriePlanuri(planuri)`), ca pe vremea lui `localStorage`.
 * Pe server, modulul tine o copie in memorie, luata la fiecare schimbare de
 * ecran (`reimprospateaza`), iar o scriere se compara cu copia si pleaca la
 * server doar ce s-a schimbat: o miscare noua, o situatie, un necesar. Asa
 * ecranele nu s-au rescris, iar ce face un coleg pe alt calculator se vede la
 * urmatoarea schimbare de ecran.
 *
 * Scrierile pleaca intr-o coada, una dupa alta (santierul inaintea situatiei
 * lui). Una refuzata de server (de exemplu, planul unui santier cu situatii)
 * se spune pe ecran (`laEroare`), iar copia se reia de pe server si ecranul se
 * deseneaza din nou (`laReimprospatare`). Pana atunci scrierile se opresc:
 * ecranul tine inca lista veche, iar ce lipseste din ea fata de copia noua
 * (situatia scrisa de un coleg) ar pleca la server ca stergere.
 *
 * Modul se alege la pornire: `/api/stare` raspunde → server; nu exista → browser.
 * `VITE_DATE=server` la build il impune: o aplicatie de productie cu serverul
 * picat nu trebuie sa scrie pe tacute in browser.
 */
import type { CursBnr } from "../src/server/curs.js";
import type { Eu, Stare, DateComune, CererePeFir, Mutare, RezultatMutare, OfertaSalvata } from "../src/server/contract.js";
import type { RandJurnal } from "../src/server/jurnal.js";
import type { Eveniment } from "../src/server/evenimente.js";
import { CONLIT_IMPLICIT, type ListaConlit } from "../src/pricing/conlit.js";
import { PIROROCK_IMPLICIT, type ListaPirorock } from "../src/pricing/pirorock.js";
import { instaleazaCatalog, type Destinatie } from "../src/pricing/lists.js";
import {
  catalogDin, listeDePornire, type ListaDeScris, type ListaFirma, type ListeFirma, type VersiuneVeche,
} from "../src/pricing/liste-firma.js";
import type { Sistem } from "../src/pricing/types.js";
import {
  aprobaSituatia, cuPozitiePeste, eAprobata, faraAprobare, inapoiLaDeTrimis, opresteSituatiaNoua, valideazaSituatie, type PlanSantier, type PozitieNoua, type Situatie,
} from "../src/lucrari/situatii.js";
import type { Miscare } from "../src/stoc/registru.js";
import {
  anulareReceptie, inlocuiesteCuFactura, intrariDinReceptie, returLaFurnizor, valideazaReceptie, valideazaRetur,
  type Comanda, type DocumentAtasat, type Factura, type NumeAnulare, type Receptie, type ReceptiePeComanda, type Retur,
} from "../src/stoc/comenzi.js";
import { cuLocuriCurate } from "../src/lucrari/locuri.js";
import { receptieDinFactura, valideazaFactura, type FacturaDirecta } from "../src/stoc/factura-directa.js";
import { anuleazaConsumSituatie, consumDinSituatie } from "../src/stoc/consum.js";
import {
  ajustariInventar, intrareDePornire, valideazaInventar, type Inventar, type Pornire,
} from "../src/stoc/inventar.js";
import { miscariInchidere, valideazaInchidere, type RestNumarat } from "../src/lucrari/inchidere.js";
import { FARA_DOSARE, problemaFisier, type LegaturaDocument, type RezultatPastrare, type StareDosare } from "../src/lucrari/dosare.js";
import { micsoreazaPoza } from "./imagine.js";
import * as dep from "./depozit-local.js";
import * as luc from "./lucrari-local.js";
import * as of from "./oferte-local.js";
import * as ist from "./istoric.js";
import type { CerereOferta } from "./oferta.js";
import { aceeasiCerere } from "./cerere-neschimbata.js";
import { ceSeSterge, faraStergere, rezumatStergere, type TintaStergere } from "./stergere.js";

export type Mod = "browser" | "server";

let mod: Mod = "browser";
let stare: Stare | null = null;
let copie: DateComune = { planuri: [], depozit: { miscari: [], necesare: [] }, oferte: {} };
/** Cererile al caror fisier e deja pe server: la salvare pleaca doar lucrul omului. */
const cuFisier = new Set<string>();
let coada: Promise<void> = Promise.resolve();
let ascultaEroare: (mesaj: string) => void = (m) => console.error(m);
let ascultaReimprospatare: () => void = () => undefined;
/** Copia s-a luat din nou dupa un refuz, iar ecranul inca n-a citit-o. */
let invechit = false;
/**
 * Versiunile citite de pe server (21 octombrie 2026): salvarea le trimite
 * înapoi, iar serverul refuză (409) o salvare peste a unui coleg. Se citesc la
 * trimitere, după răspunsul salvării de dinainte, deci propriile salvări una
 * după alta nu se refuză între ele.
 */
const versiuniCereri = new Map<string, number>();
/** Cererea cum e pe server, după ultima citire sau salvare: neschimbată, nu mai pleacă (`aceeasiCerere`). */
const cereriSalvate = new Map<string, object>();
const versiuniNecesar = new Map<string, number>();
/** Cererile refuzate ca schimbate de un coleg: nu mai pleacă nimic până se redeschid. */
const conflicte = new Set<string>();
let ascultaNeautentificat: () => void = () => undefined;

export const modDate = (): Mod => mod;
/** Firma servita, cand datele stau pe server. */
export const firmaServita = (): string | null => stare?.firma ?? null;
export const laEroare = (f: (mesaj: string) => void): void => { ascultaEroare = f; };
/** Serverul a spus 401: sesiunea s-a încheiat (expirată, ieșit din alt tab). Pagina arată intrarea. */
export const laNeautentificat = (f: () => void): void => { ascultaNeautentificat = f; };
/** Omul intrat; null = nimeni (sau linkul demo). */
export const eu = (): Eu | null => stare?.eu ?? null;
export const laReimprospatare = (f: () => void): void => { ascultaReimprospatare = f; };

/* ------------------------------------------------------------- reteaua */

export class EroareServer extends Error {
  constructor(public status: number, mesaj: string) { super(mesaj); }
}

async function api<T>(cale: string, metoda = "GET", corp?: unknown): Promise<T> {
  const r = await fetch(cale, {
    method: metoda,
    credentials: "same-origin",
    headers: { "content-type": "application/json", "x-izorep": "1" },
    ...(corp !== undefined ? { body: JSON.stringify(corp) } : {}),
  });
  const text = await r.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* nu e JSON: nu e serverul nostru */ }
  if (!r.ok) {
    if (r.status === 401 && cale !== "/api/intrare") ascultaNeautentificat();
    const mesaj = (json as { eroare?: string } | null)?.eroare ?? `Nu a mers (cod ${r.status}). Încearcă din nou.`;
    throw new EroareServer(r.status, mesaj);
  }
  if (metoda !== "GET") scriseDeMine = true;
  return json as T;
}

/** O scriere, dupa cele de dinainte. Refuzata → mesaj pe ecran si copia de pe server. */
function trimite(f: () => Promise<unknown>): void {
  coada = coada.then(f).then(() => undefined, async (e: unknown) => {
    ascultaEroare(`Nu s-a salvat: ${e instanceof Error ? e.message : String(e)}`);
    try {
      copie = await api<DateComune>("/api/date");
      etagDate = null;
      invechit = true;
      ascultaReimprospatare();
    } catch { /* ramane copia locala */ }
  });
}

/* ------------------------------------------------------------- pornirea */

/** `browser`: nu exista server (linkul demo). `server`: datele stau pe server. */
export async function porneste(): Promise<Mod> {
  const impus = (import.meta as { env?: Record<string, string | undefined> }).env?.["VITE_DATE"];
  if (impus === "browser") return (mod = "browser");
  try {
    stare = await api<Stare>("/api/stare");
    mod = "server";
    // Fără cont intrat (sau cu parola temporară), datele nu se cer: pagina arată întâi intrarea.
    if (stare.eu && !stare.eu.parolaTemporara) await reimprospateaza();
    return "server";
  } catch {
    if (impus === "server") throw new Error("Serverul nu răspunde. Încearcă din nou peste câteva minute.");
    return (mod = "browser");
  }
}

/**
 * Cursul BNR al zilei, de aratat in antet (`src/server/curs.ts`) si, din plan
 * v2 Faza 3, ca propunere in caseta cursului unei oferte in lei. Pe
 * linkul demo sau cand BNR nu raspunde, null: antetul ramane fara curs.
 */
export async function cursBnr(): Promise<CursBnr | null> {
  if (mod !== "server") return null;
  try { return await api<CursBnr>("/api/curs"); } catch { return null; }
}

/** Amprenta copiei (`ETag`): neschimbată pe server, răspunsul e 304 și nu mai vine nimic (plan v2, Faza 2). */
let etagDate: string | null = null;

/**
 * De la ultima copie adusă: am scris noi (`scriseDeMine`) și poate a scris altcineva
 * (`poateStraine`: un mesaj al altei sesiuni, o legătură ruptă sau încă nedeschisă).
 * După scrierile noastre amprenta e veche și serverul trimite copia din nou; fără
 * scrieri străine, ea e ce ține deja pagina, deci nu e „un coleg a schimbat datele”
 * (găsit la proba Fazei 10: banda apărea după propria situație salvată).
 */
let scriseDeMine = false;
let poateStraine = true;
/** Legătura `/api/evenimente` e deschisă: doar atunci știm sigur că n-a scris altcineva. */
let ascultam = false;

/**
 * Copia de pe server, dupa ce au plecat scrierile in curs. Pe browser, nimic.
 * Întoarce dacă s-a schimbat ceva față de copia ținută.
 */
export async function reimprospateaza(): Promise<boolean> {
  if (mod !== "server") return false;
  await coada;
  const r = await fetch("/api/date", {
    credentials: "same-origin",
    headers: etagDate ? { "if-none-match": etagDate } : {},
  });
  if (r.status === 304) { invechit = false; return listeLaZi(); }
  if (!r.ok) {
    if (r.status === 401) ascultaNeautentificat();
    const j = await r.json().catch(() => null) as { eroare?: string } | null;
    throw new EroareServer(r.status, j?.eroare ?? `Nu a mers (cod ${r.status}). Încearcă din nou.`);
  }
  copie = await r.json() as DateComune;
  etagDate = r.headers.get("etag");
  for (const n of copie.depozit.necesare) if (n.versiune !== undefined) versiuniNecesar.set(n.id, n.versiune);
  invechit = false;
  const doarAleMele = ascultam && scriseDeMine && !poateStraine;
  scriseDeMine = false;
  poateStraine = false;
  const liste = await listeLaZi();
  return !doarAleMele || liste;
}

/* ---------------------------------------------------- listele de prețuri */

/** Listele firmei, cum le-a dat serverul ultima dată; null = cele de pornire (linkul demo). */
let listeAduse: ListeFirma | null = null;

/**
 * Listele instalate în motor sunt cele din bază (plan v2, Faza 8). Semnul lor vine
 * în `/api/date`, deci o listă schimbată de un coleg ajunge pe drumul obișnuit
 * (mesajul din `/api/evenimente`, navigarea, reconectarea). Se compară și la 304:
 * o aducere căzută se reia la următoarea verificare, nu rămâne pe prețurile vechi.
 */
async function listeLaZi(): Promise<boolean> {
  if (copie.liste === undefined || copie.liste === listeAduse?.semn) return false;
  await aduListele();
  return true;
}

async function aduListele(): Promise<void> {
  const r = await api<ListeFirma>("/api/liste");
  instaleazaCatalog(catalogDin(r.liste));
  listeAduse = r;
}

/** Listele active, cu versiunea fiecăreia. */
export const listeFirmei = (): ListaFirma[] => listeAduse?.liste ?? listeDePornire();

/** Prețuri noi pe o listă, sau o versiune pusă la loc. Null = salvat; altfel de ce nu. */
export async function scrieLista(sistem: Sistem, d: Destinatie, x: ListaDeScris): Promise<string | null> {
  if (mod !== "server") return "Listele de prețuri se schimbă doar în aplicația firmei, nu pe linkul demo.";
  try {
    await api(`/api/liste/${enc(sistem)}/${enc(d)}`, "PUT", x);
  } catch (e) {
    // Refuzată fiindcă a scris un coleg: lista lui se aduce acum, ca omul s-o poată vedea.
    if (e instanceof EroareServer && e.status === 409) await aduListele().catch(() => undefined);
    return e instanceof Error ? e.message : String(e);
  }
  // Salvată, dar neadusă (rețeaua a căzut între timp): o ia `listeLaZi`, la următoarea schimbare de ecran.
  await aduListele().catch(() => undefined);
  return null;
}

export const versiuniLista = (sistem: Sistem, d: Destinatie): Promise<VersiuneVeche[]> =>
  api<VersiuneVeche[]>(`/api/liste/${enc(sistem)}/${enc(d)}/versiuni`);

/**
 * Schimbările altora, pe loc (D27): `/api/evenimente`. `laSchimbare` primește
 * mesajul și dacă e al acestei pagini (propriile scrieri nu redesenează).
 * O legătură ruptă se reface singură; după o reconectare, `laReluare` (pagina
 * își ia datele, ca să nu-i scape ce s-a scris cât a fost ruptă).
 */
export function ascultaSchimbari(laSchimbare: (e: Eveniment, aMea: boolean) => void, laReluare: () => void): void {
  if (mod !== "server" || typeof EventSource === "undefined") return;
  let sesiuneaMea = "";
  let deschisaOData = false;
  let pauza = 2000;
  const deschide = (): void => {
    const es = new EventSource("/api/evenimente");
    es.addEventListener("eu", (m) => {
      sesiuneaMea = (JSON.parse((m as MessageEvent<string>).data) as { sesiune: string }).sesiune;
      pauza = 2000;
      // Cât legătura a lipsit, poate a scris cineva: copia următoare se socotește schimbată.
      if (deschisaOData) { poateStraine = true; laReluare(); }
      deschisaOData = true;
      ascultam = true;
    });
    es.addEventListener("schimbare", (m) => {
      const e = JSON.parse((m as MessageEvent<string>).data) as Eveniment;
      const aMea = e.sesiune === sesiuneaMea;
      if (!aMea) poateStraine = true;
      laSchimbare(e, aMea);
    });
    // EventSource se reface singur după o ruptură de rețea; după un refuz (401,
    // serverul repornit pe alt cod) se închide: atunci o deschidem noi, mai rar.
    es.onerror = () => {
      poateStraine = true;
      ascultam = false;
      if (es.readyState !== EventSource.CLOSED) return;
      if (!stare?.eu) return;
      setTimeout(deschide, pauza);
      pauza = Math.min(pauza * 2, 60_000);
    };
  };
  deschide();
}

/* ------------------------------------------------------------- contul */

/** Intrarea: null = a mers; altfel mesajul pentru om (parolă greșită, cont blocat, prea multe încercări). */
export async function intra(email: string, parola: string): Promise<string | null> {
  try {
    const r = await api<{ eu: Eu }>("/api/intrare", "POST", { email, parola });
    stare = { firma: stare?.firma ?? "", eu: r.eu };
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export async function iesi(): Promise<void> {
  try { await api("/api/iesire", "POST", {}); } catch { /* cookie-ul se șterge oricum la reîncărcare */ }
}

/** Parola nouă: null = schimbată; altfel de ce nu. */
export async function schimbaParola(veche: string, noua: string): Promise<string | null> {
  try {
    await api("/api/parola", "POST", { veche, noua });
    if (stare?.eu) stare = { ...stare, eu: { ...stare.eu, parolaTemporara: false } };
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Următorul număr liber de ofertă al firmei, dat de server; null pe linkul demo sau fără ofertă salvată. */
export async function urmatorulNumar(firma: string): Promise<string | null> {
  if (mod !== "server") return null;
  try { return (await api<{ numar: string | null }>(`/api/oferte/urmatorul?firma=${encodeURIComponent(firma)}`)).numar; } catch { return null; }
}

/** Istoricul (cine a schimbat ce): cele mai noi întâi, câte 200; `inainte` dă pagina următoare. */
export async function citesteJurnal(inainte?: string): Promise<RandJurnal[]> {
  return api<RandJurnal[]>(`/api/jurnal${inainte ? `?inainte=${encodeURIComponent(inainte)}` : ""}`);
}

/** Ecranul scrie dintr-o lista luata inainte de un refuz: nu pleaca nimic. */
function refuzaInvechit(): boolean {
  if (invechit) ascultaEroare("Un coleg a schimbat ceva între timp. Pagina s-a reîncărcat: fă din nou ultima modificare.");
  return invechit;
}

/* ------------------------------------------------- santierele (Lucrari) */

const clona = <T>(v: T): T => structuredClone(v);
const fara = (p: PlanSantier): Omit<PlanSantier, "situatii"> => {
  const { situatii: _s, ...rest } = p;
  return rest;
};
const acelasi = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const citestePlanuri = (): PlanSantier[] => (mod === "server" ? clona(copie.planuri) : luc.citestePlanuri());

export function scriePlanuri(planuri: PlanSantier[]): boolean {
  if (mod !== "server") return luc.scriePlanuri(planuri);
  if (refuzaInvechit()) return true;
  const vechi = new Map(copie.planuri.map((p) => [p.id, p]));
  for (const p of planuri) {
    const v = vechi.get(p.id);
    if (!v || !acelasi(fara(v), fara(p))) trimite(() => api(`/api/santiere/${enc(p.id)}`, "PUT", { ...p, situatii: [] }));
    const aveau = new Set((v?.situatii ?? []).map((s) => s.id));
    const au = new Set(p.situatii.map((s) => s.id));
    // Intai cele sterse (de la ultima), apoi cele noi (in ordine).
    for (const s of [...(v?.situatii ?? [])].reverse().filter((s) => !au.has(s.id))) {
      trimite(() => api(`/api/santiere/${enc(p.id)}/situatii/${s.nr}?id=${enc(s.id)}`, "DELETE"));
    }
    for (const s of p.situatii.filter((s: Situatie) => !aveau.has(s.id))) {
      trimite(() => api(`/api/santiere/${enc(p.id)}/situatii`, "POST", s));
    }
  }
  const raman = new Set(planuri.map((p) => p.id));
  for (const p of copie.planuri.filter((x) => !raman.has(x.id))) trimite(() => api(`/api/santiere/${enc(p.id)}`, "DELETE"));
  copie = { ...copie, planuri: clona(planuri) };
  return true;
}

/*
 * Situatiile (0020, 30 noiembrie 2026): salvata pleaca de trimis spre aprobare,
 * fara consum; se schimba cat nu e aprobata; la aprobare scrie consumul de
 * material (`consumDinSituatie`), iar stearsa il anuleaza cu storno. Operatii
 * proprii, nu diferenta de stare: pe server aprobarea si consumul intra in
 * aceeasi tranzactie, calculat acolo din baza, cu aceleasi id-uri ca aici; pe
 * linkul demo, aici, in browser.
 */
export function salveazaSituatie(planId: string, s: Situatie): { consum: number } | { eroare: string } {
  if (mod === "server" && refuzaInvechit()) return { consum: 0 };
  const planuri = citestePlanuri();
  const p = planuri.find((x) => x.id === planId);
  if (!p) return { eroare: "Șantierul nu mai există." };
  const opreste = opresteSituatiaNoua(p);
  if (opreste) return { eroare: opreste };
  const noua: Situatie = { ...cuLocuriCurate(s), stare: "de_trimis" };
  const toate = planuri.map((x) => (x.id === planId ? { ...p, situatii: [...p.situatii, noua] } : x));
  if (mod === "server") {
    copie = { ...copie, planuri: clona(toate) };
    trimite(() => api(`/api/santiere/${enc(planId)}/situatii`, "POST", noua));
    return { consum: 0 };
  }
  if (!luc.scriePlanuri(toate)) return { eroare: "Browserul nu permite salvarea: situația se pierde la reîncărcare." };
  return { consum: 0 };
}

/** Pune situația schimbată în planuri; pe server pleacă cererea dată. */
function inlocuiesteSituatia(planId: string, s: Situatie, cerere: () => Promise<unknown>): string | null {
  const planuri = citestePlanuri();
  const toate = planuri.map((x) => (x.id === planId ? { ...x, situatii: x.situatii.map((y) => (y.id === s.id ? s : y)) } : x));
  if (mod === "server") {
    copie = { ...copie, planuri: clona(toate) };
    trimite(cerere);
    return null;
  }
  return luc.scriePlanuri(toate) ? null : "Browserul nu permite salvarea: modificarea se pierde la reîncărcare.";
}

const situatiaDin = (planId: string, id: string): { p: PlanSantier; s: Situatie } | string => {
  const p = citestePlanuri().find((x) => x.id === planId);
  const s = p?.situatii.find((x) => x.id === id);
  if (!p || !s) return "Situația nu mai există.";
  if (eAprobata(s)) return `Situația nr. ${s.nr} e aprobată: nu se mai schimbă.`;
  return { p, s };
};

/**
 * Lista Conlit a firmei (Etapa 2, N7): pe server, cea activă din bază; pe linkul
 * demo, cea de pornire. Un server care nu răspunde acum: tot cea de pornire,
 * iar importul o spune în nota prețului („de pornire”).
 */
export async function citesteConlit(): Promise<ListaConlit> {
  if (mod !== "server") return CONLIT_IMPLICIT;
  try { return await api<ListaConlit>("/api/liste/conlit"); } catch { return CONLIT_IMPLICIT; }
}

/** Prețuri noi pe lista Conlit: versiune nouă pe server. Întoarce motivul refuzului, sau null. */
export async function scrieConlit(l: ListaConlit): Promise<string | null> {
  if (mod !== "server") return "Lista Conlit se schimbă doar în aplicația de pe server, nu pe linkul demo.";
  try { await api("/api/liste/conlit", "PUT", l); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
}

/** Lista Pirorock (plăcile Techrock, pe grosime): ca lista Conlit. Pornește goală. */
export async function citestePirorock(): Promise<ListaPirorock> {
  if (mod !== "server") return PIROROCK_IMPLICIT;
  try { return await api<ListaPirorock>("/api/liste/pirorock"); } catch { return PIROROCK_IMPLICIT; }
}

/** Prețuri noi pe lista Pirorock: versiune nouă pe server. Întoarce motivul refuzului, sau null. */
export async function scriePirorock(l: ListaPirorock): Promise<string | null> {
  if (mod !== "server") return "Lista Pirorock se schimbă doar în aplicația de pe server, nu pe linkul demo.";
  try { await api("/api/liste/pirorock", "PUT", l); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
}

/** O lucrare în plus față de ofertă, la sfârșitul planului (N11). Întoarce numărul ei, sau motivul. */
export function adaugaPozitiePeste(planId: string, x: PozitieNoua): number | string {
  if (mod === "server" && refuzaInvechit()) return "Pagina s-a reîncărcat: încearcă din nou.";
  const planuri = citestePlanuri();
  const p = planuri.find((y) => y.id === planId);
  if (!p) return "Șantierul nu mai există.";
  const nou = cuPozitiePeste(p, x);
  if (typeof nou === "string") return nou;
  const toate = planuri.map((y) => (y.id === planId ? nou : y));
  const nr = nou.pozitii.at(-1)!.nr;
  if (mod === "server") {
    copie = { ...copie, planuri: clona(toate) };
    trimite(() => api(`/api/santiere/${enc(planId)}/pozitii`, "POST", x));
    return nr;
  }
  return luc.scriePlanuri(toate) ? nr : "Browserul nu permite salvarea: poziția se pierde la reîncărcare.";
}

/** Cantitățile, locurile, data și nota unei situații neaprobate. */
export function schimbaSituatia(planId: string, x: Situatie): string | null {
  if (mod === "server" && refuzaInvechit()) return null;
  const g = situatiaDin(planId, x.id);
  if (typeof g === "string") return g;
  const { locuri: _vechi, ...faraLocuri } = g.s;
  const s: Situatie = cuLocuriCurate({ ...faraLocuri, cantitati: x.cantitati, data: x.data, ...(x.locuri ? { locuri: x.locuri } : {}) });
  if (x.nota) s.nota = x.nota; else delete s.nota;
  const problema = valideazaSituatie(g.p, s);
  if (problema) return problema;
  const corp = { id: s.id, data: s.data, cantitati: s.cantitati, locuri: s.locuri ?? {}, ...(s.nota ? { nota: s.nota } : {}) };
  return inlocuiesteSituatia(planId, s, () => api(`/api/santiere/${enc(planId)}/situatii/${s.nr}`, "PUT", corp));
}

/** A plecat la client spre aprobare. */
export function trimiteSituatia(planId: string, id: string): string | null {
  if (mod === "server" && refuzaInvechit()) return null;
  const g = situatiaDin(planId, id);
  if (typeof g === "string") return g;
  if (g.s.stare === "trimisa") return null;
  const cand = new Date().toISOString();
  const s: Situatie = { ...g.s, stare: "trimisa", trimisa: cand };
  return inlocuiesteSituatia(planId, s, () => api(`/api/santiere/${enc(planId)}/situatii/${s.nr}/trimisa`, "POST", { id, cand }));
}

/** Clientul a aprobat-o, cu cantitățile lui; scrie consumul. */
export function aprobaSituatiaPe(planId: string, id: string, cantitati: Record<number, number>): { consum: number } | { eroare: string } {
  if (mod === "server" && refuzaInvechit()) return { consum: 0 };
  const g = situatiaDin(planId, id);
  if (typeof g === "string") return { eroare: g };
  const cand = new Date().toISOString();
  const s = aprobaSituatia(g.p, id, cantitati, cand);
  if (typeof s === "string") return { eroare: s };
  const plan = { ...g.p, situatii: g.p.situatii.map((y) => (y.id === id ? s : y)) };
  const st = citesteDepozit();
  const necesar = st.necesare.find((n) => n.santier === planId);
  const consum = necesar ? consumDinSituatie(plan, necesar.materiale, st.miscari, s) : [];
  const toate = citestePlanuri().map((x) => (x.id === planId ? plan : x));
  if (mod === "server") {
    copie = { ...copie, planuri: clona(toate), depozit: { ...copie.depozit, miscari: [...copie.depozit.miscari, ...consum] } };
    trimite(() => api(`/api/santiere/${enc(planId)}/situatii/${s.nr}/aprobata`, "POST", { id, cand, cantitati: s.cantitati }));
    return { consum: consum.length };
  }
  if (!luc.scriePlanuri(toate)) return { eroare: "Browserul nu permite salvarea: aprobarea se pierde la reîncărcare." };
  dep.scrieDepozit({ ...dep.citesteDepozit(), miscari: [...st.miscari, ...consum] });
  return { consum: consum.length };
}

/** „Nu am trimis-o încă” (Faza 9): situația trimisă revine la „de trimis”. */
export function nuAmTrimisSituatia(planId: string, id: string): string | null {
  if (mod === "server" && refuzaInvechit()) return null;
  const p = citestePlanuri().find((x) => x.id === planId);
  if (!p) return "Situația nu mai există.";
  const s = inapoiLaDeTrimis(p, id);
  if (typeof s === "string") return s;
  return inlocuiesteSituatia(planId, s, () => api(`/api/santiere/${enc(planId)}/situatii/${s.nr}/netrimisa`, "POST", { id }));
}

/**
 * „Anulează aprobarea” (Faza 9): situația revine la „trimisă”, cu cantitățile
 * aprobate, iar consumul scris la aprobare se stornează. Serverul face același
 * calcul, în aceeași tranzacție, cu aceleași id-uri.
 */
export function anuleazaAprobarea(planId: string, id: string): string | null {
  if (mod === "server" && refuzaInvechit()) return null;
  const p = citestePlanuri().find((x) => x.id === planId);
  if (!p) return "Situația nu mai există.";
  const s = faraAprobare(p, id);
  if (typeof s === "string") return s;
  const toate = citestePlanuri().map((x) => (x.id === planId ? { ...x, situatii: x.situatii.map((y) => (y.id === id ? s : y)) } : x));
  const cand = new Date().toISOString();
  const st = citesteDepozit();
  const anulari = anuleazaConsumSituatie(s, st.miscari, cand, "aprobarea anulată");
  if (mod === "server") {
    copie = { ...copie, planuri: clona(toate), depozit: { ...copie.depozit, miscari: [...copie.depozit.miscari, ...anulari] } };
    trimite(() => api(`/api/santiere/${enc(planId)}/situatii/${s.nr}/neaprobata`, "POST", { id, cand }));
    return null;
  }
  if (!luc.scriePlanuri(toate)) return "Browserul nu permite salvarea: modificarea se pierde la reîncărcare.";
  dep.scrieDepozit({ ...dep.citesteDepozit(), miscari: [...st.miscari, ...anulari] });
  return null;
}

/** Scoate ultima situatie a santierului si anuleaza consumul ei. */
export function stergeUltimaSituatie(planId: string): string | null {
  if (mod === "server" && refuzaInvechit()) return null;
  const planuri = citestePlanuri();
  const p = planuri.find((x) => x.id === planId);
  const s = p?.situatii.at(-1);
  if (!p || !s) return null;
  const toate = planuri.map((x) => (x.id === planId ? { ...p, situatii: p.situatii.slice(0, -1) } : x));
  const st = citesteDepozit();
  const anulari = anuleazaConsumSituatie(s, st.miscari, new Date().toISOString());
  if (mod === "server") {
    copie = { ...copie, planuri: clona(toate), depozit: { ...copie.depozit, miscari: [...copie.depozit.miscari, ...anulari] } };
    trimite(() => api(`/api/santiere/${enc(planId)}/situatii/${s.nr}?id=${enc(s.id)}`, "DELETE"));
    return null;
  }
  if (!luc.scriePlanuri(toate)) return "Browserul nu permite salvarea: modificarea se pierde la reîncărcare.";
  dep.scrieDepozit({ ...dep.citesteDepozit(), miscari: [...st.miscari, ...anulari] });
  return null;
}

/**
 * Inchiderea santierului (Faza 7): o operatie, ca receptia. Miscarile se fac
 * aici, cu id-uri noi; serverul le recalculeaza din baza cu aceleasi id-uri si
 * inchide santierul in aceeasi tranzactie. Intoarce motivul refuzului, sau null.
 */
export function inchideSantier(id: string, inventar: RestNumarat[], nume?: (cheie: string) => string): string | null {
  const plan = citestePlanuri().find((p) => p.id === id);
  if (!plan) return "Șantierul nu mai există.";
  if (plan.inchis) return null;
  const asteapta = plan.situatii.find((s) => !eAprobata(s));
  if (asteapta) return `Situația nr. ${asteapta.nr} nu e aprobată de client: șantierul se închide după aprobare.`;
  const miscari = citesteDepozit().miscari;
  const inc = { santier: id, inventar };
  const gresit = valideazaInchidere(inc, miscari, nume);
  if (gresit) return gresit;
  const data = new Date().toISOString();
  const noi = miscariInchidere(inc, miscari, idNou, data);
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, ...noi] }));
  const planuri = citestePlanuri().map((p) => (p.id === id ? { ...p, inchis: data } : p));
  if (mod !== "server") { luc.scriePlanuri(planuri); return null; }
  copie = { ...copie, planuri: clona(planuri) };
  trimite(() => api(`/api/santiere/${enc(id)}/inchide`, "POST", { inventar, ids: noi.map((m) => m.id), data }));
  return null;
}

/**
 * Redeschide un santier inchis (planul v2, D23). Miscarile inchiderii raman:
 * materialul e unde a plecat, iar santierul porneste cu stocul gol.
 */
export function redeschideSantier(id: string): string | null {
  const plan = citestePlanuri().find((p) => p.id === id);
  if (!plan) return "Șantierul nu mai există.";
  if (!plan.inchis) return null;
  const planuri = citestePlanuri().map((p) => {
    if (p.id !== id) return p;
    const { inchis: _i, ...deschis } = p;
    return deschis;
  });
  if (mod !== "server") return luc.scriePlanuri(planuri) ? null : "Browserul nu permite salvarea: șantierul a rămas închis.";
  copie = { ...copie, planuri: clona(planuri) };
  trimite(() => api(`/api/santiere/${enc(id)}/redeschide`, "POST", { inchis: plan.inchis }));
  return null;
}

/* ------------------------------------------------------------- depozitul */

export const citesteDepozit = (): dep.StareDepozit => (mod === "server" ? clona(copie.depozit) : dep.citesteDepozit());

export function scrieDepozit(s: dep.StareDepozit): boolean {
  // Comenzile se schimba doar prin operatiile lor (mai jos), nu din lista ecranului.
  if (mod !== "server") return dep.scrieDepozit({ ...s, comenzi: dep.citesteDepozit().comenzi ?? [] });
  if (refuzaInvechit()) return true;
  const v = copie.depozit;
  const aveau = new Set(v.miscari.map((m) => m.id));
  // Datele de exemplu nu ajung pe server (ecranul nu le ofera acolo).
  for (const m of s.miscari.filter((x: Miscare) => !aveau.has(x.id) && !x.exemplu)) {
    trimite(() => api("/api/miscari", "POST", m));
  }
  const necVechi = new Map(v.necesare.map((n) => [n.id, n]));
  for (const n of s.necesare) {
    if (!acelasi(necVechi.get(n.id), n)) {
      trimite(async () => {
        const r = await api<{ versiune: number }>(`/api/necesare/${enc(n.id)}`, "PUT", { ...n, versiune: versiuniNecesar.get(n.id) ?? n.versiune });
        versiuniNecesar.set(n.id, r.versiune);
      });
    }
  }
  const raman = new Set(s.necesare.map((n) => n.id));
  for (const n of v.necesare.filter((x) => !raman.has(x.id))) trimite(() => api(`/api/necesare/${enc(n.id)}`, "DELETE"));
  const ambVechi = v.ambalaje ?? {};
  const ambNoi = s.ambalaje ?? {};
  for (const cheie of new Set([...Object.keys(ambVechi), ...Object.keys(ambNoi)])) {
    if (!acelasi(ambVechi[cheie], ambNoi[cheie])) {
      trimite(() => api("/api/ambalaje", "PUT", { cheie, ambalaj: ambNoi[cheie] ?? null }));
    }
  }
  const respVechi = v.responsabili ?? {};
  const respNoi = s.responsabili ?? {};
  for (const id of new Set([...Object.keys(respVechi), ...Object.keys(respNoi)])) {
    if ((respVechi[id] ?? "") !== (respNoi[id] ?? "")) {
      trimite(() => api(`/api/depozite/${enc(id)}`, "PUT", { responsabil: respNoi[id] ?? "" }));
    }
  }
  // Comenzile au operatiile lor (mai jos): o lista veche din ecran nu le rescrie.
  copie = { ...copie, depozit: clona({
    ...s, miscari: s.miscari.filter((m) => !m.exemplu), comenzi: copie.depozit.comenzi ?? [],
    ...(copie.depozit.documente ? { documente: copie.depozit.documente } : {}),
  }) };
  return true;
}

/* ------------------------------------------------------------- comenzile */

/*
 * Faza 4: comenzile au operatii proprii — scrie ciorna, trimite, anuleaza,
 * receptioneaza, trece factura —, nu diferenta de stare de la `scrieDepozit`
 * (de acolo venise bugul cu situatiile, 10 octombrie 2026). Fiecare operatie
 * schimba copia pe loc, ca ecranul sa se redeseneze imediat, si pleaca la
 * server in coada; refuzata, copia se reia de pe server.
 *
 * Intrarile receptiei au id-urile facute aici: serverul le recalculeaza din
 * comanda lui cu aceleasi id-uri, deci o receptie trimisa de doua ori nu se
 * dubleaza, iar copia si baza au aceleasi miscari.
 */

/** Starea depozitului cu o schimbare, oriunde ar sta datele. */
function schimbaDepozit(f: (s: dep.StareDepozit) => dep.StareDepozit): void {
  if (mod === "server") copie = { ...copie, depozit: f(clona(copie.depozit)) };
  else dep.scrieDepozit(f(dep.citesteDepozit()));
}

const comenziDin = (s: dep.StareDepozit): Comanda[] => s.comenzi ?? [];
const cuComanda = (s: dep.StareDepozit, c: Comanda): dep.StareDepozit =>
  ({ ...s, comenzi: [c, ...comenziDin(s).filter((x) => x.id !== c.id)] });
const gasita = (id: string): Comanda | undefined => comenziDin(citesteDepozit()).find((c) => c.id === id);

/** Ciorna noua sau schimbata. Trimisa nu se mai schimba (o spune si serverul). */
export function puneComanda(c: Comanda): string | null {
  const v = gasita(c.id);
  if (v?.trimisa || v?.anulata) return "Comanda a fost trimisă: nu se mai modifică.";
  schimbaDepozit((s) => cuComanda(s, c));
  if (mod === "server") trimite(() => api(`/api/comenzi/${enc(c.id)}`, "PUT", c));
  return null;
}

export function stergeComanda(id: string): string | null {
  if (gasita(id)?.trimisa) return "Comanda a fost trimisă: nu se șterge, se anulează.";
  schimbaDepozit((s) => ({ ...s, comenzi: comenziDin(s).filter((c) => c.id !== id) }));
  if (mod === "server") trimite(() => api(`/api/comenzi/${enc(id)}`, "DELETE"));
  return null;
}

export function trimiteComanda(id: string, cand = new Date().toISOString()): void {
  const c = gasita(id);
  if (!c || c.trimisa || c.anulata) return;
  schimbaDepozit((s) => cuComanda(s, { ...c, trimisa: cand }));
  if (mod === "server") trimite(() => api(`/api/comenzi/${enc(id)}/trimite`, "POST", { cand }));
}

export function anuleazaComanda(id: string, cand = new Date().toISOString()): void {
  const c = gasita(id);
  if (!c || c.anulata) return;
  schimbaDepozit((s) => cuComanda(s, { ...c, anulata: cand }));
  if (mod === "server") trimite(() => api(`/api/comenzi/${enc(id)}/anuleaza`, "POST", { cand }));
}

/** Receptia pe liniile comenzii. Intoarce motivul refuzului, sau null. */
export function receptioneaza(id: string, r: Omit<Receptie, "comanda">): string | null {
  const c = gasita(id);
  if (!c) return "Comanda nu mai există.";
  const gresit = valideazaReceptie({ ...r, comanda: c });
  if (gresit) return gresit;
  const data = new Date().toISOString();
  const intrari = intrariDinReceptie({ ...r, comanda: c }, idNou, data);
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, ...intrari] }));
  if (mod === "server") {
    const ids = intrari.map((m) => m.id);
    trimite(() => api(`/api/comenzi/${enc(id)}/receptii`, "POST", { ...r, ids, data }));
  }
  return null;
}

/**
 * „Anulează recepția” (Faza 9): storno pe toate intrările documentului, odată.
 * Refuzată (mesajul) dacă ar lăsa sold negativ pe un loc sau marfa e pe un
 * șantier închis; serverul verifică la fel, din bază.
 */
export function anuleazaReceptia(id: string, r: ReceptiePeComanda, nume: NumeAnulare): string | null {
  const c = gasita(id);
  if (!c) return "Comanda nu mai există.";
  const inchise = new Set(citestePlanuri().filter((p) => p.inchis).map((p) => p.id));
  const data = new Date().toISOString();
  const noi = anulareReceptie(c, citesteDepozit().miscari, r.cheie, idNou, data, inchise, nume);
  if (typeof noi === "string") return noi;
  if (noi.length === 0) return null;
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, ...noi] }));
  if (mod === "server") {
    const { tip, serie, numar } = r.document;
    trimite(() => api(`/api/comenzi/${enc(id)}/receptii/anulare`, "POST", {
      document: { tip, numar, ...(serie ? { serie } : {}) }, ids: noi.map((m) => m.id), data,
    }));
  }
  return null;
}

/** Factura venita dupa aviz: inlocuieste intrarile avizului (storno + intrari cu pret). */
export function treceFactura(id: string, aviz: string, f: Factura): string | null {
  const c = gasita(id);
  if (!c) return "Comanda nu mai există.";
  if (!f.document.numar.trim()) return "Scrie numărul facturii.";
  if (Object.values(f.preturi).some((p) => p.moneda === "RON") && !(f.curs && f.curs > 0)) {
    return "Prețul e în lei: scrie cursul de pe factură.";
  }
  const data = new Date().toISOString();
  const noi = inlocuiesteCuFactura(c, citesteDepozit().miscari, aviz, f, idNou, data);
  if (noi.length === 0) return `Avizul ${aviz} nu are intrări pe comanda asta.`;
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, ...noi] }));
  if (mod === "server") {
    const ids = noi.map((m) => m.id);
    trimite(() => api(`/api/comenzi/${enc(id)}/facturi`, "POST", { aviz, factura: f, ids, data }));
  }
  return null;
}

/**
 * Factura fara comanda (planul v2, D15): comanda ei, trimisa, si marfa intrata,
 * dintr-o data. Pe server pleaca o singura cerere, cu tot cu fisier: ori intra
 * totul, ori nimic. Pe linkul demo fisierul nu are unde sta.
 */
export function treceFacturaDirecta(f: FacturaDirecta, fisier?: { nume: string; dataUrl: string }): string | null {
  if (citestePlanuri().some((p) => p.id === f.spre && p.inchis)) return "Șantierul e închis: nu mai primește material.";
  const gresit = valideazaFactura(f, citesteDepozit().miscari);
  if (gresit) return gresit;
  const receptie = receptieDinFactura(f);
  const intrari = intrariDinReceptie(receptie, idNou, f.creat);
  const atasat = mod === "server" && fisier?.dataUrl ? { id: idNou(), nume: fisier.nume.slice(0, 200), fisier: fisier.dataUrl } : null;
  const numar = [f.document.serie, f.document.numar].filter(Boolean).join(" ");
  schimbaDepozit((s) => ({
    ...cuComanda(s, receptie.comanda), miscari: [...s.miscari, ...intrari],
    ...(atasat ? { documente: [...(s.documente ?? []), { id: atasat.id, comanda: f.id, tip: "factura" as const, numar, nume: atasat.nume }] } : {}),
  }));
  if (mod === "server") {
    trimite(() => api("/api/facturi", "POST", { ...f, ids: intrari.map((m) => m.id), ...(atasat ? { atasat } : {}) }));
  }
  return null;
}

/** Returul la furnizor, pe o linie a comenzii (S32). */
export function returneaza(id: string, r: Omit<Retur, "comanda">): string | null {
  const c = gasita(id);
  if (!c) return "Comanda nu mai există.";
  const miscari = citesteDepozit().miscari;
  const gresit = valideazaRetur({ ...r, comanda: c }, miscari);
  if (gresit) return gresit;
  const data = new Date().toISOString();
  const m = returLaFurnizor({ ...r, comanda: c }, miscari, idNou, data);
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, m] }));
  if (mod === "server") trimite(() => api(`/api/comenzi/${enc(id)}/retururi`, "POST", { ...r, id: m.id, data }));
  return null;
}

/* -------------------------------------- pornirea si inventarul (Faza 8) */

/**
 * Stocul de pornire: materialul care era deja in central sau in atelier, ca
 * intrare marcata. Pe server, aceeasi intrare se socoteste din nou din baza
 * (pretul din ultima cumparare), cu id-ul de aici. Intoarce motivul refuzului.
 */
export function treceStocDePornire(p: Pornire): string | null {
  const id = idNou();
  const data = new Date().toISOString();
  let m: Miscare;
  try { m = intrareDePornire(p, citesteDepozit().miscari, id, data); } catch (e) { return (e as Error).message; }
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, m] }));
  if (mod === "server") {
    const { depozit, ...rest } = p;
    trimite(() => api(`/api/depozite/${enc(depozit)}/pornire`, "POST", { ...rest, id, data }));
  }
  return null;
}

/**
 * Inventarul unui loc (S45): ajustarile care aduc fiecare material numarat la
 * cifra numarata, cu motivul ales. Ce nu s-a numarat nu se atinge. Pe server
 * se socotesc din nou fata de soldul din baza, cu id-urile de aici (cate unul
 * pe linie), deci retrimis nu se dubleaza.
 */
export function inregistreazaInventar(inv: Inventar): { ajustari: Miscare[] } | string {
  const gresit = valideazaInventar(inv);
  if (gresit) return gresit;
  const ids = inv.numarat.map(() => idNou());
  const data = new Date().toISOString();
  const ajustari = ajustariInventar(citesteDepozit().miscari, inv, (i) => ids[i]!, data);
  schimbaDepozit((s) => ({ ...s, miscari: [...s.miscari, ...ajustari] }));
  if (mod === "server") {
    const { depozit, ...rest } = inv;
    trimite(() => api(`/api/depozite/${enc(depozit)}/inventar`, "POST", { ...rest, ids, data }));
  }
  return { ajustari };
}

/**
 * Poza sau PDF-ul avizului, atasat comenzii (S31). Doar pe server: pe linkul
 * demo fisierul nu are unde sta. Intoarce false cand nu se pastreaza.
 */
export function ataseazaDocument(d: DocumentAtasat & { fisier: string }): boolean {
  if (mod !== "server") return false;
  const { fisier, ...fara } = d;
  schimbaDepozit((s) => ({ ...s, documente: [...(s.documente ?? []).filter((x) => x.id !== d.id), fara] }));
  trimite(() => api(`/api/comenzi/${enc(d.comanda)}/documente`, "POST", { id: d.id, tip: d.tip, numar: d.numar, nume: d.nume, fisier }));
  return true;
}

/** Linkul de deschis documentul atasat (se deschide in alta fila). */
export const linkDocument = (id: string): string => `/api/documente/${enc(id)}`;

export const idNou = dep.idNou;

/* ------------------------------------------------------------- ofertele */

export const citesteOferte = (): Record<string, of.OfertaEmisa> => (mod === "server" ? clona(copie.oferte) : of.citesteOferte());

/**
 * „Descarca oferta”: pe server, o versiune noua a ofertei, cu liniile ei,
 * INAINTE de descarcare — ce pleaca la client e exact ce s-a salvat. Pe
 * browser, doar sumarul, ca pana acum. Intoarce versiunea, sau null pe browser.
 */
export async function salveazaOferta(
  importId: string, firma: string, continut: CerereOferta, rezumat: of.OfertaEmisa,
): Promise<number | null> {
  if (mod !== "server") { of.noteazaOferta(importId, rezumat); return null; }
  await coada;
  const r = await api<OfertaSalvata>(`/api/cereri/${enc(importId)}/oferte`, "POST", { firma, continut });
  copie = { ...copie, oferte: { ...copie.oferte, [importId]: { ...rezumat, valoare: r.valoare } } };
  return r.versiune;
}

/**
 * Ultima ofertă salvată a cererii, cu liniile ei, ca prețurile trimise clientului
 * să ajungă și în planul șantierului (`preturi-oferta.ts`). Null = nicio ofertă, sau linkul demo.
 */
export async function ultimaOferta(importId: string): Promise<CerereOferta | null> {
  if (mod !== "server" || !copie.oferte[importId]) return null;
  const v = await api<{ continut: CerereOferta }[]>(`/api/cereri/${enc(importId)}/oferte`);
  return v[0]?.continut ?? null;
}

/** Pe server, oferta salvata ramane: cererea ei nu se mai sterge. */
export const uitaOferta = (importId: string): void => { if (mod !== "server") of.uitaOferta(importId); };

/* ------------------------------------------- cererile (istoricul importurilor) */

export type { IntrareIstoric, SesiuneImport } from "./istoric.js";
export const idCurent = ist.idCurent;
export const puneCurent = ist.puneCurent;

const enc = encodeURIComponent;

function base64(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function dinBase64(s: string): ArrayBuffer {
  const bin = atob(s);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b.buffer;
}

const peFir = (s: ist.SesiuneImport, cuFis: boolean): CererePeFir => {
  const { fisier, ...rest } = s;
  return cuFis ? { ...rest, fisier: base64(fisier) } : rest;
};

export async function salveaza(s: ist.SesiuneImport): Promise<void> {
  if (mod !== "server") return ist.salveaza(s);
  ist.puneCurent(s.id);
  // Refuzată o dată ca schimbată de un coleg: nimic nu mai pleacă până se redeschide cererea.
  if (conflicte.has(s.id)) return;
  const trimiteFisier = !cuFisier.has(s.id);
  const corp = peFir(s, trimiteFisier);
  trimite(async () => {
    if (conflicte.has(s.id)) return;
    // Doar deschisă, cererea n-are ce salva: ar urca versiunea și l-ar refuza pe colegul care lucrează pe ea.
    const salvata = cereriSalvate.get(s.id);
    if (salvata && aceeasiCerere(corp, salvata)) return;
    try {
      const v = versiuniCereri.get(s.id);
      const r = await api<{ versiune: number }>(`/api/cereri/${enc(s.id)}`, "PUT", { ...corp, ...(v !== undefined ? { versiune: v } : {}) });
      versiuniCereri.set(s.id, r.versiune);
      const { fisier: _f, ...faraFisier } = corp;
      // Copie: ecranul își schimbă mai departe listele pe loc.
      cereriSalvate.set(s.id, structuredClone(faraFisier));
      cuFisier.add(s.id);
    } catch (e) {
      if (e instanceof EroareServer && e.status === 409 && versiuniCereri.has(s.id)) conflicte.add(s.id);
      throw e;
    }
  });
  await coada;
}

export async function listeaza(): Promise<ist.IntrareIstoric[]> {
  if (mod !== "server") return ist.listeaza();
  await coada;
  try {
    const toate = await api<ist.IntrareIstoric[]>("/api/cereri");
    for (const c of toate) cuFisier.add(c.id);
    return toate;
  } catch (e) {
    ascultaEroare(`Cererile nu s-au putut deschide: ${e instanceof Error ? e.message : String(e)}`);
    return [];
  }
}

export async function incarca(id: string): Promise<ist.SesiuneImport | null> {
  if (mod !== "server") return ist.incarca(id);
  await coada;
  try {
    const c = await api<CererePeFir>(`/api/cereri/${enc(id)}`);
    cuFisier.add(id);
    if (c.versiune !== undefined) versiuniCereri.set(id, c.versiune);
    conflicte.delete(id);
    const { fisier: _f, ...salvata } = c;
    cereriSalvate.set(id, structuredClone(salvata));
    return { ...c, fisier: dinBase64(c.fisier ?? "") } as ist.SesiuneImport;
  } catch {
    return null;
  }
}

export async function sterge(id: string): Promise<void> {
  if (mod !== "server") return ist.sterge(id);
  await coada;
  try {
    await api(`/api/cereri/${enc(id)}`, "DELETE");
    cuFisier.delete(id);
    cereriSalvate.delete(id);
    if (ist.idCurent() === id) ist.puneCurent(null);
  } catch (e) {
    ascultaEroare(e instanceof Error ? e.message : String(e));
  }
}

/* ------------------------------------------------- ștergerea de tot */

const deSters = (t: TintaStergere) =>
  ceSeSterge({ planuri: citestePlanuri(), depozit: citesteDepozit(), oferte: citesteOferte(), ...(mod === "server" ? { dosare: copie.dosare } : {}) }, t);

/** Ce s-ar șterge, în cuvinte, pentru confirmare (`web/stergere.ts`). */
export const ceSeVaSterge = (t: TintaStergere): string[] => rezumatStergere(deSters(t));

/**
 * Șterge de tot cererea sau șantierul, după confirmarea omului. Pe server o
 * operație: serverul recalculează ce se șterge, din baza lui. Întoarce
 * motivul refuzului, sau null.
 */
export async function stergeDeTot(t: TintaStergere): Promise<string | null> {
  const id = "cerere" in t ? t.cerere.id : null;
  if (mod === "server") {
    await coada;
    try {
      await api("/api/stergere", "POST", "cerere" in t ? { cerere: t.cerere.id } : { santier: t.santier });
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    if (id) {
      cuFisier.delete(id);
      if (ist.idCurent() === id) ist.puneCurent(null);
    }
    await reimprospateaza();
    return null;
  }
  const s = deSters(t);
  const santiere = new Set(s.santiere.map((x) => x.id));
  luc.scriePlanuri(luc.citestePlanuri().filter((p) => !santiere.has(p.id)));
  dep.scrieDepozit(faraStergere(dep.citesteDepozit(), s));
  if (id) {
    of.uitaOferta(id);
    await ist.sterge(id);
  }
  return null;
}

/* ------------------------------------------- beneficiarii, cu dosare */

/*
 * Plan v2, Faza 4. Doar pe server: pe linkul demo fisierele n-au unde sta.
 * Operatiile se asteapta (un fisier urca in secunde, nu pe tacute), apoi se ia
 * din nou doar lista dosarelor: `reimprospateaza` ar schimba si planurile sub
 * un ecran deschis, iar o scriere a lui ar pleca fata de copia gresita.
 */

/** Beneficiarii, dosarele si lista fisierelor; null pe linkul demo. */
export const citesteDosare = (): StareDosare | null => (mod === "server" ? copie.dosare ?? FARA_DOSARE : null);

async function reiaDosarele(): Promise<void> {
  const dosare = await api<StareDosare>("/api/dosare");
  copie = { ...copie, dosare };
}

/** O schimbare in dosare. Intoarce motivul refuzului, sau null; lista se ia din nou si dupa un refuz. */
async function inDosare(f: () => Promise<unknown>): Promise<string | null> {
  if (mod !== "server") return "Dosarele se păstrează doar în aplicația firmei.";
  await coada;
  let gresit: string | null = null;
  try { await f(); } catch (e) { gresit = e instanceof Error ? e.message : String(e); }
  try { await reiaDosarele(); } catch { /* ramane lista de dinainte, pana la urmatoarea navigare */ }
  return gresit;
}

export const faDosar = (d: { id: string; beneficiar: string; parinte?: string; nume: string }): Promise<string | null> =>
  inDosare(() => api("/api/dosare", "POST", d));
export const redenumesteDosar = (id: string, nume: string): Promise<string | null> =>
  inDosare(() => api(`/api/dosare/${enc(id)}`, "PUT", { nume }));
export const stergeDosar = (id: string): Promise<string | null> => inDosare(() => api(`/api/dosare/${enc(id)}`, "DELETE"));
export const stergeFisier = (id: string): Promise<string | null> => inDosare(() => api(`/api/fisiere/${enc(id)}`, "DELETE"));
export const unesteBeneficiari = (din: string, cu: string): Promise<string | null> =>
  inDosare(() => api(`/api/beneficiari/${enc(din)}/unire`, "POST", { cu }));

/**
 * Fisierele alese de om, unul cate unul; unul refuzat nu le opreste pe celelalte.
 * `pas` spune la al catelea s-a ajuns. Intoarce cate s-au pus, cate erau deja si
 * ce nu s-a putut.
 */
export async function adaugaFisiere(
  unde: { beneficiar: string; dosar?: string }, fisiere: readonly File[], pas: (i: number, nume: string) => void = () => undefined,
): Promise<{ puse: number; erau: number; gresite: string[] }> {
  const r = { puse: 0, erau: 0, gresite: [] as string[] };
  const gresit = await inDosare(async () => {
    for (const [i, f] of fisiere.entries()) {
      pas(i + 1, f.name);
      // Poza mare de pe telefon pleacă micșorată (`web/imagine.ts`), cu numele ei: 15 MB se judecă după micșorare.
      const g = await micsoreazaPoza(f);
      const problema = problemaFisier(g.name, g.size);
      if (problema) { r.gresite.push(problema); continue; }
      try {
        const x = await api<{ rezultat: RezultatPastrare }>("/api/fisiere", "POST", { id: idNou(), ...unde, nume: g.name, fisier: base64(await g.arrayBuffer()) });
        if (x.rezultat === "pus") r.puse++; else r.erau++;
      } catch (e) {
        r.gresite.push(`„${f.name}” nu s-a pus: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  });
  if (gresit) r.gresite.push(gresit);
  return r;
}

/**
 * Documentul descarcat acum, cu aceiasi octeti, in dosarul lucrarii lui
 * (`web/pastrare.ts`). Nu arunca: descarcarea a plecat deja, deci ce nu merge
 * se spune pe ecran, cu ce e de facut.
 */
export async function pastreazaInDosar(continut: ArrayBuffer, nume: string, leg: LegaturaDocument): Promise<void> {
  if (mod !== "server") return;
  try {
    await coada;
    const { rezultat } = await api<{ rezultat: RezultatPastrare }>("/api/dosare/pastreaza", "POST", {
      ...leg.lucrare, fel: leg.fel, ...(leg.document ? { document: leg.document } : {}), nume, fisier: base64(continut),
    });
    if (rezultat === "fara-beneficiar") {
      ascultaEroare(`„${nume}” s-a descărcat, dar nu a intrat într-un dosar: lucrarea nu are beneficiarul scris. Scrie-l pe fila Ofertă, apoi descarcă din nou.`);
      return;
    }
  } catch (e) {
    ascultaEroare(`„${nume}” s-a descărcat, dar copia lui nu a intrat în dosarul lucrării: ${e instanceof Error ? e.message : String(e)} Descarcă-l din nou ca să intre.`);
    return;
  }
  try { await reiaDosarele(); } catch { /* documentul e in dosar; lista se ia la urmatoarea navigare */ }
}

export const linkFisier = (id: string): string => `/api/fisiere/${enc(id)}`;
/** Ce e deja in baza si dosarul doar arata: fisierul cererii si pozele din carnet. */
export const linkCerere = (id: string): string => `/api/cereri/${enc(id)}/fisier`;
export const linkPoza = (id: string): string => `/api/poze/${enc(id)}`;

/** Cat ocupa datele, in octeti: tot (baza + fisierele tinute separat), din care fisierele puse si cele din dosare. */
export async function marimeDate(): Promise<{ total: number; baza: number; separat: number; dosare: number; fisiere: number } | null> {
  if (mod !== "server") return null;
  try { return await api("/api/marime"); } catch { return null; }
}

/* ------------------------------------------------------- masuratorile */

/** Paginile din carnet, cu poza, cand pleaca spre oferta sau situatie. Pe browser nu se pastreaza. */
export function salveazaMasuratori(scop: "oferta" | "situatie" | "comanda", santierId: string | undefined, pagini: { poza?: string; randuri: unknown }[]): void {
  if (mod !== "server") return;
  for (const p of pagini) {
    trimite(() => api("/api/masuratori", "POST", { scop, ...(santierId ? { santierId } : {}), ...p }));
  }
}

/* ------------------------------------------------- mutarea din browser */

/** Ce a ramas in browserul asta din vremea cand datele stateau aici. */
export async function dateInBrowser(): Promise<Mutare> {
  const meta = await ist.listeaza();
  const cereri: CererePeFir[] = [];
  for (const m of meta) {
    const s = await ist.incarca(m.id);
    if (s) cereri.push(peFir(s, true));
  }
  return { cereri, oferte: of.citesteOferte(), planuri: luc.citestePlanuri(), depozit: dep.citesteDepozit() };
}

export const areDateDeMutat = (d: Mutare): boolean =>
  d.cereri.length > 0 || d.planuri.length > 0 || d.depozit.miscari.some((m) => !m.exemplu) || d.depozit.necesare.length > 0;

/** Muta tot, o data. Browserul nu se goleste: ramane copia, nefolosita. */
export async function mutaDinBrowser(): Promise<RezultatMutare> {
  const d = await dateInBrowser();
  await coada;
  const r = await api<RezultatMutare>("/api/mutare", "POST", d);
  try { localStorage.setItem(CHEIE_MUTAT, new Date().toISOString()); } catch { /* butonul reapare; mutarea nu dubleaza */ }
  await reimprospateaza();
  return r;
}

const CHEIE_MUTAT = "izorep-mutat-pe-server";
export const amMutat = (): boolean => {
  try { return localStorage.getItem(CHEIE_MUTAT) !== null; } catch { return false; }
};
