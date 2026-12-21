/**
 * Redesenarea care atinge doar ce s-a schimbat (plan v2, Faza 2, punctul 5).
 *
 * Pe verificare, la fiecare tastă, toată pagina se punea din nou cu
 * `innerHTML`: pe spital (157 de poziții) ~37 ms pe un laptop nou, ~150 ms cu
 * procesorul de 4 ori mai încet, aproape tot în așezarea paginii, nu în
 * prețuri. Aici marcajul nou se citește deoparte și se înlocuiesc doar nodurile
 * care diferă (de obicei rândul atins, propoziția de sus, cifrele filelor).
 *
 * Merge doar unde ascultările sunt delegate pe un părinte care nu se schimbă
 * (`gazda` la import): un nod păstrat își ține ascultările lui, unul înlocuit
 * nu le-ar mai avea. O casetă în care omul a scris ceva ce marcajul nu spune
 * (valoarea vie diferă de cea din atribut) nu se păstrează niciodată: se pune
 * cea nouă, ca la `innerHTML`. Focusul și cursorul le ține tot
 * `pastreazaCursorul`, ca înainte.
 */
const VIU = "data-viu";

/** Casetele cu altă valoare decât cea scrisă în marcaj: le marcăm, ca să nu pară egale. */
function marcheazaVii(loc: Element): void {
  for (const el of loc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
    const viu = el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")
      ? el.checked !== el.defaultChecked
      : el.value !== el.defaultValue;
    if (viu) el.setAttribute(VIU, "");
  }
  for (const s of loc.querySelectorAll("select")) {
    if ([...s.options].some((o) => o.selected !== o.defaultSelected)) s.setAttribute(VIU, "");
  }
}

function atributeEgale(a: Element, b: Element): boolean {
  if (a.attributes.length !== b.attributes.length) return false;
  for (const at of a.attributes) if (b.getAttribute(at.name) !== at.value) return false;
  return true;
}

function potriveste(vechi: Node, nou: Node): void {
  const a = [...vechi.childNodes];
  const b = [...nou.childNodes];
  if (a.length !== b.length) {
    (vechi as Element).replaceChildren(...b);
    return;
  }
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.isEqualNode(y)) continue;
    // Același element, cu aceleași atribute: coborâm, ca rândul neatins să rămână.
    if (x instanceof Element && y instanceof Element && x.nodeName === y.nodeName
      && !x.matches("input, select, textarea, [contenteditable]") && atributeEgale(x, y)) {
      potriveste(x, y);
    } else {
      x.replaceWith(y);
    }
  }
}

/** Ca `loc.innerHTML = html`, dar nodurile neschimbate rămân pe loc. */
export function inlocuiesteSchimbat(loc: HTMLElement, html: string): void {
  if (!loc.firstChild) { loc.innerHTML = html; return; }
  const t = document.createElement("template");
  t.innerHTML = html;
  marcheazaVii(loc);
  potriveste(loc, t.content);
}
