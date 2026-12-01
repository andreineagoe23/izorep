# Plan pentru v1

> Pentru Andrei, Adrian și agenții lor. Scris pe 30 noiembrie 2026, pe `main` la
> `e467477` (același cu Render), după auditul din aceeași zi. Înlocuiește, pentru
> ce a rămas, „Ordinea” din `plan-dupa-demo.md`.

## De ce un plan nou

Firma n-a răspuns la aproape nimic din ce i-am dat (C1–C4, Etapa 0, „De întrebat
din nou”), iar întâlnirile n-au adus documentele cerute. Planul de după demo
aștepta trei lucruri de la ei: formatul situației, lista Conlit și fișierul cu
dimensiunea în coloana 2. **Nu mai așteptăm.** Hotărâm noi, cu valori sigure care
se pot întoarce, și terminăm.

**Găsit pe 30 noiembrie, în baza de pe Render:** cele două fișiere de la demo erau
acolo, încărcate de Adrian pe 16 noiembrie. Sunt acum în
`../attachments/clienti/demo-16-nov/` (în afara repo-ului, care e public):

- `1. I-OFFER REQUEST_OFM_P&C Sun Plaza_ izolatii.xlsx`: foaia „Spiro” are
  diametrul în „Size” și cantitatea în „TOTAL” (**fișierul din N4**); foaia
  „Rectang” are tubulatura rectangulară și cea de desfumare, în m² (N7, N11).
  Pe Render: oferta ISO1, 18.860,13 €, șantierul „Sun Plaza” cu o situație.
- `LISTA BOQ.xlsx` (9 MB, 1.283 de rânduri citite, 85 „De verificat”).

Alături, fiecare cu `.lucru.json`: ce a corectat omul la demo.

**Jurnalul de pe Render** (citit tot atunci): după demo, doar două salvări ale
cererii Sun Plaza (19 noiembrie, 15:58) și o intrare (26 noiembrie, 12:22, la o
minută după publicarea noastră). Contul e comun, deci nu se știe cine. Firma nu
a lucrat în aplicație după demo.

## Ce înseamnă „v1 gata”

**Stadiul, 1 decembrie 2026: v1 e gata** (tag `v1.0`), cu punctele 1–6 bifate. Punctul 7 (Starter) așteaptă cardul
firmei; până atunci serverul adoarme, iar prima deschidere din zi durează până la un minut.

V1 e gata când toate punctele de mai jos sunt bifate, fiecare cu dovada scrisă în
`.claude/stare.md`:

1. Etapele 0–5 de mai jos sunt pe `main` și pe Render, cu CI verde.
2. Suita întreagă trece pe Postgres local, fără teste sărite.
3. Ofertele semnate (284, NISAL, Matari) ies neatinse, la ban, iar oracolul dă 86 / 86.
4. O lucrare dusă cap-coadă **pe Render**, de mână: cerere → întrebări → ofertă →
   acceptare → materiale → comandă → recepție de marfă → situația fără bani →
   aprobare → recepția cu bani → închidere. Apoi lucrarea se șterge.
5. Fiecare fișier descărcat (oferta, oferta în fișierul clientului, întrebările,
   situația, recepția, comanda) e deschis o dată în Excel sau LibreOffice, fără
   mesajul „fișierul are probleme”.
6. Un backup al bazei de pe Render a fost restaurat o dată, într-o bază separată,
   și numărătoarea tabelelor e aceeași.
7. Serverul nu mai doarme (planul Starter) și deschiderea durează sub 3 secunde.
   **Amânat** (Andrei, 30 noiembrie): Starter se ia după ce pune cardul firmei pe
   Render. Până atunci v1 se poate declara fără punctul ăsta, cu nota „serverul
   adoarme; prima deschidere durează aproape un minut”.

**„În folosință”** e altceva și vine după v1: proba cu un om de la firmă (Etapa 7).
V1 nu depinde de ea.

### În afara v1, scris ca să nu mai revină

