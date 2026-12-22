import { clientSiModel, cuLimitaDeRata } from "../import/extract-llm.js";
import { JSON_SCHEMA_POZA, RaspunsPoza } from "./schema.js";

/**
 * Citirea unei poze cu notite de santier. Doar pe server: cheia OpenAI nu
 * ajunge in pagina (vezi `src/server/model.ts`).
 *
 * Modelul citeste, nu calculeaza: da termenii asa cum sunt scrisi, iar suma,
 * textul pentru motor si pretul le face codul. Ce iese e o PROPUNERE — omul o
 * confirma rand cu rand, cu poza alaturi.
 */
const PROMPT = `Primesti poza unei pagini dintr-un carnet de santier, scrisa de mana, pentru o firma de IZOLATII TERMICE pe conducte. Pagina are masuratori pe zone. Le transcrii ca termeni, fara sa aduni nimic.

PAGINA SI LOCUL:
- "numar_pagina": cifra incercuita sau scrisa intr-un colt al paginii (de obicei sus, in stanga): "①", "(3)", "3" incercuit -> 3. Fara numar de pagina scris: null. NU numara tu paginile.
- Un antet de loc sau de zona, de obicei subliniat, incercuit sau pe primul rand: "PARTER (VT 30)", "PROMENADA AMERO / PARTER (VT 30)", "ET 1 (VT 30)", "(A) ZONA ...", "b) Zona filtre", "SODA 1". Pune-l in "zona", cum e scris, pentru toti termenii de sub el, pana la urmatorul antet.
- In "antete" pui fiecare antet de pe pagina, in ordine: "zona" cum e scris, iar izolatie, grosime_mm, jacheta = straturile scrise IN antet ("(VT 30)" = vata_minerala, 30, null). Antet fara straturi: toate trei null. Pagina fara niciun antet: "antete" e gol.
- O pagina poate continua pagina de dinainte: incepe direct cu masuratori, fara antet. Termenii de deasupra primului antet de pe pagina au "zona" null, iar straturile lor sunt null daca linia nu si le scrie. NU ghici locul si NU copia izolatia din alta parte: le pune codul, din pagina de dinainte.

NOTATIA DE PE FOAIE:
- O linie incepe cu diametrul: "ø60" = diametrul exterior al tevii 60 mm (diametru_tip "exterior"); "DN400" = diametru nominal (diametru_tip "DN").
- TUBULATURA DE VENTILATIE RECTANGULARA: o linie care incepe cu doua numere legate de "/", "x", "X" sau "×" ("500/300", "500x300", "1200/600") NU e diametru si NU e fractie: e tubulatura rectangulara cu laturile A x B in mm. Pune diametru_tip "rectangular", diametru_valoare = primul numar (A), latura_b_mm = al doilea (B), in ordinea scrisa. Cantitatea de dupa "=" e in metri liniari (element "ml"), chiar daca nu scrie "ml": "500/300 = 1,50" = 1.5 ml. Fiecare pereche A x B e alta linie: "500/300" si "500/400" nu se amesteca. "CT" pe o astfel de linie = cot rectangular (element "cot"), cu aceleasi laturi. "R=1,80", "R=0,55" scris langa cot = lungimea FIECARUI cot, in metri: pune-o in lungime_cot_m (1.8, 0.55) si pastreaz-o si in "text" ("1 CT R=1,80"). NU e cantitate si NU e diametru: "4 CT R=0,55" = cantitate 4, lungime_cot_m 0.55. Pe teava rotunda (ø, DN) latura_b_mm si lungime_cot_m sunt null.
- CUTII PARALELIPIPEDICE: dupa "plenum", "cutie plenum", "schimbator" sau "schimbator de caldura", trei dimensiuni in mm: "500/300/200", "500x300x200" sau "500/300 h=200". Element "plenum" (plenum, cutie plenum) sau "schimbator" (schimbator de caldura); diametru_tip "rectangular", diametru_valoare = A, latura_b_mm = B, latura_c_mm = C (h). Numarul de dupa "=" e numarul de bucati; fara numar, cantitate 1. "VM30", "VM 30" = vata minerala 30 mm. Pe orice alt rand latura_c_mm e null.
- Un antet de zona cu straturile in paranteza ("PARTER (VT 30)", "ET 1 (VT 30)"): "VT 30" = vata minerala 30 mm, pentru TOTI termenii de sub antet, pe pagina asta, cat linia nu-si scrie alte straturi.
- In paranteza, straturile: "v.50" sau "v 50" = vata minerala 50 mm; "Al" = jacheta din tabla de aluminiu; "inox" = tabla inox; "elastomer 19" = elastomer 19 mm.
- "(doar Al)" = numai tabla de aluminiu, FARA vata: izolatie null, grosime null. Daca "(doar Al)" e in antetul zonei, se aplica tuturor liniilor din zona.
- Dupa "=" urmeaza cantitatile, legate cu "+", care pot continua pe randurile de dedesubt. Toate apartin diametrului liniei pana cand incepe o linie noua cu alt "ø", "DN" sau alte laturi A/B.
- Unitati: "ml" = metri liniari (element "ml"); "CT" = coturi (element "cot"); "Teu", "Teuri" = "teu"; "ROB" = robinet (element "robinet"), inclusiv "carcasa ROB" si "vana (ROB)"; "flansa" = "flansa"; "reductor" sau "reductie" = "reductie", cu diametrul MARE ("reductor 320 -> 250" are diametrul 320); "mansete", "mans." = "manseta"; "vana", "vane" fara "ROB" langa ele = "vana"; "contor", "apometru" = "contor"; "pompa" = "pompa"; "filtru", "filtru Y" = "filtru"; "distribuitor", "colector" = "distribuitor"; "plenum" si "schimbator" ca mai sus. Orice alta piesa = "alt".
- Un grup de linii incadrat de o acolada sau paranteza cu "x 2" (sau "× 2", "x 2 buc") alaturi: multiplicator 2 pentru FIECARE termen din grup. Altfel multiplicator 1.
- "(pret dublu)" langa un termen: pret_dublu true pentru acel termen.

REGULI:
- Un termen pentru fiecare cantitate scrisa. "6 CT + 14 ml + 10 ml" = trei termeni: 6 cot, 14 ml, 10 ml. NU aduna.
- Zecimalele cu virgula: "1,50 ml" -> 1.5.
- O cifra scrisa peste alta: ia cifra finala, cea scrisa deasupra, si pune nesigur true. La fel cand nu poti citi sigur o cifra sau o unitate.
- "text" = exact ce scrie pentru termen, de ex. "6 CT", "1 ROB (pret dublu)".
- Nu inventa termeni. Ce e taiat complet nu se transcrie.
- In "note" pui textul de pe pagina care NU e masuratoare, dar conteaza pentru oferta: "se vor calcula preturi industriale", beneficiarul, obiectivul, data. NU copia adrese de email sau numere de telefon.`;

