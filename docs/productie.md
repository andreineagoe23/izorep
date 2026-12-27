# Producție

> Cum va ajunge aplicația la oamenii din firmă. Nu se încarcă în contextul
> modelului — e referință pentru oameni. Contextul de cod stă în `.claude/`.

## Pentru cine e

O firmă mică de izolații: oameni de birou, oameni pe șantier și o contabilă.
Nu au IT și nu vor să învețe unelte noi. Tot ce urmează e măsurat după asta:
**cât mai puțini pași, cât mai puține lucruri de ținut minte.**

## Cum o folosesc

- **Un link.** Se deschide din browser, pe calculator. Nimic de instalat.
  O folosesc cei de la birou (tehnicul, patronul, contabila).
- **Șantierul nu folosește aplicația.** Oamenii de acolo scriu în carnet, ca
  azi, și trimit poze. Tehnicul le pune în ecranul „Măsurători”, verifică ce a
  citit aplicația de pe poză și le trimite spre ofertă sau în situația de
  lucrări a șantierului.
- **Un cont pentru fiecare om**, cu emailul și parola lui (ales de Andrei pe
  21 octombrie 2026: linkul pe email cerea un furnizor de email). Contul comun
  de birou nu merge: nu se mai știe cine a schimbat un preț. Conturile le
  facem noi, cu `npm run om`; parola uitată se resetează tot așa.
- **Rolurile** (cine vede ce) se stabilesc mai târziu, cu firma.

## Legătura cu Saga

Saga rămâne cum e: contabila ține acolo contabilitatea, stocul oficial și
trimite facturile la ANAF.

Saga C nu se poate lega direct de alte programe, dar știe să importe fișiere
XML (*Diverse → Import → Import din fișiere*). Deci aplicația pregătește
fișierul, iar contabila apasă **Import** în Saga. Factura apare completată, nu
o mai scrie de mână.

De aflat de la contabilă, când ajungem acolo: ce versiune de Saga folosește și
o factură exportată din Saga, ca să vedem formatul.

## Unde stă și cine plătește

- Conturile (găzduire, bază de date, domeniu) sunt **pe numele firmei**; noi
  avem acces de colaborator. Dacă ne oprim, aplicația și datele rămân ale lor.
- **Backup**: baza are recuperare automată pe ultimele ~3 zile; fișierele se copiază singure, săptămânal, într-un al
  doilea depozit; exportul bazei îl facem noi, lunar (tabelul din „Backup”, mai jos). Restaurarea s-a încercat pentru amândouă.
- O singură instalare pentru toți, ca să nu fie nimic de întreținut la firmă.

## Cum e făcută: Render și Cloudflare R2 (23 decembrie 2026)

Aplicația are trei bucăți, fiecare la alt furnizor:

| Ce | Unde | Ce ține |
|---|---|---|
| **Serverul** (aplicația) | Render, serviciul `izorep` (`srv-db8etiuq1p3s73ajg2bg`), Frankfurt, planul gratuit (adoarme după ~15 min fără folosire; prima pagină după aceea vine în ~1 min). Starter (7 $/lună) după cardul firmei | nimic al lui: pornește din cod la fiecare publicare |
| **Baza de date** | Render Postgres 18 (`dpg-db8esphsrm7s73ed6klg-a`), Frankfurt, `basic-256mb`, 1 GB disc, 6 $/lună | lucrările, cererile (citite), ofertele, prețurile, stocul, situațiile, conturile, jurnalul; **și, pe fiecare rând cu fișier, cheia lui** în R2, mărimea și (la cereri și dosare) amprenta `sha256` |
| **Fișierele** | Cloudflare R2, depozitul `izorep-fisiere`, jurisdicția UE; 0 $ până la 10 GB | cererile clienților (Excel), pozele din carnet, avizele și facturile, fișierele din dosare (și ofertele descărcate, care intră acolo) |
| **Copia săptămânală** | Render, cron job `izorep-copie-fisiere` (`crn-dclrrjnlk1mc73btnikg`), Frankfurt, duminica 01:00 UTC; minimum 1 $/lună (se plătește pe minut, o rulare ține ~1 min) | nimic al lui: copiază `izorep-fisiere` în `izorep-fisiere-copie` (R2, UE) și verifică potrivirea cu baza |

Pe lângă ele: **GitHub** (codul și CI-ul) și, pentru laptop, depozitul `izorep-fisiere-dev` în R2 (local fără R2:
SeaweedFS din `docker-compose.yml`, același cod).

