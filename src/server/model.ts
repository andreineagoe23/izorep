/**
 * Stratul cu model pe server: `/api/extrage` (liniile din Excel pe care
 * regulile nu le-au citit) si `/api/poza` (pozele din carnetul de santier).
 *
 * Pana la Faza 3 traiau doar in `vite dev`, deci pe serverul adevarat importul
 * ramanea pe reguli, iar Masuratorile din poze nu mergeau deloc. Aici stau
 * dupa intrare: le cheama doar un om cu cont, iar cheia OpenAI ramane in
 * procesul serverului, niciodata in pagina.
 *
 * Contractul cu ecranele e cel de pana acum: GET spune daca modelul e
 * disponibil, POST face treaba. Ce iese din model trece prin schema inca o data
 * inainte sa plece spre pagina; preturile nu trec niciodata pe aici.
 */
import { Hono } from "hono";
import { z } from "zod";
import { extrageCuModel, MODEL_IMPLICIT, pragIncredere } from "../import/extract-llm.js";
import { RaspunsModel, type LinieExtrasa } from "../import/schema.js";
import { citestePoza, MODEL_POZE_IMPLICIT, type RezultatPoza } from "../santier/extrage-poza.js";
import { CitireAviz } from "../stoc/aviz.js";
import { citesteAviz } from "../stoc/aviz-model.js";
import type { FoaieBruta } from "../import/rand.js";
import { mesajPlafon, PLAFOANE_IMPLICITE, type Limita, type Plafoane } from "./limita-model.js";

/** Plafon per cerere: un fisier de 3.000 de randuri nu porneste 3.000 de extrageri dintr-un clic gresit. */
export const MAX_LINII = 400;

export interface LinieDeExtras { index: number; text: string; um?: string; sectiune?: string }

export interface OptiuniModel {
  /** Fara cheie, rutele spun „indisponibil” si ecranele merg pe reguli, ca pe Pages. */
  cheie?: string;
  model: string;
  modelPoze: string;
  prag: number;
  lot: number;
  concurenta: number;
  /** Plafonul zilnic (`limita-model.ts`); lipsa = fara plafon (teste, CLI). Pe server il pune `porneste.ts`. */
  limita?: Limita;
  plafoane?: Plafoane;
  /** Inlocuibile in teste: fara retea, fara OpenAI. */
  extrage?: (linii: LinieDeExtras[], o: { apiKey: string; model: string; dimensiuneLot: number; concurenta: number }) => Promise<LinieExtrasa[]>;
  citeste?: (imagine: string, o: { apiKey: string; model: string }) => Promise<Pick<RezultatPoza, "termeni" | "note" | "model"> & Partial<Pick<RezultatPoza, "numar_pagina" | "antete">>>;
  citesteAviz?: (fisier: string, o: { apiKey: string; model: string; nume?: string }) => Promise<CitireAviz & { model: string }>;
  /** Coloanele unei foi (`/api/mapare`, `import-firma.ts`); lipsa = `mapeazaFoaie`. */
  mapeaza?: (foaie: FoaieBruta, o: { apiKey: string; model: string }) => Promise<unknown>;
}

/** Din mediu, cu aceleasi variabile si implicite ca CLI-ul si `vite dev` de pana acum. */
export function optiuniModelDinMediu(env: NodeJS.ProcessEnv = process.env): OptiuniModel {
  const nr = (c: string, i: number): number => {
    const v = Number(env[c]);
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : i;
  };
  return {
    ...(env["OPENAI_API_KEY"] ? { cheie: env["OPENAI_API_KEY"] } : {}),
    // `||`, nu `??`: o variabilă scrisă goală în `.env` e „nescrisă”, nu un nume de model gol.
    model: env["OPENAI_MODEL"]?.trim() || MODEL_IMPLICIT,
    modelPoze: env["IZOREP_MODEL_POZE"]?.trim() || MODEL_POZE_IMPLICIT,
    prag: pragIncredere(env["IZOREP_CONFIDENCE_THRESHOLD"]),
    lot: nr("IZOREP_LOT", 25),
    // Prima manevra cand contul OpenAI da 429: IZOREP_CONCURENTA=1.
    concurenta: nr("IZOREP_CONCURENTA", 4),
  };
}

const CerereExtragere = z.object({
  linii: z.array(z.object({
    index: z.number().int().nonnegative(), text: z.string().max(4000),
    um: z.string().max(50).optional(), sectiune: z.string().max(1000).optional(),
  })),
});
const CererePoza = z.object({ imagine: z.string().startsWith("data:image/") });
const CerereAviz = z.object({
  fisier: z.string().regex(/^data:(image\/[\w.+-]+|application\/pdf);base64,/), nume: z.string().max(200).optional(),
});

