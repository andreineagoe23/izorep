# Plan: fișierele pe Cloudflare R2, aplicația rămâne pe Render

> Pentru Andrei, Adrian și agenții lor. Scris pe 22 decembrie 2026, pe `main` la `fd2370b` (`v2.0`).
> Motivul: firma vrea în aplicație pozele, Excelurile și istoricul ei, adică zeci de GB. Ținute în Postgres pe
> Render costă 0,30 $ pe GB pe lună, iar spațiul nu mai scade; pe R2, 0,015 $ pe GB, primii 10 GB gratuit, fără taxă
> la descărcare. Comparația furnizorilor, în conversația din 22 decembrie: Render + R2 iese ~14 $/lună cu 50 GB,
> fără mutarea aplicației.

## Unde sunt fișierele azi

Patru coloane `bytea`, toate scrise și citite doar de server:

| Tabel, coloană | Ce e | Scris în | Citit în | Regula din bază |
|---|---|---|---|---|
| `cerere.fisier` | Excelul clientului | `salveazaCerere`, mutarea din browser (`repo.ts`) | `citesteCerere` (trimis ca base64: pagina îl reparsează), `/api/cereri/:id/fisier` (`dosare.ts`), `cereri-dupa-fisier` (`sha256(fisier)` în SQL) | nu se șterge cât are ofertă |
| `fisier.continut` | dosarele: ofertele, situațiile, recepțiile, comenzile, fișierele omului | `pastreazaDocument`, `adaugaFisier` (`dosare.ts`) | `/api/fisiere/:id` | `fisier_neschimbat` (0021): doar se mută |
| `document_furnizor.fisier` | avizul și factura | `ataseazaDocument`, `factura.ts` | `fisierDocument` (`/api/documente/:id`) | `doar_adaugare` (0009) |
| `masuratoare.poza` | pozele din carnet | `adaugaMasuratoare` | `/api/poze/:id` (`dosare.ts`) | `doar_adaugare` (0006) |

Pozele din carnet se micșorează deja în browser (2048 px, JPEG 0,85, `web/imagine.ts`); fișierele puse în dosar
(`adaugaFisiere` în `web/date.ts`) pleacă cum sunt, până la 15 MB.

Baza de pe Render are azi câțiva MB de fișiere: **mutarea se face acum, înainte de istoricul firmei**, cât e ieftină.

## Ce hotărâm (se pot întoarce)

- **Fișierele trec prin server, nu prin linkuri directe la R2.** Depozitul e privat; serverul verifică sesiunea și
  firma (RLS), apoi trimite fișierul cu antetele de azi (`Content-Disposition: attachment`, `nosniff`). CSP-ul nu se
  schimbă. Cu 15 MB pe fișier și câțiva oameni, serverul de 512 MB ajunge. Linkuri semnate abia dacă se simte.
- **Cheia e pe rând, nu pe conținut**: `<tenant>/<tabel>/<id>/<scriere>` (din Faza 2: `<scriere>` nou la fiecare obiect, ca
  ștergerea de după commit a unui rând să nu atingă obiectul rândului refăcut cu același id). Ștergerea lucrării șterge exact cheile ei; fără
  numărat referințe. Duplicatele sunt puține (`fisier` deduplică deja pe loc și amprentă).
- **Ordinea la scriere**: întâi obiectul în R2, apoi rândul în bază, în tranzacție. Tranzacția picată lasă un obiect
  fără rând: îl strânge curățenia (Faza 4). Invers (rândul fără obiect) nu se poate întâmpla.
- **Ordinea la ștergere**: întâi rândurile (tranzacția de azi), apoi cheile din R2, după commit. Un R2 căzut lasă
  obiecte fără rând, nu rânduri fără fișier.
- **Local ca pe Render**: același cod, cu un depozit S3 local (SeaweedFS în `docker-compose`, lângă Postgres). Fără
  variabilele R2 serverul refuză să pornească în producție (`RENDER` sau `NODE_ENV=production`), ca să nu scrie tăcut în bază.
- **Bytea rămâne coloană, golită**, nu ștearsă: o migrare care scoate coloanele vine după ce totul e mutat și
  verificat (Faza 5), separat.
- **Pozele puse în dosar se micșorează** în browser, ca cele din carnet (2048 px). PDF-urile și Excelurile, nu.

