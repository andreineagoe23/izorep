/**
 * Dosarele ofertelor salvate înainte de „Beneficiari” (plan v2, Faza 4): de
 * rulat o dată, după publicare. Ofertele noi își fac singure dosarul.
 *
 *   npm run dosare              arată ce ar face, fără să scrie nimic
 *   npm run dosare -- --scrie   face dosarele
 *
 * Idempotent: a doua rulare spune că toate erau deja. Fișierele descărcate mai
 * demult nu se pot pune (nu s-au păstrat); dosarul se umple de la următoarea
 * descărcare. Rulează ca proprietar (`DATABASE_URL_PROPRIETAR`, sau baza
 * locală), în tenantul `TENANT` (implicit RADOIA), ca `npm run om`.
 */
import { eq } from "drizzle-orm";
import { caTenant, conecteaza, URL_PROPRIETAR } from "../src/db/client.js";
import { tenant } from "../src/db/schema.js";
import { dosareleLucrarilor, type RezultatDosar } from "../src/server/dosare.js";

const arg = process.argv.slice(2);
const scrie = arg.includes("--scrie");
const FEL: Record<RezultatDosar["fel"], string> = {
  facut: "dosar nou", era: "era deja", mutat: "mutat la beneficiarul de acum",
  "fara-beneficiar": "SĂRIT, fără beneficiar scris", "fara-firma": "SĂRIT, fără firmă",
};

/** Oprește tranzacția fără să scrie: proba face exact drumul adevărat, apoi îl dă înapoi. */
class DoarProba extends Error { constructor(readonly rezultate: RezultatDosar[]) { super("doar probă"); } }

const strain = arg.filter((a) => a !== "--scrie");
if (strain.length) { console.error(`Nu știu ce e „${strain[0]}”. Folosire: npm run dosare [-- --scrie]`); process.exit(1); }

const { db, inchide } = conecteaza(process.env["DATABASE_URL_PROPRIETAR"] ?? URL_PROPRIETAR);
try {
  const [t] = await db.select().from(tenant).where(eq(tenant.denumire, process.env["TENANT"] ?? "RADOIA"));
  if (!t) throw new Error("Firma nu există în bază. Rulează întâi: npm run db:seed");
  const rezultate = await caTenant(db, t.id, async (tx) => {
    const r = await dosareleLucrarilor(tx, { tenantId: t.id, utilizatorId: null });
    if (!scrie) throw new DoarProba(r);
    return r;
  }).catch((e: unknown) => {
    if (e instanceof DoarProba) return e.rezultate;
    throw e;
  });
  for (const r of rezultate) console.log(`${FEL[r.fel]}: ${r.client || "?"} › ${r.nume}`);
  const n = (fel: RezultatDosar["fel"]): number => rezultate.filter((r) => r.fel === fel).length;
  console.log(`\n${rezultate.length} lucrări: ${n("facut")} dosare noi, ${n("mutat")} mutate, ${n("era")} erau deja, ${
    n("fara-beneficiar") + n("fara-firma")} sărite.`);
  if (!scrie) console.log("Doar probă, nu s-a scris nimic. Ca să se facă: npm run dosare -- --scrie");
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await inchide();
}
