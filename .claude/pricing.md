# Motorul de prețuri

> Context pentru `src/pricing/`.

Cod determinist, fără AI, fără I/O în afară de citirea JSON-urilor din
`data/price-lists/`. Dacă ceva de aici devine nedeterminist, e un bug.

## După demo-ul din 16 noiembrie 2026 (intrat pe 23 noiembrie)

Firma: când lipsește ceva din cerere, **se întreabă clientul**, iar rândul nu
intră în ofertă până răspunde. Unde secțiunile de mai jos spun altfel, e istoric:

- **Grosimea**: doar de la țeava de **același** diametru din aceeași cerere
  („Gata”). Țeava vecină și tabelul de grosimi uzuale nu se mai aplică singure
  („nu există grosimi uzuale”, deși pe 11 septembrie au dat tabelul: de lămurit,
  C1 în `docs/plan-dupa-demo.md`). Fără grosime: „Fără preț”. Butonul „Pune
  grosimea uzuală” rămâne, iar ce pune iese „De verificat” (`grosime_propusa` nu
  mai e dovedit). Două grosimi pe același ø: cea mai mare, „De verificat”.
- **„Protecție cu tablă” fără material** (și „casetă … din tablă”): „Fără preț”,
  `tabla_fara_material` e acum `CodNetarifare`; tabla presupusă iese din extragere.
- **Golul nescris** nu se mai ia de la aceeași țeavă: „Fără preț” (`gol_fara_dimensiuni`).
- **Echipamentul × 2,47**: „De verificat” (nu mai e în `MOTIVE_DOVEDITE`); TRANSAVIA iese 98 „Gata” + distribuitorul.
- **Peste ultima grosime din listă** (elastomer 40 mm pe m²): fără extrapolare, „Fără preț”.
- **Tubulatura rectangulară în metri**: 2 × (A + B + 2g) / 1000 m²/ml × prețul pe m²
  (`mpPeMlRectangular`, motivul dovedit `rectangular_pe_ml`); la fel protecția la foc pe ml.
  Din 22 decembrie 2026 și tubulatura doar cu tablă (fără vată) în ml, cu A × B: înainte cădea pe „doar jacheta fără
  diametru” și lua metrii drept m². Cotul / piesa de tubulatură A × B fără R rămâne „Fără preț” (`fara_diametru`).
- **Cotul rectangular cu „R=1,8 m”** (22 decembrie 2026, Adrian): R metri din aceeași tubulatură, pe bucată:
  prețul pe metru (2 × (A + B + 2g) / 1000 × prețul pe m²) × R, `suprafata_mp` = m²/ml × R (`lungimeCot`; fără unitate,
  peste 10 e mm). Și pe rândul din Excel-ul clientului care scrie A × B și R pe un cot.
- **Cutia plenum / schimbătorul paralelipipedic** (22 decembrie 2026, Adrian): cuvântul (plenum, schimbător, heat
  exchanger, Wärmetauscher) și trei laturi („500x300x200”, „500/300/200”, „500/300 h=200”), fără diametru: suprafața
  2 × [(a+g)(b+g) + (a+g)(c+g) + (b+g)(c+g)] / 10⁶ (fiecare latură + g o dată, cum a scris el; patru zecimale) × prețul pe
  m² al fiecărui strat, pe bucată (`suprafataCutie`, `cutie_paralelipiped`, dovedit). A/B pe `../attachments/clienti` și
  `exemple-AI`, ambele tipuri: niciun rând atins (Sun Plaza lipsea de pe calculator).
- **Tabla**: grosimea nu contează, prețul de la diametru (era deja dovedit).
- **Conlit** fără grosime: 60 mm. **Demontarea izolației**: „Fără preț”, preț de mână (`demontare`).
- **Fără UM**: „De verificat” (`um_lipsa`), afară de piesă numită sau „ML” în text.
- **Pat de cabluri** la goluri: „De verificat” (`pat_cabluri`).
- **Casetă de armături** fără „cu flanșe” (21 decembrie 2026, C-24): piesa e flanșa (`RE_CASETA_ARMATURI`);
  citită din text, „De verificat” (`caseta_armaturi`), aleasă de om, „Gata” (exemplul 1 r21: 78,52 €).