## Faza 0: conturile (oameni, nu cod)

1. Cont Cloudflare **pe cardul firmei** (sau al nostru, refacturat). Depozit `izorep-fisiere`, **jurisdicția UE**
   (de bifat la creare; nu se mai schimbă după).
2. Un token API doar pentru acel depozit, „Object Read & Write”. Pe Render: `R2_ACCOUNT_ID`, `R2_BUCKET`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, toate `sync: false` în `render.yaml`. Local, în `.env`.
3. Un al doilea depozit, `izorep-fisiere-dev`, pentru probe pe R2 adevărat de pe laptop.

**Făcut / schimbat (22 decembrie 2026):** contul Cloudflare îl are Andrei; depozitele și cheile le face el, cheile nu
trec prin chat. În loc de `R2_ACCOUNT_ID` e **`R2_ENDPOINT`** (`https://<id>.eu.r2.cloudflarestorage.com`): în UE
adresa nu e cea obișnuită. `R2_BUCKET` e scris în `render.yaml` (`izorep-fisiere`); `R2_REGIUNE` opțional (`auto`).

## Faza 1: depozitul de fișiere în cod (~1 zi)

- `src/server/depozit-fisiere.ts`: interfața `DepozitFisiere { pune(cheie, octeți, tip), ia(cheie), sterge(chei) }`
  și două implementări: **S3** (R2 și SeaweedFS, prin `@aws-sdk/client-s3` sau `aws4fetch`; de ales cea mai mică) și
  **în memorie**, pentru teste. Se primește în `creeazaServer({ fisiere })`, ca modelul: testele nu ating rețeaua.
- **Migrarea 0025** (scrisă de mână, citită înainte de rulare):
  - `cheie text` pe `cerere`, `fisier`, `document_furnizor`, `masuratoare`; coloanele `bytea` devin nule;
    `CHECK (fisier IS NOT NULL OR cheie IS NOT NULL)` (la `masuratoare`, poza rămâne opțională).
  - `cerere.sha256 text`, completat din `encode(sha256(fisier), 'hex')`, ca `cereri-dupa-fisier` să nu mai citească
    fișierul; `marime` există deja.
  - Trigger-ele `doar_adaugare` și `fisier_neschimbat` lasă un singur UPDATE în plus: `bytea` → NULL și `cheie` pusă,
    restul rândului neschimbat, doar cu `app.muta_fisier = <tenant>`, local tranzacției (tiparul din 0023 / 0024).
- Scrierile (cele patru de mai sus) pun obiectul, apoi rândul cu `cheie`; citirile iau din R2 când e `cheie`, altfel
  din `bytea` (cât durează mutarea).
- Teste: fiecare rută de fișier, cu depozitul în memorie; R2 căzut la scriere → 503 și niciun rând; la citire → 503
  cu mesaj în română („Fișierul nu se poate aduce acum.”); trigger-ele refuză orice alt UPDATE.

**Făcut (22 decembrie 2026, ramura `r2-fisiere`, peste `main` la `d297595`):**

- `aws4fetch` (câțiva kB, fără dependențe), nu SDK-ul AWS. `depozit-fisiere.ts`: S3 (2 reîncercări, 60 s), în memorie
  (cu `cazut`), `cheieFisier`, `optiuniDinMediu`, `deschideDepozitul` (proba de pornire: pune, ia, șterge un obiect;
  4xx oprește pornirea, rețeaua căzută doar se spune). `fisiere.ts`: `puneFisier` / `octetii`, cu 503 în cuvintele omului.
- **Local: SeaweedFS, nu MinIO**: MinIO nu mai publică imagini pe Docker Hub (repo-ul nu mai există). `chrislusf/seaweedfs:4.59`,
  pe 9010, cheia în `config/seaweedfs-s3.json`; în CI cu `docker run`. Același cod S3, probat: pune, ia, 404, 403.
- **0025**: cheia pe cele patru tabele, `bytea` nule, `cerere.sha256` (+ index) și `marime` pe `masuratoare` și
  `document_furnizor`, completate pe firmă cu `app.purjare` (proprietarul de pe Render e sub RLS); CHECK: exact una din
  `bytea` / `cheie` (la `masuratoare`, cel mult una). `mutare_fisier_permisa`: `bytea` → NULL, `cheie` pusă, restul
  neschimbat, doar cu `app.muta_fisier = <tenant>`. Rulată pe o copie a bazei `izorep_v1`: 37 de cereri cu amprenta
  egală cu `sha256(fisier)`.
