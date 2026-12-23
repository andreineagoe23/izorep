/**
 * Depozitul de fișiere, de pe laptop (docs/plan-r2.md, Fazele 2 și 4).
 *
 *   npm run fisiere-r2                        numără ce e încă în bază, pe fiecare firmă; nu scrie nimic
 *   npm run fisiere-r2 -- --scrie             mută: pune, citește înapoi, compară, golește coloana
 *   npm run fisiere-r2 -- --orfani            obiectele fără rând și rândurile fără obiect; nu șterge
 *   npm run fisiere-r2 -- --sterge-orfani     șterge obiectele fără rând mai vechi de o zi
 *   npm run fisiere-r2 -- --copie <dosar>     tot depozitul pe disc (doar ce lipsește de acolo)
 *   npm run fisiere-r2 -- --restaureaza <dosar>   pune în depozit ce lipsește, din copie
 *
 * Ca proprietar (`DATABASE_URL_PROPRIETAR`), cu depozitul din aceleași variabile
 * ca serverul (`R2_*`; fără ele, SeaweedFS local). Pe Render, ca `npm run dosare`:
 * de pe laptop, cu IP-ul pus temporar în lista bazei și scos după, cu cheia R2 a
 * depozitului de producție doar în mediul comenzii. `--copie` și `--restaureaza`
 * nu folosesc baza.
 */
import { conecteaza, URL_PROPRIETAR } from "../src/db/client.js";
import { tenant } from "../src/db/schema.js";
import { copiazaDepozitul, potrivire, restaureazaDepozitul, stergeOrfanii } from "../src/server/curatenie-fisiere.js";
import { deschideDepozitul } from "../src/server/depozit-fisiere.js";
import { mutaFisierele } from "../src/server/muta-fisiere.js";

const FOLOSIRE = "Folosire: npm run fisiere-r2 [-- --scrie | --orfani | --sterge-orfani | --copie <dosar> | --restaureaza <dosar>]";
const COMENZI = ["--scrie", "--orfani", "--sterge-orfani", "--copie", "--restaureaza"];
const arg = process.argv.slice(2);
const [comanda, dosar] = arg;
const cuDosar = comanda === "--copie" || comanda === "--restaureaza";
if ((comanda && !COMENZI.includes(comanda)) || arg.length > (cuDosar ? 2 : 1) || (cuDosar && !dosar)) {
  console.error(`Nu înțeleg „${arg.join(" ")}”. ${FOLOSIRE}`);
  process.exit(1);
}

const mb = (n: number): string => `${(n / 1024 / 1024).toLocaleString("ro-RO", { maximumFractionDigits: 1 })} MB`;
const scrie = comanda !== undefined && comanda !== "--orfani";
const { db, inchide } = conecteaza(process.env["DATABASE_URL_PROPRIETAR"] ?? URL_PROPRIETAR);
try {
  const { depozit, avertisment } = await deschideDepozitul();
  if (avertisment && scrie) throw new Error(avertisment);
  console.log(`Depozitul: ${depozit.unde}${avertisment ? ` (${avertisment})` : ""}`);

  if (comanda === "--copie") {
    const r = await copiazaDepozitul(depozit, dosar!, (_, adus) => { if (adus) process.stdout.write("."); });
    console.log(`\nCopia în ${dosar}: ${r.aduse} aduse (${mb(r.octeti)}), ${r.erau} erau deja.`);
  } else if (comanda === "--restaureaza") {
    const r = await restaureazaDepozitul(depozit, dosar!);
    console.log(`Din ${dosar}: ${r.puse} puse înapoi, ${r.erau} erau deja în depozit.`);
  } else if (comanda === "--orfani" || comanda === "--sterge-orfani") {
    const p = comanda === "--orfani" ? await potrivire(db, depozit) : await stergeOrfanii(db, depozit);
    console.log(`Depozitul are ${p.obiecte} obiecte, baza cere ${p.chei}.`);
    console.log(`Fără rând, mai vechi de o zi: ${p.orfani.length} (${mb(p.orfani.reduce((s, o) => s + o.marime, 0))})`);
    for (const o of p.orfani.slice(0, 20)) console.log(`  ${o.cheie}  ${o.modificat.toISOString().slice(0, 10)}`);
    if (p.orfani.length > 20) console.log(`  … și încă ${p.orfani.length - 20}`);
    if (p.preaNoi) console.log(`Fără rând, dar mai noi de o zi (lăsate): ${p.preaNoi}`);
    if (p.lipsa.length) {
      console.log(`RÂNDURI FĂRĂ OBIECT: ${p.lipsa.length}`);
      for (const c of p.lipsa.slice(0, 20)) console.log(`  ${c}`);
      process.exitCode = 1;
    }
    if ("sterse" in p) console.log(`Șterse: ${p.sterse}.`);
    else if (p.orfani.length) console.log("Doar listat. Ca să se șteargă: npm run fisiere-r2 -- --sterge-orfani");
  } else {
    for (const t of await db.select({ id: tenant.id, denumire: tenant.denumire }).from(tenant)) {
      const rez = await mutaFisierele(db, depozit, t.id, { scrie });
      const total = rez.reduce((s, r) => s + r.randuri, 0);
      console.log(`\n${t.denumire}: ${total ? `${total} fișiere în bază` : "nimic de mutat"}`);
      for (const r of rez) if (r.randuri) console.log(`  ${r.tabel}: ${r.randuri} (${mb(r.octeti)})${scrie ? `, mutate ${r.mutate}` : ""}`);
    }
    if (!scrie) console.log("\nDoar numărat, nu s-a scris nimic. Ca să se mute: npm run fisiere-r2 -- --scrie");
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await inchide();
}
