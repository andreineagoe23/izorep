import type { LinieExtrasa, Sursa } from "../src/import/schema.js";
import type { Destinatie } from "../src/pricing/lists.js";
import type { MapareFoaie } from "../src/import/mapare.js";
import type { CampPastrat } from "../src/import/nucleu.js";

/**
 * Istoricul importurilor si importul curent, in IndexedDB.
 *
 * De ce nu `localStorage`: acolo intra ~5 MB de TEXT, iar un registru de la
 * client are sute de kB binari. IndexedDB tine `ArrayBuffer` direct, fara
 * base64 si fara sa consume cota celuilalt depozit.
 *
 * Ce se salveaza: **fisierul**, plus ce a iesit din extragere si ce a corectat
 * omul. Nu grila: aceeasi parsare pe acelasi fisier da aceleasi randuri, deci
 * grila se reface la deschidere. Asa reincarcarea paginii nu pierde nimic, iar
 * redeschiderea unui import vechi nu cheama modelul din nou — deci nu costa
 * tokeni si nu poate da alt rezultat decat cel pe care l-a validat omul.
 *
 * Totul e best-effort: in fereastra privata sau cu stocarea blocata, fiecare
 * apel de aici esueaza tacut si ecranul se poarta ca inainte. Istoricul e o
 * comoditate, nu o garantie — documentele adevarate stau in baza, nu aici.
 */

const BAZA = "izorep";
const VERSIUNE = 1;
const SESIUNI = "sesiuni";
const META = "meta";
/** Cate importuri se tin. Peste atat, cel mai vechi cade. */
const MAX_ISTORIC = 10;
const CHEIE_CURENT = "izorep-import-curent";

export interface IntrareIstoric {
  id: string;
  nume: string;
  marime: number;
  cand: string;
  /** Modelul care a lucrat, sau null cand a rulat doar stratul determinist. */
  model: string | null;
  pozitii: number;
  tarifate: number;
  valoare: number;
  /**
   * Segmentul pe care a fost tarifat importul. Lipseste la sesiunile salvate
   * inainte sa existe, care au fost toate rezidentiale. Fara el, un import
   * lucrat pe industrial se redeschidea pe rezidential, cu alte preturi si cu
   * butonul aratand altceva decat ce vazuse omul.
   */
  destinatie?: Destinatie;
  /**
   * Câte poziții cer ochi (de verificat și fără preț), socotit la salvare
   * (14 noiembrie 2026): lista „Lucrări” spune ce urmează fără să deschidă
   * fișierul. Lipsește la cererile salvate înainte.
   */
  deVerificat?: number;
  /**
   * Câte dintre ele sunt de întrebat clientul (Etapa 6, 26 noiembrie 2026): cu
   * toate întrebări, lucrarea așteaptă răspunsul lui, nu omul de la birou.
   */
  intrebari?: number;
  /** Datele ofertei, din lucrul omului: lista ia de aici obiectivul și data refuzului. */
  antet?: Partial<AntetCerere>;
}

/**
 * Datele ofertei scrise la pasul „Oferta” (numar, beneficiar, discount…).
 * `refuzat`: ziua în care clientul a refuzat oferta (ISO, 14 noiembrie 2026).
 * Stă aici, cu cererea, ca să nu ceară o coloană nouă în bază: cererea se
 * salvează deja cu versiune, iar refuzul e al ei.
 */
export interface AntetCerere {
  firma: string; numar: string; data: string; client: string; obiectiv: string;
  persoana: string; localitate: string; discount: number;
  refuzat?: string;
  /** +20 % pe închiderile la foc pe industrial; lipsă = da (vezi `AntetScris.adaosFoc`). */
  adaosFoc?: boolean;
  /** Moneda ofertei, cursul și ziua lui (plan v2, Faza 3); lipsă = euro (vezi `AntetScris.moneda`). */
  moneda?: "EUR" | "RON";
  curs?: number;
  dataCurs?: string;
}

/** O corectie facuta de om intr-o celula a fisierului. */
export interface EditareCelula {
  foaie: string;
  rand: number;
  cel: number;
  v: string | number | null;
  /** Ce era în fișier înainte de prima corectură (15 octombrie 2026): celula galbenă îl arată. */
  inainte?: string | number | null;
}

export interface SesiuneImport extends IntrareIstoric {
  fisier: ArrayBuffer;
  /** Pe server: versiunea citita, trimisa inapoi la salvare (un coleg nu se mai suprascrie). */
  versiune?: number;
  /** `text` lipseste la sesiunile salvate inainte sa existe: nucleul il ia pe cel de acum. */
  extrase: { index: number; extras: LinieExtrasa; sursa: Sursa; text?: string; confirmat?: boolean; dupaConfirmare?: boolean; pastrate?: CampPastrat[] }[];
  editari: EditareCelula[];
  /** Grosimile uzuale cerute de om, `[index, mm]`. Vezi `OptiuniNucleu.grosimiPropuse`. */
  grosimiPropuse?: [number, number][];
  /** Vezi `OptiuniNucleu.descrieriSchimbate`. */
  descrieriSchimbate?: number[];
  /** Rândurile plecate la model și neîntoarse. Vezi `OptiuniNucleu.necitite`. */
  necitite?: number[];
  /** Preturile unitare puse de om, `[index, EUR]`. Vezi `OptiuniNucleu.preturiManuale`. */
  preturiManuale?: [number, number][];
  /**
   * Denumirile scrise de om în tabelul ofertei, `[index, text]` (15 octombrie
   * 2026). Înlocuiesc textul clientului în ofertă, în Excel și pe șantier.
   */
  denumiri?: [number, string][];
  /** Discountul sau adaosul pe rând, `[index, %]` (Etapa 4). Vezi `LinieCuDenumire.procentRand`. */
  procente?: [number, number][];
  /**
   * Datele ofertei scrise la pasul „Oferta” (numar, beneficiar, discount…) si
   * ajustarea preturilor. Pana pe 14 octombrie 2026 se pierdeau la reincarcare,
   * iar „Creează șantierul” lua numele fisierului drept beneficiar.
   */
  antet?: AntetCerere;
  ajustare?: number;
  /**
   * Coloanele folosite pe foile cererii, `[amprenta, mapare]` (14 noiembrie
   * 2026): cererea redeschisă iese cum a văzut-o omul, chiar dacă între timp
   * un coleg a ales alte coloane pe același antet.
   */
  mapari?: [string, MapareFoaie][];
}

