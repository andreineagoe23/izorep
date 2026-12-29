# Istoricul sesiunilor

> **Citește asta întâi, la începutul fiecărei sesiuni**, înainte de orice cod.
> La proiect lucrează doi oameni, fiecare cu agentul lui, pe calculatoare
> diferite. Fișierul ăsta e predarea dintre sesiuni: ce s-a făcut, ce n-a fost
> verificat și ce are de făcut cel care urmează.

## Regula

1. **La început:** citești intrarea de sus (cea mai nouă) și faci întâi ce
   scrie la „Pentru cine urmează”. Dacă ceva de acolo nu se mai potrivește cu
   repo-ul (`git log`, `git status`), crezi repo-ul și notezi diferența.
2. **La sfârșit**, înainte de ultimul commit al sesiunii: adaugi o intrare
   nouă **sus**, pe tiparul de mai jos, și o comiți odată cu munca. O sesiune
   fără intrare e o sesiune pe care celălalt o reface.
3. Intrarea e scurtă: ce e nou, nu tot ce se știe. Detaliile stau în
   `.claude/stare.md` (starea proiectului) și în `docs/plan-ux.md` (planul în
   lucru); aici doar trimiți la ele.
4. Scrii separat ce ai **verificat** de ce ai **scris fără să poți verifica**
   (și de ce: fără Docker, fără fișierele clienților, fără cheie de model).
5. Intrările vechi nu se rescriu. Când fișierul trece de vreo zece intrări,
   cele mai vechi se șterg: rămân în `git log`.

Tiparul unei intrări:

```
## <data> · <cine> · ramura <ramura>
Calculatorul: ce are și ce nu (Docker, fișierele clienților, cheia de model).
### Făcut            (cu commit-urile)
### Verificat        (cum și unde)
### Neverificat      (și de ce)
### Pentru cine urmează   (în ordine, primul lucru primul)
### De hotărât de oameni  (ce nu decide agentul singur)
```

---

## 29 decembrie 2026 · Andrei (neagoeandrei23) · `ui-curatenie`

Calculatorul: Docker cu Postgres și SeaweedFS. Cerut: Beneficiari are spațiu imens între rânduri; parcurse toate filele
după alte probleme de UX/UI.

### Făcut

- Beneficiari reparat; tabelele aliniate peste tot; texte și coloane inutile scoase. Lista hotărârilor: `.claude/stare.md`,
  29 decembrie; regulile: `.claude/ui.md`, „Finisarea din 29 decembrie”.
- Bug de date: casetele cu trei zecimale („1.875”) se citeau înapoi ca mii (Închidere, Comenzi, Situații, Import).

### Verificat

- `tsc`, 1211 teste, ambele build-uri; 31 de pagini la 390, 768, 1440 și 1920 px, fără derulare laterală și fără erori în
  consolă, pe o copie locală a bazei din 27 decembrie (ștearsă după).

### Neverificat

- Citirea cu model (poze, facturi, cereri): cheia oprită la probă.
- Bugul cu trei zecimale are teste pe funcții; n-a fost refăcut cap-coadă pe o comandă reală.

### Pentru cine urmează

1. Baza locală `izorep` n-are ultimele migrări: `npm run db:migrate`, altfel pică 69 de teste de server.
2. Pe localhost, a șaptea filă deschisă rămâne pe schelet: fiecare ține o conexiune (`/api/evenimente`), iar browserul dă
   șase pe HTTP/1. Pe Render e HTTP/2.

### De hotărât de oameni

- Beneficiarul „1. I OFFER REQUEST OFM P&C Sun Plaza izolatii”, cu un dosar „test” gol: pare rămas de la probă; neatins.

---

## 27 decembrie 2026 · Andrei (neagoeandrei23) · `main`

Calculatorul: Docker cu Postgres și SeaweedFS, cheia Render în `.env`. Cerut: auditul planului R2, apoi „fă toți pașii
acum, inclusiv push pe main”.

### Făcut

- `r2-faza-5` unită pe `main` (`c4cfb7f`) și publicată; ramura ștearsă. 0026 a rulat pe Render la 11:33 UTC. **Planul R2
  (`docs/plan-r2.md`) e închis.**
- Exporturile bazei de pe Render din 22, 23 și 27 decembrie descărcate în `~/Downloads/Radoia/backup-baza/` (laptopul lui
  Andrei): Render le ține doar 7 zile. `docs/productie.md` corectat.

### Verificat

- Prima copie săptămânală programată (01:00 UTC): 24 / 24. Exportul din 23 decembrie, restaurat local: 24 de fișiere în bază.
- 0026 pe copia exportului din 27 decembrie: 30 de tabele, 1589 de rânduri, identice în afară de coloanele scoase.
- CI verde pe `main`: 1136 trecute, 71 sărite (fișierele clienților nu sunt în repo); toate 1207 local, pe 24 decembrie.
- Pe Render, `proba-fisiere.ts` pe ISORAD, înainte și după 0026: trecută, nimic rămas. Datele firmei și cele 23 de fișiere
  descărcate prin aplicație, identice înainte și după. Copia și `--orfani` după 0026 (cron job, de mână): 24 / 24, niciun orfan.

### Pentru cine urmează

1. Exportul bazei, lunar, **descărcat** (`docs/productie.md`, „Backup”); următorul pe la 27 ianuarie 2027.
2. O bază locală cu fișiere încă în `bytea`: întâi `git checkout 25b85f2 && npm run fisiere-r2 -- --scrie`, apoi migrările.
3. Bazele de probă `izorep_r2` (la 0025) și `izorep_f5` (la 0026): de șters când nu mai trebuie.

### De hotărât de oameni

- Cine plătește găzduirea mai târziu (cardul firmei sau noi, cu bani lunar de la ei). Până atunci, niciun plan plătit în plus.
- Cheia R2 de producție: după istoric, Admin pe tot contul; de înlocuit cu una doar pe `izorep-fisiere` și `izorep-fisiere-copie`.

## 24 decembrie 2026 · Andrei (neagoeandrei23) · `r2-faza-5` (unită pe 27 decembrie)

Calculatorul: Docker cu Postgres și SeaweedFS, R2 de dev în `.env`. Cerut: „treci la faza 5 din plan-r2”.

### Făcut

- `scripts/proba-fisiere.ts`: proba fișierelor prin API (cerere → ofertă în dosar → fișierul omului → factura cu PDF →
  poza din carnet, descărcate pe sha256, apoi ștergerea lucrării și depozitul fără obiectele ei).
- Migrarea **0026** (`0026_fara_bytea.sql`): coloanele `bytea` scoase, `cheie` obligatorie, CHECK-urile și mutarea din
  trigger-e scoase; refuză cu mesaj dacă vreun fișier mai e în bază. `muta-fisiere.ts` și `fisiere-r2 --scrie` scoase.
  Detalii: `docs/plan-r2.md`, Faza 5, „Făcut”; `docs/productie.md`, „Fișierele”.

### Verificat

- Typecheck, `build:server`, `drizzle-kit check` / `generate`, **1207 teste** pe `izorep_f5` (copie a lui `izorep_r2`,
  migrată la 0026). Verificarea din 0026: un rând vechi pus → refuz, nimic schimbat; scos → trece.
- Proba prin API: local (`izorep_r2`, apoi `izorep_f5` după 0026) și pe `izorep-fisiere-dev`, totul identic, nimic rămas.
  Drumul în browser (`e2e.mjs` din Faza 10) local, cu octeții din dosar verificați. `--orfani` 39 / 39.

### Neverificat

- Pe Render: proba prin API pe ISORAD (scrie în baza firmei; neîncercată). 0026 n-a rulat pe Render.

### Pentru cine urmează

1. Luni, 28 decembrie: logul rulării de duminică a cron job-ului de copie.
2. **Nu uniți `r2-faza-5` pe `main` înainte de 30 decembrie**, și atunci doar după un export nou al bazei de pe Render:
   0026 rulează la pornire. După publicare: proba pe Render (`IZOREP_PROBA_EMAIL/PAROLA` = contul firmei, `npx tsx
   scripts/proba-fisiere.ts https://izorep.onrender.com --firma isorad`) și `--orfani`.
3. Pe o bază locală care mai are fișiere în `bytea` (de ex. `izorep` a lui Andrei, dacă n-a rulat `--scrie`): întâi
   `git checkout 25b85f2 && npm run fisiere-r2 -- --scrie`, apoi migrările de pe ramura nouă; altfel 0026 refuză.
4. Bazele de probă `izorep_r2` (la 0025) și `izorep_f5` (la 0026) rămân; de șters când nu mai trebuie.

### De hotărât de oameni

- Nimic nou.

## 23 decembrie 2026 (seara) · Andrei (neagoeandrei23) · `main`

Cerut: „automatizează copia lunară pe Render, deși cred că ar trebui să fie săptămânală”.

### Făcut

- `npm run fisiere-r2 -- --copie-in <depozit>` (`copiazaInDepozit`; `426bbf5`) și cron job-ul `izorep-copie-fisiere`
  pe Render (`crn-dclrrjnlk1mc73btnikg`, în `render.yaml`, făcut din API): duminica 01:00 UTC, `izorep-fisiere` →
  `izorep-fisiere-copie` (R2, UE, depozit nou), apoi `--orfani`. Docs: `docs/productie.md`, „Backup” și „Fișierele”.

### Verificat

- 1210 teste, CI verde. Local: 39 aduse, a doua rulare 0; același depozit refuzat. Pe Render, rulat de mână: „24 aduse
  (12,5 MB), 0 erau deja, în 6 s”, `--orfani` 24 / 24, „Cron job run finished successfully”.

### Neverificat

- Prima rulare programată (duminică, 27 decembrie, 01:00 UTC) și notificarea de eșec (n-a picat încă).

### Pentru cine urmează

1. Luni, 28 decembrie: logul rulării de duminică (pagina cron job-ului pe Render).
2. Faza 5 din `plan-r2.md`, după 30 decembrie, cu exportul bazei înainte.

### De hotărât de oameni

- Copia de pe Render e în același cont Cloudflare; copia pe disc (laptopul lui Andrei) rămâne pentru pierderea
  contului: de făcut din când în când, și pe un al doilea disc.

## 23 decembrie 2026 (după-amiaza) · Andrei (neagoeandrei23) · `main`

Cerut: unirea Fazelor 3–4 (făcută: `660e167`, CI verde, live pe Render, `/api/marime` citit cu contul firmei), apoi
„fă primul backup al fișierelor de pe producție”.

### Făcut

- Primul backup al fișierelor: 24 (12,5 MB) în `~/Downloads/Radoia/backup-fisiere/` pe laptopul lui Andrei; detaliile în
  `docs/productie.md`, „Fișierele”. `--orfani` pe Render: 24 / 24, nimic orfan, nimic lipsă.

### Verificat

- Copia față de baza de pe Render: 24 / 24 (14 pe amprentă, 10 pe mărime). A doua copie: 0 aduse. Lista de IP-uri golită.

### Pentru cine urmează

1. Backup-ul lunar (următorul pe la 23 ianuarie 2027): aceeași comandă în același dosar aduce doar ce e nou.
2. Faza 5 din `plan-r2.md`, după 30 decembrie, cu exportul bazei înainte.

### De hotărât de oameni

- Copia stă acum doar pe laptopul lui Andrei: de pus și pe un al doilea disc (al firmei), ca să nu fie un singur loc.

## 23 decembrie 2026 · Andrei (neagoeandrei23) · `r2-faze-3-4` (neunită)

Calculatorul: ca în intrarea de dedesubt (Docker cu Postgres și SeaweedFS, R2 de dev în `.env`). Cerut: „lasă cheile
așa cum sunt. Poți continua cu implementarea” (Fazele 3–4 din `docs/plan-r2.md`).

### Făcut

- Faza 3 („Făcut” în plan): pozele puse în dosare micșorate în browser la 2048 px, cu același nume și tip
  (`micsoreazaPoza`); Contul meu numără și fișierele ținute în afara bazei (`/api/marime`: `baza`, `separat`).
- Faza 4 („Făcut” în plan): `lista` pe depozit; `npm run fisiere-r2 -- --orfani | --sterge-orfani | --copie <dosar> |
  --restaureaza <dosar>` (`src/server/curatenie-fisiere.ts`); pașii lunari și restaurarea în `docs/productie.md`.
  Hotărât de noi: fără Bucket Lock pe R2, fără `rclone` (motivele în plan și în `stare.md`).

### Verificat

- Typecheck, `build:server`, **1209 teste** (`IZOREP_DB=izorep_r2`, cu bază și SeaweedFS).
- Micșorarea în Chromium: JPEG 4032×3024 1,05 MB → 2048×1536 235 kB, PNG și WebP la fel; poza mică, PDF-ul, JPEG-ul
  stricat neatinse.
- Local: `--orfani` 39 / 39, `--copie` 39 apoi 0, un obiect șters și pus la loc cu `--restaureaza` (aceeași amprentă).
- Pe `izorep-fisiere-dev`: `lista` cu chei cu spațiu și „&”; `--sterge-orfani` cu baza locală a refuzat (perechea greșită).

### Neverificat

- Micșorarea prin pagina adevărată (Setări › Beneficiari, „Pune fișiere”), doar funcția în browser. Telefonul (HEIC
  rămâne mare, neschimbat). `--orfani` / `--copie` pe producție.

### Pentru cine urmează

1. Andrei: unirea `r2-faze-3-4` pe `main` (publică pe Render; fără migrare).
2. Primul backup lunar al fișierelor de pe producție (`docs/productie.md`, „Fișierele”), cu cheia de producție doar în
   mediul comenzii, și `--orfani` pe baza de pe Render (IP pus și scos).
