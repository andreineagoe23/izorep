/**
 * Inchiderea santierului pe server (Faza 7). O operatie, ca receptia din Faza
 * 4: miscarile se calculeaza aici, din ce e in baza, cu id-urile trimise de
 * browser, iar santierul se inchide in aceeasi tranzactie, doar cu stocul la
 * zero. Trimisa de doua ori, a doua oara nu face nimic.
 */
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Baza } from "../db/client.js";
import { miscare, santier, situatie } from "../db/schema.js";
import { miscariInchidere, stocZero, valideazaInchidere, type RestNumarat } from "../lucrari/inchidere.js";
import { adaugaMiscare, Refuz, stareDepozit } from "./repo.js";
import type { Context } from "./contract.js";

export async function inchideSantier(
  tx: Baza, ctx: Context, id: string, inventar: RestNumarat[], ids: string[], data: string,
): Promise<number> {
  const [s] = await tx.select({ inchis: santier.inchisLa }).from(santier).where(eq(santier.id, id));
  if (!s) throw new Refuz(404, "Șantierul nu e pe server.");
  if (s.inchis) return 0; // inchis deja: retrimisa
  // Redeschis intre timp (D23): inchiderea veche, ajunsa a doua oara, nu-l inchide la loc.
  if (ids.length) {
    const [scrisa] = await tx.select({ id: miscare.id }).from(miscare).where(inArray(miscare.id, ids)).limit(1);
    if (scrisa) return 0;
  }
  // Inchis, situatiile nu se mai schimba (trigger, 0020): una neaprobata ar ramane asa.
  const [asteapta] = await tx.select({ nr: situatie.nr }).from(situatie)
    .where(and(eq(situatie.santierId, id), ne(situatie.stare, "aprobata"))).limit(1);
  if (asteapta) throw new Refuz(409, `Situația nr. ${asteapta.nr} nu e aprobată de client: șantierul se închide după aprobare.`);
  const { miscari } = await stareDepozit(tx);
  const inc = { santier: id, inventar };
  const gresit = valideazaInchidere(inc, miscari);
  if (gresit) throw new Refuz(409, gresit);
  let i = 0;
  const noi = miscariInchidere(inc, miscari, () => {
    const x = ids[i++];
    if (!x) throw new Refuz(400, "Lipsesc id-urile mișcărilor.");
    return x;
  }, data);
  let scrise = 0;
  for (const m of noi) if (await adaugaMiscare(tx, ctx, m)) scrise++;
  if (!stocZero([...miscari, ...noi], id)) throw new Refuz(409, "Stocul șantierului nu ajunge la zero: numără din nou.");
  await tx.update(santier).set({ inchisLa: new Date(data) }).where(eq(santier.id, id));
  return scrise;
}

/**
 * Redeschide un santier inchis (planul v2, D23): doar `inchis_la` se goleste.
 * Ce a plecat la inchidere ramane unde a plecat, deci santierul porneste cu
 * stocul gol, iar a doua inchidere se face ca prima. `inchis` e inchiderea pe
 * care o vedea omul: o cerere intarziata nu redeschide un santier inchis din
 * nou intre timp. Intoarce 1, sau 0 cand e deja deschis (retrimisa).
 *
 * Trigger-ul `santier_inchis` (0023) lasa sa treaca doar cu setarea de aici,
 * locala tranzactiei, si doar pe santierul acesta.
 */
export async function redeschideSantier(tx: Baza, ctx: Context, id: string, inchis: string): Promise<number> {
  const [s] = await tx.select({ inchis: santier.inchisLa }).from(santier).where(eq(santier.id, id)).for("update");
  if (!s) throw new Refuz(404, "Șantierul nu mai există.");
  if (!s.inchis) return 0;
  if (s.inchis.getTime() !== new Date(inchis).getTime()) {
    throw new Refuz(409, "Șantierul a fost închis din nou între timp. Uită-te la el și, dacă e nevoie, redeschide-l iar.");
  }
  await tx.execute(sql`select set_config('app.redeschide_santier', ${`${ctx.tenantId}:${id}`}, true)`);
  await tx.update(santier).set({ inchisLa: null }).where(eq(santier.id, id));
  return 1;
}