/**
 * Modelul pentru poze, ales pe `npm run compara-poze` (29 septembrie 2026, 4
 * rulari pe 4 pagini): 39–45 de randuri exacte din 50, 32–34 din 35 pe cele
 * citite sigur; gpt-4.1, modelul importului, 28.
 *
 * Snapshot DATAT, ca la import: acelasi model azi si peste un an. `gpt-5.6-terra`
 * a iesit putin mai bine si mai stabil (42–45), dar n-are snapshot, deci
 * OpenAI il poate muta fara nicio urma in repo. Cand apare unul, se reruleaza
 * comparatia. `IZOREP_MODEL_POZE` din `.env` il schimba fara commit.
 */
export const MODEL_POZE_IMPLICIT = "gpt-5.5-2026-04-23";

export interface OptiuniPoza {
  apiKey?: string;
  model?: string;
}

/** Familia gpt-5 si modelele o* resping `temperature: 0`: accepta doar implicitul. */
const acceptaTemperatura = (model: string): boolean => !/^(gpt-5|o\d)/.test(model);

export interface RezultatPoza extends RaspunsPoza {
  model: string;
  tokeni: { intrare: number; iesire: number };
  secunde: number;
}

/** `imagine` = data URL (`data:image/jpeg;base64,...`). */
export async function citestePoza(imagine: string, optiuni: OptiuniPoza = {}): Promise<RezultatPoza> {
  const { client, model } = clientSiModel({ ...optiuni, model: optiuni.model ?? MODEL_POZE_IMPLICIT });
  const t0 = Date.now();
  const raspuns = await cuLimitaDeRata(() => client.chat.completions.create({
    model,
    ...(acceptaTemperatura(model) ? { temperature: 0 } : {}),
    messages: [
      { role: "system", content: PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Transcrie termenii de pe pagina asta." },
          { type: "image_url", image_url: { url: imagine, detail: "high" } },
        ],
      },
    ],
    response_format: { type: "json_schema", json_schema: JSON_SCHEMA_POZA as never },
  // O reincercare, nu patru: in comparatie o pagina blocata a tinut 20 de
  // minute. Pica de doua ori, omul vede eroarea si „Citește din nou".
  }, { timeout: 180_000, maxRetries: 1 }));

  const continut = raspuns.choices[0]?.message.content;
  if (!continut) throw new Error("model fara continut in raspuns");
  const citit = RaspunsPoza.parse(JSON.parse(continut));
  return {
    ...citit,
    model,
    tokeni: { intrare: raspuns.usage?.prompt_tokens ?? 0, iesire: raspuns.usage?.completion_tokens ?? 0 },
    secunde: (Date.now() - t0) / 1000,
  };
}