3. Faza 5 din `plan-r2.md`, punctul 5: după o săptămână fără probleme, migrarea care scoate coloanele `bytea`, cu
   exportul bazei înainte.

### De hotărât de oameni

- Unde stă copia lunară a fișierelor (discul firmei sau al nostru): are datele firmei.

## 22 decembrie 2026 (noaptea, și mai târziu) · Andrei (neagoeandrei23) · `r2-fisiere` → `main`

Calculatorul: ca în intrarea de dedesubt. Cerut: „urcă ramura și treci la faza 2”.

### Făcut

- Faza 2 din `docs/plan-r2.md` („Făcut” acolo): obiectele șterse după commit (`ctx.deSters`, `stergeDupaCommit`),
  cheia cu sufix pe scriere, `npm run fisiere-r2 [-- --scrie]`. Reparat pe drum: mutarea număra și rândurile altor firme
  când rula ca superuser local; acum fiecare interogare cere `tenant_id`.

### Verificat

- Typecheck, **1197 de teste** (`IZOREP_DB=izorep_r2`, cu bază și SeaweedFS). Pe `izorep_r2`: `fisiere-r2` numără 39,
  `--scrie` le mută, a doua rulare „nimic de mutat”; 37 / 37 cereri cu octeții din SeaweedFS pe amprenta salvată.

### Neverificat

- R2 adevărat (cheile nu sunt încă în `.env` / pe Render). `fisiere-r2` pe baza de pe Render.

### Pentru cine urmează

1. **Cloudflare R2 e gata** (22 decembrie, cu acordul lui Andrei): depozitele `izorep-fisiere` și `izorep-fisiere-dev`,
   amândouă în UE (create prin S3 pe adresa `.eu`), pune / ia / șterge probat pe amândouă. Pe Render sunt cele patru
   variabile `R2_*` (fără publicare nouă: `main` nu le citește încă). În `.env`-ul lui Andrei, R2 pe `-dev`: serverul
   local scrie „Fișierele: https://…eu.r2.cloudflarestorage.com/izorep-fisiere-dev”. **Cheia folosită peste tot e
   `izorep-productie`, Admin pe tot contul, și a trecut prin chat**: de făcut două chei *Object Read & Write*, câte una
   pe depozit, puse în `.env` și pe Render, apoi șterse `izorep-productie` și `izorep-dev` (doar citire, nefolosită).
   Apoi Andrei a făcut `izorep-dev` tot Admin: e cheia din `.env` acum (probată pe `-dev`).
2. **Unită pe `main` și publicată** (`f2fc79e`, CI verde, cu SeaweedFS): pe Render 0025 a rulat, serverul scrie
   „Fișierele: https://…eu.r2.cloudflarestorage.com/izorep-fisiere”, `/api/viu` 200. Ramurile `r2-fisiere` și `plan-r2`
   șterse. Fișierele vechi sunt încă în baza de pe Render (se citesc din `bytea`).
3. **Fișierele vechi mutate pe Render** (23 decembrie, cu acordul lui Andrei): export al bazei întâi (`2026-12-23T04:04Z`,
   în lista de exporturi Render), IP-ul pus temporar (laptopul a ieșit pe două adrese: 213.233.84.191, apoi 82.76.87.30;
   cu una singură, conexiunea se închidea la SSL), `fisiere-r2`: 24 de fișiere (3 cereri, 11 ale omului, 3 documente,
   7 poze; 12,5 MB) mutate, a doua rulare „nimic de mutat”; 24 / 24 cu octeții din R2 pe amprenta luată înainte, coloana
   goală. Prin aplicație: 3 cereri și 2 PDF-uri descărcate întregi. Lista de IP-uri a bazei golită după.

4. Faza 3 (pozele micșorate în browser), Faza 4 (backup și curățenia orfanilor), Faza 5.

### De hotărât de oameni

- Ca dedesubt: cardul contului Cloudflare.

## 22 decembrie 2026 (noaptea, târziu) · Andrei (neagoeandrei23) · `r2-fisiere` (neunită)

Calculatorul: Docker cu Postgres 18 și SeaweedFS (`izorep-fisiere`, pe 9010), fișierele clienților, cheia de model.
Cerut: „hai să începem implementarea” planului `docs/plan-r2.md` (fișierele pe Cloudflare R2). Ramura e mutată peste
`main` la `d297595` (ultimele lui Adrian: pozele pe pagini, rectangularul, Pirorock, accesoriile), fără conflicte.

### Făcut

- Faza 1 din `docs/plan-r2.md` („Făcut” acolo): depozitul S3 (`aws4fetch`), migrarea 0025, scrierile și citirile
  celor patru coloane prin depozit, SeaweedFS local și în CI (MinIO nu mai are imagini), `tests/fisiere-r2.test.ts`.

### Verificat

- Typecheck, `build:server`, `drizzle-kit check`, **1192 de teste**, nimic sărit (`IZOREP_DB=izorep_r2`, copie a lui
  `izorep_v1`, cu `db:seed` după: listele erau vechi). 0025 pe copie: amprenta pusă pe toate cele 37 de cereri.
- Serverul local pornește pe SeaweedFS; cu `RENDER=true` și fără variabile R2 refuză să pornească.

### Neverificat

- R2 adevărat: n-am cheile (le pune Andrei în `.env` și pe Render, nu în chat). Nimic pe Render.

### Pentru cine urmează

1. **Nu uniți `r2-fisiere` pe `main` până nu sunt pe Render `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`**
   (`R2_BUCKET` e în `render.yaml`): fără ele serverul nu pornește după publicare.
2. Cu cheia de dev în `.env`: `npm run server` trebuie să scrie „Fișierele: https://…/izorep-fisiere-dev”.
3. Faza 2 (ștergerea obiectelor după commit, `npm run fisiere-r2`), apoi 3–5.
4. Pe alt calculator: `npm run db:up` pornește acum și SeaweedFS (imagine nouă de tras).

### De hotărât de oameni

- Cardul pe care stă contul Cloudflare (al firmei sau al nostru, refacturat).

## 22 decembrie 2026 (noaptea, mai târziu) · Adrian (popescuadi15) · `main`

Calculatorul: ca mai jos. Cerut de Adrian: pozele din carnet citite pe pagini, locul (etajul) dus de la o pagină la
alta, rezumat pe etaje cu totalul.

### Făcut

- Paginile se așază după cifra încercuită (`numar_pagina`; fără ea, ordinea încărcării), schimbabilă pe ecran („Nr.
  pagină”). Rândurile fără loc continuă ultimul loc al paginii de dinainte; numele se normalizează („ET 1”, „ETAJ 1”,
  „Et. 1”, „E1” = Etaj 1; „(VT 30)” și numele proiectului scoase), deci un etaj reluat după 7 pagini se adună la el.
  Locul nou fără izolație ia izolația locului de dinainte, marcat „izolația luată de la X”, fără să blocheze
  (`src/santier/loc.ts`, `src/santier/pagini.ts`).
- Rezumatul înainte de trimis: pe fiecare loc, paginile, cantitățile pe izolație › ø / A × B › piesă, valoarea (pe
  situație din prețurile ofertei, separat ce nu e în ofertă; pe ofertă din listă), totalul.
- Locul ajunge în situație (`situatie.locuri`).

### Verificat

- Typecheck, `build:web`, suita (1058; Sun Plaza pică din lipsa fișierului), `tests/pagini-carnet.test.ts` pe scenariul
  celor 6 poze ale lui Adrian. În browser, fără server, cu `/api/poza` simulat: ordinea, continuarea, mutarea unei
  pagini, rezumatul; 390 px și lat.

### Neverificat

- Modelul real cu promptul nou (cifra paginii, antetele). Rezumatul pe situație pe un plan real. Render.

### De hotărât de oameni

- Situația ține o cantitate și un text de loc pe poziție: aceeași poziție pe Parter și pe Etaj 1 iese o sumă, cu locul
  „Parter, Etaj 1”. Cantitate separată pe fiecare loc cere o structură nouă (întrebat pe Adrian).

## 22 decembrie 2026 (noaptea) · Adrian (popescuadi15) · `main`

Calculatorul: ca mai jos. Cerut de Adrian, cu pozele din carnet de la „PROMENADA AMERO”: tubulatura de ventilație
rectangulară în situația din poze, coturile ei cu R, cutiile plenum și schimbătoarele de căldură.

### Făcut

- Pozele din carnet citesc tubulatura A × B („500/300 = 1,5” ml): `diametru_tip: "rectangular"`, B în `latura_b_mm`;
  pe ecran ø / DN / „A × B” cu două casete. Spre import „Izolatie tubulatura rectangulara 500x300 …”, preț pe m² pe
  metru (`rectangular_pe_ml`). Tubulatura doar cu tablă, în ml, cu A × B: acum din formulă (înainte lua metrii drept m²).
- Cotul rectangular „CT R=1,80” (Adrian: R e în metri, se socotește ca R ml): `lungime_cot_m`, prețul pe ml × R, în
  buc; fără R, „Fără preț”. Citit și din Excel-ul clientului (`lungimeCot`; peste 10 fără unitate = mm).
- Cutii plenum și schimbătoare (`plenum`, `schimbator`, `latura_c_mm`): S = 2[(a+g)(b+g)+(a+g)(c+g)+(b+g)(c+g)],
  fiecare latură + g o dată, cum a scris Adrian (500/300/200 VM30 = 0,7454 m²); preț pe bucată = S × prețul pe m²,
  motivul `cutie_paralelipiped`. „VM30” = vată 30 mm, „(VT 30)” în antet = vată 30 pe zonă.
- Amprenta planului are `|rect:`, `|R:`, `|box:` (laturile sortate): potrivirea pe situație ține cont de dimensiuni.

### Verificat

- Typecheck, `build:web`, suita (1047; Sun Plaza pică din lipsa fișierului). Pe cele 22 de fișiere de client și
  exemple, ambele tipuri: niciun rând nu intră pe ramurile noi (verificat ramura, nu diff de prețuri întreg).
  În browser, fără server: rând A × B, cot R=1,8, plenum, „Gata”; 390 / 1440 px.

### Neverificat

- Modelul real pe pozele lui Adrian, cu promptul nou (`compara-poze` nerulat). Potrivirea pe o ofertă reală cu tubulatură.
- Planurile salvate înainte cu tubulatură rectangulară în ml au amprenta veche: rândurile din poze nu se potrivesc pe
  ele până la „Refă lista” (cât n-au situații).

### Pentru cine urmează

1. Pe Render: pozele PROMENADA AMERO pe „Pentru situație”, rândurile 500/300, „CT R=…” și un plenum.

### De hotărât de oameni

- ~~Plenumul: + g o dată~~: confirmat de Adrian, voit: cutiile și tubulatura rectangulară + g o dată pe latură, țevile și spiro + 2g (`tevi.md`).

## 22 decembrie 2026 (seara, mai târziu) · Adrian (popescuadi15) · `main`

Calculatorul: ca mai jos. Cerut de Adrian, care lucra pe Render pe fila Materiale: istoricul facturilor pe lucrare,
ștergerea unei facturi greșite, „Refă lista” care nu apărea.

### Făcut

- Fila Materiale a lucrării: cardul „Facturile și avizele șantierului” (`documenteSantier` în
  `src/stoc/documente-santier.ts`), cu „Șterge factura” (a doua apăsare confirmă): stornează recepția, iar comanda
  făcută din factura fără comandă se anulează și ea (`comandaDeAnulat`, `web/anulare-document.ts`), deci materialul
  revine la „Lipsește” și factura se poate trece din nou. Rândul șters rămâne, tăiat. Pe Comenzi, „Anulează recepția”
  pe o comandă din factură anulează acum și comanda.
- „Schimbă regulile de calcul” („Refă lista”) apare și cu comenzi, cât șantierul n-are situații.

### Verificat

- Typecheck, `build:web`, suita (1035; Sun Plaza pică din lipsa fișierului). În browser, fără server: factură trecută,
  ștearsă, „Lipsește” revenit, trecută din nou; refuzul după consum; „Refă lista” cu facturi; 390 / 1440 px.

### Neverificat

- Pe Postgres / Render: cele două cereri (anularea recepției, apoi a comenzii) și „Vezi factura”.

### Pentru cine urmează

1. Pe Render, pe lucrarea lui Adrian: o factură ștearsă și trecută din nou; „Refă lista” pentru plăcile de foc.

## 22 decembrie 2026 (seara) · Adrian (popescuadi15) · `main`

Calculatorul: ca în intrarea de dedesubt, plus `../attachments/achizitii/`. Cerut: Conlit (EI60 / EI120) și Pirorock
(Techrock, 40 / 60 mm) separat de vata minerală, la materiale și pe factură; prețul Pirorock în Setări.

### Făcut

- Plăcile de foc în stoc (`src/stoc/placi-foc.ts`, fără migrare): `conlit_ei60`, `conlit_ei120`, `conlit_ei180`, `conlit`
  (clasa nescrisă), `pirorock` (pe grosime), placă în m². Citite pe factură și aviz (`conlitDin` în `produse.ts`), din
  lista de produse și în necesarul din ofertă (clasa de pe rând; Techrock / Pirorock → `pirorock`).
  `data/preturi-furnizori.json` refăcut: Techrock și Conlit au ieșit de pe vata minerală placă.
