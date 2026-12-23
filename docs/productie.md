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
- **Backup automat**, verificat din când în când că se poate restaura.
- O singură instalare pentru toți, ca să nu fie nimic de întreținut la firmă.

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

Baza de pe Render e pe planul plătit (`basic-256mb`, din 15 noiembrie 2026), care are:

- **Recuperare la un moment dat** (ultimele zile, din pagina bazei › Recovery): face o **bază nouă**, plătită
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