Facturarea și Saga, rolurile și conturile pe om, rafinăria, manopera, materialele
mărunte, garanția și avansul, două liste de la același client (L4 între proiecte),
`plan-simplificare`. Se iau după ce firma folosește v1.

## Ce hotărâm în locul firmei

Fiecare se poate întoarce dintr-un singur loc dacă firma spune altfel.

| Întrebarea | Hotărârea | Unde se întoarce |
|---|---|---|
| C1 Grosimile uzuale | rămân **propunere**, la clic, „De verificat”. Grosimea țevii de același ø din aceeași cerere rămâne „Gata” (Oferta 284, 24 din 24) | `grosime_propusa` în `MOTIVE_DOVEDITE` |
| C2 +20 % foc industrial | bifa rămâne, **oprită** pe cererile noi | `AntetOferta.adaosFoc` |
| C3 Discountul de 3 % | rămâne pe toată oferta, cum e | — |
| C4 PVC pe industrial | prețul rezidențial, „De verificat” | `LISTA_UNICA` |
| Situația (N2) | formatul nostru: fără bani, apoi aprobată, apoi recepția cu bani (Etapa 1) | `web/situatie.ts` |
| Lista Conlit (N7) | editabilă în Setări; EI60 pornește de la 48 €/m², singurul preț semnat; EI120 și EI180 goale până le completează firma (Etapa 2) | lista din bază |
| Conlit, grosimea | 60 mm la toate clasele, fără grosime scrisă | `protectie_foc` |
| „buc” fără piesă | rămâne întrebare pentru client | `intrebari.ts` |
| Distribuitorul × 2,47 | rămâne „De verificat”, cu prețul propus | `tarifeazaEchipament` |
| Tubulatura pe m² cu fitinguri (SRU) | același preț pe m², „De verificat” | `forma_contrazisa` |
| SPIRO peste listă (NISAL) | formula firmei, „De verificat” | `peste_lista` |
| Numărul ofertei | rămâne cu serie (RAD284, ISO501) | `registru-oferta.ts` |

## Etapele

Fiecare etapă e o ramură, unită fast-forward pe `main` doar după verificarea ei
(regula din `.claude/istoric.md`). Două ramuri deodată: `IZOREP_DB` separat pe
agent, migrările alocate de acum (mai jos).

### Etapa 0. Securitatea (făcută, 30 noiembrie)

- `npm audit fix`: `hono` 4.13.13 → 4.13.23 și `@hono/node-server` 2.1.5 → 2.1.11
  (căi prin care o cerere putea ocoli un middleware; verificarea contului e un
  middleware).