**Publicarea.** Un push pe `main` pornește CI-ul pe GitHub (typecheck, toate testele pe Postgres 18 și SeaweedFS,
build). Doar cu CI-ul verde Render publică (`autoDeployTrigger: checksPass`): `npm ci && npm run build:server`, apoi
la pornire `npm run db:migrate && npm run server`. Migrările noi rulează deci singure la publicare. Serverul nu pornește
fără cele patru variabile `R2_*` (puse în setările serviciului pe Render, nu în repo) și verifică `/api/viu`.

**Drumul unui fișier.** Pagina din browser vorbește doar cu serverul, niciodată direct cu R2; cheile R2 sunt doar pe
server.

- *Încărcat* (o cerere, o poză, un aviz, un fișier în dosar): serverul îl pune întâi în R2, sub o cheie nouă
  `<firmă>/<tabel>/<id>/<scriere>`, apoi scrie rândul în bază cu cheia. Dacă R2 nu răspunde, omul primește un mesaj și
  nu se salvează nimic (niciun rând fără fișier). Pozele mari puse în dosare pleacă din browser micșorate la 2048 px.
- *Deschis / descărcat*: serverul citește cheia din bază, ia fișierul din R2 și îl trimite, cu tipul ținut pe rând.
- *Șters* (o cerere, o lucrare, un fișier din dosar): se șterge rândul, iar după ce baza a confirmat, serverul șterge și
  fișierul din R2. Dacă ștergerea din R2 nu reușește, rămâne un „orfan”, găsit de `npm run fisiere-r2 -- --orfani`.
- Fișierele vechi (de dinainte de 22 decembrie) au fost mutate din bază în R2 pe 23 decembrie (24 de fișiere, 12,5 MB),
  verificate pe amprentă. Coloanele vechi din bază se scot cu migrarea 0026 (Faza 5 din `docs/plan-r2.md`).

**Ce se întâmplă dacă…**

| | Efectul | Ce facem |
|---|---|---|
| Render (serverul) cade | aplicația nu se deschide; nimic nu se pierde | așteptăm; Render îl repornește |
| R2 cade | aplicația merge, dar fișierele nu se pot pune sau deschide (mesaj pe ecran) | așteptăm; nu se scrie nimic pe jumătate |
| Cineva șterge greșit o lucrare | rândurile dispar din bază, fișierele din R2 | baza: recuperarea la moment, dacă e în ultimele ~3 zile, altfel ultimul export; fișierele: din `izorep-fisiere-copie` (copia nu șterge nimic, deci le are pe toate până la ultima duminică; ce s-a pus și s-a șters în aceeași săptămână e pierdut) |
| Se strică baza | | recuperarea la moment (bază nouă), apoi aplicația legată de ea |
| Se pierde cheia R2 | fișierele nu se mai pot citi de server | cheie nouă din contul Cloudflare, pusă pe Render (și pe cron job) |
| Se pierde contul Cloudflare | se pierd și `izorep-fisiere`, și copia (sunt în același cont) | copia de pe laptop (`--restaureaza <dosar>` într-un depozit nou); de aceea copia pe disc rămâne, din când în când |
| Copia de duminică pică | Render trimite notificarea de eșec (după setările de notificări ale contului); fișierele nu sunt atinse | citit logul cron job-ului; „Rânduri fără obiect” ≠ 0 înseamnă un fișier pierdut, de luat din copie |

## Ordinea

Ofertarea merge prima: e construită și verificată pe oferte reale, iar o ofertă
e citită de un om înainte să plece la client. Stocul și facturarea vin după,
pentru că acolo o greșeală ajunge la ANAF.

## Pentru noi, la instalare

Aplicația se conectează la bază cu un rol dedicat, `NOBYPASSRLS`, niciodată cu
cel de administrator. Cu rolul greșit, separarea datelor între firme nu mai
funcționează și niciun test nu semnalează. Detalii în `.claude/backend.md` și
în migrarea 0002.

## Backup: ce avem și cum se restaurează

**Cât de des, pe scurt** (23 decembrie 2026). Automat: recuperarea bazei (Render) și copia fișierelor (cron job pe
Render, duminica). Exportul bazei și copia pe disc le pornim noi, de pe laptop.