/**
 * Ce iese din istoric cand se depaseste plafonul: cele mai vechi.
 *
 * Functie pura si exportata ca sa poata fi testata — restul modulului cere
 * IndexedDB, care nu exista in Node. Sortarea e pe `cand`, un ISO, deci
 * comparatia de siruri e si comparatie de timp.
 */
export const idsDeSters = (toate: IntrareIstoric[], max = MAX_ISTORIC): string[] =>
  [...toate]
    .sort((a, b) => b.cand.localeCompare(a.cand))
    .slice(max)
    .map((x) => x.id);

function deschide(): Promise<IDBDatabase> {
  return new Promise((rezolva, respinge) => {
    const c = indexedDB.open(BAZA, VERSIUNE);
    c.onupgradeneeded = () => {
      const db = c.result;
      if (!db.objectStoreNames.contains(SESIUNI)) db.createObjectStore(SESIUNI, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "id" });
    };
    c.onsuccess = () => rezolva(c.result);
    c.onerror = () => respinge(c.error ?? new Error("IndexedDB indisponibil"));
  });
}

const cuMagazin = async <T>(
  magazine: string[], mod: IDBTransactionMode, f: (t: IDBTransaction) => Promise<T> | T,
): Promise<T> => {
  const db = await deschide();
  try {
    return await f(db.transaction(magazine, mod));
  } finally {
    db.close();
  }
};

const cerere = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((rezolva, respinge) => {
    r.onsuccess = () => rezolva(r.result);
    r.onerror = () => respinge(r.error ?? new Error("cerere IndexedDB esuata"));
  });

const metaDin = (s: SesiuneImport): IntrareIstoric => ({
  id: s.id, nume: s.nume, marime: s.marime, cand: s.cand,
  model: s.model, pozitii: s.pozitii, tarifate: s.tarifate, valoare: s.valoare,
  ...(s.destinatie ? { destinatie: s.destinatie } : {}),
  ...(s.deVerificat !== undefined ? { deVerificat: s.deVerificat } : {}),
  ...(s.intrebari !== undefined ? { intrebari: s.intrebari } : {}),
  ...(s.antet ? { antet: s.antet } : {}),
});

/** Id-ul importului deschis acum, ca reincarcarea paginii sa il regaseasca. */
export const idCurent = (): string | null => {
  try {
    return localStorage.getItem(CHEIE_CURENT);
  } catch {
    return null;
  }
};

export const puneCurent = (id: string | null): void => {
  try {
    if (id === null) localStorage.removeItem(CHEIE_CURENT);
    else localStorage.setItem(CHEIE_CURENT, id);
  } catch {
    // Fara pointer, importul nu se restaureaza. Nimic altceva nu se strica.
  }
};

export async function salveaza(s: SesiuneImport): Promise<void> {
  try {
    await cuMagazin([SESIUNI, META], "readwrite", async (t) => {
      t.objectStore(SESIUNI).put(s);
      t.objectStore(META).put(metaDin(s));
      // Taierea se face in aceeasi tranzactie: altfel o inchidere de tab intre
      // scriere si curatare ar lasa istoricul sa creasca la nesfarsit.
      const toate = await cerere(t.objectStore(META).getAll() as IDBRequest<IntrareIstoric[]>);
      for (const id of idsDeSters(toate)) {
        t.objectStore(SESIUNI).delete(id);
        t.objectStore(META).delete(id);
      }
    });
    puneCurent(s.id);
  } catch {
    // Cota depasita sau stocare blocata: importul curent ramane pe ecran.
  }
}

export async function listeaza(): Promise<IntrareIstoric[]> {
  try {
    const toate = await cuMagazin([META], "readonly", (t) =>
      cerere(t.objectStore(META).getAll() as IDBRequest<IntrareIstoric[]>));
    return toate.sort((a, b) => b.cand.localeCompare(a.cand));
  } catch {
    return [];
  }
}

export async function incarca(id: string): Promise<SesiuneImport | null> {
  try {
    const s = await cuMagazin([SESIUNI], "readonly", (t) =>
      cerere(t.objectStore(SESIUNI).get(id) as IDBRequest<SesiuneImport | undefined>));
    return s ?? null;
  } catch {
    return null;
  }
}

export async function sterge(id: string): Promise<void> {
  try {
    await cuMagazin([SESIUNI, META], "readwrite", (t) => {
      t.objectStore(SESIUNI).delete(id);
      t.objectStore(META).delete(id);
    });
  } catch {
    // Nimic de facut: randul ramane in lista pana la urmatoarea deschidere.
  }
  if (idCurent() === id) puneCurent(null);
}
