/**
 * Conturile pe Postgres real (21 octombrie 2026): intrarea cu email și parolă,
 * blocarea după parole greșite, parola temporară, ieșirea, contul
 * dezactivat; versiunea pe cerere și necesar (doi oameni nu se mai
 * suprascriu); jurnalul „cine a schimbat ce”.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, type AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { eq, sql } from "drizzle-orm";
import { bazaDisponibila } from "./conditii.js";
import { caTenant, conecteaza, purjeazaTenant, URL_PROPRIETAR } from "../src/db/client.js";
import { firma, tenant, utilizator } from "../src/db/schema.js";
import { ANTET_CSRF, creeazaServer } from "../src/server/app.js";
import { depozitInMemorie } from "../src/server/depozit-fisiere.js";
import { hashParola } from "../src/server/parola.js";
import { COOKIE, PRAG_BLOCARE } from "../src/server/securitate.js";
import { asiguraCont } from "../src/server/intrare.js";
import { serverCuCont } from "./cu-cont.js";
import type { CererePeFir } from "../src/server/contract.js";

const app$ = conecteaza();
const prop = conecteaza(URL_PROPRIETAR);
const disponibila = bazaDisponibila(await app$.db.execute(sql`select 1`).then(() => true, () => false), "testele conturilor");
const daca = () => (disponibila ? it : it.skip);

let tenantId = "";
let server: ReturnType<typeof creeazaServer>;
const PAROLA = "o-parola-buna-7";

beforeAll(async () => {
  if (!disponibila) return;
  const [t] = await prop.db.insert(tenant).values({ denumire: `CONTURI-${Date.now()}` }).returning();
  tenantId = t!.id;
  await caTenant(prop.db, tenantId, (tx) => tx.insert(firma).values({ tenantId, cod: "radoia", denumire: "RADOIA ISOLIRUNG SRL", serieOferta: "RAD" }));
  server = creeazaServer({ db: app$.db, tenantId, fisiere: depozitInMemorie() });
});

afterAll(async () => {
  if (disponibila && tenantId) await purjeazaTenant(prop.db, tenantId);
  await app$.inchide();
  await prop.inchide();
});

let n = 0;
async function cont(p: { temporara?: boolean; nume?: string } = {}): Promise<string> {
  const email = `om${++n}-${Date.now()}@izorep.test`;
  await caTenant(app$.db, tenantId, async (tx) => tx.insert(utilizator).values({
    tenantId, email, nume: p.nume ?? `Om ${n}`, rol: "birou", parolaHash: await hashParola(PAROLA), parolaTemporara: p.temporara ?? false,
  }));
  return email;
}

const json = { "content-type": "application/json", [ANTET_CSRF]: "1" };
async function intra(email: string, parola = PAROLA, ip?: string) {
  const headers = ip ? { ...json, "x-forwarded-for": ip } : json;
  const r = await server.request("/api/intrare", { method: "POST", headers, body: JSON.stringify({ email, parola }) });
  const setCookie = r.headers.get("set-cookie") ?? "";
  return { status: r.status, corp: await r.json() as { eroare?: string }, setCookie, cookie: new RegExp(`${COOKIE}=([^;]*)`).exec(setCookie)?.[1] ?? "" };
}
const cuCookie = (cookie: string, init: RequestInit = {}) => ({ ...init, headers: { ...json, ...(init.headers as object), cookie: `${COOKIE}=${cookie}` } });

describe("intrarea", () => {
  daca()("bună: sesiune în cookie HttpOnly, SameSite; /api/stare spune cine; datele se deschid", async () => {
    const email = await cont({ nume: "Ion Tehnic" });
    const r = await intra(email.toUpperCase());
    expect(r.status).toBe(200);
    expect(r.setCookie).toMatch(/HttpOnly/);
    expect(r.setCookie).toMatch(/SameSite=Lax/);
    expect(r.setCookie).not.toMatch(/Secure/);
    const stare = await (await server.request("/api/stare", cuCookie(r.cookie))).json();
    expect(stare.eu).toMatchObject({ nume: "Ion Tehnic", email, parolaTemporara: false });
    expect((await server.request("/api/date", cuCookie(r.cookie))).status).toBe(200);
    const jurnal = await (await server.request("/api/jurnal", cuCookie(r.cookie))).json();
    expect(jurnal[0]).toMatchObject({ cine: "Ion Tehnic", actiune: "a intrat în aplicație" });
  });

  daca()("pe https cookie-ul e Secure", async () => {
    const email = await cont();
    const r = await server.request("/api/intrare", {
      method: "POST", headers: { ...json, "x-forwarded-proto": "https" }, body: JSON.stringify({ email, parola: PAROLA }),
    });
    expect(r.headers.get("set-cookie")).toMatch(/Secure/);
  });

  daca()("email necunoscut și parolă greșită: același răspuns, ca să nu se afle ce adrese au cont", async () => {
    const email = await cont();
    const gresita = await intra(email, "nu-e-parola-1");
    const necunoscut = await intra("nimeni@izorep.test", "nu-e-parola-1");
    expect(gresita.status).toBe(401);
    expect(necunoscut.status).toBe(401);
    expect(gresita.corp).toEqual(necunoscut.corp);
    expect(gresita.cookie).toBe("");
  });

  daca()(`după ${PRAG_BLOCARE} parole greșite se blochează calculatorul, nu contul: de pe alt calculator, contul intră`, async () => {
    const email = await cont();
    const strain = "203.0.113.7";
    for (let i = 1; i < PRAG_BLOCARE; i++) expect((await intra(email, "gresita-123", strain)).status).toBe(401);
    const blocat = await intra(email, "gresita-123", strain);
    expect(blocat.status).toBe(423);
    expect(blocat.corp.eroare).toContain("de pe acest calculator");
    expect((await intra(email, PAROLA, strain)).status).toBe(423);
    // Firma, de pe calculatorul ei, intră.
    expect((await intra(email, PAROLA, "198.51.100.4")).status).toBe(200);
    // Un email fără cont se blochează la fel: răspunsul nu spune ce adrese au cont.
    for (let i = 1; i < PRAG_BLOCARE; i++) expect((await intra("nimeni@izorep.test", "gresita-123", strain)).status).toBe(401);
    expect((await intra("nimeni@izorep.test", "gresita-123", strain)).status).toBe(423);
  });

  daca()("cu parola temporară nu se vede nimic până nu-și alege alta; apoi da", async () => {
    const email = await cont({ temporara: true });
    const { cookie } = await intra(email);
    expect((await server.request("/api/date", cuCookie(cookie))).status).toBe(403);
    const slaba = await server.request("/api/parola", cuCookie(cookie, { method: "POST", body: JSON.stringify({ veche: PAROLA, noua: "scurta" }) }));
    expect(slaba.status).toBe(400);
    const buna = await server.request("/api/parola", cuCookie(cookie, { method: "POST", body: JSON.stringify({ veche: PAROLA, noua: "parola-mea-noua-9" }) }));
    expect(buna.status).toBe(200);
    expect((await server.request("/api/date", cuCookie(cookie))).status).toBe(200);
    expect((await intra(email)).status).toBe(401);
    expect((await intra(email, "parola-mea-noua-9")).status).toBe(200);
  });

  daca()("schimbarea parolei închide celelalte sesiuni; ieșirea o închide pe a ei", async () => {
    const email = await cont();
    const unu = (await intra(email)).cookie;
    const doi = (await intra(email)).cookie;
    await server.request("/api/parola", cuCookie(unu, { method: "POST", body: JSON.stringify({ veche: PAROLA, noua: "alta-parola-buna-3" }) }));
    expect((await server.request("/api/date", cuCookie(doi))).status).toBe(401);
    expect((await server.request("/api/date", cuCookie(unu))).status).toBe(200);
    await server.request("/api/iesire", cuCookie(unu, { method: "POST", body: "{}" }));
    expect((await server.request("/api/date", cuCookie(unu))).status).toBe(401);
  });

  daca()("contul dezactivat nu mai intră, iar sesiunea lui nu mai merge", async () => {
    const email = await cont();
    const { cookie } = await intra(email);
    await caTenant(app$.db, tenantId, (tx) => tx.update(utilizator).set({ activ: false }).where(eq(utilizator.email, email)));
    expect((await server.request("/api/date", cuCookie(cookie))).status).toBe(401);
    expect((await intra(email)).status).toBe(401);
  });

  daca()("un cookie inventat nu deschide nimic", async () => {
    expect((await server.request("/api/date", cuCookie("inventat"))).status).toBe(401);
  });

  // hono <= 4.13.15 și @hono/node-server <= 2.1.5 (urcate pe 30 noiembrie 2026) aveau căi prin care
  // o cerere sărea un middleware, iar verificarea contului e un middleware. Pe un server HTTP adevărat,
  // nu prin `app.request`: o parte din ele țin de cum citește `@hono/node-server` calea.
  daca()("fără cont, nicio cale ciudată nu dă datele", async () => {
    const http = serve({ fetch: server.fetch, port: 0, hostname: "127.0.0.1" });
    await new Promise<void>((gata) => http.once("listening", () => gata()));
    const port = (http.address() as AddressInfo).port;
    const cere = (cale: string) => new Promise<{ status: number; tip: string; corp: string }>((gata, rau) => {
      const s = connect(port, "127.0.0.1", () => s.write(`GET ${cale} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`));
      let r = "";
      s.on("data", (d) => { r += d.toString("latin1"); });
      s.on("end", () => {
        const [cap = "", ...corp] = r.split("\r\n\r\n");
        gata({ status: Number(/^HTTP\/1\.1 (\d+)/.exec(cap)?.[1] ?? 0), tip: /content-type: ([^\r\n]*)/i.exec(cap)?.[1] ?? "", corp: corp.join("") });
      });
      s.on("error", rau);
    });
    try {
      expect((await cere("/api/date")).status).toBe(401);
      for (const cale of ["/api\\date", "/api%5Cdate", "//api/date", "/api//date", "/API/date", "/api/date%0A",
        "/api/./date", "/api/%2e/date", "/x/../api/date", "/api/date/", "/api/jurnal%0D%0A"]) {
        const r = await cere(cale);
        const dateDeschise = r.status === 200 && r.tip.includes("json");
        expect(dateDeschise, `${cale}: ${r.status} ${r.tip} ${r.corp.slice(0, 80)}`).toBe(false);
      }
    } finally {
      await new Promise((gata) => http.close(gata));
    }
  });
});

describe("doi oameni pe același lucru", () => {
  const cerere = (id: string, versiune?: number): CererePeFir => ({
    id, nume: "dublu.xlsx", marime: 3, cand: "2026-10-21T08:00:00.000Z", model: null,
    pozitii: 0, tarifate: 0, valoare: 0, extrase: [], editari: [], fisier: Buffer.from("abc").toString("base64"),
    ...(versiune !== undefined ? { versiune } : {}),
  });

  daca()("cererea: al doilea care salvează peste o versiune veche primește 409, cu numele primului", async () => {
    const ana = serverCuCont({ db: app$.db, tenantId }, "Ana Birou");
    const dan = serverCuCont({ db: app$.db, tenantId }, "Dan Tehnic");
    const put = (s: typeof ana, c: CererePeFir) => s.request(`/api/cereri/${c.id}`, { method: "PUT", headers: json, body: JSON.stringify(c) });
    const unu = await put(ana, cerere("dublu-1"));
    expect(await unu.json()).toEqual({ ok: true, versiune: 1 });
    // Amândoi au deschis versiunea 1. Dan salvează primul.
    expect(await (await put(dan, cerere("dublu-1", 1))).json()).toEqual({ ok: true, versiune: 2 });
    const ana2 = await put(ana, cerere("dublu-1", 1));
    expect(ana2.status).toBe(409);
    expect((await ana2.json()).eroare).toContain("de Dan Tehnic");
    // Pe versiunea lui Dan, Ana salvează.
    expect(await (await put(ana, cerere("dublu-1", 2))).json()).toEqual({ ok: true, versiune: 3 });
    // Jurnalul spune cine a salvat.
    const j = await (await ana.request("/api/jurnal")).json() as { cine: string; actiune: string; obiect: string }[];
    expect(j.filter((r) => r.obiect === "dublu-1").map((r) => r.cine)).toEqual(["Ana Birou", "Dan Tehnic", "Ana Birou"]);
  });

  daca()("necesarul, la fel", async () => {
    const ana = serverCuCont({ db: app$.db, tenantId }, "Ana Birou");
    const dan = serverCuCont({ db: app$.db, tenantId }, "Dan Tehnic");
    const nec = (versiune?: number) => ({ id: "nec-dublu", creat: "2026-10-21", fisier: "x.xlsx", obiectiv: "O", materiale: [], ...(versiune ? { versiune } : {}) });
    const put = (s: typeof ana, v?: number) => s.request("/api/necesare/nec-dublu", { method: "PUT", headers: json, body: JSON.stringify(nec(v)) });
    expect(await (await put(ana)).json()).toEqual({ ok: true, versiune: 1 });
    expect((await put(dan, 1)).status).toBe(200);
    const r = await put(ana, 1);
    expect(r.status).toBe(409);
    expect((await r.json()).eroare).toContain("Lista de materiale a fost salvată de Dan Tehnic");
    const date = await (await ana.request("/api/date")).json();
    expect(date.depozit.necesare.find((x: { id: string }) => x.id === "nec-dublu").versiune).toBe(2);
  });
});

describe("documentele atașate", () => {
  daca()("doar poze și PDF: un SVG (pagină cu scripturi) se refuză", async () => {
    const s = serverCuCont({ db: app$.db, tenantId });
    const r = await s.request("/api/comenzi/c-x/documente", {
      method: "POST", headers: json,
      body: JSON.stringify({ id: "d1", tip: "aviz", numar: "1", nume: "a.svg", fisier: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }),
    });
    expect(r.status).toBe(400);
  });
});

describe("contul firmei din mediu (Render, 22 octombrie)", () => {
  daca()("se face la pornire, e singurul activ, iar a doua pornire nu-l schimbă", async () => {
    const vechi = await cont();
    const c = { email: `Firma-${Date.now()}@izorep.test`, nume: "Birou firmă", parola: "parola-firmei-9" };
    expect(await asiguraCont(app$.db, tenantId, c)).toBe("creat");
    expect(await asiguraCont(app$.db, tenantId, c)).toBe("neschimbat");
    expect((await intra(c.email.toLowerCase(), c.parola)).status).toBe(200);
    expect((await intra(vechi)).status).toBe(401);
    expect(await asiguraCont(app$.db, tenantId, { ...c, parola: "alta-parola-buna-5" })).toBe("actualizat");
    expect((await intra(c.email, c.parola)).status).toBe(401);
    await expect(asiguraCont(app$.db, tenantId, { ...c, parola: "scurta" })).rejects.toThrow("IZOREP_CONT_PAROLA");
  });
});
