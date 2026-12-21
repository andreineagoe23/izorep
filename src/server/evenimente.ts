/**
 * Schimbările vin singure (plan v2, Faza 2, D27): după fiecare scriere reușită,
 * din același loc în care se scrie jurnalul, un mesaj pe `GET /api/evenimente`
 * (server-sent events) către toate paginile deschise ale firmei.
 *
 * Un singur server pe Render, deci mesajele trec prin memorie, fără Redis:
 * canalul e al serverului făcut de `creeazaServer`. Un mesaj pierdut (pagina
 * închisă, legătura ruptă) nu strică nimic: la reconectare pagina își ia iar
 * datele (`ETag` pe `/api/date`), deci vede tot ce s-a schimbat între timp.
 *
 * Semnul sesiunii (`semnSesiune`) spune paginii care mesaje sunt ale ei, ca să
 * nu se redeseneze după propriile scrieri, și deosebește două calculatoare pe
 * același cont. Nu e cookie-ul și nici hash-ul din bază: din el nu se poate
 * ajunge la sesiune.
 */
import { createHash } from "node:crypto";

export interface Eveniment {
  cand: string;
  /** Numele omului, ca în jurnal. */
  cine: string;
  /** Ca în jurnal: „a salvat cererea”. */
  actiune: string;
  /** Id-ul atins (cererea, șantierul, comanda), când ruta îl are. */
  obiect: string | null;
  /** `semnSesiune` al sesiunii care a scris. */
  sesiune: string;
}

export interface Canal {
  publica(e: Eveniment): void;
  /** Întoarce funcția care oprește ascultarea. */
  asculta(f: (e: Eveniment) => void): () => void;
  ascultatori(): number;
}

export function canalNou(): Canal {
  const asc = new Set<(e: Eveniment) => void>();
  return {
    publica(e) {
      for (const f of asc) {
        try { f(e); } catch (err) { console.error("evenimente:", err); }
      }
    },
    asculta(f) {
      asc.add(f);
      return () => { asc.delete(f); };
    },
    ascultatori: () => asc.size,
  };
}

export const semnSesiune = (cookie: string): string =>
  createHash("sha256").update(`eveniment:${cookie}`).digest("hex").slice(0, 16);

/** Ping-ul care ține legătura deschisă prin proxy-ul lui Render. */
export const PING_MS = 30_000;
