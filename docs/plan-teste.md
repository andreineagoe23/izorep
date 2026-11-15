# Plan de teste, pe cele două lucrări de probă

> 15 noiembrie 2026. Fișierele sunt în `exemple-AI/`; ce trebuie să iasă pe
> fiecare rând e în `cheie-de-verificare.xlsx` din fiecare exemplu. Tot ce se
> găsește se trece în `docs/constatari.md`, cu numărul testului.

## Unde se rulează

| Loc | Ce versiune | Ce se poate testa |
|---|---|---|
| **L**: local, `npx vite`, fără server | ramura `ux-lucrare` (ecranele noi) | tot ce nu cere AI sau bază: import pe reguli, ofertă, șantier, materiale, situații, închidere. Datele stau în browser |
| **R**: izorep.onrender.com | `main` din 23 octombrie (**ecranele vechi**, până la unire) | importul cu AI, citirea avizului și a facturii din PDF, conturi. Scrie în baza reală a firmei: lucrările de probă se șterg la sfârșit |
| **A**: la Andrei, cu Docker | ramura, cu server și bază | tot, inclusiv doi oameni deodată |

După unirea pe `main`, coloana R devine „tot”, pe ecranele noi.

Notare: ✅ trece, ❌ pică (cu numărul din `constatari.md`), ⏸ nerulat.

## 1. Intrarea

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T1.1 | Deschizi adresa fără cont | pagina „Intră în cont”, fără meniu | R, A |
| T1.2 | Parolă greșită o dată | mesaj clar, fără să spună dacă emailul există | R, A |
| T1.3 | Intri, reîncarci pagina | rămâi intrat, pe același ecran | R, A |
| T1.4 | „Ieși”, apoi „Înapoi” în browser | nu se mai văd date | R, A |

## 2. Cererea din exemplul 1 (abur, industrial)

Fișier: `exemplu-1-abur-industrial/1-cerere-de-oferta-fabrica-demo-abur.xlsx`.

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T2.1 | Lucrări → Cerere nouă → alegi **Ofertă industrială** → încarci fișierul | ajungi pe pagina lucrării, fila Cerere, fără eroare; cele 34 de rânduri sunt citite | L, R, A |
| T2.2 | Citești propoziția de sus și cifrele de pe file | **cu AI:** 24 Gata · 6 De verificat · 1 Fără preț · 3 Lăsate afară. **Fără AI:** 19 · 4 · 2 · 9 | L, R, A |
| T2.3 | Rândurile martor 1–7 | Gata, cu prețurile 33,25 · 20,92 · 39,26 · 39,26 · 52,22 · 86,87 · 65,04 € | L, R, A |
| T2.4 | Rândul 10 („protecție cu tablă”, fără „aluminiu”) | **De verificat**, 38,51 € (vată + tablă). Azi: Gata, 16,00 € | L, R, A |
| T2.5 | Rândul 14 (Di273, fără grosime) | **De verificat**, cu propoziția care spune de unde e grosimea. Azi: Gata, 82,89 €, vată 60 mm | L, R, A |
| T2.6 | Rândurile 8, 9 (lipsește „minerală” / „vată”) | cu AI: Gata, 56,67 și 113,34 €. Fără AI: De verificat, 20,92 € (doar tabla) | L, R, A |
| T2.7 | Rândurile 12, 13 (greșeli de tastare, prescurtări) | 31,24 și 29,70 €, sau De verificat cu propoziția „fără tablă”. Azi cu AI: 10,71 și 9,94 €, De verificat | R, A |
| T2.8 | Rândurile 18, 19 (casete fără grosime) | Gata, 60,34 și 139,09 € (grosimea țevii de același diametru) | L, R, A |
| T2.9 | Rândul 21 („Casetă armături DN80”) | poziție **Fără preț**, „lipsește materialul”. Azi: la Lăsate afară | L, R, A |
| T2.10 | Rândul 27 (elastomer + PVC) | De verificat, 27,99 €, cu nota că PVC-ul e din lista rezidențială | L, R, A |
| T2.11 | Rândul 30 (distribuitorul) | 1.445,69 € | L, R, A |
| T2.12 | Rândul 31 (rezervor fără D, L) | Fără preț; scrii de mână 980 → trece Gata, „preț pus de mână” | L, R, A |
| T2.13 | Rândurile 33, 34 (demontare, robinet) | la Lăsate afară, nu în ofertă | L, R, A |
| T2.14 | Pe rândul 10 adaugi tabla (meniul „⋯” sau protecția), pe 14 pui 100 mm | prețurile devin 38,51 și 101,84 € pe loc, fără reîncărcare | L, R, A |
| T2.15 | Pe rândul 16 (buc fără piesă) alegi „cot” | 39,26 €, Gata | L, R, A |
| T2.16 | Rândul 17 (fără UM): alegi „ml” | 33,25 €, Gata | L, R, A |
| T2.17 | La Lăsate afară, „E izolație” pe rândul 21, alegi vată 50 + tablă | 78,52 €, trece la De verificat, apoi „E bine” | L, R, A |
| T2.18 | Reîncarci pagina | toate corecturile de mai sus au rămas | L, R, A |
| T2.19 | După ce totul e rezolvat | 32 de poziții, **59.750,36 €** | L, R, A |