- Test nou în `tests/conturi.test.ts`, pe un server HTTP adevărat: fără cont, nicio
  cale ciudată (`\`, `%5C`, `//`, `%0A`, `..`, `/API/`) nu dă datele. Trece și pe
  versiunile vechi: la noi middleware-ul e pe aplicația principală, nu într-un
  `mount()`, deci gaura nu era deschisă. Testul rămâne gard.
- Typecheck, 847 de teste (nimic sărit), `build:server`. Pe `main`.
- **Lăsate după v1, cu motiv:** `zod` 3 → 4 (DoS doar pe colecții uriașe; la noi
  orice cerere e după cont și sub 5 MB, `LIMITE`) cere rescrierea schemelor;
  `uuid` vine prin ExcelJS și nu e folosit pe server cu `buf`; `vitest`, `tinypool`,
  `esbuild` sunt doar unelte de test, nu ajung pe Render.

### Etapa 1. Situațiile, cum le-a cerut firma (făcută, 30 noiembrie; ramura `v1-situatii`)

**Făcut tot ce e mai jos**, cu migrarea 0020; detaliile în `.claude/stare.md`. Diferențe față de plan: „Adaugă
o poziție din cerere” e „Adaugă o lucrare care nu e în ofertă” (denumire, UM, preț scrise de om: rândurile
rămase din cerere nu au preț sigur); consumul pe situație e pe material, fără „de pe ce poziții”. Reprodus pe
TRANSAVIA și Mătari din datele demo; **Sun Plaza, foaia „Rectang”, încă nu** (o facem cu Etapa 3, unde intră
fișierul în import).

Punctul 3 din `plan-dupa-demo.md`, cu hotărârile luate. **Migrarea 0020.**

1. **Toate pozițiile în plan.** La „Clientul a acceptat”, cu poziții rămase „De
   verificat” sau „Fără preț”: „3 poziții nu sunt în ofertă și nu vor fi în
   situații: …” cu „Verifică-le întâi” și „Pornește fără ele”. În „Situație nouă”:
   „Adaugă o poziție din cerere” (rândurile rămase, cu prețul pus atunci, marcate
   „peste ofertă”). Tubulatura rectangulară și fitingurile (N11, N12) trebuie să
   ajungă în plan pe exemplul 2 și pe Sun Plaza (foaia „Rectang”), adică fișierul
   pe care s-a făcut demo-ul.
2. **Stările situației.** *De trimis* (se modifică) → *trimisă spre aprobare* →
   *aprobată* (cantitățile tăiate de șeful de lucrări se scriu peste) → recepția.
   - Migrarea 0020: pe `situatie`, `stare` (`de_trimis` | `trimisa` | `aprobata`),
     `trimisa_la`, `aprobata_la`. Situațiile existente devin `aprobata`.
   - Trigger-ul: cantitățile se schimbă doar cât situația nu e aprobată; după
     aprobare, nimic. Se șterge tot doar ultima.
   - **Hotărât: consumul se scrie la aprobare**, nu la salvare (varianta sigură din
     „Riscuri”). Ciorna nu mișcă stocul. Test pe server: aprobare retrimisă nu
     dublează consumul; ștergerea unei situații aprobate face storno.
   - Situație nouă se poate face doar după ce precedenta e aprobată.
3. **Două Excel-uri din aceeași situație** (`web/situatie.ts`): „Situația fără
   prețuri” (Nr., descrierea întreagă, UM, ofertat, anterior, acum, cumulat, rând
   gol de semnătură pentru șeful de lucrări) și „Recepția” (aceleași coloane, plus
   prețul unitar și valorile, totalul cu adaosul și discountul, foaia „Consum”).
4. **Pe ecran** (`santier-panou.ts`): descrierea întreagă și prețul unitar pe
   fiecare poziție; sub fiecare situație starea și butonul pasului („Trimisă spre
   aprobare”, „A aprobat”, „Descarcă recepția”); „Materialul pus” sub situația
   aprobată.
5. **„Urmează” și Acasă**: „Situația 2 așteaptă aprobarea de 5 zile.”
6. **Cumpărat față de pus (N15)**, pe fila Materiale: cumpărat · pus · pe șantier ·
   mai trebuie · în plus, cu „Mută în depozit” pentru ce e în plus.

Gata când: exemplul 2 și TRANSAVIA duse prin două situații (a doua cu o cantitate
tăiată la aprobare), recepțiile adunate dau valoarea ofertei pe tot executat,
consumul apare o singură dată, la 390 și 1440 px, pe ambele teme.

### Etapa 2. Lista Conlit (făcută, 30 noiembrie; ramura `v1-conlit`)

**Făcut** cum scrie mai jos; în plus clasa se citește și din „E600 2h” și „Conlit 60 min”. Detalii: `.claude/pricing.md`.

Fără migrare: `lista_preturi.sistem` e text, deci Conlit e încă un sistem, versionat
ca restul.

- Setări › Liste de prețuri › „Conlit, protecție la foc”: tabelul EI60 · EI120 ·
  EI180 în €/m², „Schimbă prețurile” cu data de la care se aplică. O schimbare e o
  versiune nouă; ofertele vechi își păstrează prețul.
- Seed: EI60 = 48,00; EI120 și EI180 goale.
- Motorul ia clasa din rând: cu preț în listă, „Gata” (nu mai e mereu „De
  verificat”); clasa fără preț, „Fără preț” cu preț de mână; fără clasă scrisă,
  întrebare pentru client. Înlocuiește `PRET_PROTECTIE_FOC_MP` din
  `src/import/nucleu.ts`.
- Test: spitalul și SRU pe ambele tipuri de ofertă, A/B pe toate fișierele: se
  mișcă doar rândurile de protecție la foc.

### Etapa 3. Dimensiunea în coloana ei (făcută, 30 noiembrie; ramura `v1-conlit`)

**Făcut**, fără model și cu model, plus antetul, „TOTAL”, „[m]”, plenumul, cantitatea goală = 0. Sun Plaza: 12
„Gata”, 2 „De verificat” (Ø355, Ø400 peste listă), Conlit 120 „Fără preț” până la prețul firmei. Detalii:
`.claude/import.md`. Rămas din Etapa 1: Sun Plaza „Rectang” dus prin situații (de făcut la testarea finală).

N4, pe fișierul demo-ului (Sun Plaza, foaia „Spiro”: „Size” = diametrul, „TOTAL” =
cantitatea). Rolul `dimensiune` există deja în maparea coloanelor.

- Întâi reprodus: ce citește azi foaia „Spiro”, fără model și cu model.
- La „schimbă” (`web/import/coloane-ecran.ts`), al treilea rând de file:
  „Dimensiunea e în coloana” (sau „nicio coloană”). `problemaAlegerii` refuză o
  coloană care e majoritar cantități.
- Test pe foaia „Spiro”, copiată ca fixtură fără antetul proiectului: diametrul
  din „Size”, cantitatea din „TOTAL”, prețurile SPIRO pe rândurile lor.
- „LISTA BOQ” trecută prin import ca toate celelalte fișiere de client (A/B,
  `lasate-afara`, întrebări): e cel mai mare fișier pe care îl avem.

### Etapa 4. Render și backup (făcută, 1 decembrie, afară de Starter)

**Făcut:** exportul bazei de pe Render restaurat local și comparat tabel cu tabel cu baza de pe Render: 27 de
tabele, identice (pașii în `docs/productie.md`). Pornirile din oră în oră s-au oprit după 30 noiembrie, 22:01:
un robot din afară, nimic de făcut. **Rămas:** Starter, după cardul firmei.

- **Serverul pe Starter** (7 $ pe lună): după ce Andrei pune cardul firmei pe
  Render (30 noiembrie). Apoi `render.yaml` pus de acord cu ce rulează (comanda de
  pornire).
- **Restaurarea**: backup-ul bazei restaurat într-o bază nouă, numărătoarea pe
  fiecare tabel comparată, baza de probă ștearsă. Pașii scriși în `docs/productie.md`.
- Pornirile din oră în oră (30 noiembrie, 16:00–22:00): de aflat de unde vin. Dacă
  e un robot străin, nimic de făcut. Dacă e al nostru, se oprește după Starter.
- Jurnalul de pe Render: citit pe 30 noiembrie (sus, „De ce un plan nou”). Baza
  se deschide doar cu IP-ul nostru pus temporar și se închide imediat după.

### Etapa 5. Testarea finală (făcută, 1 decembrie, afară de trecerea pe Render)

**Făcut**, pe `izorep_v1` (local, ca producția): Sun Plaza cap-coadă (import → ofertă → fișierul clientului →
acceptare → situație → aprobare tăiată → recepție) plus comanda trimisă, evidența cumpărărilor și întrebările
spitalului; **cele 7 fișiere deschise în Microsoft Excel**, cu alertele pornite, fără fereastră de reparare; 40 de
rute × 4 lățimi × 2 teme (320 de vizite), fără erori, fără derulare, fără ținte sub 40 px; modelul real pe 5 cereri
(0 prețuri „Gata” diferite de reguli) și pe pozele Ecoterm (39 / 50, 33 / 35 pe cele sigure, ca în septembrie).
Găsite și reparate pe drum: Ø280 fără cantitate citit 280 m (4.611,60 € în plus), materialul presupus de model
(„apă răcită” → elastomer) ieșea „Gata”, antetele lungi scoteau două tabele din pagină, Istoricul pe telefon.
**Pe Render, cu contul firmei (1 decembrie):** o lucrare „TEST AGENT” din Sun Plaza dusă cap-coadă (ofertă,
fișierul clientului, acceptare, situație, aprobare, recepție; totul rămas după reîncărcare), cele 4 fișiere deschise
în Excel, apoi lucrarea ștearsă din pagina ei; datele firmei verificate neatinse după. Găsit pe drum: pe foile cu
coloanele alese, cantitatea goală intra în ofertă ca 1 (reparat: 0); la prima ofertă a unei firme numărul e gol
(acum cu exemplu în casetă).

| Ce | Cum |
|---|---|
| Suita, typecheck, build | local, pe Postgres, nimic sărit |
| Prețurile | ofertele semnate, oracolul, A/B pe cele 13 fișiere de client față de `e467477`: se mișcă doar Conlit |
| Modelul real | import pe cele două exemple și pe cererile-oracol (ca pe 26 noiembrie); **pozele Ecoterm** prin `npm run compara-poze` cu modelul implicit |
| Ecranele | toate rutele × 390 / 768 / 1440 / 1920 px × ambele teme: zero erori, zero derulare laterală |
| Fișierele | toate cele șase descărcări deschise în LibreOffice (`brew install --cask libreoffice`) sau în Excel la Adrian |
| Render, de mână | punctul 4 din „v1 gata”, pe contul firmei, apoi lucrarea ștearsă |

Ce pică se repară pe ramura etapei lui și se reia doar rândul acela.

### Etapa 6. Predarea (făcută, 1 decembrie)

**Făcut:** `docs/cum-lucrezi.md` și `docs/cum-lucrezi.pdf` (8 pagini, 11 capturi din aplicație), tag `v1.0`.
**Rămas:** cheia de verificare a lui Adrian, refăcută după regulile noi (coloanele „ce trebuie să iasă” sunt
hotărârea lui).

- **O pagină pentru firmă** (`docs/cum-lucrezi.md`, și ca PDF): cum intri, cum faci
  o ofertă dintr-un Excel, ce faci cu întrebările, cum faci o situație și recepția.
  Cu poze de pe ecran, fără cuvinte tehnice.
- `exemple-AI/cheie-de-verificare.xlsx` refăcută de Adrian după regulile noi.
- `stare.md`, `istoric.md`, `plan-dupa-demo.md` (închis, trimite aici) la zi.
- Tag `v1.0` pe `main`.

### Etapa 7. Proba la firmă (după v1)

Nu o întâlnire cu întrebări, ci una de lucru: o cerere reală, venită la ei în
săptămâna aceea, dusă de omul lor în aplicație până la oferta trimisă, cu noi
alături, fără să-i arătăm unde să apese. Notăm unde se oprește; asta e lista
pentru v1.1. Dacă firma nu găsește timp nici pentru asta, discuția e cu patronul,
nu despre aplicație.

## Ordinea și timpul

| Ramura A | Ramura B |
|---|---|
| 0 → 2 → 3 → 4 | 1 |
| 5 și 6 împreună, după ce sunt unite amândouă |

Migrări: B are 0020. A nu are. Pe un singur om: 0, 1, 2, 3, 4, 5, 6, cam două
săptămâni. Pe două ramuri, cam o săptămână și jumătate (Etapa 1 e drumul cel lung).

## Riscuri

- **Stările situației** ating trigger-ul de imutabilitate și consumul. Testul pe
  server se scrie înaintea codului: aprobare retrimisă, ștergerea ultimei aprobate,
  situație pe șantier închis.
- **Conlit** scoate rânduri din „De verificat”: pe spital și SRU oferta se schimbă.
  Corect după firmă (N7), dar se vede în A/B și se scrie în `stare.md`.
- **Starter costă bani** în fiecare lună, pe contul firmei sau al lui Andrei: de
  stabilit cine plătește înainte de schimbare (`productie.md`: conturile pe numele
  firmei).