- Scrierile pun obiectul înaintea rândului; cererea, documentul și fișierul omului se verifică întâi după id (sau loc și
  amprentă), ca o retrimitere să nu lase un obiect în plus. Citirile din depozit, după tranzacție.
- Teste: `tests/fisiere-r2.test.ts` (11, cu S3 pe SeaweedFS; `IZOREP_CERE_DEPOZIT=1` în CI). Suita: 1192, typecheck,
  `build:server`, `drizzle-kit check`; serverul local pornește cu „Fișierele: http://127.0.0.1:9010/izorep-fisiere”.
- **Nefăcut încă**: ștergerea obiectelor (Faza 2): o lucrare sau un fișier șters lasă azi obiectul în depozit, până la
  curățenia din Faza 4. **Nu se unește pe `main` până nu sunt puse variabilele R2 pe Render**: fără ele serverul nu pornește.

## Faza 2: ștergerea și mutarea (~½ zi)

- `stergeLucrarea` întoarce și cheile rândurilor șterse; ruta le șterge din R2 după commit. La fel `stergeFisier`,
  `stergeDinDosare` și purjarea unui tenant (testele).
- `npm run fisiere-r2` (citește), `npm run fisiere-r2 -- --scrie`: pe fiecare rând cu `bytea` și fără `cheie`, pune
  obiectul, îl citește înapoi și compară sha256, apoi golește `bytea` sub `app.muta_fisier`. Repetat, nu face nimic.
  Pe loturi de 50, ca să nu țină o tranzacție lungă.
- Pe Render se rulează ca `npm run dosare`: de pe laptop, cu IP-ul pus temporar în lista bazei și scos după.

**Făcut (22 decembrie 2026, `r2-fisiere`):**

- Fiecare `delete` pe un rând cu fișier (`stergeCerere`, `stergeLucrarea`, `stergeFisier`, `stergeDinDosare`,
  `unesteBeneficiari`, `mutaFisiereLibere`) are `returning cheie`, iar cheile se strâng în `ctx.deSters` (`deSters` în
  `fisiere.ts`). `inTenant` le șterge din depozit **după commit** (`stergeDupaCommit`), fără să aștepte și fără să
  refuze cererea: un obiect rămas e o eroare în log, strânsă de curățenia din Faza 4. O tranzacție refuzată nu șterge
  nimic.
- **Cheia are un sufix pe scriere** (`<tenant>/<tabel>/<id>/<uuid>`): o ștergere de după commit a unui rând vechi nu
  mai poate lua obiectul unui rând nou cu același id, scris între timp.
- `src/server/muta-fisiere.ts` + `scripts/fisiere-r2.ts` (`npm run fisiere-r2 [-- --scrie]`): câte un rând pe
  tranzacție, citit singur (un lot de 50 de fișiere de 15 MB ar fi sute de MB în memorie); obiectul pus, citit înapoi,
  comparat pe sha256; apoi `update … where cheie is null` sub `app.muta_fisier`. Rândul schimbat între timp: obiectul
  nostru se șterge. Fiecare interogare cere și `tenant_id`: **local proprietarul e superuser și ocolește RLS** (testul
  a prins 38 de cereri ale altor firme numărate pe firma testului).
- Verificat: 5 teste noi (cererea ștearsă, lucrarea ștearsă, ștergerea refuzată care lasă obiectul, mutarea cu numărat /
  scris / a doua rulare goală, depozitul căzut la mutare care lasă rândul). Suita 1197, typecheck. Pe `izorep_r2` cu
  SeaweedFS: 39 de fișiere (4,2 MB) mutate, a doua rulare „nimic de mutat”, toate 37 de cereri cu amprenta din
  `cerere.sha256` egală cu a octeților din depozit.
- **Pe Render, 23 decembrie**: după un export al bazei, 24 de fișiere (12,5 MB) mutate în `izorep-fisiere`, 24 / 24
  egale pe sha256 cu ce era în bază, a doua rulare goală. De știut la IP: rețeaua laptopului poate ieși pe mai multe
  adrese; cu una singură în listă, Render închide conexiunea la SSL.
