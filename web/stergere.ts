import type { PlanSantier } from "../src/lucrari/situatii.js";
import type { StareDepozit } from "./depozit-local.js";
import type { OfertaEmisa } from "./oferte-local.js";
import type { StareDosare } from "../src/lucrari/dosare.js";

/**
 * Ștergerea de tot (Andrei, 15 octombrie 2026): o cerere cu tot ce s-a făcut
 * din ea, sau un șantier cu tot ce ține de el. Înainte, o cerere cu ofertă și
 * un șantier cu situații nu se puteau șterge deloc.
 *
 * Aici se hotărăște CE se șterge, o singură dată, pur: ecranul îl arată în
 * confirmare, browserul îl scoate din datele lui, iar serverul îl recalculează
 * din baza lui (nu crede lista trimisă de pagină) și șterge exact asta.
 *
 * - **Cererea**: ofertele ei (toate versiunile), șantierele făcute din ea și,
 *   pentru fiecare, tot ce urmează.
 * - **Șantierul**: situațiile de lucrări, necesarul, comenzile pentru el
 *   (trimise sau nu), mișcările de stoc pe el sau pentru el (intrări,
 *   transferuri, consum, retururi) și avizele / facturile comenzilor. Cererea
 *   și oferta rămân.
 *
 * - **Dosarul** lucrării (plan v2, Faza 4), cu documentele puse de aplicație.
 *   Fișierele puse de om nu se șterg: trec la beneficiar. Când pleacă doar
 *   șantierul unei cereri, dosarul rămâne, fără situațiile și comenzile lui.
 *
 * Mișcările șterse dispar din istoric: un transfer din depozitul central pe
 * șantier, șters, înseamnă că materialul n-a plecat niciodată din central.
 */

export type TintaStergere = { cerere: { id: string; nume: string } } | { santier: string };

export interface Stergere {
  cerere?: { id: string; nume: string };
  oferta?: OfertaEmisa;
  santiere: { id: string; denumire: string; situatii: number; inchis: boolean }[];
  necesare: { id: string; materiale: number }[];
  comenzi: { id: string; furnizor: string; trimisa: boolean }[];
  miscari: string[];
  documente: string[];
  /** Dosarul lucrării, când are unul. `aleOmului`: fișierele care se mută la beneficiar. */
  dosare?: { id: string; nume: string; beneficiar: string; numeBeneficiar: string; aleOmului: string[] }[];
  /** Id-urile documentelor aplicației care pleacă din dosare (oferte, situații, recepții, comenzi). */
  documenteDosar?: string[];
  /**
   * Locurile din afara a ce se șterge al căror stoc se schimbă (21 octombrie
   * 2026; panoul nu spunea): un transfer din central pe șantier, șters, pune
   * materialul înapoi în central; restul adus înapoi de pe șantier dispare.
   */
  alteLocuri?: { nume: string; materiale: number; revine: boolean; dispare: boolean }[];
}

export interface DateDeSters {
  planuri: PlanSantier[];
  depozit: StareDepozit;
  oferte: Record<string, OfertaEmisa>;
  /** Lipsă pe linkul demo: acolo nu există dosare. */
  dosare?: StareDosare | undefined;
}

/** Partea de dosar: ce pleacă și ce se mută. `documente`: id-urile situațiilor și comenzilor șterse. */
function dinDosare(
  st: StareDosare, cerere: string | undefined, santiere: ReadonlySet<string>, documente: ReadonlySet<string>,
): Pick<Stergere, "dosare" | "documenteDosar"> {
  const dosare = st.dosare.filter((d) => (d.cerere !== undefined ? d.cerere === cerere : d.santier !== undefined && santiere.has(d.santier)));
  const pleaca = new Set(dosare.map((d) => d.id));
  const peLucrare = st.fisiere.filter((f) => f.fel !== "incarcat" && f.dosar !== undefined && (pleaca.has(f.dosar)
    || ((f.fel === "situatie" || f.fel === "receptie" || f.fel === "comanda") && f.document !== undefined && documente.has(f.document))));
  // Dosarele făcute de om în cel al lucrării se mută și ele, deci și fișierele din ele rămân.
  const inauntru = (dosar: string): Set<string> => new Set([dosar, ...st.dosare.filter((x) => x.parinte === dosar).map((x) => x.id)]);
  return {
    ...(dosare.length ? { dosare: dosare.map((d) => {
      const locuri = inauntru(d.id);
      return {
        id: d.id, nume: d.nume, beneficiar: d.beneficiar,
        numeBeneficiar: st.beneficiari.find((b) => b.id === d.beneficiar)?.denumire ?? "",
        aleOmului: st.fisiere.filter((f) => f.fel === "incarcat" && f.dosar !== undefined && locuri.has(f.dosar)).map((f) => f.nume),
      };
    }) } : {}),
    ...(peLucrare.length ? { documenteDosar: peLucrare.map((f) => f.id) } : {}),
  };
}

