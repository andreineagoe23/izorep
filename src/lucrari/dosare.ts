/**
 * Beneficiarii și dosarele lor (plan v2, Faza 4), fără DOM și fără bază:
 * când sunt doi beneficiari același, ce fișiere se primesc și formele care
 * circulă între server (`src/server/dosare.ts`) și ecran.
 */

/* ------------------------------------------------------------- formele */

/** Documentele pe care le pune aplicația în dosar; restul fișierelor (`incarcat`) sunt ale omului. */
export const FELURI_DOCUMENT = ["oferta", "oferta_client", "situatie", "receptie", "comanda"] as const;
export type FelDocument = (typeof FELURI_DOCUMENT)[number];
export type FelFisier = FelDocument | "incarcat";

export interface Beneficiar {
  id: string;
  /** Codul firmei emitente: `radoia` | `isorad`. */
  firma: string;
  denumire: string;
}

export interface Dosar {
  id: string;
  beneficiar: string;
  /** Dosarul în care stă; lipsă = direct la beneficiar. */
  parinte?: string;
  /** Lucrarea a cui e: cererea, sau șantierul la lucrările vechi, fără cerere. Fără niciuna, e făcut de om. */
  cerere?: string;
  santier?: string;
  nume: string;
  creat: string;
}

export interface FisierDosar {
  id: string;
  beneficiar: string;
  /** Lipsă = direct la beneficiar. */
  dosar?: string;
  nume: string;
  marime: number;
  fel: FelFisier;
  /** Versiunea ofertei, id-ul situației sau al comenzii. */
  document?: string;
  cand: string;
}

/** O poză din carnet, deja în bază (`masuratoare`): dosarul doar o arată. */
export interface PozaCarnet { id: string; santier: string; cand: string }

/** Tot ce arată „Beneficiari”: listele, niciodată conținutul fișierelor. */
export interface StareDosare {
  beneficiari: Beneficiar[];
  dosare: Dosar[];
  fisiere: FisierDosar[];
  poze: PozaCarnet[];
}

export const FARA_DOSARE: StareDosare = { beneficiari: [], dosare: [], fisiere: [], poze: [] };

export const eDosarDeLucrare = (d: Dosar): boolean => d.cerere !== undefined || d.santier !== undefined;

/** De unde vine un document al aplicației: lucrarea, felul și ce înregistrare leagă. */
export interface LegaturaDocument {
  /** Lucrarea: id-ul cererii sau al șantierului. */
  lucrare: { cerere: string } | { santier: string };
  fel: FelDocument;
  document?: string;
}

/** Ce s-a întâmplat cu documentul descărcat: pus, era deja, sau lucrarea n-are beneficiar scris. */
export type RezultatPastrare = "pus" | "era" | "fara-beneficiar";

/* ------------------------------------------------- același beneficiar */

/** Forme juridice care nu deosebesc două firme cu același nume. */
const FORME = new Set(["SA", "SNC", "SCS", "SCA", "PFA"]);

/**
 * Numele fără ce scrie fiecare altfel: litere mari, diacritice, spații, punctuație
 * și forma juridică. „S.C. Nisal S.R.L.” și „NISAL” dau aceeași cheie. Un nume
 * făcut numai din așa ceva („SA”) rămâne cum e, ca să nu dea o cheie goală.
 */
export function cheieBeneficiar(nume: string): string {
  const brut = nume.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase()
    // „S.R.L.”, „S. R. L.”, „S.A.”: punctele leagă litere singure, nu despart cuvinte.
    .replace(/\b(\p{L})\.\s*(?=\p{L}\b)/gu, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\bSRL D$/, "SRL");
  let parti = brut.split(" ").filter(Boolean);
  // „SRL” nu e niciodată un cuvânt din nume; „SA” și „SC” pot fi, deci cad doar la capete.
  parti = parti.filter((p) => p !== "SRL");
  if (parti.length > 1 && parti[0] === "SC") parti = parti.slice(1);
  while (parti.length > 1 && FORME.has(parti.at(-1)!)) parti = parti.slice(0, -1);
  return parti.join(" ") || brut;
}

/** Același nume de dosar, scris altfel: „Contracte” și „contracte ”. */
export const cheieDosar = (nume: string): string =>
  nume.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();

/* ------------------------------------------------ fișierele primite */

const MB = 1024 * 1024;
/** Un fișier pus de om. */
export const MARIME_MAXIMA = 15 * MB;