- După proba lui Adrian („la materialul șantierului apare tot vată minerală”): necesarul alege placa și după textul
  rândului (Conlit / Techrock / Pirorock numite; protecția la foc cu preț de mână), iar rândul de protecție la foc cu
  preț de mână, fără preț în listă, își păstrează placa și suprafața (`placaFocDeMana` în `nucleu.ts`). „CONLIT PLUS
  ALU 60/…” și „60*…” sunt EI60 (confirmat de Adrian). Șantierele pornite înainte au necesarul salvat: „Refă lista”.
- Lista Pirorock (`src/pricing/pirorock.ts`, `protectie_foc_pirorock`, `GET`/`PUT /api/liste/pirorock`, fila „Pirorock” în
  Setări › Liste de prețuri): pe m², 40 și 60 mm, pornește goală. Rândul de ofertă cu Techrock / Pirorock (fără Conlit) ia
  prețul de aici; altă grosime sau lista goală: „Fără preț”; fără grosime: întrebare. Detalii: `pricing.md`, `backend.md`.

### Verificat

- Typecheck, `build:web`, suita (1030 trec; Sun Plaza pică din lipsa fișierului). A/B pe fișierele clienților: 0 rânduri
  mutate (niciunul nu scrie Techrock).

### Neverificat

- Nimic în browser (fila Pirorock, alegerile de pe factură, numele pe Materiale) și nimic pe Postgres / Render.

### Pentru cine urmează

1. Pe Render: o factură cu Conlit și Techrock citită din fila Materiale; fila Pirorock din Setări, cu un preț scris.

### De hotărât de oameni

- „CONLIT PLUS ALU 120*1200*1000” e citit EI120, 60 mm (firma n-a cumpărat Conlit mai gros de 60; prețul e al EI120).
- Stocul trecut înainte ca „vată minerală placă” din facturi Conlit / Techrock a rămas cum era.

## 22 decembrie 2026 (după-amiaza) · Adrian (popescuadi15) · `main`

Calculatorul: fără Docker, fără `attachments/clienti/demo-16-nov` (de aici singurul test picat, Sun Plaza), cu
`attachments/referinte/Denumiri_produse_RADOIA_ISORAD_2025.xlsx`. Cerut: accesoriile din Excel recunoscute pe factură;
factura direct din Lucrări → Materiale.

### Făcut

- Catalogul de produse (1162 denumiri, 111 variante unite) în `data/referinte/denumiri-produse.json`, generat cu
  `npx tsx scripts/denumiri-produse.ts`; `src/stoc/accesorii.ts`. Accesoriul e articol de stoc: `sistem: "accesoriu"`,
  cheia `accesoriu|<um>|<denumire>` (fără migrare), UM-ul de pe factură (`UM_ACCESORII`, `umScurt`).
- Pe rândul facturii: întâi `articolDinDenumire` ca înainte, apoi catalogul: exact → ales automat; apropiat → ales cu
  semnul `dupa_denumire`; servicii/ambalaj/transport → „nu e de stoc”. La „de ales”: căutare „sau caută un accesoriu”.
  Același lucru în `receptieDinCitire`. Teste: `tests/accesorii.test.ts`.
- După proba lui Adrian pe Render („BANDA ALU.COROPLAST 930SE 75x50” rămânea de ales): unitățile de lângă numere
  („75mm x 50m”) și „aluminiu” / „alu” nu mai despart produsele; dublurile din Excel („Banda alu Coroplast 930SE
  75x50” și „BANDA ALU.COROPLAST 930SE 75X50”) sunt un singur produs, nu două candidate; o denumire din listă
  întreagă în textul facturii (cu cod sau „50m/rolă” în plus) e aleasă, de verificat (`comparabile`, `cuprins`,
  `singura` în `accesorii.ts`). Textul exact citit de model pe factura lui Adrian nu l-am văzut.
- Pe fila Materiale a lucrării, „Am primit o factură (poză sau PDF)” deschide formularul pe loc (`cardFactura` /
  `legaFactura` cu șantierul), cu starea ținută separat pe fiecare șantier; după salvare rămâi pe fila Materiale.
  `#/comenzi?factura=` merge în continuare.

### Verificat

- Typecheck, `build:web`, suita (986 trec; Sun Plaza pică din lipsa fișierului clientului). Formularul pe fila
  Materiale în browser (date în pagină, fără server): salvare, reîncărcare, separat de Comenzi, 390 / 1440 px.

### Neverificat

- Căutarea de accesorii și semnul `dupa_denumire` în browser; salvarea unei facturi cu accesorii pe Postgres
  (`POST /api/facturi`) și citirea PDF-ului cu modelul de pe server, pe fila Materiale.

### Pentru cine urmează

1. Pe Render: o factură reală cu accesorii (adeziv, bandă, șuruburi) citită din fila Materiale; verifică rândurile
   alese automat și că intră în stocul șantierului.

### De hotărât de oameni

- ~18 grupuri de denumiri din Excel dau aceeași cheie după normalizare (ex. „90⁰” / „90°”): se ia prima. Dacă firma
  vrea alt nume păstrat, se trece în foaia „Variante unite”.

## 22 decembrie 2026 · Adrian (popescuadi15) · `main`

Cerut de Adrian („IMPORTANT”): factura în PDF de pe fila Materiale a lucrării, cu materialele citite din ea.

### Făcut

- Pe fila Materiale a lucrării, lângă „Comandă din poze”: „Am primit o factură (poză sau PDF)”. Duce la
  `#/comenzi?factura=<șantier>`, unde formularul facturii fără comandă (Faza 6) se deschide cu șantierul lucrării ales
  (`deschideFacturaPentru`); adresa se curăță. „Citește factura din poză sau PDF” completează furnizorul, numărul, data,
  cursul, transportul și rândurile.

### Verificat

- Citirea pe Render (`POST /api/aviz`, fără salvare): factura PDF din `exemple-AI/exemplu-1-abur-industrial`, toate
  cele 7 linii, în 9 s. Linkul în browser, pe build cu API simulat: formularul deschis pe șantier, ține la
  reîncărcare, 390 / 1440 px fără derulare laterală, zero erori. Typecheck, build, suita.

### Neverificat

- „Trece factura” salvată pe Render (scrie în baza firmei); butonul „Citește” văzut doar cu modelul de pe server.

## 22 decembrie 2026 (dimineața, mai târziu) · Andrei · `v2-faza-10-proba` → `main`, tag `v2.0`

Calculatorul: ca în intrarea de dedesubt, plus Microsoft Excel. Cerut: „treci la faza 10”, apoi „testează tot
cap-coadă” la sfârșit.

### Făcut

- `ee5a637`: banda colegului nu mai apare după propriile scrieri (`web/date.ts`); denumirea din plan fără segmente
  repetate (`denumirea` în `web/oferta.ts`). Teste în `date-web.test.ts` și `document-oferta.test.ts`, care pică fără
  reparații.
- `docs/cum-lucrezi.md` / `.pdf` rescris pentru v2, 17 capturi noi (`12-conlit.png` → `12-liste.png`).
- `docs/plan-v2.md`, Faza 10, „Făcut”; `stare.md`.

### Verificat

- Tot ce e în `docs/plan-v2.md`, Faza 10, „Făcut”: suita, A/B, ecranele, drumul cu două browsere (local), Excel,
  backup-ul de pe Render restaurat (copia ștearsă după, la fel `izorep_restaurat`).

- Pe Render, după CI verde și publicarea lui `2cea83e`: drumul întreg cu două browsere pe contul firmei, lucrarea
  „TEST AGENT” pe ISORAD, ștearsă după; datele firmei ca înainte. Două încercări oprite de script (numărul ofertei
  citit prea devreme; RADOIA face beneficiar nou, beneficiarii fiind pe firmă) au lăsat câte o cerere, șterse din
  aplicație. Detaliile: `docs/plan-v2.md`, Faza 10.
- Local, la sfârșit, pe versiunea finală: suita (1093) și drumul întreg din nou, verzi.

### Neverificat

- Fișierele descărcate de pe Render deschise în Microsoft Excel (doar citite cu ExcelJS; cele locale, din același
  cod, au fost deschise în Excel).

### Pentru cine urmează

1. Proba la firmă, cu `docs/cum-lucrezi.pdf`.
2. Răspunsurile firmei la 65, 67, 68, 69 și prețul manșetei pe vată.

### De hotărât de oameni

- Proba la firmă cu ghidul nou (`docs/cum-lucrezi.pdf`).

## 22 decembrie 2026 (dimineața) · Andrei · `v2-faza-9-anulare` → `main`

Calculatorul: Docker cu Postgres 18 (`izorep-db`), fișierele clienților în `../attachments`, cheia de model în `.env`.

### Făcut

- Faza 9 citită rând cu rând (migrarea 0024 față de 0020: se adaugă doar ramura cu `app.situatie_inapoi`), unită pe
  `main`. Reparat: `tests/anulari-server.test.ts` „refuz pe șantierul închis” închidea un șantier cu un aviz fără
  factură (refuzat de închidere, deci testul pica înainte de anulare): acum recepția e pe factură.
- Pe comandă, recepția intrată pe un șantier închis arată „Șantierul e închis: nu se mai anulează.” în loc de un
  buton refuzat mereu.
- `scripts/demo.ts` lua 304 de la `/api/date` (ETag, Faza 2) drept refuz și se oprea: acum îl ia drept răspuns bun.

### Verificat

- `drizzle-kit check` și `generate` („No schema changes”), migrările 0000–0024 pe bază; typecheck; toată suita pe
  Postgres: **1091 de teste, 0 picate** (cu cele 6 pe bază ale Fazei 9). Baza locală avea listele dinainte de 70/71:
  `npm run db:seed` le-a refăcut (altfel `db.test.ts` pică pe catalog).
- În browser (Playwright, `npm run build:server`, baza `izorep_f9` cu `npm run demo`): pe TRANSAVIA „Anulează
  aprobarea” stornează cele 2 consumuri, „Nu am trimis-o încă” golește data, „Am trimis-o” + „A aprobat-o” scriu
  consumul din nou (`…-2`), totul rămas după reîncărcare, jurnalul are ambele acțiuni. „Anulează recepția”: refuz cu
  locul și cantitatea pe ISOLINE (marfa consumată), nota pe NISAL (închis), anulare reușită pe un aviz Banda Tech
  primit atunci. Ctrl+Z: trei rânduri scoase la import, puse la loc pe rând, mesajul nu mai pleacă după 7 s, Ctrl+Z
  dintr-o casetă nu atinge stiva. „Scoate toată lista”: al doilea clic o scoate, alt clic renunță.

### Neverificat

- Pe Render: nimic din Faza 9 încercat acolo (doar CI-ul și publicarea, care rulează 0024).
- Excel-ul deschis în Microsoft Excel și restaurarea backup-ului: tot din Faza 10.

### Pentru cine urmează

1. Faza 10 (`docs/plan-v2.md`), cum scrie în intrarea de dedesubt, punctul 2.
2. Răspunsurile firmei la 65, 67, 68, 69 și prețul manșetei pe vată, dacă există.

### De hotărât de oameni

- Proba pe Render din Faza 10 scrie în baza firmei (o lucrare de probă, ștearsă după): cu acordul lui Adrian, ca data
  trecută.

## 22 decembrie 2026 (noaptea) · Adrian (popescuadi15) · `v2-faza-9-anulare` (neunită)

Calculatorul: laptop de firmă, fără Docker și fără Postgres; cheia Render și contul firmei în `.env`. Sesiunea s-a
oprit la limita de folosire, în mijlocul Fazei 9.

### Făcut

- **Pe `main` și pe Render** (`e78a8ae`, CI verde, publicat): Fazele 4–8, situația și recepția în formatul firmei
  (Excel + PDF), răspunsurile la 66, 70 (tabla de 1,0 mm la ø600–710 cu prețul din listă), 71 (manșeta are coeficient
  doar la elastomer; pe vată e „Fără preț”). CI-ul a rulat testele pe bază și migrările 0021–0023: verzi.
- **Pe Render, cu acordul lui Adrian:** `npm run dosare -- --scrie`: 2 dosare noi (Sun Plaza, Campus Ailinei); a doua
  rulare „2 erau deja”. Lista de IP-uri a bazei golită după.
- Ramurile unite șterse (`v2-fazele-4-8` și ramurile agenților, local și pe GitHub).
- **Faza 9 (anularea), pe ramura `v2-faza-9-anulare` (`21435b2`), NEUNITĂ:** migrarea 0024 (situația
  trimisă se poate întoarce la „de trimis”; aprobarea se anulează cu stornarea consumului), „Anulează recepția” pe
  comandă, anularea pe mai mulți pași la import (Ctrl+Z), lista acțiunilor ireversibile în `docs/plan-v2.md`.
  „Scoate toată lista” cu confirmare. Rute: `…/situatii/:nr/netrimisa`, `…/situatii/:nr/neaprobata`,
  `/api/comenzi/:id/receptii/anulare` (409 dacă ar lăsa sold negativ sau șantierul e închis). Hotărârile, în
  `docs/plan-v2.md`, Faza 9. Local: 970 de teste, typecheck, build verzi; `tests/anulari.test.ts` (12) recitit de mine.
  `tests/anulari-server.test.ts` (6, pe bază) n-a rulat nicăieri.

### Neverificat

- Faza 9: diff-ul nu l-am citit rând cu rând, testele pe bază nu au rulat (doar CI le poate rula aici), nimic văzut în
  browser. **Nu o uniți pe `main` fără CI verde**: migrarea 0024 rulează pe Render la publicare.
- Restaurarea backup-ului (cere Docker), fișierele deschise în Microsoft Excel (logo-ul pe fiecare pagină).

### Pentru cine urmează

