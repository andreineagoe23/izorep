/**
 * Fișierele vechi din bază, în depozit (docs/plan-r2.md, Faza 2).
 *
 *   npm run fisiere-r2               numără ce e de mutat, pe fiecare firmă; nu scrie nimic
 *   npm run fisiere-r2 -- --scrie    mută: pune, citește înapoi, compară, golește coloana
 *
 * Ca proprietar (`DATABASE_URL_PROPRIETAR`), cu depozitul din aceleași variabile
 * ca serverul (`R2_*`; fără ele, SeaweedFS local). Pe Render, ca `npm run dosare`:
 * de pe laptop, cu IP-ul pus temporar în lista bazei și scos după, cu cheia R2 a
 * depozitului de producție doar în mediul comenzii.
 */
import { conecteaza, URL_PROPRIETAR } from "../src/db/client.js";
import { tenant } from "../src/db/schema.js";
import { deschideDepozitul } from "../src/server/depozit-fisiere.js";
import { mutaFisierele } from "../src/server/muta-fisiere.js";

const arg = process.argv.slice(2);
const scrie = arg.includes("--scrie");
const strain = arg.filter((a) => a !== "--scrie");
if (strain.length) { console.error(`Nu știu ce e „${strain[0]}”. Folosire: npm run fisiere-r2 [-- --scrie]`); process.exit(1); }

const mb = (n: number): string => `${(n / 1024 / 1024).toLocaleString("ro-RO", { maximumFractionDigits: 1 })} MB`;
const { db, inchide } = conecteaza(process.env["DATABASE_URL_PROPRIETAR"] ?? URL_PROPRIETAR);
try {
  const { depozit, avertisment } = await deschideDepozitul();
  if (avertisment && scrie) throw new Error(avertisment);
  console.log(`Depozitul: ${depozit.unde}${avertisment ? ` (${avertisment})` : ""}`);
  for (const t of await db.select({ id: tenant.id, denumire: tenant.denumire }).from(tenant)) {
    const rez = await mutaFisierele(db, depozit, t.id, { scrie });
    const total = rez.reduce((s, r) => s + r.randuri, 0);
    console.log(`\n${t.denumire}: ${total ? `${total} fișiere în bază` : "nimic de mutat"}`);
    for (const r of rez) if (r.randuri) console.log(`  ${r.tabel}: ${r.randuri} (${mb(r.octeti)})${scrie ? `, mutate ${r.mutate}` : ""}`);
  }
  if (!scrie) console.log("\nDoar numărat, nu s-a scris nimic. Ca să se mute: npm run fisiere-r2 -- --scrie");
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await inchide();
}