- Nefăcut: purjarea unui tenant (doar în teste) nu șterge obiectele; în depozitul din memorie nu contează, pe SeaweedFS
  rămân sub `test/` și sub tenanții de test, de strâns cu curățenia din Faza 4.

## Faza 3: ecranele (~½ zi)

- `adaugaFisiere`: pozele peste 2048 px se micșorează înainte de trimitere (`web/imagine.ts`); în dosar rămâne
  numele original. Setări › Contul meu (`/api/marime`) arată mărimea din bază ca acum, plus cât e pe R2.
- Mesajele noi (fișierul nu se poate aduce) în cuvintele obișnuite; nimic despre „R2” sau „depozit” pe ecran.

**Făcut (23 decembrie 2026, `r2-faze-3-4`):**

- `micsoreazaPoza` (`web/imagine.ts`), chemată de `adaugaFisiere` înaintea lui `problemaFisier`: JPEG, PNG și WebP peste
  2048 px pe latura lungă se desenează la 2048 (`laturiMicsorate`), în **același fel de fisier și cu același nume**
  (JPEG / WebP la 0,85). Rămân neschimbate: PDF, Excel, HEIC, GIF, poza care încape, cea care nu se deschide și cea care
  ar ieși mai mare (sau un browser care nu scrie WebP). Limita de 15 MB se judecă după micșorare.
- `/api/marime` dă și `baza` și `separat` (suma `marime` pe rândurile cu `cheie` din cele patru tabele, cu `tenant_id`);
  `total` = baza + separat. Contul meu: „Toate datele aplicației: X. Din ele, fișierele puse (Excel, poze, PDF): Y, din
  care în dosare: Z.” (`textMarime`). Mesajele de fișier lipsă (`NU_SE_ADUCE`) erau deja în cuvinte obișnuite din Faza 1.
- Verificat: `tests/micsorare-poze.test.ts` (laturi, ce nu se atinge, propoziția), `/api/marime` în
  `dosare-server.test.ts`; în Chromium (fără server, funcția din pagină): 4032×3024 JPEG 1,05 MB → 2048×1536, 235 kB;
  PNG 3024×4032 → 1536×2048; WebP 4000×2000 → 2048×1024; numele și tipul aceleași; poza de 1200 px, PDF-ul și un JPEG
  stricat, același fișier.

## Faza 4: backup-ul și curățenia (~½ zi)

- **Baza**: ca azi (exportul Render, restaurat o dată, pașii în `docs/productie.md`). Fără fișiere în ea, exportul rămâne mic.
- **R2**: obiectele nu se rescriu niciodată, deci copia e simplă: `rclone sync` lunar de pe R2 pe discul firmei sau
  pe al nostru, plus, dacă R2 o are pe jurisdicția UE, o regulă de păstrare care oprește ștergerea în primele N
  zile (de verificat la creare). Pașii în `docs/productie.md`, „Backup”, cu restaurarea încercată o dată.
- **Curățenia**: `npm run fisiere-r2 -- --orfani` listează obiectele fără rând mai vechi de o zi; `--sterge-orfani`
  le șterge. Lunar, odată cu backup-ul.

**Făcut (23 decembrie 2026, `r2-faze-3-4`):**