1. Faza 9: `git checkout v2-faza-9-anulare`, citit diff-ul (mai ales `0024_anulari.sql` și snapshot-ul, `drizzle-kit
   check`), `npm test` cu Docker, apoi în browser cele patru anulări; reparat ce pică; unit pe `main` și push; CI verde.
2. Faza 10 (`docs/plan-v2.md`): suita, A/B, toate ecranele la 4 lățimi × 2 teme; pe Render, două browsere pe același
   cont, pe o lucrare de probă ștearsă după (cerere → ofertă în lei în fișierul clientului → dosar → comandă și factură
   fără comandă → situație cu locuri în Excel și PDF → închidere, redeschidere, închidere); fișierele în Excel; backup
   restaurat o dată; `docs/cum-lucrezi.md` / `.pdf` cu capturi noi; tag `v2.0`. Scripturile de probă pe Render (Playwright,
   intrarea cu contul din `.env`) erau în scratchpad-ul sesiunii, nu în repo: se refac după tiparul din `plan-v2.md`.
3. Răspunsurile firmei la întrebările 65, 67, 68, 69 (`intrebari-firma-3.md`).

### De hotărât de oameni

- Manșeta pe vată: dacă firma are totuși un preț pentru ea (întrebarea 71).
- Beneficiarul de probă din Faza 10: lucrarea ștearsă își ia dosarul, dar beneficiarul gol rămâne.

## 22 decembrie 2026 · Adrian (popescuadi15) · `v2-fazele-4-8` → `main`

Calculatorul: ca în intrarea de dedesubt. Cerut: răspunsurile la 66, 70, 71 și push direct pe `main`, fără PR.

### Făcut

- 66: aprobarea fără prețuri, recepția cu prețuri; poza e din recepție. Codul făcea deja așa.
- 70: tabla de 1,0 mm la ø600–710 cu prețul din listă (cheile „600|1” în fișiere și în `extract_price_lists.py`).
- 71: manșeta are coeficient doar la elastomer (subsolul listelor firmei). Vata îl primise din greșeală la extragere:
  manșeta pe vată, cu sau fără tablă, e acum „Fără preț” (era ø168: 8,84 €). `tests/echivalenta-firma.test.ts`.

### Verificat

- Typecheck, build, toată suita (ofertele semnate, golden, oracolul) verde.

### Neverificat

- Ca în intrarea de dedesubt: testele pe bază și migrările 0021–0023 rulează abia în CI, pe `main`; Render publică
  doar după CI verde (`checksPass`).

### Pentru cine urmează

1. CI-ul de pe `main` verde, apoi publicarea pe Render; `npm run dosare`, apoi `npm run dosare -- --scrie`.
2. Proba Fazelor 4–8 pe Render; Faza 9, Faza 10.

### De hotărât de oameni

- Manșeta pe vată: dacă firma are totuși un preț pentru ea, se pune în listă (întrebarea 71).

## 21 decembrie 2026 (noaptea, spre 22) · Adrian (popescuadi15) · `v2-fazele-4-8`

Calculatorul: laptop de firmă, **fără Docker și fără Postgres**; fișierele clienților (fără `demo-16-nov`), Microsoft
Excel, cheia Render, contul firmei și cheia de model în `.env`. Cerut: planul de continuare, cu mai mulți agenți în
paralel, probat pe Render. Fazele 4, 5, 6–7 și 8 lucrate de patru agenți, fiecare pe ramura lui, unite aici.

### Făcut

| Commit | Ce |
|---|---|
| `bc783b8` | Faza 0: întrebările 57–64, testul lui `schimbatDeOm`, împărțirea fazelor 4–8 |
| `c219b37` | două greșeli găsite pe Render: recitirea de model pierdea diametrul păstrat (D9); cererea doar deschisă se salva din nou și îi dădea 409 colegului |
| `7ec6193` | Faza 4: Beneficiari, cu dosare (0021) |
| `d8d9f77` | Faza 5: situațiile (0022) |
| `11a333d`, `7b7853f` | Fazele 6 și 7: factura fără comandă; „Nejustificat”, „Redeschide șantierul” (0023) |
| `e076050`, `f76dfee` | Faza 8: listele de prețuri de mână, rafinăria |
| unirile | snapshot-urile 0022 și 0023 refăcute în lanț; „Generată la” din ofertă are doar ziua: cu ora clicului, aceeași ofertă intra de două ori în dosar |
| (ultimul) | situația și recepția în formatul firmei (poza 2, primită azi), Excel și PDF; întrebările 65–71 |

### Verificat

- Typecheck, build, 953 de teste (115 sărite: baza și fișierele lipsă); `drizzle-kit check` și `generate`: nimic de migrat.
- **Fazele 1–3 pe Render**, cu modelul real și două sesiuni, pe lucrarea „TEST FAZE 1-3”, ștearsă după (detaliile în
  `docs/plan-v2.md`).
- Fazele 4–8 în browser, pe build, cu un API **simulat în memorie**: TRANSAVIA de la cerere la redeschidere; 15 ecrane la
  390 px (ambele teme), 768 px (deschis) și 1440 px (închis): zero erori, zero derulare laterală.
- Formatul situației: PDF-ul privit lângă poza firmei, aceleași cifre; descărcate din browser pe TRANSAVIA, cu regulile de
  securitate ale serverului (CSP); descărcate de două ori, o singură copie în dosar.

### Neverificat

- Testele pe bază și migrările 0021–0023: rulează doar în CI, pe PR. **Nu uniți cu CI-ul roșu**: pe Render migrările
  rulează la pornire.
- `npm run compara-poze` cu promptul nou; factura citită de model și salvată; fișierele noi deschise în Excel; Fazele 4–8
  pe Render.

### Pentru cine urmează

1. PR-ul spre `main`: CI verde, citit, apoi unit (publică pe Render).
2. După publicare, o singură dată: `npm run dosare`, apoi `npm run dosare -- --scrie`, pentru ofertele vechi.
3. Faza 9 (anularea), Faza 10 (proba finală). Răspunsurile firmei la întrebările 65–71 din `intrebari-firma-3.md`.

### De hotărât de oameni

- Prețurile tablei de la ø600 (industrial ø610) la ø710 nu se aplică azi: în fișiere cheia e „600|1.0”, motorul
  caută „600|1”. Prima salvare a listei din Setări le pornește.
- Manșeta pe vată + tablă iese doar cu prețul vatei (ø168: 8,84 €): e corect așa?

## 21 decembrie 2026 (noaptea, mai târziu) · Andrei (neagoeandrei23) · `v2-faza-3-oferta`

Calculatorul: Docker (`izorep_v1`, plus `izorep_f3a` / `izorep_f3b` pentru doi agenți, șterse după), fișierele
clienților, Microsoft Excel, cheia Render. Cerut: auditul, apoi „continuă cu fazele următoare și readu în producție pe
Render ce s-a șters”; Faza 3 lucrată cu doi agenți (fișierul clientului; ecranul și situațiile).

### Făcut

| Commit | Ce |
|---|---|
| `402b790` | modelul monedei: `cuMoneda`, `valoareInMoneda`, nota în lei, planul cu moneda și cursul |
| (acesta) | Faza 3: Euro · Lei în cardul „Prețul”, prețurile în coloanele clientului, foaia „Calcul”, cele două descărcări, situațiile în lei; `stare.md`, `plan-v2.md`, `ui.md` |

Pe Render (cu acordul lui Andrei): cele 4 lucrări șterse pe 21 decembrie aduse înapoi (Campus Ailinei ISO6345, Sun
Plaza ISO1, Fabrica Demo Abur, LISTA BOQ). Două copii ale bazei la 09:41 și 18:26 (refacere la un moment), doar rândurile
lipsă (33) puse în producție într-o tranzacție, cu trigger-ele oprite cât au intrat; în jurnal „a adus înapoi
lucrările șterse pe 21 decembrie”. Copiile șterse, lista de IP-uri golită.

### Verificat

- Typecheck, **919 teste**, nimic sărit, `build:server`. Detaliile Fazei 3 (Excel, browser, cifrele TRANSAVIA în lei):
  `stare.md`.
- Render: după restaurare, niciun rând șters lipsă; aplicația listează cele 4 lucrări.

### Neverificat

- Faza 3 pe Render (nepublicată). Discountul în lei văzut doar în teste.
- Faza 2 pe Render (proba cu două calculatoare), ca în intrarea de dedesubt.

### Pentru cine urmează

1. Andrei: unirea `v2-faza-3-oferta` pe `main` și push (cu cele 2 commit-uri ale testării, nepublicate), apoi proba pe
   Render a Fazelor 1–3.
2. `docs/plan-v2.md`, Faza 4 (Beneficiari, migrarea 0021).

### De hotărât de oameni

- Campus Ailinei a fost ștearsă la cererea lui Andrei și a revenit odată cu restul: dacă trebuie să rămână ștearsă, se
  șterge din aplicație.
- Book15: totalul din foaia clientului iese cu 32,15 peste, din formula lor; nu le schimbăm formulele.

## 21 decembrie 2026 (noaptea, târziu) · Andrei (neagoeandrei23) · `v2-testare`

Calculatorul: ca în intrarea de dedesubt. Cerut: push pe `main` (făcut, `d2fcb60`, CI verde, Render servește
build-ul), apoi „testează tot înainte de a începe următoarele faze”.

### Făcut

| Commit | Ce |
|---|---|
| `0a58252` | banda colegului pleacă la navigare; listele neatinse și locul pus de cod nu mai fac ecranul „în lucru” (Comenzi, „Trecut de mână”) |
| (acesta) | `stare.md` (tabelul testării), `ui.md`, aici |

### Verificat

- 901 de teste, typecheck, build; CI verde pe `main`.
- Local, în browser: toate ecranele pe 8 combinații de lățime și temă (1.630 de vizite), apoi pe 4 după reparații (860),
  curate; cap-coadă TRANSAVIA la 1440 deschis și 390 închis (94.575,06 € → închisă); Faza 1 și Faza 2 din nou.
  Detaliile în `stare.md`.

### Neverificat

- **Render**: Faza 1 cu modelul real (D9 retrimis la model) și două browsere pe contul firmei. Cere o lucrare de probă
  scrisă și ștearsă în baza firmei; n-a primit permisiunea în sesiune.
- Reparațiile din `0a58252`: doar local, nepublicate.

### Pentru cine urmează

1. Andrei: unirea `v2-testare` pe `main` și push; apoi proba pe Render (lucrare de probă, ștearsă după).
2. `docs/plan-v2.md`: Faza 3 (oferta în lei și în fișierul clientului), apoi Faza 4.
3. Pe `izorep_v1` au rămas lucrările de probă „TEST CAP-COADA” și „TEST TELEFON” (închise) și importurile spitalului.

### De hotărât de oameni

- Ca înainte: „E bine” trece la rândul următor; „de pe celălalt calculator” doar în bandă.

## 21 decembrie 2026 (noaptea) · Andrei (neagoeandrei23) · `v2-faza-1-verificare`, `v2-faza-2-la-zi`

Calculatorul: Docker (`izorep_v1`), fișierele clienților, cheia de model nefolosită (serverul pornit fără ea).
Cerut: „începe cu faza 1 și faza 2 în paralel”, totul în sesiunea asta. Faza 2 pornește din Faza 1 (un singur șir).

### Făcut

| Commit | Ce |
|---|---|
| `41a6856` | Faza 1 (D5–D9): „E bine” și schimbarea de după, descrierea schimbată care păstrează ce nu spune textul, A × B pe rectangular și „scos, Anulează, scos iar”, prețul 0 voit, rândul care nu mai dispare după „Pune 13 mm”; `tests/plan-v2-faza1.test.ts` |
| (acesta) | Faza 2 (D14, D26, D27): navigarea fără ecran gol, schelet, `ETag` pe `/api/date`, `/api/evenimente` cu banda colegului, redesenarea doar a ce s-a schimbat la tastă; `tests/evenimente.test.ts` |

### Verificat

- Typecheck, **901 de teste**, nimic sărit (`izorep_v1`), `build:server`.
- Faza 1: A/B (doar regulile, ambele tipuri, 4.082 de rânduri) față de `main`: zero diferențe. În browser, la 1440 și
  390 px, fiecare notiță pe pașii ei (detaliile în `stare.md`), și din nou după redesenarea parțială din Faza 2.
- Faza 2: două browsere pe același cont (`build:server`, 1440 px deschis și 390 px închis): schimbarea apare în
  celălalt în ~0,4 s; propria scriere nu redesenează; pe o lucrare apare banda, „Vezi schimbarea” o închide;
  scheletul doar cu lista întârziată; zero erori, zero derulare laterală. Cursorul rămâne la tastă (descriere, grosime).

### Neverificat

- Nimic pe Render: nepublicat. Proba din plan (două calculatoare pe Render, sub 2 s) și cifrele de acolo, după push.
- Retrimiterea la model la ieșirea din descriere (D9): doar test cu model fals, fără cheie locală.

### Pentru cine urmează

1. Andrei: unirea pe `main` și push (cere acordul lui), apoi proba pe Render cu două calculatoare și cifrele din Faza 0.
2. `docs/plan-v2.md`: Faza 3 (oferta în lei și în fișierul clientului), apoi Faza 4 (Beneficiari, migrarea 0021).

### De hotărât de oameni

- „E bine” trece la rândul următor (planul spunea să rămână); „de pe celălalt calculator” doar în bandă, nu în jurnal.

## 21 decembrie 2026 (seara) · Andrei (neagoeandrei23) · `main`

