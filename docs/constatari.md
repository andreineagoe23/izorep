# Constatări din teste

> Evidența a tot ce găsim, din 15 noiembrie 2026. Un rând pe constatare; nu se
> șterge nimic, se schimbă doar starea. Testele sunt în `docs/plan-teste.md`.
>
> Gravitate: **A** = preț greșit fără avertisment sau date pierdute ·
> **B** = omul e indus în eroare sau se blochează · **C** = deranjează ·
> **Î** = întrebare pentru firmă.
> Stare: deschis · la Andrei · reparat (commit) · la firmă · nu se face.

| Nr. | Găsit | Test | Grav. | Ce | Stare |
|---|---|---|---|---|---|
| C-01 | 15 nov., import din linia de comandă | T2.4 | A | „Protecție cu tablă” fără „aluminiu”: tabla e scoasă din preț, rândul iese Gata la 16,00 € în loc de 38,51 € | **reparat** (`b789856`); văzut pe Render: 38,51 €, De verificat |
| C-02 | 15 nov., import | T3.7 | A | „elastomer gr 19” (fără „mm”) nu e citit; grosimea e înlocuită cu 9 mm de la altă țeavă, Gata la 10,57 € în loc de 14,82 € | **reparat** (`8aa4776`); văzut pe Render: 14,82 € |
| C-03 | 15 nov., import | T2.5 | A | Grosime lipsă, luată de la țeava cea mai apropiată (alt diametru): iese Gata (ø273 cu 60 mm de la ø169) | **reparat** (`2eba961`); văzut pe Render: 100 mm, 101,84 €, De verificat. Regula: la firmă (întrebarea 2) |
| C-04 | 15 nov., import | T2.9, T3.8 | B | „Casetă armături DN80” și „Izolare conductă DN65” ajung la Lăsate afară, deși sunt izolație | **reparat** (`003c945`); văzut: „Fără preț”, „Alege izolația”. Vezi C-24 |
| C-05 | 15 nov., import | T2.7 | B | Greșeli de tastare și prescurtări („alumniu”, „tb. Al”): prețul propus e fără tablă (10,71 în loc de 31,24 €), marcat doar „De verificat” | pe jumătate (`a196f71`): cu AI „alumniu” iese corect (31,24 €), „tb. Al” și „din tablă și vată” spun „Prețul e fără tablă”. Fără AI, „vată minrală” iese doar tabla (18,98 €). Rămâne potrivirea aproximativă |
| C-06 | 15 nov., import | T3.12 | B | Tubulatură rectangulară în metri: cu AI iese prețul pe m² pus pe metru (20,22 în loc de 36,40 €) | deschis; regula: la firmă (întrebarea 7) |
| C-07 | 15 nov., import | T3.15 | B | Secțiunea „Treceri prin planșee rezistente la foc” nu e recunoscută de reguli; fără AI rândurile ei rămân afară | deschis |
| C-08 | 15 nov., import | T2.16 | C | Rând fără UM: socotit în metri, Gata, fără semn | la firmă (întrebarea 5) |
| C-09 | 15 nov., import | T3.14 | C | „Țeavă DN100” la treceri, fără material: socotită oțel, Gata | la firmă (întrebarea 11) |
| C-10 | 15 nov., import | — | C | „Pat de cabluri 300x100” citit de AI ca închidere de gol, Gata la 26,89 € | la firmă (întrebarea 9) |
| C-11 | 15 nov., necesar | T5.2 | C | Articol „Placă vată minerală  mm”, fără grosime, din poziția de protecție la foc | deschis |
| C-12 | 15 nov., necesar | T5.4 | C | PVC („Folie PVC”) și tabla de inox n-au preț de cumpărare și nici furnizor | deschis |
| C-13 | 15 nov., prețuri de furnizor | T5.4 | B | Placă de elastomer 19 mm: Ravago 330 lei/m², lângă Banda Tech 30,91: pare prețul pe cutie | deschis |
| C-14 | 15 nov., cod | T8.5 | Î | Listele de prețuri nu se pot schimba din aplicație | la firmă (întrebarea 20) |
| C-15 | 15 nov., Render | T1.1 | C | Serverul de pe Render răspunde după ~18 s la prima deschidere (adoarme); pe planul plătit n-ar trebui | deschis, de verificat cu Andrei |
| C-16 | 15 nov., Render | — | B | Render publică `main` din 23 octombrie: firma vede ecranele vechi până la unirea ramurii | **închis**: `main` e pe Render din 15 nov. noaptea |
| C-17 | 15 nov., local, ramura | T2.2 | B | Fără AI, 9 rânduri rămân afară (7 sunt izolație), iar aplicația spune „Toate cele 25 au preț.” și trimite la ofertă: 41.006,21 € în loc de 57.957,85 €. Propoziția de sus și „Urmează” nu pomenesc de „Lăsate afară” | aproape închis: afară rămân doar rândurile care nu sunt izolație (2 și 3); propoziția de sus tot nu le pomenește |
| C-18 | 15 nov., local, ramura | T2.6 | B | Rândurile 8 și 9 fără AI (doar tabla, 20,92 €): motivul e „Citit automat, dar nesigur. Uită-te la ce scrie pe rând.”, fără ce s-a presupus și fără preț; „Toate cele 4 poziții sunt bine” le confirmă la prețul greșit | deschis |
| C-19 | 15 nov., local, ramura | T2.16 | C | Rând fără UM în cerere: celula UM arată „—” și nu se poate alege din verificare | deschis |
| C-20 | 15 nov., local, ramura | T4.1 | C | Titlul lucrării și beneficiarul propus vin din numele fișierului („1 Fabrica Demo Abur”); dacă omul nu-l schimbă, așa apare în ofertă | deschis |
| C-21 | 15 nov., local, ramura | T4.2 | Î | Oferta scrie „Nr. RAD901 / data”; ofertele firmei scriu „Nr. 284 / data”, fără serie | de întrebat firma |
| C-22 | 15 nov., Render (`main`) | — | C | În „Oferte și cereri”, cererea încărcată ca industrială apare „Rezidențială” (în „Importuri recente” apare corect). De verificat pe lista nouă, după unire | deschis |
| C-23 | 15 nov., Render (`main`) | T2.13 | B | Pe versiunea de pe Render nu există fila „Lăsate afară”: rândurile 21, 33, 34 nu se văd nicăieri. Se rezolvă la unirea ramurii | **închis** la unire |
| C-24 | 15 nov. noaptea, local | T2.9 | B | „Casetă armături DN80”: după ce alegi materialul, piesa rămâne „metru liniar”, deși UM e buc și rândul spune „casetă”: 39,26 € „Gata” în loc de 78,52 €, până pui de mână „flanșă” | deschis |
| C-25 | 15 nov. noaptea, Render | T5.7 | B | Comandă primită parțial pe un aviz: butonul rămâne „A venit marfa”, iar factura acelui aviz nu se poate trece până nu vine și restul. Furnizorii facturează fiecare aviz | deschis; și la firmă |
| C-26 | 15 nov. noaptea, Render | T5.7 | C | O factură care acoperă două avize se trece de două ori, iar transportul citit din PDF (250 lei) ajunge pe amândouă: costul a ieșit 2.115,39 € în loc de 2.068,45 € | deschis |
| C-27 | 15 nov. noaptea, Render | T5.6 | C | La citirea avizului, rândul fără UM („COCHILTECH AL. 35 X 40 · 22”) e pus la „Nu sunt pe comandă… fă o comandă suplimentară”, deși e pe comandă; cantitatea rămâne 0 și trebuie scrisă de mână | deschis |
| C-28 | 15 nov. noaptea, Render | T2.1 | C | Prima încărcare (exemplul 1) a durat peste 3 minute, cu un singur text pe ecran; a doua (exemplul 2), 9 s. Prima deschidere a site-ului: 42 s | deschis, cu C-15 |
| C-29 | 15 nov. noaptea, local și Render | T2.14 | C | Eroare de pagină la deschiderea cu clic a unui rând „Gata”: „Failed to execute 'setStart' on 'Range'”. Fără efect vizibil | deschis |
| C-30 | 15 nov. noaptea, Render | T7.2 | B | Cu tot executat și 12 materiale necomandate: ✓ pe fila Materiale și „Totul e executat. Închide șantierul”, dar fila Închidere spune „12 materiale sunt în registru cu minus… trece întâi intrările lipsă”. Cele două se contrazic | deschis |
| C-31 | 15 nov. noaptea, local | T4.2 | C | Oferta se descarcă și cu obiectivul gol; „Clientul a acceptat” îl cere abia după | deschis (și în predarea lui Andrei) |
| C-32 | 15 nov. noaptea, Render | T6.1 | C | „Valoarea situației” e cu discountul scăzut (22.625,17 €), fără să scrie asta pe ecran | deschis |
| C-33 | 15 nov. noaptea, Render | — | C | Date de curățat înainte de prezentare: lucrarea „test” (beneficiar „1 Fabrica Demo Abur”, trei comenzi trimise) și „Mătari”, care are ofertă dar cere „12 poziții cer să te uiți” | de hotărât: Adrian / Andrei |
| C-34 | 15 nov. noaptea, Render | T5.4 | Î | Tabla de aluminiu și folia PVC ajung pe comanda Banda Tech; lista furnizorilor spune Color Metal / STEELMET la tablă | la firmă (întrebarea 27) |
| C-35 | 15 nov. noaptea, Render | T1.2 | C | `RENDER_PASSWORD` din `.env` e refuzată de server (o încercare); intrarea s-a făcut de mână | de corectat în `.env` |

