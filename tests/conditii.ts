/**
 * Ce le trebuie testelor din afara codului: fișierele clienților și baza.
 *
 * Fișierele clienților (cererile și ofertele semnate) stau în `../attachments`,
 * în afara repo-ului: sunt date reale ale clienților și nu urcă pe GitHub.
 * Deci în CI lipsesc. Până pe 12 octombrie 2026 testele care le cereau ieșeau
 * cu `return` când lipseau: în CI treceau fără să verifice nimic, și arătau
 * exact ca testele care trec. Acum se sar vizibil, iar CI-ul le numără.
 *
 * Baza e altfel: în workflow-ul CI pornește mereu, deci acolo
 * (`IZOREP_CERE_BAZA=1`) o bază care nu răspunde pică testul, nu-l sare. Nu
 * după `CI`: GitHub îl pune peste tot, iar workflow-ul de Pages rulează suita
 * fără Postgres.
 */
import { existsSync } from "node:fs";
import { it } from "vitest";

export const CLIENTI = "../attachments/clienti";

/** Fișierele clienților sunt pe disc (local, nu în CI). */
export const areClienti = existsSync(CLIENTI);

/** Un test pe fișierele clienților: fără ele, sărit vizibil, nu trecut în gol. */
export const cuClienti = it.skipIf(!areClienti);

/**
 * Depozitul de fișiere (SeaweedFS local și în CI): ca baza, cu
 * `IZOREP_CERE_DEPOZIT=1` un depozit care nu răspunde pică testul.
 */
export function depozitDisponibil(disponibil: boolean, ce: string): boolean {
  if (disponibil) return true;
  if (process.env["IZOREP_CERE_DEPOZIT"]) throw new Error(`Depozitul de fisiere nu raspunde, iar IZOREP_CERE_DEPOZIT il cere — ${ce} nu se pot sari aici.`);
  console.warn(`Depozitul de fisiere (SeaweedFS) nu raspunde — ${ce} se sar. Porneste: npm run db:up`);
  return false;
}

/**
 * Sondarea bazei, la nivel de modul (vezi `db.test.ts`). Cu
 * `IZOREP_CERE_BAZA=1` baza trebuie să răspundă: o bază lipsă e o eroare, nu
 * un motiv de sărit.
 */
export function bazaDisponibila(disponibila: boolean, ce: string): boolean {
  if (disponibila) return true;
  if (process.env["IZOREP_CERE_BAZA"]) throw new Error(`Baza nu raspunde, iar IZOREP_CERE_BAZA cere baza — ${ce} nu se pot sari aici.`);
  console.warn(`Baza nu raspunde — ${ce} se sar. Porneste: npm run db:up && npm run db:migrate && npm run db:seed`);
  return false;
}