Calculatorul: ca în intrarea de dedesubt, plus contul firmei pe Render (`.env`). Cerut: „șterge Campus Ailinei de pe
Render”, apoi un plan pe faze pentru notițele firmei din aceeași zi.

### Făcut

- Pe Render, „Campus Ailinei” ștearsă (cererea, oferta ISO6345, șantierul închis, 2 comenzi, necesarul, mișcările).
  Au rămas doar trei intrări „stoc de pornire” în central (16 septembrie), neatinse.
- `docs/plan-v2.md`: notițele D1–D27, fiecare cu faza ei; cauzele găsite pe cod la bugurile din verificare (D5–D9),
  la clipirea și încetineala de la navigare (D14, D26) și la listele de prețuri fixe în cod (D25).

### Verificat

- După ștergere, `/api/cereri` gol, `/api/date` fără planuri, comenzi, necesare și oferte.
- Pe cod, cu probe în `scratchpad`: tubulatura rectangulară în m² are preț, în ml fără A × B nu, iar verificarea n-are
  unde scrie A × B; „K flex” cu spațiu nu e elastomer; prețul 0 e luat drept „fără preț de mână”.

### Neverificat

- Bugul „scos, Anulează, scos iar” (D7): doar bănuiala din cod, nereprodus. Primul lucru din Faza 1.

### Pentru cine urmează

1. `docs/plan-v2.md`, Faza 0, apoi Faza 1 (bugurile de la verificare) și Faza 2 (repede și la zi), în paralel.
2. Andrei: poza 1, poza 2 (formatul situației), prețurile rafinăriei, cardul pentru Starter.

### De hotărât de oameni

- Hotărârile din `plan-v2.md` marcate „hotărât de noi” (de întors doar dacă firma spune altfel); mai ales cursul
  situațiilor (cel din ofertă) și descărcarea principală (fișierul clientului cu foaia „Calcul”).

## 21 decembrie 2026 · Andrei (neagoeandrei23) · `v1-1-constatari` → `main`

Calculatorul: Docker (`izorep_v1`), fișierele clienților, cheia de model (nefolosită: serverul pornit fără ea).
Cerut: auditul stării, apoi „repară C-25 și tot ce a rămas”, totul pe `main` cu teste. Adus întâi de pe GitHub ce
scrisese Adrian (`constatari.md`, `plan-teste.md`, `ghid-prezentare.md`, întrebările 2 și 3).

### Făcut

| Commit | Ce |
|---|---|
| `a6ea063` | C-24 (caseta de armături = flanșă), C-25, C-26, C-27, C-29, C-30, C-32; teste noi în `tests/constatari-v1-1.test.ts` |
| `b3aad98` | prețurile de cumpărare: folia PVC, inoxul pe foaie, abaterile lăsate deoparte (C-12, C-13); `data/preturi-furnizori.json` refăcut |
| `d404993` | dependențele directe, minore (`hono`, `@hono/node-server`, `drizzle-orm`, `jszip`, `postgres`, `vite`, `tsx`) |
| `509474c` | `docs/constatari.md` cu starea tuturor (multe erau reparate de la 23 noiembrie), `stare.md`, `pricing.md` |
| (acesta) | C-19 (lista UM pe rândul fără unitate); `docs/intrebari-firma-3.md`: starea fiecărei întrebări, J (53–56, rămase după v1), K (ce e al nostru) |

### Verificat

- Typecheck, **882 de teste** (883 cu C-19), nimic sărit (`izorep_v1`), `build:server`, după fiecare pas și după dependențe.
- A/B pe 4.082 de rânduri (toate fișierele de client, demo-ul din 16 noiembrie, cele două exemple, ambele tipuri):
  s-a mișcat doar exemplul 1 r21 (piesa „flanșă”, tot „Fără preț” până se alege materialul).
- În browser, pe `build:server` + `izorep_v1`: recepție parțială pe comanda Isoline → „A venit factura” și „A venit
  marfa”, formularul facturii se deschide; Comenzi, Situații, Materiale, Închidere la 1440 și 390 px, zero erori,
  zero derulare laterală.

### Neverificat

- Nimic pe Render cu mâna după publicare (doar că pornește și servește versiunea nouă).
- Factura pe două avize și avizul fără UM, citite din PDF de model: doar cu teste, fără model.

### Pentru cine urmează

1. Pe `izorep_v1` am lăsat o recepție de probă (aviz `TEST-C25`, 10 ml pe comanda Isoline) și am schimbat parola
   contului `test-v1@izorep.invalid`: `npm run om -- --reseteaza` dacă îți trebuie.
2. Etapa 7 (proba la firmă). Întrebările rămase pentru firmă: `docs/intrebari-firma-3.md`, secțiunea J.
3. Starter, după cardul firmei; Adrian: cheia de verificare după regulile noi.

### De hotărât de oameni

- C-33: pe Render a rămas o singură lucrare, „Campus Ailinei” (Nisal, ISORAD 6345), făcută și închisă pe 21
  decembrie cu contul comun, după ce același cont ștersese dimineața celelalte trei. N-am șters-o: poate fi probă,
  poate fi o lucrare reală trecută de firmă. Se șterge din aplicație (pagina lucrării, „⋯”, „Șterge lucrarea”).
- C-34: tabla pe ciornă rămâne la Banda Tech (cel mai des în evidență); firma poate spune altfel (întrebarea 27).

## 1 decembrie 2026 (seara) · Andrei (neagoeandrei23) · `main`

Cerut: „fă un test final la toate cele 6 etape”. Nicio linie de cod schimbată; rezultatul în `.claude/stare.md`.
Pe Render a rămas doar ce era al firmei (lucrarea de test ștearsă, baza închisă la loc după proba de backup).

## 1 decembrie 2026 (după-amiază) · Andrei (neagoeandrei23) · `v1-predare` → `main`, tag `v1.0`

Calculatorul: ca dimineață, plus contul firmei pe Render în `.env` (`IZOREP_RENDER_*`). Cerut: parola în `.env`,
„continuă cu etapa 6”.

### Făcut

- Trecerea pe Render cu contul firmei (`docs/plan-v1.md`, Etapa 5); cantitatea goală pe foile cu mapare = 0.
- Etapa 6: `docs/cum-lucrezi.md` / `.pdf`; `v1.0`.

### Verificat

- 871 de teste; A/B pe toate fișierele de client, nimic mișcat; pe Render tot drumul, apoi lucrarea ștearsă.

### Neverificat

- Cum citește ghidul un om de la firmă: de văzut la probă.

### Pentru cine urmează

1. Etapa 7 (proba la firmă), cu `docs/cum-lucrezi.pdf` în mână.
2. Starter, după cardul firmei. Adrian: cheia de verificare după regulile noi.

### De hotărât de oameni

- Cine predă ghidul firmei și când e proba.

## 1 decembrie 2026 · Andrei (neagoeandrei23) · `v1-testare` → `main`

Calculatorul: Docker (`izorep_v1`), fișierele clienților, cheia de model, **Microsoft Excel** instalat (nu mai trebuie
LibreOffice), cheia Render. Cerut: „continuă cu etapele 4 și 5”.

### Făcut

| Commit | Ce |
|---|---|
| `c20d2e0` | proba de restaurare a backup-ului, pașii în `docs/productie.md` |
| `06b01cd` | reparațiile găsite la testare (cantitatea goală, materialul presupus de model, tabelele late) |
| (acesta) | docs |

### Verificat

- Tot ce e în `docs/plan-v1.md`, Etapele 4 și 5. Baza Render deschisă doar pentru IP-ul nostru, de două ori, închisă
  imediat după (lista e goală).

### Neverificat

- Lucrarea dusă de mână pe Render: cere parola contului firmei (sau Andrei o face).

### Pentru cine urmează

1. Andrei: o lucrare pe Render, cap-coadă (o cerere reală sau Sun Plaza), apoi ștearsă; sau parola, ca s-o facă agentul.
2. Etapa 6 (predarea): pagina „cum lucrezi” pentru firmă, tag `v1.0`.

### De hotărât de oameni

- Starter: după cardul firmei.

## 30 noiembrie 2026 (noaptea) · Andrei (neagoeandrei23) · `v1-conlit` → `main`

Calculatorul: ca în intrarea de dedesubt (`izorep_v1`, contul de test). Cerut: „continuă cu etapele 2 și 3”.

### Făcut

| Commit | Ce |
|---|---|
| `59eddb6` | Etapa 2: lista Conlit (motor, server, Setări), coduri noi `protectie_foc_fara_clasa` / `_fara_pret` |
| (următorul) | Etapa 3: antetul, „Size”, „TOTAL”, „[m]”, plenumul, cantitatea goală, alegerea diametrului pe ecran |
| (acesta) | docs |

### Verificat

- **869 de teste**, typecheck, `build:server`; A/B cu cantități pe toate fișierele de client; browser (`.claude/stare.md`).

### Neverificat

- Lista Conlit pe Render (pornește implicită). Importul Sun Plaza cu modelul real (maparea modelului pe „Size”).

### Pentru cine urmează

1. `docs/plan-v1.md`, Etapa 4 (backup restaurat; Starter după cardul firmei) și Etapa 5 (testarea finală,
   inclusiv Sun Plaza dus prin situații și Excel-urile deschise).
2. Firma: prețurile Conlit pe EI120 / EI180 (Setări › Liste de prețuri).

### De hotărât de oameni

- Cine scrie prețurile Conlit în aplicație (firma, sau noi din lista furnizorului când vine).

## 30 noiembrie 2026 (seara) · Andrei (neagoeandrei23) · `v1-situatii` → `main`

Calculatorul: Docker (`izorep`, plus **`izorep_v1`** făcută de la zero cu `npm run demo` și contul
`test-v1@izorep.invalid`), fișierele clienților, fără model. Cerut: „începe etapa 1”.

### Făcut

| Commit | Ce |
|---|---|
| `d1eb04b` | stările situației, consumul la aprobare, cele două Excel-uri, migrarea 0020 |
| (următoarele) | aprobarea doar pe pozițiile trimise; pozițiile rămase afară la acceptare; lucrarea în plus; în plus pe șantier; docs |

### Verificat

- Typecheck, **857 de teste**, nimic sărit, `build:server`. Trigger-ele încercate direct în bază (`tests/server.test.ts`).
- În browser, pe `izorep_v1`: tot drumul, la 4 lățimi și ambele teme (`.claude/stare.md`).

### Neverificat

- Sun Plaza „Rectang” în situații (vine cu Etapa 3). Excel-urile noi deschise în Excel sau LibreOffice.
- **0020 pe Render**: rulează la pornire; situația Sun Plaza de acolo devine aprobată.

### Pentru cine urmează

1. `docs/plan-v1.md`: Etapele 2–3 (Conlit, coloana „Size” pe Sun Plaza), apoi 4–6.
2. Pe bazele locale făcute înainte de 30 noiembrie seara, 0020 e varianta fără trigger-ul planului: rulează
   secțiunea 4 din `0020_situatie_stari.sql` de mână (Drizzle nu reaplică o migrare schimbată) sau refă baza.

### De hotărât de oameni

- Formatul situației și al recepției: al nostru până trimite firma unul.

## 30 noiembrie 2026 · Andrei (neagoeandrei23) · `main`

Calculatorul: Docker (Postgres pe 5433, baza `izorep`), fișierele clienților, cheia Render în `.env`.
Cerut: audit („ce mai e de făcut ca să fie gata”, „au folosit-o pe Render?”), un plan până la v1, Etapa 0.

### Făcut

| Commit | Ce |
|---|---|
| (acesta) | `docs/plan-v1.md`; Etapa 0: `hono` și `@hono/node-server` urcate, testul căilor ocolite în `tests/conturi.test.ts`; `stare.md`, aici |

### Verificat

- Typecheck, **847 de teste**, nimic sărit, `build:server`. Testul nou trece și pe versiunile vechi (rulat).
- Jurnalul din baza Render, citit doar, cu IP-ul pus temporar și lista golită după: firma n-a lucrat după demo.

### Neverificat

- După push: CI-ul și publicarea pe Render (de văzut în următoarea sesiune, dacă nu e în asta).

### Pentru cine urmează

1. `docs/plan-v1.md`, Etapa 1 (situațiile, ramura `v1-situatii`, migrarea 0020) și, în paralel, Etapele 2–3
   (Conlit, coloana „Size” pe Sun Plaza). Fișierele demo-ului: `../attachments/clienti/demo-16-nov/`.
2. Adrian: fișierele de acolo sunt cele de la demo? „LISTA BOQ” e de la ei sau de la un client?

### De hotărât de oameni

- Starter (7 $ pe lună): după ce Andrei pune cardul firmei pe Render.
- Hotărârile din „Ce hotărâm în locul firmei” (`plan-v1.md`): de întors doar dacă firma spune altfel.

## 26 noiembrie 2026 (seara târziu) · Andrei (neagoeandrei23) · `main`

Calculatorul: Docker (`izorep_e1` pentru teste, **`izorep_full`** făcută de la zero pentru testul complet,
contul `test-complet@izorep.invalid`), fișierele clienților, modelul oprit. Cerut: ramurile vechi șterse și
„testează tot software-ul la maxim”.

### Făcut

| Commit | Ce |
|---|---|
| (ramuri) | șterse `plan-simplificare`, `main-backup`, `cloud-design`, `ux-lucrare`; `docs/plan-simplificare.md` rămâne în `4838e1a` |
| `07acca6` | 4 greșeli găsite de test: „Clientul a acceptat” blocat de rândurile rămase; necesarul rectangular; **virgula în casetele de numere (2,97 → 297)**; banii pe Comenzi |
| (ultimul) | oracolul ca test permanent (`scripts/oracol/`, `tests/oracol/`, `tests/oracol.test.ts`); `stare.md`, aici |

