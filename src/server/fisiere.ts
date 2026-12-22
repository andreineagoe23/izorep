/**
 * Fișierele rândurilor, între bază și depozit (docs/plan-r2.md, Faza 1).
 *
 * **La scriere, întâi obiectul, apoi rândul**, în tranzacția rândului:
 * `puneFisier` se cheamă înainte de `insert`. Un depozit căzut oprește totul
 * (503, niciun rând); o tranzacție picată după lasă un obiect fără rând, pe
 * care îl strânge curățenia (Faza 4). Invers, un rând fără obiect, nu se poate.
 *
 * **La citire**, rândul spune unde e fișierul: `cheie` = în depozit; altfel
 * octeții sunt încă în coloana `bytea` (rândurile de dinainte de 0025, până le
 * mută `npm run fisiere-r2`). Citirea din depozit se face după tranzacție,
 * ca o conexiune la bază să nu aștepte după rețea.
 *
 * **La ștergere, întâi rândurile, apoi obiectele**: cine șterge un rând cu
 * fișier trece cheia prin `deSters`, iar serverul o scoate din depozit după
 * commit (`stergeDupaCommit`), fără să țină omul după el. Un depozit căzut
 * lasă obiecte fără rând (le strânge curățenia), niciodată rânduri fără fișier.
 *
 * Pe ecran nu apare nici „R2”, nici „depozit”: doar că fișierul nu se poate
 * salva sau aduce acum.
 */
import type { Context } from "./contract.js";
import { cheieFisier, DepozitIndisponibil, FisierLipsa, type DepozitFisiere, type TabelFisier } from "./depozit-fisiere.js";
import { Refuz } from "./repo.js";

export const NU_SE_SALVEAZA = "Fișierul nu s-a putut salva acum. Încearcă din nou peste câteva minute.";
export const NU_SE_ADUCE = "Fișierul nu se poate aduce acum. Încearcă din nou peste câteva minute.";

/** Depozitul cererii. Serverul îl pune mereu în context; lipsa lui e o greșeală de cod, nu a omului. */
export function depozitul(ctx: Context): DepozitFisiere {
  if (!ctx.fisiere) throw new Error("Contextul n-are depozit de fișiere: creeazaServer trebuie chemat cu `fisiere`.");
  return ctx.fisiere;
}

/** Cheile rândurilor tocmai șterse (din `returning`), de scos din depozit după commit. */
export function deSters(ctx: Context, chei: readonly { cheie: string | null }[]): void {
  for (const { cheie } of chei) if (cheie) (ctx.deSters ??= []).push(cheie);
}

/**
 * După commit: obiectele rândurilor șterse. Nu se așteaptă: omul a terminat, iar
 * un depozit care nu răspunde nu trebuie să-i țină ștergerea un minut. Ce nu
 * pleacă acum rămâne obiect fără rând, pentru curățenie (Faza 4).
 */
export function stergeDupaCommit(fisiere: DepozitFisiere, chei: readonly string[]): void {
  if (!chei.length) return;
  void fisiere.sterge([...new Set(chei)]).catch((e: unknown) => {
    console.warn(`Depozitul de fișiere: ${chei.length} obiecte de șters au rămas (le strânge curățenia): ${e instanceof Error ? e.message : String(e)}`);
  });
}

/** Pune fișierul rândului `tabel`/`id` și întoarce cheia, de scris pe rând. */
export async function puneFisier(ctx: Context, tabel: TabelFisier, id: string, octeti: Uint8Array, tip: string): Promise<string> {
  const cheie = cheieFisier(ctx.tenantId, tabel, id);
  try {
    await depozitul(ctx).pune(cheie, octeti, tip);
  } catch (e) {
    if (!(e instanceof DepozitIndisponibil)) throw e;
    console.error(`depozitul de fișiere, la scriere: ${e.message}`);
    throw new Refuz(503, NU_SE_SALVEAZA);
  }
  return cheie;
}

/** Ce citește o rută despre fișierul unui rând: cheia, sau octeții vechi. */
export interface UndeE { cheie: string | null; octeti: Buffer | null }

/** Octeții fișierului, de unde sunt. `null` = rândul n-are fișier (o pagină din carnet fără poză). */
export async function octetii(fisiere: DepozitFisiere, r: UndeE): Promise<Buffer | null> {
  if (!r.cheie) return r.octeti;
  try {
    return await fisiere.ia(r.cheie);
  } catch (e) {
    if (e instanceof DepozitIndisponibil) {
      console.error(`depozitul de fișiere, la citire: ${e.message}`);
      throw new Refuz(503, NU_SE_ADUCE);
    }
    // Rândul are cheie, obiectul nu e: s-a pierdut ceva. Eroare de server, cu cheia în log.
    if (e instanceof FisierLipsa) throw new Error(`depozitul de fișiere: lipsește obiectul ${r.cheie}`);
    throw e;
  }
}