## Rulări

### 15 noiembrie 2026, seara

**Local, ramura `ux-lucrare`, fără server și fără AI** (`npx vite`, datele în
browser), exemplul 1:

| Test | Rezultat |
|---|---|
| T2.1, T2.2 | ✅ 19 Gata · 4 De verificat · 2 Fără preț · 9 Lăsate afară, cum era așteptat fără AI |
| T2.3, T2.8, T2.10, T2.11 | ✅ prețurile martor, casetele, PVC-ul marcat, distribuitorul 1.445,69 € |
| T2.4, T2.5 | ❌ C-01, C-03 |
| T2.12 | ✅ rezervorul: preț de mână 980 €, intră în ofertă |
| T2.13 | ✅ cele 9 rânduri sunt la „Lăsate afară”, cu „E izolație” |
| T2.14, T2.15 | ✅ tabla adăugată: 38,51 €; 100 mm: 101,84 €; cot: 39,26 €, pe loc |
| T2.16 | ❌ C-19 |
| T2.18 | ✅ după reîncărcare corecturile au rămas |
| T4.1, T4.2 | ✅ discountul se aplică la tastă; Excelul are antet, 25 de poziții, total, discount, total general, tabelele de elemente speciale; vezi C-20, C-21 |
| T5.1, T5.2 | ✅ „Clientul a acceptat” → întrebarea → fila Materiale, 14 materiale; zero erori în pagină |
| restul | ⏸ |