- `lista(prefix)` pe depozit (ListObjectsV2, câte 1000, cu entitățile XML decodate; în memorie la fel).
- `src/server/curatenie-fisiere.ts` + `npm run fisiere-r2 -- --orfani | --sterge-orfani | --copie <dosar> |
  --restaureaza <dosar>`:
  - `--orfani`: câte obiecte are depozitul, câte chei cere baza, orfanii mai vechi de o zi (cei mai noi pot fi ai unei
    tranzacții care încă rulează: doar numărați), și **rândurile fără obiect** (atunci ieșirea e 1).
  - `--sterge-orfani` refuză și nu șterge nimic când un rând n-are obiectul, sau când baza nu cere nicio cheie lângă un
    depozit plin: semnul că s-a ales perechea greșită (baza de pe Render cu depozitul de dev), unde totul ar părea orfan.
  - `--copie`: tot depozitul pe disc, cheia ca drum; ce e acolo cu aceeași mărime nu se mai aduce (obiectele nu se
    rescriu niciodată). O cheie cu `..` sau `\` e refuz. Nu folosește baza (deci nici IP-ul în lista ei).
  - `--restaureaza`: pune în depozit ce lipsește din copie; ce e acolo nu se atinge. Tipul nu contează: serverul trimite
    tipul ținut pe rând.
- **Fără `rclone`**: aceeași copie, din aceeași cheie ca serverul, fără încă o unealtă de instalat la firmă.
- **Fără regulă de păstrare (Bucket Lock) pe R2**, hotărât de noi: ar opri exact ștergerile pe care le vrem
  (lucrarea ștearsă de om, orfanii), iar un obiect șters greșit se ia din copia săptămânală (mai jos). Se poate pune mai târziu, cu
  câteva zile, dacă firma vrea și asta.
- Verificat: 6 teste noi (`tests/fisiere-r2.test.ts`: potrivirea după scrierile serverului, orfanul nou lăsat și cel
  vechi șters, cele două refuzuri, copia / a doua copie / fișierul stricat adus iar / restaurarea / cheia care iese din
  dosar, `lista` pe SeaweedFS). Pe `izorep_r2` + SeaweedFS: `--orfani` 39 / 39, `--copie` 39 (4,2 MB), a doua 0;
  un obiect șters din SeaweedFS → „RÂNDURI FĂRĂ OBIECT: 1”, `--restaureaza` l-a pus la loc, aceeași amprentă. Pe
  `izorep-fisiere-dev` (R2 adevărat): `lista` cu două obiecte de probă (unul cu spațiu și „&” în cheie), șterse după;
  `--sterge-orfani` cu baza locală a refuzat (39 de rânduri fără obiect), nimic șters.
- Pe producție, 23 decembrie 2026: primul backup pe disc (24 de fișiere, 12,5 MB), `--orfani` 24 / 24.
- **Copia săptămânală, automată** (23 decembrie 2026, cerută de Andrei: „cred că ar trebui să fie săptămânală”):
  `--copie-in <depozit>` (`copiazaInDepozit`: aduce ce lipsește sau are altă mărime, nu șterge nimic din țintă, refuză
  același depozit) și cron job-ul `izorep-copie-fisiere` pe Render, duminica 01:00 UTC, în `izorep-fisiere-copie` (R2,
  UE), urmat de `--orfani`. Rulat de mână: 24 aduse în 6 s, 24 / 24. Hotărât de noi: alt depozit R2, nu alt furnizor
  (aceeași cheie, nimic nou de plătit în afară de 1 $/lună la Render); de pierderea contului Cloudflare apără copia pe
  disc, făcută rar. Pașii: `docs/productie.md`, „Fișierele”.

## Faza 5: verificarea și unirea (~½ zi)

Ca la fazele v2, pe ramura `r2-fisiere`:

1. Suita pe Postgres + SeaweedFS (CI: încă un serviciu, `minio/minio`, lângă `postgres:18`); typecheck; build.
2. Local, pe `build:server` cu SeaweedFS: cerere → ofertă (în dosar) → aviz și factură cu PDF → poze din carnet →
   situație → recepție; fiecare fișier descărcat identic octet cu octet cu cel pus; ștergerea lucrării golește
   cheile ei; `fisiere-r2 --scrie` pe o bază cu fișiere vechi în `bytea`, apoi aceleași descărcări.
3. Pe `izorep-fisiere-dev`, de pe laptop: aceleași, pe R2 adevărat.
4. `main`, CI verde, publicarea (0025 rulează la pornire); pe Render, `fisiere-r2` fără `--scrie`, apoi cu el;
   proba din Faza 10 (`e2e.mjs`, ISORAD, ștearsă după) și descărcarea fișierelor vechi ale firmei.
5. După o săptămână fără probleme: migrarea care scoate coloanele `bytea` (separat, cu backup-ul făcut înainte).

**Făcut (24 decembrie 2026, ramura `r2-faza-5`; unită pe 27 decembrie, mai jos):**

- Punctul 1: CI-ul rulează suita cu Postgres și SeaweedFS din Faza 1. Aici: typecheck, `build:server`, **1207 teste**
  (`IZOREP_DB=izorep_f5`, după 0026), `drizzle-kit check` și `generate` („No schema changes”).
- Punctul 2, local (`build:server` pe SeaweedFS): `scripts/proba-fisiere.ts` (nou, prin API: cerere → ofertă în dosar →
  fișierul omului → factura cu PDF → poza din carnet, fiecare descărcare pe sha256, apoi ștergerea lucrării: 404 pe ale
  lucrării, fișierul omului rămas la beneficiar, niciun obiect al probei în depozit) trecut pe `izorep_r2` și din nou pe
  `izorep_f5` după 0026 (cererea 8.571 B, oferta 8.300 B, factura 3.817 B, poza 1,03 MB). Drumul în browser (`e2e.mjs`
  din Faza 10, cu verificarea octeților din dosar): Sun Plaza în lei, dosar, factura fără comandă, situație cu locuri,
  aprobare, recepție, închidere / redeschidere / închidere, ștergere; oferta în fișierul clientului, situația și recepția
  în Excel și PDF, toate în dosar cu aceiași octeți. `--orfani` după: 39 / 39. `--scrie` pe fișierele vechi: făcut în
  Faza 2 (39 mutate, amprentele egale).
- Punctul 3, pe `izorep-fisiere-dev` (R2 adevărat, de pe laptop): aceeași probă prin API, trecută, nimic rămas în depozit.
- Punctul 5, **pregătit, nepublicat**: migrarea `0026_fara_bytea.sql` scoate cele patru coloane, face `cheie` obligatorie
  (afară de `masuratoare`), scoate CHECK-urile, `mutare_fisier_permisa` și ramura de mutare din trigger-e. Începe cu o
  verificare: dacă vreo firmă mai are un fișier în bază, refuză cu mesaj (probat: un rând vechi pus pe copie → refuz,
  nimic schimbat; scos → trece). `npm run fisiere-r2` nu mai are `--scrie` (`muta-fisiere.ts` șters; rămâne în
  `25b85f2`). Testele din `tests/fisiere-r2.test.ts` pe rândurile vechi au plecat; în locul lor, cererea fără cheie
  refuzată (23502) și poza din carnet neschimbabilă.
- Hotărât de noi: ramura **nu se unește pe `main` înainte de 30 decembrie** (o săptămână de la mutarea de pe Render, 23
  decembrie), și atunci doar după un export nou al bazei de pe Render (Dashboard › baza › Backups / Export): 0026 rulează
  la pornire și nu se poate întoarce fără restaurare.
- Rămas: punctul 4 pe Render (proba prin API pe ISORAD, ștearsă după): neîncercat în sesiunea asta, scrie în baza firmei.

**27 decembrie 2026, unirea** (cu acordul lui Andrei, înainte de 30 decembrie: de la mutare nu intrase niciun fișier nou,
deci așteptarea nu mai proba nimic):

- Punctul 4, pe Render, înainte de 0026: proba prin API pe ISORAD trecută, nimic rămas în depozit, datele firmei identice
  înainte și după.
- Exportul din 23 decembrie (ultimul cu fișierele în bază) descărcat și restaurat de probă: 24 / 24. Export nou
  (`2026-12-27T11:24Z`), descărcat, restaurat local; 0026 rulată pe copia lui.
- Pe `main` și pe Render (0026 la 11:33 UTC): proba din nou trecută, datele și fișierele firmei identice, `--orfani` 24 / 24.
  **Planul e închis.**

## Ce nu intră aici

- **Importul istoricului firmei**: depinde de ce au (câți GB, poze, PDF-uri, Exceluri, cum sunt ordonate). Cu
  depozitul ăsta gata, e un script care pune fișierele în dosarele beneficiarilor (`fel = 'incarcat'`), plan separat
  după ce vedem arhiva.
- Linkurile semnate, previzualizarea pozelor în pagină, căutarea în fișiere.

## Costul și efortul

| | |
|---|---|
| Lucru | ~3 zile, cu verificarea |
| Render | neschimbat: Starter 7 $, baza 6 $ + 0,30 $/GB (rămâne ~1 GB) |
| R2 | 0 $ până la 10 GB, apoi 0,015 $/GB (50 GB ≈ 0,60 $/lună) |
| De la firmă | contul Cloudflare și cardul; ce are în arhivă, pentru planul de import |