### Verificat

- **845 de teste**, typecheck, build. Tabelul întreg: `.claude/stare.md`, „testul complet”.
- Oracolul independent: 86 / 86. Fluxul cap-coadă în browser pe ISORAD (cerere → închidere), totalurile egale
  cu oracolul în ofertă, fișierul clientului, situație. 188 de ecrane fără erori și fără derulare laterală.
  Serverul: 401 / 403 / 423 și antetele. Text periculos din fișier: neexecutat.

- Apoi, cerut de Andrei: urcat pe `main` și pe Render (CI verde, același script ca local); importul cu
  **modelul real** pe cererile-oracol și pe exemple: 34 / 34, 9 / 9, **0 „Gata” cu preț greșit**. Reparat pe
  drum: pragul de încredere gol în `.env` devenea 0 (`pragIncredere`).

### Neverificat

- Excel / LibreOffice, pozele citite de model, Render parcurs cu mâna.

### Pentru cine urmează

1. O trecere pe Render cu mâna; fișierul clientului deschis în Excel.
3. Restul planului, când vin documentele firmei (Etapa 3, Conlit, N4).

### De hotărât de oameni

- `cheie-de-verificare.xlsx` din `exemple-AI/` e din 15 noiembrie: de refăcut de Adrian după regulile de după demo
  (grosimea lipsă = întrebare, rectangularul pe 2g), ca să nu mai arate diferențe voite.

## 26 noiembrie 2026 (după-amiază, noaptea) · Andrei (neagoeandrei23) · `main` (pe GitHub și pe Render)

Calculatorul: ca în intrarea de dedesubt. Andrei: „continuă planul cu tot ce poți face”. Fiecare
etapă pe ramura ei, verificată, unită fast-forward pe `main`; ramurile șterse. La sfârșit, cerut de
Andrei: tot urcat pe `main`, deci **Render are Etapele 1, 2, 4, 5, 6 și 7**.

### Făcut

| Commit | Ce |
|---|---|
| `1320c44` | Etapa 5: „Descarcă în fișierul clientului” (`web/oferta-client.ts`, JSZip, direct în XML-ul foii) |
| `191f937` | Etapa 6: întrebările pentru client pe fila Cerere (email și Excel), în „Urmează” și pe Acasă |
| `deeb7af` | Etapa 4 fără Conlit: ± % pe rând; +20 % foc pe industrial ca bifă, oprită pe cererile noi |
| `b5103d3` | Etapa 7: obiectivul la descărcare, „Lăsate afară” în propoziție, titlul fără cifră, UM din piesă |

### Verificat

- `npm run typecheck`, **837 de teste**, nimic sărit; `npm run build:server`.
- Etapa 5: pe toate cele 13 fișiere de client + 2 exemple, arhiva neatinsă octet cu octet, celulele
  clientului identice, deschise cu ExcelJS și openpyxl; din browser TRANSAVIA → 94.575,06 €.
- În browser (1440 / 390 / 1920 px, ambele teme): fiecare etapă, cu cifre (detaliile în `stare.md`).
- După push: CI verde pe `main`, iar pagina de pe Render servește același script ca build-ul local.

### Neverificat

- **Fișierul clientului în Excel sau LibreOffice**: n-avem niciunul pe calculator. De deschis o dată
  înainte de primul trimis la un client.
- Nimic cu modelul real.
- Pe Render, nimic parcurs cu mâna după publicare (doar că pagina e cea nouă și răspunde).

### Pentru cine urmează

1. Andrei sau Adrian: pe Render, o dată, fluxul nou: Cerere nouă pe ISORAD, întrebările, „± %”,
   „Descarcă în fișierul clientului”, iar fișierul descărcat deschis în Excel.
2. Adrian: C1–C4 și fișierele din Etapa 0; lista Conlit (Etapa 4) și situația + recepția (Etapa 3).
3. Etapa 3, când vin documentele firmei; apoi N4 și lista Conlit, când vin fișierele lor.

### De hotărât de oameni

- Bifa de foc pornește **oprită** pe cererile noi (planul, C2). Dacă firma confirmă +20 %, se pune pornită.
- Numărul din fața numelui fișierului („118 Nisal”) nu mai intră în titlu.
- Ramura `plan-simplificare` (și `main-backup`, `cloud-design`, `ux-lucrare`): de șters?

## 26 noiembrie 2026 · Andrei (neagoeandrei23) · ramurile `etapa-1-import`, `etapa-2-firme`

Calculatorul: Docker (Postgres pe 5433, baza `izorep_e1`), fișierele clienților, serverul
pornit fără cheie de model (8830, `build:server`, `TENANT_ID` dat: testele lasă tenanți
temporari cât rulează). De la Adrian nu venise nimic nou (`git fetch`).

### Făcut

| Commit | Ce |
|---|---|
| `d1fa294` (pe `etapa-1-import`) | „Treceri prin planșee … la foc” sunt închideri de gol (exemplul 2, D07–D08); test în `audit-15-noiembrie` |
| (pe `etapa-2-firme`) | Etapa 2: lucrările pe firme. Filele RADOIA · ISORAD la Lucrări și Clienți, firma la Cerere nouă (implicit ultima), pe Acasă și pe pagina lucrării. Fără migrare. Teste: `tests/lucrari-firme.test.ts` |

### Verificat

- `npm run typecheck` curat, **815 teste**, nimic sărit; `npm run build:server` trece.
- Etapa 1 în browser: exemplul 2 pe toate filele, la 390 / 1440 / 1920 px, ambele teme (zero
  derulare, zero erori); comparat rând cu rând cu `cheie-de-verificare.xlsx` (diferențele sunt
  cele voite din 23 noiembrie, plus D07–D08 reparate). TRANSAVIA: 98 „Gata” + distribuitorul,
  „E bine” → **94.575,06 €**.
- Etapa 2 în browser: ISORAD → „Cerere nouă” (ISORAD bifat) → exemplul 1 → lucrarea la
  ISORAD; pe Ofertă schimbată pe RADOIA trece la RADOIA și înapoi; Acasă are firma pe rând;
  390 / 1440 / 1920 px, ambele teme, zero derulare laterală, zero erori.
- A/B pe toate fișierele (3.706 rânduri): s-au mișcat doar D07–D08 din exemplul 2.

### Neverificat

- Clienți cu clienți reali pe file: pe `izorep_e1` nu e nicio ofertă descărcată (filele arată 0 / 0).
- Pozele din carnet pe o cerere nouă ISORAD (drumul e același, `deschideSesiune`, dar nevăzut).
- Nimic cu modelul real.

### Pentru cine urmează

1. Adrian: C1–C4 și fișierele din Etapa 0 (neschimbat).
2. Unirea pe `main` (deci Render) a ambelor ramuri, `etapa-1-import` apoi `etapa-2-firme`
   (fast-forward), când zice Andrei.
3. Etapa 3 cere situația și recepția firmei; până vin, Etapa 4 (± % pe poziție; lista Conlit
   cere lista lor) sau Etapa 6 (întrebările pentru client), care nu așteaptă nimic.

### De hotărât de oameni

- Lucrările fără firmă scrisă stau la RADOIA (nu o filă „Fără firmă”).
- D06 (țeava fără material la gol) rămâne „Gata”: materialul nu intră în preț.

## 23 noiembrie 2026 · Andrei (neagoeandrei23) · ramura `etapa-1-import`

Calculatorul: Docker (Postgres pe 5433, baza `izorep_e1`), fișierele clienților,
cheie de model nefolosită (serverul pornit fără ea). Adrian a fost la firmă pe
16 noiembrie; notițele lui și răspunsurile pe `intrebari-firma-3.md` sunt în
`docs/plan-dupa-demo.md`, cu planul pe șapte etape. Aici: Etapele 0 și 1.

### Făcut

| Commit | Ce |
|---|---|
| `9b0ed22` | `docs/plan-dupa-demo.md`; `.claude/stare.md` tăiat la ultimele intrări (2.295 → ~300 de linii; restul în `git show d82af7e:.claude/stare.md`) |
| `74ca6d7` | Etapa 1: ce lipsește din cerere se întreabă clientul. Tabla fără material, grosimea de la alt diametru sau din tabelul uzual, golul nescris: „Fără preț”. Distribuitorul × 2,47 și două grosimi pe același ø: „De verificat”. Elastomer peste 32 mm fără extrapolare. Tubulatura rectangulară în metri: 2 × (A + B + 2g). „din tablă zincată,” a tubulaturii. Cuvintele confirmate și literele lipsă. Conlit 60 mm. Demontarea ca poziție cu preț de mână. Fără UM și patul de cabluri: „De verificat”. Cantitatea 0. Pe ecran, „Alege tabla”; materialul sau tabla neales rămâne „Fără preț” și când omul schimbă doar grosimea (era bugul 3 din predarea de mai jos) |

Teste noi: `tests/demo-16-noiembrie.test.ts`. Testele vechi schimbate cu motiv,
în comentariile lor (`audit-15-noiembrie`, `nucleu`, `fara-pret`, `oferte-semnate`,
`document-oferta`, `explica`).

### Verificat

- `npm run typecheck` curat, **810 teste**, nimic sărit (`IZOREP_DB=izorep_e1`),
  `npm run build:server` trece.
- A/B pe toate fișierele (3.708 rânduri): tabelul din `.claude/stare.md`, 23 noiembrie.
- În browser (`build:server`, 8830, modelul oprit), exemplul 1 încărcat ca lucrare
  nouă: „Alege tabla” pe cele 3 rânduri, aleasă → rândul trece „Gata”; 1440 și
  390 px, zero erori, zero derulare laterală pe toate cele cinci file (o etichetă
  lungă de motiv o scotea în lateral la 390 px: reparat).

### Neverificat

- Nimic cu modelul real: un rând pe care regulile îl lasă „Fără preț” (grosime,
  tablă) pleacă la model; ce face modelul cu el e la fel de nevăzut ca înainte.
- În browser: doar fila Cerere a exemplului 1, tema deschisă. Nu: tema închisă,
  1920 px, „E bine” pe distribuitor, demontarea cu prețul pus de mână.
- Importurile salvate înainte de azi, unde omul alesese deja materialul unui rând
  „Lipsește materialul”: marcajul vechi a rămas pe ele, deci redevin „Fără preț”
  până se alege din nou. Pe Render nu e încă nimic real.

### Pentru cine urmează

1. Adrian: C1–C4 din `docs/plan-dupa-demo.md` (grosimile uzuale, +20 % foc
   industrial, discountul de 3 %, PVC pe industrial) și fișierele din Etapa 0.
2. Unirea `etapa-1-import` pe `main`, după o privire în browser pe exemplul 2 și
   pe TRANSAVIA („E bine” pe distribuitor → 94.575,06).
3. Etapa 2 (lucrările pe firme) sau Etapa 3 (situațiile), după `docs/plan-dupa-demo.md`.
4. N4 (dimensiunile în coloana 2), când vine fișierul.

### De hotărât de oameni

- Distribuitorul „De verificat” în loc de „Gata” (un clic în plus pe TRANSAVIA).
- C1: dacă firma chiar nu are grosimi uzuale, butonul „Pune grosimea uzuală” pleacă.
## 15 noiembrie 2026 (noaptea târziu) · Adrian (popescuadi15) · `main`

Calculatorul: **fără Docker**; testat în browser pe izorep.onrender.com (`main`
la `d82af7e`, cu modelul real) și local cu `npx vite` (fără server). **Niciun
cod schimbat.**

### Făcut

| Unde | Ce |
|---|---|
| `docs/plan-teste.md` | planul de teste pe cele două lucrări de probă (T1–T8) |
| `docs/constatari.md` | evidența constatărilor, C-01 … C-35, cu starea fiecăreia și rulările |
| `docs/ghid-prezentare.md` | scenariul pentru prezentarea din 16 noiembrie, pas cu pas |
| `docs/intrebari-firma-3.md` | întrebările 50–52 (numărul ofertei, factura pe aviz, caseta fără „cu flanșe”) |

### Verificat (pe Render, cap-coadă, exemplul 1)

- Importul cu modelul: 22 Gata · 8 De verificat · 2 Fără preț · 2 Lăsate afară,
  **niciun preț greșit „Gata”**; cele patru reparații din audit se văd în ecran.
- Corecturile din ecran → oferta 59.750,36 €, cu discount 57.957,85 €, identică
  cu oferta de probă; 18 materiale; 3 ciorne; comanda trimisă; avizul și factura
  citite din PDF; situația 1 = 22.625,17 €, cumulat după „Tot restul” =
  57.957,85 €; „Șterge lucrarea” a curățat tot (57 de mișcări, 3 comenzi).
- Exemplul 2: citit în 9 s, 31 · 5 · 3 · 3.
- Lucrările mele de probă sunt șterse de pe Render. A rămas lucrarea „test”
  (nu e a mea).

### Neverificat

- Închiderea efectivă, avizul de tablă la kg, exemplul 2 dincolo de import,
  telefonul și tema închisă pe Render, fișierul dublu. Lista e la sfârșitul
  rulării din `constatari.md`.

### Pentru cine urmează

1. **C-25**: factura pe o comandă primită parțial (azi nu se poate trece).
2. **C-24**: „Casetă armături” fără „cu flanșe” rămâne pe metru după ce alegi
   materialul (39,26 în loc de 78,52 €, „Gata”).
