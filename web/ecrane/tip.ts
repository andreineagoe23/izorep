/** Contractul pe care il respecta fiecare ecran. */
export interface Ecran {
  id: string;
  titlu: string;
  subtitlu?: string;
  /** Deseneaza ecranul in `root`. Root-ul e gol la apel. */
  render(root: HTMLElement): void | Promise<void>;
}

/**
 * Titlul ecranului, schimbat de ecran după ce l-a desenat routerul. Singurul
 * lucru din afara containerului pe care îl atinge un ecran: pagina unui
 * șantier se numește după șantier, nu „Șantiere” cu propoziția listei
 * (14 noiembrie 2026), iar adresa se schimbă fără navigare nouă.
 */
export function titluEcran(titlu: string, subtitlu = ""): void {
  // Ultimul: cât ecranul nou se desenează ascuns sub cel vechi (`navigheaza`), al lui e al doilea.
  const toate = document.querySelectorAll("#ecran .titlu-ecran");
  const t = toate[toate.length - 1];
  if (!t) return;
  t.innerHTML = `<h1>${esc(titlu)}</h1>${subtitlu ? `<p>${esc(subtitlu)}</p>` : ""}`;
  document.title = `${titlu} · IzoERP`;
}

/* ------------------------------------------------------------- utilitare */

export const eur = (n: number): string =>
  n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

/** Suma în moneda ofertei (plan v2, Faza 3): „94.575,06 €” sau „470.709,31 lei”. */
export const suma = (n: number, simbol: string): string =>
  n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ` ${simbol}`;

export const nr = (n: number, zecimale = 0): string =>
  n.toLocaleString("ro-RO", { minimumFractionDigits: zecimale, maximumFractionDigits: zecimale });

export const data = (iso: string): string =>
  new Date(iso).toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric" });

/** Data in coloana de tabel: forma lunga rupe randul pe doua-trei linii. */
export const dataScurta = (iso: string): string =>
  new Date(iso).toLocaleDateString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric" });

/** Escapare obligatorie pentru orice text care ajunge in innerHTML. */
export const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Card cu titlu si continut. */
export const card = (titlu: string, continut: string, clasa = ""): string =>
  `<section class="card ${clasa}"><h2>${esc(titlu)}</h2>${continut}</section>`;

/** Indicator numeric mare. Se pune intr-un container `.stats`. */
export const indicator = (valoare: string, eticheta: string, detaliu = ""): string =>
  `<div class="stat"><b>${esc(valoare)}</b><span>${esc(eticheta)}</span>${
    detaliu ? `<em>${esc(detaliu)}</em>` : ""
  }</div>`;

/**
 * „3 poziții", „24 de poziții", „101 poziții": in romana numeralul cere „de"
 * cand ultimele doua cifre sunt 00 sau trec de 19.
 */
export const cate = (n: number, substantiv: string): string => {
  const r = n % 100;
  return `${n} ${n !== 0 && (r === 0 || r >= 20) ? "de " : ""}${substantiv}`;
};

/**
 * Indicator care e si filtru: aceeasi cifra mare, dar apasabila.
 *
 * Pentru cand cifra si lista pe care o numara sunt acelasi lucru. Un indicator
 * „33 fara pret" plus un buton separat „Netarifate (33)" sunt doua controale
 * pentru o singura intentie, iar cand ajung sa numere gramezi putin diferite,
 * omul nu mai stie pe care sa-l creada. `ton` coloreaza doar cifra.
 */
export const indicatorFiltru = (
  valoare: string, eticheta: string, atribute: string, apasat: boolean,
  detaliu = "", ton?: "ok" | "atentie",
): string =>
  `<button type="button" class="stat stat-filtru"${ton ? ` data-ton="${ton}"` : ""} aria-pressed="${apasat}" ${atribute}>`
  + `<b>${esc(valoare)}</b><span>${esc(eticheta)}</span>${detaliu ? `<em>${esc(detaliu)}</em>` : ""}</button>`;

/**
 * Bara de progres, 0..100, cu valoarea scrisa alaturi: o bara goala si una
 * lipsa arata identic, iar 0% e o informatie, nu absenta ei.
 */
export const progres = (p: number): string => {
  const v = Math.max(0, Math.min(100, p));
  return `<div class="progres-rand"><div class="progres" aria-hidden="true"><i style="width:${v}%"></i></div>
    <span class="progres-val">${v}%</span></div>`;
};

/** Eticheta colorata de stare. */
export const stare = (text: string, ton: "ok" | "atentie" | "neutru" = "neutru"): string =>
  `<span class="eticheta ton-${ton}">${esc(text)}</span>`;

/**
 * Tabel generic. `randuri` contine deja HTML de celule.
 *
 * `scope="col"` nu e decorativ: fara el, un cititor de ecran nu leaga celula de
 * antetul ei, iar tabelele astea au 8-10 coloane. `tabindex="0"` face zona
 * derulabila accesibila de la tastatura.
 *
 * Pe ecran ingust tabelul nu se deruleaza lateral (preferinta din `ui.md`):
 * fiecare rand devine un card, iar fiecare celula isi poarta numele coloanei
 * (`data-eticheta`), scris deasupra valorii. Tabelele late (6+ coloane) trec
 * pe carduri mai devreme — vezi `table.stiva` in `style.css`. `lat` se poate
 * cere si pentru un tabel cu putine coloane, dar cu campuri in celule (ciorna).
 */
export const tabel = (capete: string[], randuri: string[], clase: string[] = [], lat = capete.length >= 6): string => {
  const etichetate = randuri.map((r) => {
    let i = 0;
    return r.replace(/<t([dh])\b/g, (_, t: string) => `<t${t} data-eticheta="${esc(capete[i++] ?? "")}"`);
  });
  return `
  <div class="tabelwrap" tabindex="0">
    <table class="stiva${lat ? " lat" : ""}">
      <thead><tr>${capete
        // Antetul lung se rupe pe rânduri: „Pret / robinet, vana, contor, flansa, compensator”
        // ținea coloana de 317 px și scotea tabelul din pagină la 768 px.
        .map((c, i) => `<th scope="col" class="${[clase[i] ?? "", c.length > 24 ? "lung" : ""].filter(Boolean).join(" ")}">${esc(c)}</th>`)
        .join("")}</tr></thead>
      <tbody>${etichetate.join("")}</tbody>
    </table>
  </div>`;
};

/** Nota explicativa sub un ecran. Aici se explica REGULA de business. */
export const nota = (text: string): string => `<p class="nota">${text}</p>`;

/**
 * Linie din lista „De făcut”. Nu foloseste `.alerta`: rosul e rezervat
 * erorilor reale (o pozitie care nu se poate tarifa), nu unei oferte care
 * asteapta raspuns. `text` contine deja HTML escapat de apelant.
 *
 * Butonul spune ce faci acolo (14 noiembrie 2026): randul intreg era link, gri,
 * si nu se vedea ca se poate apasa.
 */
export const atentionare = (href: string, text: string, actiune: string): string =>
  `<div class="atentionare"><p>${text}</p><a class="secundar" href="${href}">${esc(actiune)}</a></div>`;