**Manșeta** (22 decembrie 2026, întrebarea 71): „Preț / manșetă” e doar în subsolul listei de elastomer (X*0,25 /
X*0,5). Vata și tabla n-o au, deci pe vată (cu sau fără tablă) manșeta e „Fără preț” (`fara_coeficient_de_forma`).

Din 26 noiembrie 2026 (Etapa 4): **± % pe rând** (`procentRand`) bate ajustarea pe toată oferta, ca
prețul pus de mână; **adaosul de 20 % la foc pe industrial** e o bifă (`AntetOferta.adaosFoc`; lipsă =
pornită, o cerere nouă o pune oprită), până lămurește firma C2.

## Lista Conlit (30 noiembrie 2026, `docs/plan-v1.md` Etapa 2)

Protecția la foc a tubulaturii nu mai e 48 €/m² fix, „De verificat”: prețul pe m² vine din **lista Conlit**
a firmei (`src/pricing/conlit.ts`, `OptiuniNucleu.conlit`, în bază pe `lista_preturi.sistem = 'protectie_foc'`,
`GET`/`PUT /api/liste/conlit`, Setări › Liste de prețuri). Clasa se citește de pe rând (`clasaEI`: „EI60”,
„E600 2h” → 120, „Conlit 60 min”). Clasa cu preț: „Gata” (`protectie_foc` e în `MOTIVE_DOVEDITE`); clasa fără
preț: „Fără preț”, `protectie_foc_fara_pret`, preț de mână; fără clasă: `protectie_foc_fara_clasa`, întrebare
pentru client. Lista de pornire: EI60 = 48 (Oferta 27.04.2026), EI120 și EI180 goale. O singură listă pentru
ambele tipuri de ofertă; grosimea (Conlit 60 mm implicit) mută doar suprafața pe metru. Seed-ul nu o atinge.
A/B pe 13 fișiere × 2 tipuri: 80 de rânduri mutate, toate protecții la foc (46 → „Gata” la același preț, 34 → „Fără preț”).

## Lista Pirorock (22 decembrie 2026)

Adrian: „Pirorock EI40/60 (TechRock) … prețul se pune manual”; lămurit: 40 / 60 e **grosimea plăcii**, nu clasa.
Rândul de protecție la foc a tubulaturii care spune Techrock / Pirorock / Pyrorock **și nu spune Conlit**
(`estePirorock`) se tarifează din **lista Pirorock** (`src/pricing/pirorock.ts`, `OptiuniNucleu.pirorock`,
`lista_preturi.sistem = 'protectie_foc_pirorock'`, `GET`/`PUT /api/liste/pirorock`, Setări › Liste de prețuri, fila
„Pirorock”, același card ca Conlit). Prețul pe m² pe grosime (40, 60), × suprafața pe metru ca la Conlit
(`suprafataPeMetru`). Grosimea: `grosimePirorock` („Techrock 40 mm”, „ALS 040/…”, „g40”), altfel cea citită.
Lista **pornește goală**. Grosime cu preț: „Gata” (`protectie_foc_pirorock`, dovedit); lista fără preț pe ea:
„Fără preț”, `pirorock_fara_pret`; **altă grosime decât 40 / 60: tot `pirorock_fara_pret`**, nu cea mai apropiată
(placa de 50 costă altfel, iar un preț apropiat ar fi inventat de noi); fără grosime: `pirorock_fara_grosime`,
întrebare pentru client. Rândurile cu Conlit (și cele cu Conlit și Techrock) rămân pe lista Conlit, neschimbate.
A/B pe fișierele clienților și pe exemple: 0 rânduri mutate (niciunul nu scrie Techrock; Sun Plaza lipsea).

## Regula de tarifare

1. DN → diametru exterior real (`dn-table.ts`).
2. **Primul strat** — cel de pe țeavă. Regula e de **serie, nu de notație**:
   - pe seria de oțel → **cel mai apropiat rând**. Rândurile listei *sunt* seria
     standard (21,3→22 · 42,4→42 · 88,9→89 · 168,3→169). Se aplică lui
     `tip: "DN"` și lui `tip: "interior"` când valoarea cade pe seria de oțel
     (`peSeriaDeOtel`, toleranță `TOLERANTA_SERIE_OTEL = 0,8 mm`).
   - altfel → rotunjire **în sus**. Mufa de izolație trebuie să încapă peste
     țeavă; un rând sub diametrul real nu e opțiune fizică.