/**
 * `santiereInPlus`: șantierele legate de cerere pe care pagina nu le vede
 * (pe server, legătura `santier.oferta_id`).
 */
export function ceSeSterge(d: DateDeSters, t: TintaStergere, santiereInPlus: readonly string[] = []): Stergere {
  const cerere = "cerere" in t ? t.cerere : undefined;
  // Șantierul e al cererii după id. Numele fișierului leagă doar planurile
  // vechi, fără `cerere`: același fișier importat de două ori sunt două cereri,
  // iar ștergerea uneia lua și șantierul celeilalte (16 octombrie 2026).
  const planuri = d.planuri.filter((p) => ("santier" in t ? p.id === t.santier
    : p.cerere === t.cerere.id || (p.cerere === undefined && p.fisier === t.cerere.nume) || santiereInPlus.includes(p.id)));
  const ids = new Set([...planuri.map((p) => p.id), ...("santier" in t ? [t.santier] : santiereInPlus)]);

  const necesare = d.depozit.necesare.filter((n) => (n.santier !== undefined && ids.has(n.santier))
    || (cerere !== undefined && n.santier === undefined && n.fisier === cerere.nume));
  const comenzi = (d.depozit.comenzi ?? []).filter((c) => ids.has(c.spre) || (c.santier !== undefined && ids.has(c.santier)));
  const deComanda = new Set(comenzi.map((c) => c.id));

  const miscari = new Set(d.depozit.miscari.filter((m) => (m.din !== undefined && ids.has(m.din))
    || (m.spre !== undefined && ids.has(m.spre)) || (m.lucrareId !== undefined && ids.has(m.lucrareId))
    || (m.comanda !== undefined && deComanda.has(m.comanda.id))).map((m) => m.id));
  // Anularea unei mișcări șterse n-are ce anula: pleacă și ea.
  for (let schimbat = true; schimbat;) {
    schimbat = false;
    for (const m of d.depozit.miscari) {
      if (m.anuleaza !== undefined && miscari.has(m.anuleaza) && !miscari.has(m.id)) { miscari.add(m.id); schimbat = true; }
    }
  }

  // Ce simte stocul din alte locuri când mișcările astea dispar.
  const numeLoc = (id: string): string => (id === "central" ? "depozitul central" : id === "atelier" ? "atelier"
    : `șantierul „${d.planuri.find((p) => p.id === id)?.denumire ?? id}”`);
  const peLoc = new Map<string, { materiale: Set<string>; revine: boolean; dispare: boolean }>();
  for (const m of d.depozit.miscari) {
    if (!miscari.has(m.id) || m.anuleaza !== undefined) continue;
    for (const [loc, revine] of [[m.din, true], [m.spre, false]] as const) {
      if (loc === undefined || ids.has(loc)) continue;
      const x = peLoc.get(loc) ?? { materiale: new Set<string>(), revine: false, dispare: false };
      x.materiale.add(m.articol.cheie);
      if (revine) x.revine = true; else x.dispare = true;
      peLoc.set(loc, x);
    }
  }
  const alteLocuri = [...peLoc].map(([id, x]) => ({ nume: numeLoc(id), materiale: x.materiale.size, revine: x.revine, dispare: x.dispare }));

  const oferta = cerere ? d.oferte[cerere.id] : undefined;
  return {
    ...(cerere ? { cerere } : {}),
    ...(oferta ? { oferta } : {}),
    santiere: [...ids].map((id) => {
      const p = planuri.find((x) => x.id === id);
      return { id, denumire: p?.denumire ?? id, situatii: p?.situatii.length ?? 0, inchis: Boolean(p?.inchis) };
    }),
    necesare: necesare.map((n) => ({ id: n.id, materiale: n.materiale.length })),
    comenzi: comenzi.map((c) => ({ id: c.id, furnizor: c.furnizor, trimisa: c.trimisa !== undefined })),
    miscari: [...miscari],
    documente: (d.depozit.documente ?? []).filter((x) => deComanda.has(x.comanda)).map((x) => x.id),
    ...(alteLocuri.length ? { alteLocuri } : {}),
    ...(d.dosare ? dinDosare(d.dosare, cerere?.id, ids, new Set([...planuri.flatMap((p) => p.situatii.map((x) => x.id)), ...deComanda])) : {}),
  };
}

