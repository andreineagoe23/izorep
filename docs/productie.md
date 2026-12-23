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
- **Backup**: baza are recuperare automată pe ultimele ~3 zile; exportul bazei și copia fișierelor le facem noi, lunar
  (tabelul din „Backup”, mai jos). Restaurarea s-a încercat pentru amândouă.
- O singură instalare pentru toți, ca să nu fie nimic de întreținut la firmă.

## Cum e făcută: Render și Cloudflare R2 (23 decembrie 2026)

Aplicația are trei bucăți, fiecare la alt furnizor:

| Ce | Unde | Ce ține |
|---|---|---|
| **Serverul** (aplicația) | Render, serviciul `izorep` (`srv-db8etiuq1p3s73ajg2bg`), Frankfurt, planul gratuit (adoarme după ~15 min fără folosire; prima pagină după aceea vine în ~1 min). Starter (7 $/lună) după cardul firmei | nimic al lui: pornește din cod la fiecare publicare |
| **Baza de date** | Render Postgres 18 (`dpg-db8esphsrm7s73ed6klg-a`), Frankfurt, `basic-256mb`, 1 GB disc, 6 $/lună | lucrările, cererile (citite), ofertele, prețurile, stocul, situațiile, conturile, jurnalul; **și, pe fiecare rând cu fișier, cheia lui** în R2, mărimea și (la cereri și dosare) amprenta `sha256` |
| **Fișierele** | Cloudflare R2, depozitul `izorep-fisiere`, jurisdicția UE; 0 $ până la 10 GB | cererile clienților (Excel), pozele din carnet, avizele și facturile, fișierele din dosare (și ofertele descărcate, care intră acolo) |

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
  verificate pe amprentă. Coloanele vechi din bază sunt goale; se scot în Faza 5 din `docs/plan-r2.md`.

**Ce se întâmplă dacă…**

| | Efectul | Ce facem |
|---|---|---|
| Render (serverul) cade | aplicația nu se deschide; nimic nu se pierde | așteptăm; Render îl repornește |
| R2 cade | aplicația merge, dar fișierele nu se pot pune sau deschide (mesaj pe ecran) | așteptăm; nu se scrie nimic pe jumătate |
| Cineva șterge greșit o lucrare | rândurile dispar din bază, fișierele din R2 | baza: recuperarea la moment, dacă e în ultimele ~3 zile, altfel ultimul export; fișierele: din ultima copie lunară (ce s-a pus după copie și s-a șters e pierdut) |
| Se strică baza | | recuperarea la moment (bază nouă), apoi aplicația legată de ea |
| Se pierde cheia R2 / contul Cloudflare | fișierele nu se mai pot citi de server | cheie nouă din contul Cloudflare, pusă pe Render; în ultimă instanță, copia lunară în alt depozit (`--restaureaza`) |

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

**Cât de des, pe scurt** (23 decembrie 2026). Automat e doar recuperarea bazei de la Render; restul îl pornim noi, de
pe laptop. Nimic nu e programat să ruleze singur.

| Ce | Cine îl face | Cât de des | Cât de departe înapoi | Ultimul |
|---|---|---|---|---|
| Baza: recuperarea la un moment dat | Render, singur, continuu | mereu | ~3 zile (pe 23 decembrie se putea întoarce până la 20 decembrie, 06:17) | — |
| Baza: export (`pg_dump`) | noi, din API | lunar, și înaintea oricărei migrări care șterge ceva (Faza 5) | cât îl păstrăm | 23 decembrie 2026, 04:04 |
| Fișierele din R2: copia pe disc | noi, `npm run fisiere-r2 -- --copie` | lunar (următorul pe la 23 ianuarie 2027) | ziua copiei | 23 decembrie 2026, 24 de fișiere în `~/Downloads/Radoia/backup-fisiere/` |
| Potrivirea bază ↔ R2 | noi, `--orfani` | odată cu copia | — | 23 decembrie 2026: 24 / 24 |

R2 nu pierde fișiere singur (Cloudflare le ține în mai multe locuri), dar **ce se șterge din aplicație se șterge
definitiv**: nu are coș și n-are regulă de păstrare (hotărât de noi, `docs/plan-r2.md`, Faza 4). Copia lunară e plasa
pentru asta; un fișier pus și șters între două copii nu se mai poate aduce. Exporturile bazei stau în lista de
exporturi de pe Render; copia fișierelor stă deocamdată **doar pe laptopul lui Andrei** (de pus și pe un al doilea disc).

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
O dată pe lună, de pe laptop, cu cheia R2 de producție **doar în mediul comenzii** (din pagina contului Cloudflare,
sau din variabilele serviciului de pe Render):

```bash
# 1. copia: tot ce e în R2, pe disc; a doua oară aduce doar ce e nou. Nu atinge baza.
R2_ENDPOINT=… R2_BUCKET=izorep-fisiere R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… \
  npm run fisiere-r2 -- --copie <dosar pe discul de backup>
# 2. potrivirea cu baza (IP-ul pus în lista bazei și scos după, ca la `npm run dosare`):
DATABASE_URL_PROPRIETAR=<adresa externă>?sslmode=require R2_…=… npm run fisiere-r2 -- --orfani
#    „Rânduri fără obiect” ≠ 0: un fișier pierdut. Se ia din copie: `--restaureaza <dosar>`.
#    Orfanii (obiecte fără rând, mai vechi de o zi): `--sterge-orfani`, care refuză singur dacă perechea e greșită.
```

**Primul backup, 23 decembrie 2026:** 24 de fișiere (12,5 MB) din `izorep-fisiere` în
`~/Downloads/Radoia/backup-fisiere/` pe laptopul lui Andrei (lângă `attachments`, în afara repo-ului); a doua rulare
n-a adus nimic. `--orfani` pe baza de pe Render: 24 de obiecte, 24 de chei, niciun orfan, nimic lipsă. Copia comparată
cu baza: 24 / 24 (14 pe amprenta `sha256` a cererilor și a fișierelor din dosare, 10 pe mărime la documente și poze,
care n-au amprentă pe rând). Cheia R2 luată din variabilele serviciului doar pentru comandă; lista de IP-uri golită după.

Restaurarea încercată pe 23 decembrie 2026, local (SeaweedFS + `izorep_r2`): un obiect șters, „RÂNDURI FĂRĂ OBIECT: 1”,
`--restaureaza` l-a pus la loc cu aceeași amprentă, `--orfani` din nou 39 / 39. Pe R2 nu e regulă de păstrare
(Bucket Lock): ar opri ștergerea lucrărilor și a orfanilor; copia lunară ține locul ei. Copia are datele firmei: stă
pe un disc al nostru sau al firmei, nu în repo.