3. **C-30**: ✓ pe Materiale și „Închide șantierul” cu 12 materiale cu minus.
4. C-26, C-27 (factura pe două avize, rândul fără UM de pe aviz), C-29 (eroarea
   `setStart` la clic pe un rând „Gata”), apoi restul celor deschise din
   `constatari.md` și lista lui Andrei de mai jos.

### De hotărât de oameni

- Lucrarea „test” de pe Render: se șterge înainte de prezentare?
- `RENDER_PASSWORD` din `.env`-ul lui Adrian e refuzată: de corectat.

## 15 noiembrie 2026 (noaptea) · Andrei (neagoeandrei23) · `main`

Calculatorul: Docker (Postgres pe 5433), fișierele clienților, cheie de model
nefolosită (rutele modelului blocate în probe). Trei agenți, fiecare pe ramura
lui (`fix-acasa`, `fix-preturi`, `fix-ux`), uniți pe `main`. Prezentarea la
firmă e pe 16 noiembrie dimineața.

### Făcut

| Commit | Ce |
|---|---|
| `f13722f` | Acasă pe patru carduri (De terminat la birou · Așteaptă răspunsul clientului · Șantiere în lucru · Marfă și materiale), cu cifra în titlu. Oferta fără răspuns apare din prima zi („Notează răspunsul”; din 14 zile, eticheta „Întreabă clientul”); comenzile trimise la fel (din 7 zile, „Sună furnizorul”) |
| `a223a3f` | Situația începută se ține în browser (`web/situatie-local.ts`), revine la reîncărcare și apare pe Acasă cu „Continuă situația” |
| `b789856` | „protecție cu tablă” fără material: aluminiu, „De verificat” (`tabla_fara_material`); 16,00 → 38,51 € |
| `8aa4776` | „gr 19” citit ca grosime; 10,57 → 14,82 € |
| `2eba961` | Fără grosime și fără țeavă de același ø: tabelul firmei, „De verificat” (`grosime_fara_conducta`, `grosime_conducta_vecina`); 82,89 → 101,84 € |
| `003c945` | Izolația fără material („Casetă armături DN80”): „Fără preț” cu „Alege izolația” (`lipseste_materialul`), nu „Lăsate afară” |
| `a196f71` | `strat_necitat`: propoziția începe cu „Prețul e fără tablă: X €.” |
| `c5cf420`, `de6cf13` | Cererea unei lucrări cu șantier (pornit sau închis) nu mai cere verificare: ✓ pe filă, rânduri ca text, fără „E bine” |
| `40e74ba` | Filele lucrării pe un rând pe telefon |
| `7981a45`, `a08e62e`, `0eff6f9` | O singură listă cu regulile deschise; o singură ieșire („Renunță”) din „Comandă ce lipsește”; costul în cuvinte cât n-a venit nimic |
| `b4df356`, `0f8d3a8` | Import pe telefon: mesajul de jos lat, descrierea pe tot rândul la „Lăsate afară”; refuzul coloanelor spus limpede, file de 44 px |

Teste noi pe rândurile din `exemple-AI/`: `tests/audit-15-noiembrie.test.ts`.

### Verificat

- `npm run typecheck` curat, **787 de teste**, nimic sărit (`IZOREP_DB=izorep_ux`),
  `npm run build:server` trece, după unirea celor trei ramuri.
- Pe cele 76 de rânduri de probă, doar regulile: 57 corecte, **0 greșite „Gata”**
  (erau 3), 6 greșite dar marcate, 2 lăsate afară (erau 13), 10 „Fără preț”.
- A/B pe toate fișierele clienților, ambele tipuri de ofertă: s-a mișcat un
  singur rând, Transavia inox r70 (caseta DN150: 222,11 „Gata” → 296,86 „De
  verificat”, 100 mm din tabel în loc de 50 de la Di140). Ofertele semnate, neatinse.
- În browser, varianta unită (`build:server`, 8824), 1440 px deschis și 390 px
  închis: Acasă, NISAL închisă, exemplul 1 încărcat ca industrial (17 Gata, 8
  De verificat, 7 Fără preț, 2 Lăsate afară); zero derulare, zero erori.
- De agenți, fiecare pe baza lui: oferta nouă apare imediat pe Acasă, acceptarea
  o mută la șantiere, situația începută revine după reîncărcare; „Lăsate afară”
  pe NISAL, coloanele cu „schimbă”, fișierul dublu.

### Neverificat

- În browser: oferta veche de 14 zile, „De ales” din poze după reîncărcare,
  salvarea situației restaurate, „Schimb” / „E bine” pe o lucrare fără șantier
  după schimbarea de la `c5cf420` (doar codul o spune).
- Din import, tot nevăzute: 1920 px, 600–1200 px, cele două citiri, mesajul
  plafonului, exemplul 2, spitalul (58 lăsate afară).
- Nimic cu modelul real. Deploy-ul pe Render și baza plătită.

### Pentru cine urmează

1. Potrivirea aproximativă pe material („alumniu”, „minrală”, „vată min.”,
   „tb. Al”, „cauciuc”): rândurile apar acum cu motiv, dar fără prețul întreg.
2. Mărunte din audit, încă „Gata” sau afară: „Țeavă DN100” la treceri socotită
   oțel (D06), „Pat de cabluri” (D08), „Treceri prin planșee” (D07), rândul fără UM.
3. Pe un rând `lipseste_materialul`, grosimea scrisă singură îl tarifează ca
   vată minerală fără ca omul s-o fi ales.
4. „Clientul a acceptat” pică cu „Scrie întâi obiectivul…” dacă oferta a fost
   descărcată cu obiectivul gol: de cerut la descărcare.
5. Pe fila Cerere, propoziția de sus nu pomenește rândurile lăsate afară;
   titlul lucrării ia cifra din numele fișierului („1 Fabrica Demo Abur”); în
   oferta generată, UM gol la „Di60, g40 - ML” (exemplul 1).
6. `.claude/import.md`, `pricing.md`, `ui.md` și `stare.md` nu au regulile de azi.
7. Restul din intrarea de mai jos (Faza 7, `stare.md` de tăiat).

### De hotărât de oameni

- Două grosimi pe același ø → cea mai mare rămâne „Gata” (`grosime_propusa`),
  fără dovadă; mutată la „De verificat” schimbă cifrele pe fișierele clienților.
- Textele noi: „Notează răspunsul”, „Întreabă clientul”, „Sună furnizorul”.
- Situația începută e doar în browserul celui care a scris-o.

## 15 noiembrie 2026 (seara) · Adrian (popescuadi15) · ramura `ux-lucrare`

Calculatorul: **fără Docker**, fișierele clienților cu numele noi, cheia de
model folosită (două importuri din linia de comandă, 24 de rânduri la model).
**Nicio linie de cod schimbată.** Comis tot ce e mai jos; necomis a rămas
doar `docs/intrebari-firma-2.md` (ca înainte).

### Făcut

| Unde | Ce |
|---|---|
| `docs/audit-2026-11-15.md` | auditul cerut înaintea prezentării la firmă (16 noiembrie): import, prețuri, materiale, situații, cu rândul și locul din cod |
| `docs/intrebari-firma-3.md` | întrebările pentru firmă, refăcute (48, 18 cu ★); înlocuiește `intrebari-firma-2.md` |
| `exemple-AI/` (copie și în `../attachments/exemple-AI/`) | două lucrări de probă cap-coadă, cu date inventate: cerere cu lipsuri intenționate, oferta corectă, comandă, aviz și factură PDF, două situații, `cheie-de-verificare.xlsx`; ghidul e `CITESTE-INTAI.md`, scripturile în `_generator/`. E în repo, deci testele îl pot folosi și în CI |

### Verificat

- `npx vitest run`: 687 trec, 81 sărite (fără bază), 0 pică, din 768.
- Cele două cereri de probă prin `importaFisier`, fără model și cu modelul
  real: 76 de rânduri, fiecare comparat cu prețul corect. Cu model: 62 corecte,
  **3 greșite „Gata”**, 6 greșite dar marcate, **2 rămase afară**.

### Neverificat

- Nimic în browser, pe server sau în bază. Citirea PDF-urilor de probă cu
  modelul (aviz, factură). Situațiile și închiderea pe exemplele noi.

### Pentru cine urmează

1. Cele trei „Gata” greșite din audit, fiecare cu test pe rândul din
   `exemple-AI/`: „protecție cu tablă” fără material (16,00 în loc de 38,51 €),
   „gr 19” necitit și înlocuit cu 9 mm, grosimea luată de la țeava cea mai
   apropiată ieșită „Gata”.
2. „Casetă armături DN80” și „Izolare conductă DN65” ca poziții „Fără preț”,
   nu „Lăsate afară”.
3. Parcurgerea în browser rămasă din import, pe cele două exemple (trei foi,
   coloane necunoscute, „Lăsate afară”), apoi avizul și factura PDF.
4. Restul, în ordinea din audit.

### De hotărât de oameni

- Cele trei din intrarea de mai jos („E bine”, unirea pe `main`, tăierea
  `stare.md`): recomandările sunt la sfârșitul auditului.
- Răspunsurile firmei la `intrebari-firma-3.md`, mai ales 1–3 (ce se face când
  lipsesc tabla, grosimea sau materialul) și 22 (saltele sau cochilii).

## 15 noiembrie 2026 (după-amiază) · Andrei (neagoeandrei23) · ramura `ux-lucrare`

Calculatorul: Docker (Postgres pe 5433), fișierele clienților în
`../attachments/clienti`, cheie de model nefolosită (modelul simulat). Lucrat
cu doi agenți, amândoi cu raport. Parcurgerea importului a fost **scurtată la
jumătate** (limita de folosire): ce a rămas nevăzut e scris mai jos.
`ux-faza6-rest` e unită aici; totul e pe GitHub, neunit pe `main`.

### Făcut

| Commit | Ce |
|---|---|
| `7b365da` | „Urmează”: ciornele netrimise cer „Trimite comenzile” (pagina lucrării, lista, Acasă); înainte dispăreau din „De făcut” |
| `f83c1f0` | „Situație nouă”: căutarea ia ø, Ø, φ, Di, D ca același lucru („ø60” găsește „Di60”) |
| `9c34f26` | Faza 6, punctul 6: două diametre pe același rând merg la om (`douaDiametre`, cod `doua_diametre`) |
| `33d2ce3` | Faza 6, punctul 7: „Încearcă din nou” doar pe rândurile necitite (`necitite`, `recitesteNecitite`) |
| `890b9f4` | Faza 6, punctul 9: motivul ca propoziție, cu „E bine” (fostul „Confirmă”) și „Schimb” (`web/import/explica.ts`) |

După: `d93b8ba`. Tabelul CET „clasa de izolație pe sistem” (`260522 PEN Proposal
for Insulation construction EN.xlsx`, din `~/Downloads/radoia-fisiere`) lipsea
din `../attachments/clienti`, deși `README`-ul îl trecea: pus la loc ca
`cerere-de-oferta-cet-constanta-specificatie-izolatie.xlsx`, iar
`tests/lasate-afara.test.ts` îl numără (0). **Pe alt calculator trebuie copiat
de mână**, altfel testul ăsta pică. Restul din `radoia-fisiere` era deja în
`attachments` sau e email (nu se păstrează).

Curățat: worktree-urile `faza6` și `f6b`, legătura `.claude/worktrees/attachments`,
bazele `izorep_f6` și `izorep_f6b`, ramurile `ux-import` (și pe GitHub) și
`ux-faza6-rest`.

### Verificat

- `npm run typecheck` curat, **768 de teste**, nimic sărit (`IZOREP_DB=izorep_ux`),
  `npm run build:server` trece; migrările 0018 și 0019 aplicate pe `izorep_ux`.
- **Fazele 4 și 5**, cu Playwright pe `build:server` + `izorep_ux` (8813):
  pagina lucrării pe 3 lucrări × 5 file × 390 / 1440 / 1920 px × ambele teme;
  o lucrare nouă din TRANSAVIA până la „Totul e executat.” (94.575,06 €);
  Materiale („Schimbă regulile”, „Refă lista”, „Comandă ce lipsește”),
  „Situație nouă” („Tot restul”, ștergerea ultimei), situație și comandă din
  poze (citirea simulată), fiecare buton din „De făcut”, „Nimic de făcut acum.”
  Zero derulare laterală, nicio țintă sub 40 px, zero erori.
- **Importul**, pe `izorep_f6b` (8817), 1440 și 390 px, tema deschisă: „Gata”
  ca text pe TRANSAVIA (0 câmpuri; 7.065 și 27.781 px; clic, Enter, editare la
  tastă 121,67 → 132,98 €, „⋯”); punctele 6, 7, 9 și cele două citiri pe un
  fișier de probă cu modelul simulat (lot căzut → „2 rânduri n-au fost citite.”
  → „Încearcă din nou” le citește, corecturile rămân, și după reîncărcare).
- **După unire**, pe `izorep_ux`: Acasă, Lucrări, Matari și TRANSAVIA (Cerere,
  Materiale) la 1440 și 390 px, zero derulare, zero erori; pe Matari „E bine”
  duce 53 / 12 la 54 / 11, iar „Anulează” le pune la loc.

### Neverificat

- **În browser, din import** (au doar teste): „Lăsate afară” pe NISAL (3) și
  spital (58) cu „E izolație”; coloanele citite cu „schimbă” și alegerea
  refuzată; cardul fișierului încărcat a doua oară; bara unică a celor două
  citiri; importul la 1920 px și pe tema închisă; cardurile între 390 și
  1240 px; tabelul pozelor din carnet după „Gata” ca text; clicul pe „Schimb”;
  mesajul plafonului zilnic.