const cate = (n: number, unu: string, multe: string): string => (n === 1 ? `1 ${unu}` : `${n} ${multe}`);

/** Ce se șterge, în cuvinte, rând cu rând, pentru confirmare. */
export function rezumatStergere(s: Stergere): string[] {
  const r: string[] = [];
  if (s.cerere) r.push(`cererea „${s.cerere.nume}”`);
  if (s.oferta) r.push(`oferta ${s.oferta.numar || "fără număr"}${s.oferta.client ? ` pentru ${s.oferta.client}` : ""}, cu toate versiunile ei`);
  else if (s.cerere) r.push("ofertele salvate din ea, dacă sunt");
  for (const p of s.santiere) {
    r.push(`șantierul „${p.denumire}”${p.inchis ? " (închis)" : ""}${p.situatii ? `, cu ${cate(p.situatii, "situație de lucrări", "situații de lucrări")}` : ""}`);
  }
  for (const n of s.necesare) r.push(`necesarul de materiale (${n.materiale ? cate(n.materiale, "material", "materiale") : "gol"})`);
  if (s.comenzi.length) {
    const trimise = s.comenzi.filter((c) => c.trimisa).length;
    r.push(`${cate(s.comenzi.length, "comandă la furnizor", "comenzi la furnizori")}${trimise ? ` (${trimise === s.comenzi.length && trimise > 1 ? "toate trimise" : `${trimise} trimisă${trimise > 1 ? "e" : ""}`})` : ""}`);
  }
  if (s.miscari.length) r.push(`${cate(s.miscari.length, "mișcare de stoc", "mișcări de stoc")} (intrări, transferuri, consum, retururi)`);
  if (s.documente.length) r.push(`${cate(s.documente.length, "aviz sau factură atașată", "avize și facturi atașate")}`);
  if (s.santiere.length) r.push("pozele din măsurători trimise pe șantier, dacă sunt");
  const inDosar = s.documenteDosar?.length ?? 0;
  const cuDocumente = inDosar ? `cu ${cate(inDosar, "document făcut de aplicație", "documente făcute de aplicație")}` : "";
  for (const d of s.dosare ?? []) {
    r.push(`dosarul „${d.nume}” de la ${d.numeBeneficiar || "beneficiar"}${cuDocumente ? `, ${cuDocumente} (oferte, situații, comenzi)` : ""}`);
    if (d.aleOmului.length) {
      const MAX = 5;
      const nume = d.aleOmului.slice(0, MAX).map((n) => `„${n}”`).join(", ") + (d.aleOmului.length > MAX ? ` și încă ${d.aleOmului.length - MAX}` : "");
      r.push(`atenție: ${d.aleOmului.length === 1 ? "fișierul pus de voi nu se șterge, ci se mută" : "fișierele puse de voi nu se șterg, ci se mută"} la beneficiarul ${d.numeBeneficiar}: ${nume}`);
    }
  }
  if (!s.dosare?.length && inDosar) r.push(`din dosarul lucrării, ${cate(inDosar, "document al șantierului", "documente ale șantierului")} (situații, comenzi)`);
  for (const l of s.alteLocuri ?? []) {
    const cum = [l.revine ? "ce a plecat de acolo se întoarce acolo" : "", l.dispare ? "ce a ajuns acolo de aici dispare" : ""]
      .filter(Boolean).join(", iar ");
    r.push(`atenție: se schimbă și stocul din ${l.nume}, la ${cate(l.materiale, "material", "materiale")}: ${cum}`);
  }
  return r;
}

/** Datele din browser fără ce s-a șters. */
export function faraStergere(d: StareDepozit, s: Stergere): StareDepozit {
  const nec = new Set(s.necesare.map((n) => n.id));
  const com = new Set(s.comenzi.map((c) => c.id));
  const mis = new Set(s.miscari);
  const doc = new Set(s.documente);
  return {
    ...d,
    miscari: d.miscari.filter((m) => !mis.has(m.id)),
    necesare: d.necesare.filter((n) => !nec.has(n.id)),
    ...(d.comenzi ? { comenzi: d.comenzi.filter((c) => !com.has(c.id)) } : {}),
    ...(d.documente ? { documente: d.documente.filter((x) => !doc.has(x.id)) } : {}),
  };
}