## 3. Cererea din exemplul 2 (clădire, rezidențial)

Fișier: `exemplu-2-cladire-rezidential/1-cerere-de-oferta-ansamblu-demo-bloc-c2.xlsx`.

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T3.1 | Cerere nouă → **Ofertă rezidențială** → fișierul | trei foi citite; cantitatea luată din coloana „Cantitate” (primul rând: 320, nu 1) | L, R, A |
| T3.2 | Rândul cu coloanele citite, sub fișier | „Cantitatea e în coloana E, denumirea în C.” pe fiecare foaie | R (după unire), A |
| T3.3 | Cifrele de pe file | **cu AI:** 31 Gata · 5 De verificat · 2 Fără preț · 4 Lăsate afară. **Fără AI:** 26 · 4 · 3 · 9 | L, R, A |
| T3.4 | „idem DN20”, „idem DN25” | 6,20 și 6,35 €; în ofertă scrie descrierea întreagă | L, R, A |
| T3.5 | Elastomer + PVC (DN50) · vată + PVC (DN125) · elastomer + vată (DN100) | 21,37 · 28,67 · 26,63 € | L, R, A |
| T3.6 | Ø1 1/4" · cupru DN15 · PEHD D110 | 8,66 · 5,73 · 11,12 € | L, R, A |
| T3.7 | „DN80 cu elastomer gr 19” | 14,82 €. Azi: Gata, 10,57 € (9 mm) | L, R, A |
| T3.8 | „Izolare conductă DN65” | poziție Fără preț. Azi: la Lăsate afară | L, R, A |
| T3.9 | Elastomer 19 mm fără diametru | Fără preț, „lipsește diametrul” | L, R, A |
| T3.10 | DN250 și SPIRO DN 250 | De verificat, 23,13 și 16,23 € | L, R, A |
| T3.11 | Foaia Ventilație, cele trei rânduri pe m² | 20,22 · 23,68 · 75,68 € (al treilea cu AI iese 16,17, fără tablă) | L, R, A |
| T3.12 | „Tubulatură 400x300 cu vată 50 mm”, în metri | 36,40 €/m sau Fără preț. Azi cu AI: 20,22 € | R, A |
| T3.13 | Protecția la foc EI120 | De verificat, 48,00 € | L, R, A |
| T3.14 | Foaia Treceri foc, prima secțiune | 23,05 · 26,89 · 30,36 · 30,36 €; DN80 fără gol: Fără preț | L, R, A |
| T3.15 | A doua secțiune („planșee”) | PP 50: 26,89 €. Fără AI azi: ambele rânduri rămân afară | L, R, A |
| T3.16 | După ce totul e rezolvat | 37 de poziții, **46.478,23 €** | L, R, A |

## 4. Oferta

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T4.1 | Fila Ofertă, exemplul 1: firma RADOIA, numărul 901, beneficiar, obiectiv, discount 3 % | suma se schimbă la tastă: 59.750,36 → **57.957,85 €** | L, R, A |
| T4.2 | „Descarcă oferta” | Excelul are aceleași rânduri și prețuri ca `2-oferta-901-…xlsx`; total, discount, total general; tabelele de elemente speciale | L, R, A |
| T4.3 | Ajustare +10 %, apoi înapoi la 0 | prețurile urcă și revin exact; prețul pus de mână (rezervorul) nu se mișcă | L, R, A |
| T4.4 | Exemplul 2, ofertă descărcată | trei capitole cu subtotal, coloana golului doar la treceri, total 46.478,23 € | L, R, A |
| T4.5 | Încarci același fișier a doua oară | întreabă: „Fișierul ăsta e deja la lucrarea …” | L, R (după unire), A |
| T4.6 | Schimbi tipul ofertei din industrială în rezidențială, pe exemplul 1 | toate prețurile se recalculează; înapoi, revin | L, R, A |