- Închiderea efectivă a unui șantier după Faza 4 (făcută ultima dată pe 14
  noiembrie); cele două citiri pe spital sau Book15 (doar pe fișierul de probă).
- Nimic cu modelul real.

### Pentru cine urmează

1. `IZOREP_DB=izorep_ux npm run db:migrate`, `npm test`: 768. Contul de probă
   de pe `izorep_ux`: `proba-agent@izorep.invalid` (parola nu e în repo:
   `npm run om -- --reseteaza`).
2. Parcurge în browser ce e la „Neverificat” din import; repară ce pică.
3. Mărunțișurile de UX găsite și nereparate (lista în `.claude/stare.md`, 15
   noiembrie): cele două liste de materiale cu „Schimbă regulile” deschis, cele
   două ieșiri din „Comandă ce lipsește”, „De ales” pierdut la reîncărcare,
   filele lucrării pe două rânduri pe telefon, NISAL închisă cu „De verificat 7”.
4. Unirea pe `main` și deploy-ul; apoi Faza 7 (proba cu un om).
5. Tabelul CET pe sistem (mai sus) poate propune singur izolația pe fiecare
   foaie la „izolația pe foaie” (azi omul o alege de mână): WSS elastomer la
   rece, OMS / HWS / ECS / DHCT vată cu tablă, GSS / UMS / CAS fără izolație.
6. `.claude/stare.md` are 2.300 de linii și se încarcă la fiecare sesiune și la
   fiecare agent (~100.000 de tokeni cu restul): de tăiat la ultimele intrări
   sau de scos din `CLAUDE.md`, cu acordul lui Andrei.

### De hotărât de oameni

- Unirea pe `main` acum, sau după parcurgerea rămasă a importului.
- Faza 6, punctul 5 (alt model, `npm run compara` pe toate fișierele): cere
  cheia reală și bani pe model.
- „Confirmă” a devenit „E bine”: dacă nu sună bine, se întoarce dintr-un loc.

## 15 noiembrie 2026 · Andrei (neagoeandrei23) · ramura `ux-lucrare`

Calculatorul: Docker (Postgres pe 5433), fișierele clienților cu numele noi în
`../attachments/clienti`, cheie de model nefolosită (modelul simulat în probe).
Lucrat cu trei agenți; doi au fost **opriți la jumătate** (limita de folosire),
deci o parte e comisă fără raport de verificare. `ux-import` e unită aici.

### Făcut

| Commit | Ce |
|---|---|
| `0d09563` | Numărul ofertei se propune și când pagina se deschide direct pe fila Ofertă |
| `374af11` | `web/santier-din.ts`: șantierul din ofertă, fără DOM, cu id-urile ca parametru; îl folosesc ecranul și `scripts/demo.ts` |
| `13d5a9f` | „Urmează”: cu tot executat, „Închide șantierul” vine înaintea comenzii (și în listă, și pe Acasă) |
| `c515c99` | Demo-ul salvează cererile cu pozițiile de verificat (Matari spunea altceva în listă decât pe pagină) |
| `b7890b2`, `d9afc4a`, `2a9f322`, `b007032` | Faza 4: „Comandă ce lipsește” ca modul comun, fila Materiale pe patru coloane, „Situație nouă” scurtă, ✓ pe Materiale când totul e adus sau executat, Măsurători doar din lucrare |
| `ca5264c` | Faza 5, comisă de mine din lucrul necomis al agentului oprit (`web/stare-lucrare.ts`, `tablou.ts`, `lucrare.ts`) |
| `55351e0`, `ff9fbc2`, `e9cb781`, `3bdaaf2` | Faza 6, punctele 1, 2, 3, 8: coloanele citite din aplicație și ținute pe firmă (migrarea **0018**), corecturile omului în bază (**0019**), fila „Lăsate afară · N” cu „E izolație”, același fișier a doua oară |
| `b7cebcc` | Bugul „g48 → Confirmă → Fără preț”: confirmarea păstrează prețul văzut (15 poziții reale îl aveau) |
| `8fc69cb` | Rândurile „Gata” ca text, deschise cu un clic (decis de Andrei: „fă ce crezi mai bine”) |
| `3463abd` | Faza 6, punctul 4: rândurile citite de model, de două ori; diferite merg la om |

### Verificat

- După unire, pe acest calculator: `npm run typecheck` curat, **750 de teste**
  trec, nimic sărit (`IZOREP_DB=izorep_ux`), `npm run build:server` trece.
- Fazele 2–3 **pe server** (`izorep_ux`, 8813), cu Playwright: Cerere nouă →
  ofertă (94.575,06 €; cu 3 %: 91.737,81 €) → refuz → acceptare → șantier →
  situație cu „Tot restul” → închidere făcută; reîncărcarea pe fiecare filă; al
  doilea browser; 390 și 1440 px, ambele teme, zero derulare, zero erori.
  `npm run demo` după: RAD284 91.737,81 €; RAD118 163.979,93 €; RAD118.1
  12.692,04 €.
- Faza 6, punctele 1, 2, 3, 8 și bugul g48: în browser pe `izorep_f6` (8816),
  cu modelul simulat, 390 și 1440 px, ambele teme.

### Neverificat

- **Fazele 4 și 5 în browser**: agentul a fost oprit înainte de raport. Faza 4
  e comisă de el (nu știm ce a apucat să parcurgă); Faza 5 era la „Acasă,
  apăsat fiecare buton”. Trec doar testele.
- **„Gata” ca text și cele două citiri**: comise de agentul oprit, fără raport;
  cifrele TRANSAVIA (câmpuri, înălțime) nemăsurate.
- **Totul unit, împreună, în browser**: după unirea `ux-import` n-a fost
  parcurs nimic.
- Dublura de fișier pe linkul demo (fără server); cifrele după „Schimbă
  regulile”; costul la închidere cu material venit de-adevăratelea.
- `.claude/stare.md` și „Unde am rămas” din plan nu au Fazele 5–6 și unirea.

### Pentru cine urmează

1. `IZOREP_DB=izorep_ux npm run db:migrate` (0018, 0019), `npm test`: 750.
2. Parcurge în browser, pe `build:server` + `izorep_ux`, ce e la „Neverificat”:
   fila Materiale și „Situație nouă” (Faza 4), Acasă (Faza 5), Verificarea cu
   „Gata” ca text (clic, editare la tastă, carduri sub 1240 px, tabelul
   pozelor), „Lăsate afară”, coloanele, fișierul dublu. Repară ce pică.
3. Restul Fazei 6: punctul 6 (două diametre pe rând, gard în `valideaza.ts`),
   9 (motivul cu butonul care îl rezolvă), 7 („Încearcă din nou” doar pe
   rândurile necitite). Principiul: „Gata” doar 100 % sigur, altfel „De
   verificat”.
4. `.claude/stare.md`, `ui.md`, „Unde am rămas”; apoi Faza 7 (proba cu un om).
5. Curățenie: worktree-ul `.claude/worktrees/faza6`, legătura
   `.claude/worktrees/attachments`, baza `izorep_f6`, ramura `ux-import`.

### De hotărât de oameni

- ~~Baza de pe Render~~: Andrei a cumpărat planul de 6 $ pe lună (15
  noiembrie), nu mai expiră. De verificat la primul deploy că serverul e legat
  de ea și că are datele (seed, contul firmei).
- ~~Două citiri~~: rămân pornite implicit (Andrei, 15 noiembrie: nimeni nu
  face 1.500 de rânduri pe zi).
- Unirea pe `main` (deploy pe Render) abia după parcurgerea de la pasul 2.

## 14 noiembrie 2026 · popescuadi15 · ramura `ux-lucrare`

Calculatorul: **fără Docker**, deci fără Postgres. Fișierele clienților sunt în
`../attachments/clienti` cu numele vechi („Cerere oferta 2 Izolatii -
Abur.xlsx”), nu cu cele pe care le caută testele. Fără cheie de model folosită.

### Făcut

Planul e `docs/plan-ux.md`; starea lui, la „Unde am rămas”.

| Commit | Ce |
|---|---|
| `c337617` | Faza 3, o parte: fila Ofertă pe două carduri („Cui trimitem”, „Prețul”), „Descarcă oferta” albastru doar până există o ofertă; pe fila Cerere tipul ofertei e text cu „schimbă”, iar „Mergi la ofertă” apare o singură dată, în „Urmează”. Reparații după parcurgerea Fazei 2: titlul nu se mai repetă sub „← Toate lucrările” (fără text, „⋯” urcă pe același rând), linia de sub cele cinci file e continuă, verificarea ia din nou toată lățimea (`main:has(.ver-tabel:not([hidden] *))`). Scos codul rămas fără ecran: „Importuri recente”, „Ce vezi”, `deschideLaIntrare` / `iaDeDeschis`, resturi din `web/date/seed.ts`. Test nou în `tests/server.test.ts` pentru `antet` și `deVerificat` în lista cererilor |
| `dc56de6` | `.claude/stare.md`, `.claude/ui.md`, „Unde am rămas” din `docs/plan-ux.md` |

Faza 2 (commit-urile `3fe4c69`, `ba1d742`, `3e82999`, de dinainte) era scrisă,
dar nevăzută în browser. Acum e parcursă, vezi mai jos.

### Verificat

Cu Playwright, pe `npx vite --port 5183`, **fără server, cu datele în browser**:

- Cerere nouă → fișierul TRANSAVIA → pagina lucrării → ofertă descărcată
  (94.575,06 €; cu 3 %: 91.737,81 €) → A refuzat → A acceptat până la urmă →
  Da, pornește șantierul → Materiale → Schimbă regulile → situație cu „Tot
  restul”. Fila Închidere doar deschisă, șantierul n-a fost închis.
- Reîncărcarea pe fiecare filă ține fila; rutele vechi (`#/cereri`, `#/oferte`,
  `#/documente`, `#/santiere`, `#/import`, `#/import/poze`, `#/setari`) duc unde
  trebuie; meniul se pliază pe Cerere și Ofertă și revine pe celelalte.
- 390 și 1440 px, ambele teme: zero derulare laterală, nicio țintă sub 40 px,
  nicio eroare de pagină (în consolă doar 500 de la `/api`, fără server).
- `npm run typecheck` curat, `npm run build:server` trece.
- `npm test`: 602 trec, 73 sărite, **31 pică**. Cele 31 picau la fel înainte de
  schimbări: „File not found” pe fișierele clienților, din cauza numelor vechi
  de pe acest calculator. Pe un calculator cu numele noi ar trebui să treacă.

### Neverificat

- **Tot ce atinge serverul și baza** (fără Docker): salvarea cererii și a
  ofertei pe server, refuzul citit din `lucru->'antet'`, conturile, lista
  cererilor de pe server. Testul nou din `tests/server.test.ts` („lista
  cererilor aduce din lucrul omului antetul (cu refuzul) și câte poziții sunt
  de verificat”) compilează, dar aici s-a sărit.
- **`npm run demo`** n-a fost rulat după Faza 2. `scripts/demo.ts` își ține
  propria funcție de creare a șantierului, paralelă cu `santierDin` din
  `web/ecrane/import.ts`; n-a fost atins.
- Tabelul pozelor din carnet la 1920 px: regula nouă de lățime îl prinde prin
  aceeași clasă, dar n-a fost văzut cu o poză încărcată.

### Pentru cine urmează

Ai Docker, deci întâi ce n-am putut face aici. Înainte de orice cod nou:

1. `npm ci`, apoi `npm test` cu baza pornită. Așteptat: nimic picat, testul nou
   de server rulat. Dacă pică ceva care nu ține de numele fișierelor, repară
   întâi.
2. Fă baza de probă `izorep_ux` (comenzile sunt în `docs/plan-ux.md`, „Cum
   verifici pe alt calculator”; nu folosi baza implicită `izorep` și nici
   porturile 8787 / 5173) și rulează `npm run demo` pe ea. Dacă crapă, e
   primul lucru de reparat.
3. Parcurge în browser, pe `build:server`, fluxul de la „Verificat” de mai sus,
   de data asta **pe server**: Cerere nouă → ofertă → refuz → acceptare →
   șantier → situație → închidere, plus reîncărcarea pe fiecare filă și un al
   doilea browser care vede aceleași date. Uită-te mai ales la trecerea de la
   `#/lucrari/noua` la pagina lucrării după fișier (`cerereNoua` în
   `web/ecrane/lucrari.ts`, depinde de salvarea cererii înainte) și la lista
   Lucrări după refuz (stadiul vine din `antet.refuzat`).
4. Abia apoi planul: ce a rămas din Faza 3, apoi Fazele 4–7 din
   `docs/plan-ux.md`, în ordine. Fiecare fază: scrisă, verificată în browser,
   comisă, trecută aici.

Lucruri cunoscute, neatinse: bugul „g48 → Confirmă → Fără preț”; cu tot
executat și nimic comandat, lucrarea spune „12 materiale de comandat”, iar
Acasă spune că șantierul se poate închide (e ordinea decisă pentru „Urmează”,
vezi „Decizii luate” în plan).

### De hotărât de oameni

- **Rândurile „Gata” ca text** (Faza 3): planul cere machetă văzută întâi; nu
  se implementează fără ea.
- **`scripts/demo.ts`**: se unifică cu `santierDin` (mutată într-un modul fără
  DOM, cu id-ul ca parametru) sau rămâne cu copia lui?
- **Ordinea din „Urmează”**: închiderea înaintea lui „de comandat” când totul e
  executat?
- **Baza de pe Render**: cea gratuită expira pe 14 noiembrie 2026, fără backup.