3. **Straturile următoare.** Geometricul pornește de la **rândul** primului
   strat și crește cu `2 × grosime`. Rândul se alege după **material**:
   - `tabla` / `tabla_inox` → **în sus**. Jacheta se croiește pe șantier la
     măsura imediat superioară.
   - orice altceva (izolație peste izolație) → cel mai apropiat rând.
     Manșoanele vin în diametre de alezaj fixe.
4. **Multiplicatorul de formă se aplică PE STRAT, nu pe sumă.** Un strat al
   cărui sistem n-are coeficient pentru forma cerută pe banda lui contribuie cu
   **geometria** (rândul și grosimea) dar **nu cu prețul** — și atunci nici nu i
   se caută celula. Dacă niciun strat nu rămâne, `PozitieNetarifata`, niciodată 0.
5. Grosimea unui strat exclus **rămâne obligatoriu una ofertată de sistemul
   lui**. Nu-i trebuie celula `rând|grosime` — aia e informație de tarifare, și
   tocmai am hotărât că nu-l tarifăm — dar grosimea decide geometria straturilor
   de deasupra, deci trebuie să fie reală.
6. Căutare pe coloana de grosime. Lipsa celulei → `PozitieNetarifata`, cu o
   excepție marcată: golul care se poate deduce din rândul imediat următor
   (`celulaDedusa`, vezi „Reguli din ofertele semnate”).
7. Rotunjire la 2 zecimale **pe fiecare strat**, apoi însumare. Totalul
   documentului e altceva: suma valorilor exacte preț × cantitate, rotunjită o
   singură dată (vezi mai jos).

La egalitate între două rânduri se alege rândul **superior**. Nu e arbitrar:
vezi cazul DN80 compus, unde ø195 cade exact între 190 și 200.

**Peste ultimul rând** există o toleranță de `0,5 mm` (`TOLERANTA_CAPAT_LISTA`):
rândurile sunt seria rotunjită la milimetru întreg, deci atâta poate fi eroarea
de rotunjire. DN200 (ø219,1) cădea la 0,1 mm peste ultimul rând al elastomerului
(219) — adică exact DN200 — și ieșea „peste maximul listei". DN250 (ø273, la
54 mm peste) nu cade pe 219: 54 nu e eroare de rotunjire. De acolo se aplică
formula firmei pe mp, marcată (`tarifeazaPesteLista`, mai jos).

### De unde vin regulile 2–5

Oferta 284 (Transavia, abur, semnată), 30 de linii distincte vată + tablă.
Cele patru combinații de potrivire pe rând:

| primul strat / jachetă | exacte |
|---|---|
| în sus / în sus | 15 / 30 |
| în sus / cel mai apropiat (regula veche pe `interior`) | 12 / 30 |
| **cel mai apropiat / în sus** | **18 / 30** |
| cel mai apropiat / cel mai apropiat | 15 / 30 |

Zece linii sunt refuzate în toate patru, deci 18/20 dintre cele tarifabile.
Regula 4 le recuperează pe nouă din acele zece: coturile și teurile de vată sub
ø76, unde banda 18–60 are `cot_teu_reductie: null`, ies **exact** prețul tablei
la rândul geometric — 9 din 9, la bănuț. După toate regulile de mai sus,
**13 din 13** linii verificate direct față de ofertă ies exact.

Regula 4 a fost **dedusă din date** și **confirmată de firmă pe 11 septembrie
2026**. Poziția păstrează `note` cu proveniența, dar nu mai e oprită la
validare — vezi „Notele de pe poziție", mai jos.

### Rotunjirea la ø90, ø160: rândul de sus (confirmat)

Rotunjirea **în sus** a primului strat reproduce 12 din 13 poziții de plastic,
dar ofertele semnate au două excepții exact acolo unde un rând stă **la 1 mm
dedesubt**: ø90 tarifat pe rândul 89, și ø160 tarifat pe 159 ca SPIRO și pe 169
ca PEHD, **în aceeași ofertă**. Firma a răspuns pe 5 octombrie 2026: **rândul
de sus**. Din 8 octombrie poziția nu se mai marchează; cazurile semnate care au
coborât rămân în „abateri cunoscute”. `randInferiorNeconfirmat` a rămas în cod,
dar motorul nu-l mai cheamă.