**Render (`main` din 23 octombrie), cu AI**, intrat cu contul lui Adrian:

| Test | Rezultat |
|---|---|
| T2.1, T2.2 | ✅ exemplul 1 citit în 11 s: 24 Gata · 6 De verificat · 1 Fără preț, rând cu rând ca în `cheie-de-verificare.xlsx` |
| T3.1, T3.3 | ✅ exemplul 2 citit în 9 s: 31 · 5 · 2, la fel |
| T2.4, T2.5, T2.7, T3.7, T3.12 | ❌ C-01, C-03, C-05, C-02, C-06, aceleași ca din linia de comandă |
| T5.6–T5.9, doar citirea | ✅ cele 5 PDF-uri (3 avize, 2 facturi) citite exact de server în 4–9 s fiecare: serie, număr, dată, curs 5,325, transport 250, toate liniile, rândul fără UM lăsat gol, „ROLA” păstrat. Punerea pe liniile comenzii nu s-a rulat (cere comanda făcută) |
| curățenie | ✅ cele două cereri de probă șterse de pe Render; baza e cum era |

### 15 noiembrie 2026, noaptea (după reparațiile lui Andrei, `main` la `d82af7e`)

**Render, versiunea nouă, cu AI**, cap-coadă pe exemplul 1, în fereastra în
care a intrat Adrian:

| Test | Rezultat |
|---|---|
| T2.1, T2.2 | ✅ 22 Gata · 8 De verificat · 2 Fără preț · 2 Lăsate afară; coloanele citite („cantitatea în E, denumirea în B”). Durata: C-28 |
| T2.3–T2.13 | ✅ niciun preț greșit „Gata”; C-01 … C-04 reparate. Rămân C-05 (două rânduri „fără tablă”) |
| T2.14–T2.18 | ✅ toate cele 10 corecturi dau prețul din cheie, pe loc, și rămân după reîncărcare |
| T2.19, T4.1, T4.2 | ✅ 32 de poziții, 59.750,36 €, cu discount **57.957,85 €**; numărul 286 propus singur; Excelul descărcat |
| T5.1, T5.2 | ✅ 18 materiale, aceleași cantități ca în calculul separat |
| T5.4, T5.5 | ✅ 3 ciorne (Banda Tech, Isoline, Direct Line Inox), la ambalaj întreg, cu prețul ultimei facturi; „Trimite comanda” dă textul de email și Excelul. Vezi C-34 |
| T5.6 | ✅ avizul PDF: serie, număr, dată, ø60 parțial (100 din 127), cele trei rânduri-capcană semnalate. Vezi C-27 |
| T5.7 | ⚠ factura PDF e citită corect (număr, dată, curs 5,325, transport 250, prețurile), dar vezi C-25, C-26 |
| T5.10 | ✅ în Depozit apare șantierul, cu cele 6 materiale venite |
| T6.1 | ✅ situația 1 cu cantitățile din fișierul de probă: **22.625,17 €** |
| T6.2 | ✅ situația se descarcă |
| T6.3 | ✅ situația 2 cu „Tot restul”: perioadă 35.332,68 €, cumulat **57.957,85 €** (= oferta) |
| T7.2 | ⚠ închiderea nu s-a făcut: 12 materiale sunt cu minus (necomandate). Mesajul e clar, dar vezi C-30 |
| T8.4 | ✅ „Șterge lucrarea” a arătat tot ce pleacă (oferta, 2 situații, 18 materiale, 3 comenzi, 57 de mișcări, 3 documente) și a șters; Comenzi și Depozit au revenit la ce era |
| Exemplul 2, T3.1–T3.3 | ✅ citit în 9 s: 31 Gata · 5 De verificat · 3 Fără preț · 3 Lăsate afară; titlul și beneficiarul luate din antetul fișierului; „gr 19” corect (14,82 €) |
| T3.12, T3.14 | ❌ C-06 (400x300 în metri: 20,22 €, marcat), C-09, C-10 („Țeavă DN100”, „Pat de cabluri”: Gata) |

**Local, `main`, fără AI** (exemplul 1): 17 Gata · 8 De verificat · 7 Fără preț ·
2 Lăsate afară; după corecturile din ecran, oferta descărcată e identică rând
cu rând cu `2-oferta-901-…xlsx`, în afară de UM-ul gol de pe poziția 17 (C-19).

Nerulate încă: T1.x, T3.4–T3.16 pe rând, T4.3–T4.6, T5.3, T5.8, T5.9, T6.4–T6.7,
T7.1, T7.3, T8.1–T8.3, T8.5, T8.6.