## 5. Șantierul și materialele

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T5.1 | „Clientul a acceptat” → „Da, pornește șantierul” | fila Materiale, cu lista; „Urmează” cere comanda | L, R, A |
| T5.2 | Lista exemplului 1 | cochilii ø28 / 35 / 48 / 60 / 76 / 89; saltele 50, 60, 100 mm; tablă 0,6 (≈303 kg) și 0,8 (≈1.071 kg); inox 0,4; tuburi și placă de elastomer; PVC | L, R, A |
| T5.3 | „Schimbă regulile”: tuburi și la ø114, ø140 | saltelele scad, apar cochilii ø114 și ø140; lista apare o singură dată | L, R, A |
| T5.4 | „Comandă ce lipsește” | ciorne pe furnizor, la ambalaj întreg, cu preț; inoxul și PVC-ul fără preț, spus clar | L, R, A |
| T5.5 | „Trimite comanda” la cochilii | textul de email seamănă cu `3-comanda-materiale-cochilii.eml` | L, R, A |
| T5.6 | „A venit marfa”, cu `5-aviz-cochilii-…pdf` | formular completat: serie DM, nr. 2611001, 19.11.2026; ø60: 100 (parțial), ø89: 172, ø76: 40, ø35 (fără UM) și „COCHILII … 48/40” arătate separat, banda „nu e pe comandă” | R, A |
| T5.7 | „A venit factura”, cu `6-factura-…pdf` | prețurile în lei, curs 5,3250, transportul 250 lei împărțit pe linii | R, A |
| T5.8 | „A venit marfa”, cu `7-aviz-tabla-…pdf` | tabla la kg, trecută în m²; comanda rămâne „aviz fără factură” | R, A |
| T5.9 | Exemplul 2, `4-aviz-…pdf` | cele trei scrieri de tub recunoscute; placa la „ROLA” nu se completează singură; saltele 300 din 435 | R, A |
| T5.10 | Fila Depozit după recepții | cantitățile venite sunt pe șantier; „Mută material” 10 ml în central și înapoi | L, R, A |

## 6. Situațiile de lucrări

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T6.1 | Situație nouă, cantitățile din `8-situatie-de-lucrari-1.xlsx` | total 23.324,92 €, cu discount 22.625,17 € | L, R, A |
| T6.2 | Descarci situația | aceleași coloane și cifre ca fișierul de probă | L, R, A |
| T6.3 | Situația 2, din `9-situatie-de-lucrari-2.xlsx` | perioada 31.815,94 €, cumulat 55.140,85 €; „executat înainte” e situația 1 | L, R, A |
| T6.4 | Scrii peste cantitatea din ofertă pe o poziție | se poate, marcat „peste ofertă” | L, R, A |
| T6.5 | Ștergi situația 2 | consumul ei se anulează; situația 1 nu se poate șterge înaintea ei | L, R, A |
| T6.6 | Cauți „ø60” în Situație nouă | găsește pozițiile „Di60” | L, R (după unire), A |
| T6.7 | Reîncarci cu o situație începută | **azi se pierde** (cunoscut) | L, R, A |

## 7. Închiderea

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T7.1 | Închizi șantierul cu avizul de tablă fără factură | refuz, cu motivul | R, A |
| T7.2 | „Tot restul” în situație, apoi Închidere: un rest în central, unul la reciclat | stoc zero pe șantier, costul față de ofertă, lucrarea trece la „Închise” | L, R, A |
| T7.3 | Pe lucrarea închisă | nu mai primește situații sau mișcări; fila Cerere nu mai arată „De verificat N” | L, R, A |

## 8. Margini

| Nr. | Pași | Trebuie să iasă | Unde |
|---|---|---|---|
| T8.1 | Telefon (390 px): pagina lucrării, Cerere, Materiale | fără derulare laterală; filele pe un rând | L, R, A |
| T8.2 | Tema închisă pe aceleași ecrane | totul lizibil | L, R, A |
| T8.3 | Încarci un PDF sau un `.xls` vechi la Cerere nouă | mesaj în română cu ce să faci | L, R, A |
| T8.4 | Ștergi lucrarea de probă | panoul arată tot ce pleacă; după, nu mai apare nicăieri (nici în Depozit) | L, R, A |
| T8.5 | Setări → Liste de prețuri | cele două tipuri; vata ø114 / 50 mm: rezidențial și industrial diferă cu 25 % | L, R, A |
| T8.6 | Setări → Calcul rapid: DN100, vată 50 + tablă, cot | 76,43 € rezidențial, 86,87 € industrial | L, R, A |