const incepe = (b: Uint8Array, ...octeti: number[]): boolean => octeti.every((x, i) => b[i] === x);
const ascii = (b: Uint8Array, de: number, pana: number): string => String.fromCharCode(...b.subarray(de, pana));
/** Caută un nume în arhivă: numele fișierelor din zip sunt scrise în clar. */
function areInArhiva(b: Uint8Array, nume: string): boolean {
  const cod = [...nume].map((c) => c.charCodeAt(0));
  let i = b.indexOf(cod[0]!);
  while (i >= 0) {
    if (cod.every((x, k) => b[i + k] === x)) return true;
    i = b.indexOf(cod[0]!, i + 1);
  }
  return false;
}
const zipCu = (dosar: string) => (b: Uint8Array): boolean => incepe(b, 0x50, 0x4b, 0x03, 0x04) && areInArhiva(b, dosar);
/** Excel și Word de dinainte de 2007. */
const vechi = (b: Uint8Array): boolean => incepe(b, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const heic = (b: Uint8Array): boolean => ascii(b, 4, 8) === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(ascii(b, 8, 12));
/** Un email salvat: text care începe cu antete („From: …”), nu o pagină. */
const email = (b: Uint8Array): boolean => {
  const cap = b.subarray(b[0] === 0xef ? 3 : 0, 2048);
  return !cap.includes(0) && /^(From [^\r\n]*\r?\n)?[A-Za-z][A-Za-z0-9-]*:[^\r\n]/.test(ascii(cap, 0, cap.length));
};

/**
 * Ce se primește, după extensie: tipul cu care se dă înapoi și semnul din
 * conținut. Fără HTML și SVG: ar fi pagini cu scripturi, servite de pe domeniul
 * nostru. Fără Excel cu macrocomenzi.
 */
const TIPURI: Record<string, { mime: string; e: (b: Uint8Array) => boolean }> = {
  pdf: { mime: "application/pdf", e: (b) => ascii(b, 0, 1024).includes("%PDF-") },
  jpg: { mime: "image/jpeg", e: (b) => incepe(b, 0xff, 0xd8, 0xff) },
  jpeg: { mime: "image/jpeg", e: (b) => incepe(b, 0xff, 0xd8, 0xff) },
  png: { mime: "image/png", e: (b) => incepe(b, 0x89, 0x50, 0x4e, 0x47) },
  gif: { mime: "image/gif", e: (b) => ascii(b, 0, 4) === "GIF8" },
  webp: { mime: "image/webp", e: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP" },
  heic: { mime: "image/heic", e: heic },
  heif: { mime: "image/heif", e: heic },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", e: zipCu("xl/") },
  xls: { mime: "application/vnd.ms-excel", e: vechi },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", e: zipCu("word/") },
  doc: { mime: "application/msword", e: vechi },
  eml: { mime: "message/rfc822", e: email },
};

/** Pentru `accept` de pe caseta de fișiere. */
export const EXTENSII_PRIMITE = Object.keys(TIPURI).map((e) => `.${e}`).join(",");

const extensie = (nume: string): string => /\.([^.]+)$/.exec(nume.trim())?.[1]?.toLowerCase() ?? "";

export const CE_SE_PRIMESTE = "Se pot pune poze, PDF, Excel, Word și emailuri (.eml), de cel mult 15 MB fiecare.";

/** De ce nu se poate pune fișierul, din nume și mărime; null = se poate încerca. */
export function problemaFisier(nume: string, marime: number): string | null {
  if (!TIPURI[extensie(nume)]) return `„${nume}” nu e un fel de fișier care se poate pune aici. ${CE_SE_PRIMESTE}`;
  if (marime === 0) return `„${nume}” e gol.`;
  if (marime > MARIME_MAXIMA) return `„${nume}” are peste 15 MB. ${CE_SE_PRIMESTE}`;
  return null;
}

/** Tipul MIME, din extensie, doar dacă și conținutul e de felul ei; altfel null. */
export function tipFisier(nume: string, continut: Uint8Array): string | null {
  const t = TIPURI[extensie(nume)];
  return t && t.e(continut) ? t.mime : null;
}

/** Numele fără cale și fără ce refuză Windows sau un antet HTTP; cel mult 200 de caractere, cu extensia păstrată. */
export function numeCurat(nume: string): string {
  // eslint-disable-next-line no-control-regex
  const n = nume.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[/\\?%*:|"<>]/g, "-").replace(/\s+/g, " ").trim();
  if (n.length <= 200) return n || "fisier";
  const ext = extensie(n);
  return ext && ext.length <= 5 ? `${n.slice(0, 199 - ext.length)}.${ext}` : n.slice(0, 200);
}