/** Rutele, de montat sub `/api` dupa verificarea intrarii. */
export function ruteModel(o: OptiuniModel): Hono {
  const app = new Hono();
  const extrage = o.extrage ?? extrageCuModel;
  const citeste = o.citeste ?? citestePoza;
  /** 429 cu mesajul pentru om, cand plafonul de azi e atins; altfel unitatile s-au numarat. */
  const peste = async (tip: "linii" | "poze", unitati: number): Promise<string | null> => {
    if (!o.limita || await o.limita(tip, unitati)) return null;
    console.warn(`model: plafonul de azi atins (${tip}), cererea refuzata`);
    return mesajPlafon(tip, o.plafoane ?? PLAFOANE_IMPLICITE);
  };

  app.get("/extrage", (c) => c.json({
    disponibil: Boolean(o.cheie), model: o.model, prag: o.prag, lot: o.lot, concurenta: o.concurenta,
  }));
  app.post("/extrage", async (c) => {
    if (!o.cheie) return c.json({ eroare: "Citirea cu model nu e pornită pe server." }, 503);
    const toate = CerereExtragere.parse(await c.req.json()).linii;
    const linii: LinieDeExtras[] = toate.slice(0, MAX_LINII).map(({ index, text, um, sectiune }) => ({
      index, text, ...(um !== undefined ? { um } : {}), ...(sectiune !== undefined ? { sectiune } : {}),
    }));
    if (linii.length === 0) return c.json({ linii: [], trunchiat: 0 });
    const refuz = await peste("linii", linii.length);
    if (refuz) return c.json({ eroare: refuz }, 429);
    console.info(`model: extrag ${linii.length} linii reziduale (${o.model})`);
    const extrase = await extrage(linii, { apiKey: o.cheie, model: o.model, dimensiuneLot: o.lot, concurenta: o.concurenta });
    // Validarea nu e optionala: aceeasi schema ca in CLI, inca o data. Un
    // raspuns stricat e vina modelului, nu a paginii: 502, nu 400.
    const verificat = RaspunsModel.safeParse({ linii: extrase });
    if (!verificat.success) return c.json({ eroare: "Modelul a răspuns în altă formă decât cea cerută." }, 502);
    return c.json({ linii: verificat.data.linii, trunchiat: toate.length - linii.length });
  });

  app.get("/poza", (c) => c.json({ disponibil: Boolean(o.cheie), model: o.modelPoze }));
  app.post("/poza", async (c) => {
    if (!o.cheie) return c.json({ eroare: "Citirea cu model nu e pornită pe server." }, 503);
    const { imagine } = CererePoza.parse(await c.req.json());
    const refuz = await peste("poze", 1);
    if (refuz) return c.json({ eroare: refuz }, 429);
    console.info(`model: citesc o poza de santier (${o.modelPoze})`);
    const r = await citeste(imagine, { apiKey: o.cheie, model: o.modelPoze });
    return c.json({ numar_pagina: r.numar_pagina ?? null, antete: r.antete ?? [], termeni: r.termeni, note: r.note, model: r.model });
  });

  /*
   * Avizul sau factura furnizorului (S31), cu modelul pozelor: citeste mai bine
   * scrisul si tabelele. Pe avizul si factura ISOLINE din TRANSAVIA, 4 s si
   * 3 s, totul exact (`tests/fixtures-aviz-isoline.json`).
   */
  app.get("/aviz", (c) => c.json({ disponibil: Boolean(o.cheie), model: o.modelPoze }));
  app.post("/aviz", async (c) => {
    if (!o.cheie) return c.json({ eroare: "Citirea cu model nu e pornită pe server." }, 503);
    const { fisier, nume } = CerereAviz.parse(await c.req.json());
    const refuz = await peste("poze", 1);
    if (refuz) return c.json({ eroare: refuz }, 429);
    console.info(`model: citesc un aviz de furnizor (${o.modelPoze})`);
    const r = await (o.citesteAviz ?? citesteAviz)(fisier, { apiKey: o.cheie, model: o.modelPoze, ...(nume ? { nume } : {}) });
    const verificat = CitireAviz.safeParse(r);
    if (!verificat.success) return c.json({ eroare: "Modelul a răspuns în altă formă decât cea cerută." }, 502);
    return c.json({ ...verificat.data, model: r.model });
  });

  return app;
}