## Grosimea jachetei și golurile din liste (8 octombrie 2026)

- **Fără grosime scrisă:** inox 0,4 mm, aluminiu 0,8 mm
  (`GROSIME_JACHETA_IMPLICITA`), pe ml și pe mp. Unde rândul n-are grosimea
  uzuală, cea mai apropiată, marcat (`grosime_jacheta_apropiata`).
- **Grosime scrisă care nu e în listă** („min 0,5 mm”): cea mai subțire din listă
  care o acoperă, marcat (`grosime_apropiata`). Pentru izolații
  (`cuEchivalente` în `nucleu.ts`): cea mai apropiată, ca 20 → 19 la elastomer.
- **Preț pe mp lipsă** (`pretPeMp`): întâi lista celuilalt segment (tabla 0,6
  pe rezidențial ia 45,00 din industrial; 0,8 e identic în ambele), apoi, peste
  ultima grosime, extrapolare liniară (elastomer 40 mm), marcat.
- **Celulă lipsă pe industrial** (`celulaDinRezidential`): rezidențial × raportul
  median al celor două liste pe aceeași grosime, marcat `celula_dedusa`.

## Notele de pe poziție

`RezultatTarifare` și `RezultatGolFoc` au două liste:

- **`note`** — explică prețul. Informative: regula de cot/teu confirmată,
  grosimea propusă, lista din care vine un strat.
- **`noteDeVerificat`** — subsetul care **cere ochi**: preț luat din lista
  altui segment decât cel ales, rotunjire neconfirmată, grosime propusă (nu
  scrisă de client). `nucleu.ts` trimite poziția la validare pentru ele.

O poziție confirmată de om (`sursa: "om"`) **nu** mai e marcată pentru o notă de
verificat: confirmarea e chiar răspunsul la notă. Până pe 13 septembrie 2026
confirmarea n-avea efect pe ele — poziția rămânea marcată și nu ajungea
niciodată pe foaia `Ofertă`.

## Închiderile goluri la foc: altă regulă

`src/pricing/goluri-foc.ts`, separat de motorul de matrice. Prețul e **aditiv**,
nu matrice ø × grosime:

```
preț = golul (după SUPRAFAȚA lui) + bandă WRAP + colier PROMASTOP
```

- **Suprafața** = lățime × înălțime, din coloana „dimensiune gol" (`130/130`).
  Diametrul conductei nu intră în prețul golului.
- **Pragurile** sunt scrise „Goluri până la 0,05 mp": limita superioară e
  **inclusivă**. Se vede în ofertă la 1000/600 = 0,60 mp exact și 1500/600 =
  0,90 mp exact, amândouă tarifate pe pragul cu acea limită.
- Peste 1 mp se trece la tarif pe mp (134,43 €/mp).
- **Banda WRAP are două tabele**, după materialul conductei: la ø140 sunt
  12,19 € pe oțel și 65,67 € pe plastic, pentru că numărul de înfășurări
  diferă (1 la oțel, 2–6 la plastic). De aceea `material_conducta` e
  obligatoriu, nu implicit.
- Căutarea benzii și a colierului e pe **diametru exact**. Prețul urmează
  numărul de înfășurări, care sare în trepte: între două trepte nu există o
  valoare intermediară, ci o decizie umană.
- **Clasa EI e etichetă de grupare, nu variabilă de preț.** Aceeași conductă
  DN15 costă 23,05 € și la EI30, și la EI120, în aceeași ofertă.
- `tarifeaza` refuză `goluri_foc` și spune ce să folosești. Tipul o spune
  înainte: `SistemMatrice` exclude `goluri_foc`, deci lista lui nici nu poate
  fi cerută prin `lista()` — are accesorul ei, `listaGoluriFoc()`.

Verificat pe Oferta 118.1 / 27.04.2026: **53 de poziții, total 12.692,04 €**,
identic cu oferta semnată. Vezi `tests/goluri-foc.test.ts`.

