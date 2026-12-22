/**
 * Mutarea fișierelor vechi din bază în depozit (docs/plan-r2.md, Faza 2):
 * `npm run fisiere-r2` (doar numără) și `npm run fisiere-r2 -- --scrie`.
 *
 * Pe fiecare rând cu `bytea` și fără `cheie`: pune obiectul, îl citește înapoi
 * și compară amprenta cu a octeților din bază, abia apoi golește coloana și pune
 * cheia, sub `app.muta_fisier` (singurul UPDATE pe care trigger-ele îl lasă,
 * migrarea 0025). Un rând pe tranzacție, citit singur: câte 50 de fișiere de
 * 15 MB deodată ar însemna sute de MB în memorie. Repetat, nu mai găsește nimic.
 *
 * Se rulează ca proprietar; pe Render proprietarul e supus RLS-ului, deci totul
 * se face pe firmă (`caTenant`). Local proprietarul e superuser și ocolește RLS:
 * de aceea fiecare interogare cere și `tenant_id`, altfel rândurile altei firme
 * ar intra sub cheia firmei de acum.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { caTenant, type Baza } from "../db/client.js";
import { tipFisier } from "../lucrari/dosare.js";
import { cheieFisier, type DepozitFisiere, type TabelFisier } from "./depozit-fisiere.js";

/** Unde stau octeții și tipul, pe fiecare tabel. Numele intră în SQL brut: sunt doar acestea, scrise aici. */
const TABELE: Record<TabelFisier, { octeti: string; tip: string | null; nume: string | null }> = {
  cerere: { octeti: "fisier", tip: null, nume: "nume" },
  fisier: { octeti: "continut", tip: "tip", nume: null },
  document_furnizor: { octeti: "fisier", tip: "tip_fisier", nume: null },
  masuratoare: { octeti: "poza", tip: "tip_poza", nume: null },
};

export interface RezultatTabel { tabel: TabelFisier; randuri: number; octeti: number; mutate: number }

const LOT = 50;
const amprenta = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

type Rand = { id: string; octeti: Buffer | null; tip: string | null; nume: string | null };

/** Ce e de mutat pe o firmă și, cu `scrie`, mutarea. Fără `scrie` nu atinge nici baza, nici depozitul. */
export async function mutaFisierele(
  db: Baza, fisiere: DepozitFisiere, tenantId: string, o: { scrie: boolean; laRand?: (tabel: TabelFisier, id: string) => void },
): Promise<RezultatTabel[]> {
  const rezultate: RezultatTabel[] = [];
  for (const [tabel, c] of Object.entries(TABELE) as [TabelFisier, (typeof TABELE)[TabelFisier]][]) {
    const [n] = await caTenant(db, tenantId, (tx) => tx.execute(sql`
      select count(*)::int as randuri, coalesce(sum(octet_length(${sql.raw(c.octeti)})), 0)::bigint::text as octeti
      from ${sql.raw(tabel)} where tenant_id = ${tenantId} and ${sql.raw(c.octeti)} is not null and cheie is null`)) as unknown as { randuri: number; octeti: string }[];
    const r: RezultatTabel = { tabel, randuri: n!.randuri, octeti: Number(n!.octeti), mutate: 0 };
    rezultate.push(r);
    if (!o.scrie) continue;

    // Câte un lot de id-uri, fără octeți; un rând care nu se mută (refuzat) nu mai e cerut în rularea asta.
    const sarite = new Set<string>();
    for (;;) {
      const ids = (await caTenant(db, tenantId, (tx) => tx.execute(sql`
        select id::text as id from ${sql.raw(tabel)}
        where tenant_id = ${tenantId} and ${sql.raw(c.octeti)} is not null and cheie is null
        order by id limit ${LOT + sarite.size}`)) as unknown as { id: string }[]).map((x) => x.id).filter((id) => !sarite.has(id)).slice(0, LOT);
      if (!ids.length) break;
      for (const id of ids) {
        if (await mutaRandul(db, fisiere, tenantId, tabel, id)) { r.mutate++; o.laRand?.(tabel, id); } else sarite.add(id);
      }
    }
  }
  return rezultate;
}

async function mutaRandul(db: Baza, fisiere: DepozitFisiere, tenantId: string, tabel: TabelFisier, id: string): Promise<boolean> {
  const c = TABELE[tabel];
  const [rand] = await caTenant(db, tenantId, (tx) => tx.execute(sql`
    select ${sql.raw(c.octeti)} as octeti, ${sql.raw(c.tip ?? "null")} as tip, ${sql.raw(c.nume ?? "null")} as nume
    from ${sql.raw(tabel)} where tenant_id = ${tenantId} and id::text = ${id} and cheie is null`)) as unknown as Rand[];
  if (!rand?.octeti) return false;
  const octeti = rand.octeti;
  const tip = rand.tip ?? (rand.nume ? tipFisier(rand.nume, octeti) : null) ?? "application/octet-stream";
  const cheie = cheieFisier(tenantId, tabel, id);
  await fisiere.pune(cheie, octeti, tip);
  // Citit înapoi și comparat: rândul se golește doar când depozitul are exact aceiași octeți.
  if (amprenta(await fisiere.ia(cheie)) !== amprenta(octeti)) {
    await fisiere.sterge([cheie]);
    throw new Error(`${tabel} ${id}: depozitul a întors alți octeți decât cei din bază; rândul a rămas neatins.`);
  }
  const mutat = await caTenant(db, tenantId, async (tx) => {
    await tx.execute(sql`select set_config('app.muta_fisier', ${tenantId}, true)`);
    const r = await tx.execute(sql`update ${sql.raw(tabel)} set ${sql.raw(c.octeti)} = null, cheie = ${cheie}
      where tenant_id = ${tenantId} and id::text = ${id} and cheie is null and ${sql.raw(c.octeti)} is not null
      returning 1 as ok`) as unknown as unknown[];
    return r.length === 1;
  });
  // Rândul s-a schimbat între timp (șters, mutat de altă rulare): obiectul nostru nu e al nimănui.
  if (!mutat) await fisiere.sterge([cheie]);
  return mutat;
}
