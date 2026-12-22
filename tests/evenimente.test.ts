/**
 * Plan v2, Faza 2: două calculatoare pe același cont. Ce scrie unul ajunge la
 * celălalt pe `/api/evenimente`, cu semnul sesiunii care a scris; `/api/date`
 * neschimbată răspunde 304.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { bazaDisponibila } from "./conditii.js";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR } from "../src/db/client.js";
import { firma, tenant, utilizator } from "../src/db/schema.js";
import { ANTET_CSRF, creeazaServer } from "../src/server/app.js";
import { depozitInMemorie } from "../src/server/depozit-fisiere.js";
import { hashParola } from "../src/server/parola.js";
import { COOKIE } from "../src/server/securitate.js";
import { canalNou, semnSesiune } from "../src/server/evenimente.js";
import type { CererePeFir } from "../src/server/contract.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele evenimentelor");
const daca = () => (disponibila ? it : it.skip);

let tenantId = "";
let server: ReturnType<typeof creeazaServer>;
const PAROLA = "o-parola-buna-7";
const EMAIL = `comun-${Date.now()}@izorep.test`;

beforeAll(async () => {
  if (!disponibila) return;
  const [t] = await prop.db.insert(tenant).values({ denumire: `EVENIMENTE-${Date.now()}` }).returning();
  tenantId = t!.id;
  await caTenant(prop.db, tenantId, async (tx) => {
    await tx.insert(firma).values({ tenantId, cod: "radoia", denumire: "RADOIA ISOLIRUNG SRL", serieOferta: "RAD" });
    await tx.insert(utilizator).values({ tenantId, email: EMAIL, nume: "Contul comun", rol: "birou", parolaHash: await hashParola(PAROLA) });
  });
  server = creeazaServer({ db: app$.db, tenantId, pingMs: 50, fisiere: depozitInMemorie() });
});

afterAll(async () => {
  if (disponibila && tenantId) await purjeazaTenant(prop.db, tenantId);
  await app$.inchide();
  await prop.inchide();
});

const json = { "content-type": "application/json", [ANTET_CSRF]: "1" };
async function intra(): Promise<string> {
  const r = await server.request("/api/intrare", { method: "POST", headers: json, body: JSON.stringify({ email: EMAIL, parola: PAROLA }) });
  return new RegExp(`${COOKIE}=([^;]*)`).exec(r.headers.get("set-cookie") ?? "")![1]!;
}
const cu = (cookie: string, init: RequestInit = {}): RequestInit => ({ ...init, headers: { ...json, ...(init.headers as object), cookie: `${COOKIE}=${cookie}` } });

const cerere = (id: string): CererePeFir => ({
  id, nume: "test.xlsx", marime: 3, cand: "2026-12-21T08:00:00.000Z", model: null,
  pozitii: 0, tarifate: 0, valoare: 0, extrase: [], editari: [],
  fisier: Buffer.from("abc").toString("base64"),
});

/** Citește mesajele SSE până la `cate` de felul cerut (sau 3 s). */
async function mesaje(r: Response, fel: string, cate: number): Promise<{ event: string; data: string }[]> {
  const cititor = r.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const gasite: { event: string; data: string }[] = [];
  const pana = Date.now() + 3000;
  while (gasite.filter((m) => m.event === fel).length < cate && Date.now() < pana) {
    const { value, done } = await cititor.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const bloc = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.*)$/m.exec(bloc)?.[1] ?? "message";
      const data = /^data: (.*)$/m.exec(bloc)?.[1] ?? "";
      gasite.push({ event: ev, data });
    }
  }
  await cititor.cancel();
  return gasite;
}

describe("schimbările vin singure (D27)", () => {
  daca()("a doua sesiune a aceluiași cont primește scrierea primeia, cu semnul ei", async () => {
    const a = await intra();
    const b = await intra();
    expect(a).not.toBe(b);
    const flux = await server.request("/api/evenimente", cu(b));
    expect(flux.status).toBe(200);
    expect(flux.headers.get("content-type")).toContain("text/event-stream");
    const citite = mesaje(flux, "schimbare", 1);
    // Ascultarea pornește în flux; scrierea vine după ce primul mesaj a plecat.
    await new Promise((r) => setTimeout(r, 30));
    expect((await server.request("/api/cereri/ev-1", cu(a, { method: "PUT", body: JSON.stringify(cerere("ev-1")) }))).status).toBe(200);
    const m = await citite;
    expect(JSON.parse(m.find((x) => x.event === "eu")!.data)).toEqual({ sesiune: semnSesiune(b) });
    const s = JSON.parse(m.find((x) => x.event === "schimbare")!.data);
    expect(s).toMatchObject({ cine: "Contul comun", actiune: "a salvat cererea", obiect: "ev-1", sesiune: semnSesiune(a) });
  });

  daca()("legătura deschisă primește ping, ca proxy-ul s-o țină", async () => {
    const flux = await server.request("/api/evenimente", cu(await intra()));
    expect((await mesaje(flux, "ping", 1)).some((m) => m.event === "ping")).toBe(true);
  });

  daca()("fără cont, nimic", async () => {
    expect((await server.request("/api/evenimente")).status).toBe(401);
  });

  daca()("/api/date neschimbată: 304 fără corp; după o scriere, alt ETag", async () => {
    const a = await intra();
    const r1 = await server.request("/api/date", cu(a));
    const etag = r1.headers.get("etag")!;
    expect(etag).toMatch(/^".+"$/);
    expect((await r1.json()).planuri).toEqual([]);
    const r2 = await server.request("/api/date", cu(a, { headers: { "if-none-match": etag } }));
    expect([r2.status, await r2.text()]).toEqual([304, ""]);
    expect((await server.request("/api/ambalaje", cu(a, {
      method: "PUT", body: JSON.stringify({ cheie: "elastomer|placa|19|0|", ambalaj: { unitate: "cutie", continut: 12 } }),
    }))).status).toBe(200);
    const r3 = await server.request("/api/date", cu(a, { headers: { "if-none-match": etag } }));
    expect(r3.status).toBe(200);
    expect(r3.headers.get("etag")).not.toBe(etag);
  });
});

describe("canalul", () => {
  it("după oprire, ascultătorul nu mai primește; o eroare a unuia nu-i oprește pe ceilalți", () => {
    const c = canalNou();
    const primite: string[] = [];
    const opreste = c.asculta((e) => primite.push(e.actiune));
    c.asculta(() => { throw new Error("pagină stricată"); });
    const e = { cand: "", cine: "x", actiune: "a", obiect: null, sesiune: "s" };
    const vechi = console.error;
    console.error = () => undefined;
    c.publica(e);
    opreste();
    c.publica({ ...e, actiune: "b" });
    console.error = vechi;
    expect([primite, c.ascultatori()]).toEqual([["a"], 1]);
  });
});