**Pe industrial: rezidențial + 20 %, pe total** (regula firmei, 29 septembrie
2026). Prețul pe produs rămâne cel rezidențial; oferta adaugă un rând „ADAOS
INCHIDERI GOLURI LA FOC … 20 %” pe totalul închiderilor (`adaosFocIndustrial`
în `web/oferta.ts`), nu 20 % pe fiecare preț unitar — rotunjirile ar da alt
total. Nota de pe poziție e informativă, deci închiderile nu mai stau la „De
verificat” pe industrial. Matari pe industrial: 12.692,04 + 2.538,41 =
15.230,45 €. Pe rafinărie regula nu e spusă: rămân de verificat.

## Ajustarea tehnicului

Tehnicul poate muta toate prețurile cu un procent („crește tot cu 10 %”):
câmpul „Ajustare prețuri” din pasul „Oferta”. Fiecare preț unitar × (1 + p/100),
rotunjit la bani (`cuAjustare`); clientul vede prețurile ajustate, fără rând
separat, iar registrul scrie ajustarea în „Cum a fost calculată oferta”.
Sesiunea de import rămâne pe prețurile din liste. Ajustarea e înaintea
adaosului de foc și a discountului. Prețul pus de mână e prețul final din ofertă:
ajustarea nu-l atinge (din 21 octombrie 2026; ținut împărțit la ajustare ieșea
cu ±0,01 €, iar o ajustare schimbată după îl muta).

## Cum verifici că nu ai stricat nimic

`tests/pricing.test.ts` reproduce 48 de poziții reale din Oferta 118 /
27.04.2026 (NISAL SRL, XXXLutz+Momax Balotești), inclusiv totalurile pe linie.
**Dacă un test de acolo pică, motorul nu mai reproduce ofertele istorice și nu
se poate emite cu el.** Nu ajusta testul ca să treacă — află de ce s-a schimbat
rezultatul.

Blocul „abateri cunoscute" e diferit: acolo motorul dă *intenționat* alt
rezultat decât oferta, pentru că oferta a fost tarifată inconsecvent manual.
Când firma confirmă regula corectă, cazul se mută în suita principală.

## Grosimea pe care clientul n-o scrie

`src/pricing/grosimi-uzuale.ts`. Sursa e **răspunsul firmei din 11 septembrie
2026**, nu o deducție din oferte — și distincția asta a costat o rescriere.

Prima variantă dedusese regula din perechea cerere → ofertă TRANSAVIA: pe 108
rânduri, fiecare diametru primea exact o grosime (40/50/60 mm), zero excepții,
iar propunerea reproducea 10 din 11 prețuri unitare din oferta semnată. Părea
o regulă. Era o **excepție**: firma a spus că acolo grosimile „au fost opționale
la cererea clientului". O regulă dedusă dintr-o singură ofertă poate fi exact
cazul particular.

Două tabele, după serviciu:

| ø | Vată minerală — apă caldă, agent termic, abur |
|---|---|
| ≤ 33,7 (DN15/20/25) | 20 mm |
| ≤ 42,4 (DN32) | 30 mm |
| ≤ 48,3 (DN40) | 40 mm |
| ≤ 60,3 (DN50) | 50 mm |
| ≤ 76,1 (DN65) | 60 mm |
| ≤ 88,9 (DN80) | 80 mm |
| peste (DN100+) | 100 mm, oricât de mare |

| ø | Elastomer — apă rece, agent de frig |
|---|---|
| ≤ 60 | 13 mm |
| ≤ 219 | 19 mm |
| ≤ 324 | 25 mm |

Firma a dat tabelul vatei pe DN; în cod e convertit în ø (coloana ISO), ca să
funcționeze și când clientul scrie direct diametrul exterior. Elastomerul a fost
dat direct în ø.

**9 mm și 32 mm nu se propun niciodată**, deși există în listă: 9 se folosește
„mai mult la pluviale", 32 „la sisteme de răcire, la ø-uri mai mari, depinde de
mediul înconjurător". Amândouă cer o informație care nu e pe rândul din Excel.
Peste ø324 elastomerul nu primește propunere deloc.

Alegerea se face după **sistemul liniei**, nu după un câmp separat de fluid:
materialul cerut de client spune deja în ce regim suntem. Când clientul nu scrie
nici materialul, alegerea rămâne a omului.