| Ce | Cine îl face | Cât de des | Cât de departe înapoi | Ultimul |
|---|---|---|---|---|
| Baza: recuperarea la un moment dat | Render, singur, continuu | mereu | ~3 zile (pe 23 decembrie se putea întoarce până la 20 decembrie, 06:17) | — |
| Baza: export (`pg_dump`) | noi, din API | lunar, și înaintea oricărei migrări care șterge ceva (Faza 5) | cât îl păstrăm **noi**: Render îl șterge după 7 zile, deci se descarcă de fiecare dată | 27 decembrie 2026, 11:24, în `~/Downloads/Radoia/backup-baza/` (lângă cele din 22 și 23 decembrie) |
| Fișierele din R2: copia în `izorep-fisiere-copie` | cron job-ul `izorep-copie-fisiere`, singur (`--copie-in`) | săptămânal, duminica 01:00 UTC (04:00 la București) | tot ce a existat vreodată (copia nu șterge) | 23 decembrie 2026, 12:26 (rulat de mână): 24 aduse, 12,5 MB, 6 s |
| Potrivirea bază ↔ R2 | același cron job, după copie (`--orfani`) | săptămânal | — | 23 decembrie 2026: 24 / 24 |
| Fișierele din R2: copia pe disc | noi, `npm run fisiere-r2 -- --copie` | din când în când (o dată la câteva luni): e plasa pentru pierderea contului Cloudflare | ziua copiei | 23 decembrie 2026, 24 de fișiere în `~/Downloads/Radoia/backup-fisiere/` |

R2 nu pierde fișiere singur (Cloudflare le ține în mai multe locuri), dar **ce se șterge din aplicație se șterge
definitiv** din `izorep-fisiere`: nu are coș și n-are regulă de păstrare (hotărât de noi, `docs/plan-r2.md`, Faza 4).
Copia săptămânală e plasa pentru asta: nu șterge nimic din `izorep-fisiere-copie`, deci un fișier șters rămâne acolo;
doar unul pus și șters în aceeași săptămână nu se mai poate aduce. Ea stă în același cont Cloudflare: de pierderea
contului apără doar copia pe disc. Exporturile bazei stau pe Render doar 7 zile: se descarcă pe laptop, în `~/Downloads/Radoia/backup-baza/`.

Baza de pe Render e pe planul plătit (`basic-256mb`, din 15 noiembrie 2026), care are:

- **Recuperare la un moment dat** (ultimele ~3 zile, din pagina bazei › Recovery): face o **bază nouă**, plătită
  separat, cu datele de la ora aleasă. De folosit doar la un accident; apoi aplicația se leagă de baza nouă.
- **Export** (pagina bazei › Exports, sau `POST /v1/postgres/<id>/export` din API): un `pg_dump` în format
  director, arhivat, descărcabil. Nu costă.

**Proba din 30 noiembrie 2026:** export făcut din API, descărcat (6 MB), restaurat în Postgres-ul local, comparat
tabel cu tabel cu baza de pe Render (numărul de rânduri și o amprentă `md5` a conținutului): **27 de tabele, toate
identice**. Pașii, de refăcut din când în când (cheia Render în `.env`; IP-ul se pune și se scoate imediat):

```bash
# 1. exportul (după un minut apare în listă, cu `url`)
curl -X POST -H "Authorization: Bearer $RENDER_API_KEY" https://api.render.com/v1/postgres/$DB/export
curl -H "Authorization: Bearer $RENDER_API_KEY" https://api.render.com/v1/postgres/$DB/export
# 2. descărcat și dezarhivat: un director `<data>/izorep/` cu toc.dat (directorul are „:” în nume:
#    redenumește-l înainte de `docker cp`)
# 3. restaurat
createdb izorep_restaurat && pg_restore -d izorep_restaurat --no-owner --no-privileges <director>
# 4. comparat cu baza de pe Render (cu `app.tenant_id` pus: și proprietarul e supus RLS-ului);
#    sortarea după `md5(rând)`, nu după text: colația diferă între Render și local
# 5. copia locală ștearsă (are datele firmei)
```

### Fișierele (din 23 decembrie 2026)

Cererile în Excel, pozele din carnet, avizele, facturile și fișierele din dosare nu mai sunt în bază, ci în Cloudflare
R2 (`izorep-fisiere`, în UE; `docs/plan-r2.md`), deci exportul de mai sus nu le mai are. Pe rând rămâne cheia lor.

**Copia săptămânală, singură** (din 23 decembrie 2026). Cron job-ul `izorep-copie-fisiere` de pe Render (în
`render.yaml`, făcut din API) pornește duminica la 01:00 UTC, din codul de pe `main`, și rulează:

```bash
npm run fisiere-r2 -- --copie-in izorep-fisiere-copie && npm run fisiere-r2 -- --orfani
```

- `--copie-in <depozit>` (`copiazaInDepozit` în `src/server/curatenie-fisiere.ts`): aduce în `izorep-fisiere-copie`
  orice obiect care lipsește sau are altă mărime; **nu șterge nimic** din copie; refuză dacă ținta e chiar depozitul
  sursă. Cu aceeași cheie R2 ca serverul (variabilele `R2_*` ale cron job-ului, copiate din serviciu).
- `--orfani` pe baza de pe Render, prin adresa internă (`DATABASE_URL_PROPRIETAR`, fără lista de IP-uri). Iese cu cod
  de eroare când un rând n-are obiect, deci rularea apare „failed” pe Render și vine notificarea.
- Rulat de mână pe 23 decembrie 2026, 12:26: „24 aduse (12,5 MB), 0 erau deja, în 6 s”, apoi 24 / 24, niciun orfan.
- De mână, oricând: pagina cron job-ului › „Trigger Run”, sau `POST /v1/cron-jobs/crn-dclrrjnlk1mc73btnikg/runs`.
- Restaurarea din copie: aceeași comandă invers, de pe laptop, cu `R2_BUCKET=izorep-fisiere-copie` și
  `--copie-in izorep-fisiere` (aduce doar ce lipsește), apoi `--orfani`.

**Copia pe disc, din când în când** (o dată la câteva luni, și înainte de orice schimbare a contului Cloudflare), de pe
laptop, cu cheia R2 de producție **doar în mediul comenzii** (din pagina contului Cloudflare, sau din variabilele
serviciului de pe Render):

```bash
# 1. copia: tot ce e în R2, pe disc; a doua oară aduce doar ce e nou. Nu atinge baza.
R2_ENDPOINT=… R2_BUCKET=izorep-fisiere R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… \
  npm run fisiere-r2 -- --copie <dosar pe discul de backup>
# 2. potrivirea cu baza (IP-ul pus în lista bazei și scos după, ca la `npm run dosare`):
DATABASE_URL_PROPRIETAR=<adresa externă>?sslmode=require R2_…=… npm run fisiere-r2 -- --orfani
#    „Rânduri fără obiect” ≠ 0: un fișier pierdut. Se ia din copie: `--restaureaza <dosar>`.
#    Orfanii (obiecte fără rând, mai vechi de o zi): `--sterge-orfani`, care refuză singur dacă perechea e greșită.
```

**Migrarea 0026 (coloanele `bytea` scoase, `docs/plan-r2.md`, Faza 5):** rulează la pornire, ca orice migrare, și nu
se întoarce fără restaurarea bazei. Deci înainte de publicare, un export nou al bazei de pe Render. Dacă vreun rând mai
are fișierul în bază, migrarea refuză cu mesaj și serverul nu pornește: pe Render nu e cazul (24 / 24 mutate pe 23
decembrie). O bază locală veche se mută întâi cu versiunea de dinainte (`git checkout 25b85f2`, `npm run fisiere-r2 --
--scrie`), apoi se rulează migrările.

**Primul backup, 23 decembrie 2026:** 24 de fișiere (12,5 MB) din `izorep-fisiere` în
`~/Downloads/Radoia/backup-fisiere/` pe laptopul lui Andrei (lângă `attachments`, în afara repo-ului); a doua rulare
n-a adus nimic. `--orfani` pe baza de pe Render: 24 de obiecte, 24 de chei, niciun orfan, nimic lipsă. Copia comparată
cu baza: 24 / 24 (14 pe amprenta `sha256` a cererilor și a fișierelor din dosare, 10 pe mărime la documente și poze,
care n-au amprentă pe rând). Cheia R2 luată din variabilele serviciului doar pentru comandă; lista de IP-uri golită după.

Restaurarea încercată pe 23 decembrie 2026, local (SeaweedFS + `izorep_r2`): un obiect șters, „RÂNDURI FĂRĂ OBIECT: 1”,
`--restaureaza` l-a pus la loc cu aceeași amprentă, `--orfani` din nou 39 / 39. Pe R2 nu e regulă de păstrare
(Bucket Lock): ar opri ștergerea lucrărilor și a orfanilor; copia săptămânală ține locul ei. Copia are datele firmei: stă
pe un disc al nostru sau al firmei, nu în repo.