**Pragurile se compară pe seria de oțel, cu toleranță.** Clienții scriu seria
rotunjită (`Di34`, `Di49`, `Di89`), iar pragurile vatei sunt chiar valorile ISO
(33,7 · 48,3 · 88,9): comparate direct, Di34 primea 30 mm în loc de 20, Di49 50
în loc de 40, Di89 100 în loc de 80. Diametrul se aduce întâi pe seria de oțel
(`TOLERANTA_SERIE_OTEL`), apoi pragul se compară cu `TOLERANTA_CAPAT_LISTA`:
pragurile elastomerului sunt **rânduri** din listă, iar rândul 60 e DN50
(ø60,3), rândul 219 e DN200 (ø219,1) — fără toleranță, DN50 primea 19 mm în loc
de 13 și DN200 25 în loc de 19. Interpretarea asta (DN50 = „până la ø60") e a
noastră, aliniată cu toleranța motorului; de confirmat la prima ofertă reală pe
elastomer DN50.

**Se propune, nu se aplică.** Ecranul o arată ca valoare-fantomă în coloana de
grosime și o scrie doar la un clic. Firma a cerut explicit să rămână
modificabilă manual, „unde e personalizat pentru client" — exact cazul TRANSAVIA.

**Nici clicul nu confirmă.** „Completează N grosimi lipsă" pune grosimile în
`OptiuniNucleu.grosimiPropuse`, nu în `rezolvate`: poziția primește preț și o
notă de verificat, și rămâne „de validat" până o confirmă omul. Prima variantă
punea `sursa: "om"` pe toată foaia — o confirmare în masă pe care butonul nu o
anunța; pe cererea Abur, 24 de casete plecau direct în ofertă.

## Reguli din ofertele semnate (25 septembrie 2026)

Fiecare dedusă din Oferta 284 sau Oferta 27.04.2026, cu dovada lângă ea în cod
și în `stare.md`. Unde dovada e o singură valoare, prețul iese **marcat**.

- **Celula lipsă din listă** (`celulaDedusa`): p(rând, g) = p(sus, g) ×
  p(rând, g0) / p(sus, g0), doar din rândul **imediat** următor și doar când
  amândouă au o grosime g0 < g. Vata 22|40 → 7,90, exact ca în ofertă (25,68 și
  47,41). Motiv `celula_dedusa`, de validat.
- **Peste ultimul rând** (`tarifeazaPesteLista`): formula firmei,
  (φ + 2g) / 1000 × **3,14** × prețul pe mp al grosimii, strat cu strat.
  Exact pe DN250 / 19 mm; SPIRO ø250 / ø315 au fost semnate cu 0,13 € peste.
  Motiv `peste_lista`, de validat. Fără preț pe mp (PVC) rămâne refuzat.
- **Pe suprafață, fără diametru** (`tarifeazaPeMp`): suma prețurilor pe mp ale
  straturilor. Tubulatura rectangulară, vată 50 + tablă = 79,73, exact.
- **Echivalențe de grosime** (`ECHIVALENTE` în `nucleu.ts`): elastomer 20 mm →
  19 mm (3 din 3). Din 8 octombrie 2026 orice altă grosime scrisă care nu e în
  listă (vata g48) ia cea mai apropiată, marcat `grosime_apropiata`.
- **Grosimea de la conductă** (`grosimiDeLaConducte`): o poziție fără grosime
  ia grosimea conductei de același diametru și material din aceeași listă
  (casetele TRANSAVIA, 24 din 24). Bate grosimea uzuală: e citită din fișierul
  clientului, nu propusă de noi. Din 8 octombrie 2026: cu două grosimi pe același
  ø, cea mai mare; fără conductă de același ø, cea cu ø cel mai apropiat; fără
  nicio conductă, grosimea uzuală — toate trei marcate `grosime_propusa`.
  Din 21 octombrie 2026, grosimea pusă de om pe o piesă (casetă, cot) e doar
  a rândului ei, nu sursă pentru celelalte piese; pusă pe conductă, da.
- **Totalul documentului**: suma valorilor exacte preț × cantitate, rotunjită o
  singură dată (`valoareLinie`, `totalOferta`) — ca Excel-ul firmei, care are
  143,808 în celulă. Rotunjit pe linie, Oferta 284 ieșea cu un ban peste.
- **Protecția la foc a tubulaturii** nu se tarifează din listele de izolație:
  canal EI60 semnat 48 €/m², vata pe mp ar da 22,22. Din 8 octombrie 2026 iese
  la 48 €/m² (pe ml, × suprafața pe metru), mereu „De verificat” (`protectie_foc`):
  firma pune prețul de mână (Conlit / Techrock), iar la EI120 / EI180 materialul
  e mai gros decât la singura valoare semnată.
- **Echipamentele** (`tarifeazaEchipament` în `nucleu.ts`): suprafața (manta +
  capace, cu 3,14) × prețul pe mp al straturilor × 2,47, factorul care dă exact
  distribuitorul din Oferta 284 (2.296,70). Marcat; fără D și L pe rând,
  `echipament`, fără preț.
- **Livrarea de țeavă cu izolația inclusă**: doar izolația din liste, marcat
  (`doar_izolatia`). NISAL r83 a fost semnat 20,09, din liste 14,68.
- **Banda pe armături** (elastomer 9 mm pe primul rând, fără diametru) citește
  textul lucrării, ca echipamentul: din 14 noiembrie 2026 se aplică și pe
  poziția confirmată de om (altfel trecea pe „Fără preț”). Prețul nu s-a schimbat.

## Ce lipsește

- **Rafinăria și regula de segment.** Din 12 septembrie 2026 `tarifeaza`
  primește `destinatie` (implicit `rezidential`) și caută fiecare strat prin
  `listaDe(sistem, destinatie)` în `PE_DESTINATIE`. Segmentul **îl alege omul**
  la import (comutatorul „Tipul ofertei"); motorul nu-l deduce — întrebarea 12
  rămâne, ca regulă după care s-ar putea deduce din client sau obiectiv.
  Unde segmentul ales n-are listă pentru un material, se ia singura care există
  și poziția primește notă de verificat: PVC pe industrial (întrebarea 14),
  tabla de inox pe rezidențial (întrebarea 15). Închiderile la foc pe
  industrial au regula lor din 29 septembrie 2026 (+20 % pe total, mai sus).
  Rafinăria e amânată (29 septembrie 2026): nu are buton la import; în „Liste
  de prețuri” rămâne ca segment gol, pregătit. Nu se pot pune ca un coeficient peste
  rezidențial: raportul diferă pe sistem și pe grosime (vata ×1,25;
  elastomerul ×1,25 la 9/13/19 mm și ×1,20 la 25/32 mm).
- ~~**Tabla de inox**~~ — e acum sistem de sine stătător. Rămâne o asimetrie
  deliberată: inoxul e **singurul sistem fără listă rezidențială**. Pe o ofertă
  rezidențială prețul lui vine din lista industrială, cu notă de verificat.
  Grosimea implicită a jachetei de inox e 0,4 mm (firma, 5 octombrie 2026).
  Din 10 octombrie 2026 inoxul pe rezidențial **nu** mai e „De verificat”
  (`LISTA_UNICA` în `lists.ts`): firma are o singură listă de inox, nu una
  rezidențială care lipsește, și a răspuns la grosimea celor 72 de poziții
  Transavia inox, deci le oferă din ea. Rămâne nota cu proveniența. PVC-ul pe
  industrial rămâne de verificat: acolo lista lipsește.
- **Seriile de diametre pe material.** Din 25 septembrie 2026 cuprul are seria
  lui (`DN_TO_OD_CUPRU`, din registrul de conversie al firmei, ținută egală cu
  `conversii-tevi.json` de un test): când rândul spune „cupru / copper /
  Kupfer” și e dat în DN, `serieDupaMaterial` din `nucleu.ts` trece DN-ul pe ø
  de cupru (DN15 → ø18), marcat `serie_cupru`. Țeava de inox în DN rămâne pe
  ISO, marcată `serie_inox` — datele firmei n-au seria inoxului. PP-R, PE-HD și
  restul vin deja în ø.
- Lista de manoperă separată (structură diferită: tarif plat, nu matrice).
- Coeficienți (înălțime, urgență, weekend) peste prețul de bază.
- Versionarea listelor de prețuri și snapshot-ul pe linia de deviz.
