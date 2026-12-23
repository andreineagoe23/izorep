# Backend

> Context pentru `src/db/`.

Postgres 18 + Drizzle. Local în Docker, aceeași versiune majoră ca în
producție — singura constrângere care contează la migrare.

## Cele două axe de separare

Nu sunt același lucru, iar confuzia dintre ele e cea mai scumpă greșeală
posibilă aici:

- **`tenant`** — firma-client căreia îi vinzi aplicația. Graniță **dură**: doi
  tenanți nu văd nimic unul de la celălalt, niciodată.
- **`firma`** — entitatea juridică emitentă din interiorul unui tenant. RADOIA
  ISOLIRUNG și R&F ISORAD SYSTEM sunt două firme ale **aceluiași** tenant:
  împart clienți, liste de prețuri, oameni. Graniță **moale**, doar pentru
  serii de documente și antet.

Azi există un singur tenant. Coloana e pe fiecare tabel de la prima migrare
fiindcă adăugată peste treizeci de tabele pline ar însemna backfill plus
vânătoare după fiecare interogare care a uitat-o.

## Izolarea e în bază, nu în cod

Row-level security pe fiecare tabel cu `tenant_id`. Aplicația **nu scrie**
`where tenant_id = ?` — un singur `where` uitat ar trimite prețurile unui
client la concurentul lui.

Contextul se pune per tranzacție, prin `caTenant(db, tenantId, ...)`:

```ts
const clienti = await caTenant(db, tenantId, (tx) => tx.select().from(client));
```

`set_config(..., true)` e **local tranzacției**. Într-un pool, fără al treilea
argument valoarea ar rămâne lipită de conexiune, iar cererea următoare — a
altui utilizator — ar moșteni tenantul precedent.

### Trei lucruri descoperite testând, nu citind

1. **Superuserii ocolesc RLS**, inclusiv cu `FORCE ROW LEVEL SECURITY`.
   Utilizatorul creat de imaginea Docker e superuser, deci toate testele de
   izolare treceau fals. Aplicația se conectează cu `izorep_app`
   (`NOBYPASSRLS`); migrările rulează cu proprietarul. Vezi migrarea 0002.
   **Aceeași capcană în producție:** dacă aplicația folosește rolul
   administrativ al furnizorului, RLS e decorativ.
2. **`ENABLE` singur nu ajunge** — proprietarul tabelei ocolește politicile.
   Trebuie `FORCE`. Migrarea 0001.
3. **`current_setting(..., true)` întoarce șirul gol, nu `NULL`**, după ce a
   fost setat o dată și tranzacția s-a încheiat. Fără `nullif(..., '')`,
   prima interogare de după crapă cu `invalid input syntax for type uuid: ""`.
   Migrarea 0003.

Verificarea corectă nu e „am scris politici", ci **„testul de izolare pică
atunci când ar trebui să pice"**. `tests/db.test.ts` rulează pe Postgres real;
un mock n-ar putea demonstra nimic din ce contează aici.

## Listele de prețuri: document JSONB, nu celule

`lista_preturi` ține metadatele ca coloane (cine, ce sistem, de când, ce
status) și conținutul ca `jsonb`. Deliberat:

- lista e **imutабilă după activare** — modificarea creează versiune nouă. Un
  document versionat e exact ce e.
- motorul încarcă întotdeauna lista **întreagă**; nicio interogare nu cere o
  singură celulă.
- forma JSON e deja contractul testat (`ListaPreturi`, `ListaGoluriFoc`), cu
  130 de teste în spate.

Imutabilitatea e impusă de **trigger**, nu de aplicație: o migrare de date sau
o conexiune de `psql` ocolesc aplicația, dar nu ocolesc un trigger. Index unic
parțial garantează o singură listă activă per sistem **și destinație** per
tenant.

### Destinația e în `where`, nu în `order by`

Din 4 septembrie 2026 baza ține două liste active pe același sistem:
rezidențială și industrială. Interogarea inițială filtra doar pe sistem și
status, cu `order by valabil_de_la desc limit 1` — deci ar fi ales-o pe cea
industrială, fiindcă e mai recentă. Aceleași fișiere de client, alte prețuri,
nimic care să se aprindă: vata industrială e ×1,25.

`catalogDinBaza(db, la, destinatie)` cere destinația explicit, implicit
`"rezidential"` — singura pe care o reproduc cele 130 de teste ale motorului.
Regresia are testul ei în `tests/db.test.ts` („listele industriale nu se
strecoară peste cele rezidențiale").

Pachetul industrial e **incomplet**: n-au venit PVC-ul și închiderile goluri la
foc. Un catalog industrial cerut întreg aruncă `ListaLipsa` și spune care
sistem lipsește — nu completează tăcut din rezidențial. Diferența dintre
„n-avem listă" și „avem altă listă" trebuie să rămână vizibilă.

A doua axă din `liste-preturi.md` — `contine`, material+manoperă față de doar
manoperă — are coloană de la prima migrare, dar **nu e în cheia unică**:
listele de manoperă au altă formă (tarif plat pe sistem și grosime, nu matrice
ø × grosime), deci s-ar putea să nu fie același tip de document.

## Referințele nu sunt per tenant

`serie_diametre` și `sectiune_rectangulara` (migrarea 0004) nu au `tenant_id`
și nu au politici de RLS. Sunt **norme** — EN 10255, EN 10220, EN 1057,
EN ISO 15874, EN 12201, EN ISO 15875, EN ISO 1452, EN 1329/1401 — aceleași
pentru oricine. Un `tenant_id` acolo ar sugera că două firme pot avea serii
diferite pentru aceeași țeavă.

Ce rezolvă: DN nu e un diametru măsurabil, iar conversia diferă după material.
DN15 e ø21,3 la oțel, ø18 la cupru, ø20 la PP-R. `src/pricing/dn-table.ts`
aplică azi tabelul de oțel tuturor materialelor. Datele sunt în bază și în
`data/referinte/conversii-tevi.json`; motorul încă nu le folosește.

## Catalogul: două surse, aceeași formă

```
catalogDinFisiere()   src/pricing/lists.ts      teste, CLI, demo static
catalogDinBaza(db)    src/db/repo-preturi.ts    server, per tenant
```

Echivalența lor e verificată în `tests/db.test.ts`. Cât timp testul trece,
cele 130 de teste ale motorului se aplică automat și prețurilor din bază.
**Dacă pică, o migrare a stricat ceva și nicio ofertare de pe server nu mai e
de încredere.**

## Bani

Driverul `postgres` întoarce `numeric` ca **string**. Așa trebuie lăsat.
Momentul în care cineva face `Number(pret)` „ca să fie mai comod", principiul
5 din arhitectură — *bani niciodată în float* — e încălcat fără să se vadă.

## Comenzi

```bash
npm run db:up        # porneste Postgres local
npm run db:migrate   # aplica migrarile (ca proprietar)
npm run db:seed      # date reale ale firmei, in baza locala
npm run db:reset     # sterge tot si reface
npm run db:generate  # genereaza migrare din schema
npm run db:psql      # consola
```

Migrările sunt fișiere SQL commit-uite, citite de om înainte să ruleze.
`drizzle-kit push` nu se folosește în afara unui experiment local: într-o bază
cu date reale, o schimbare de schemă fără fișier de migrare e o schimbare pe
care nu o poți reproduce.

## Serverul (Faza 3, 9 octombrie 2026)

`src/server/`, Hono pe Node. `creeazaServer({ db, tenantId, model })` întoarce
aplicația, deci testele o cheamă direct (`app.request`), fără rețea.
`npm run server` o pornește pe 8787.

- **Conturile** (21 octombrie 2026, migrarea 0016; ales de Andrei: email +
  parolă, nu link pe email, care cerea un furnizor SMTP pe Render). Un server
  servește o singură firmă (`TENANT_ID`, sau singura din bază), totul în
  `caTenant`. Publice: `/api/viu`, `/api/stare` (firma și cine e intrat),
  `/api/curs`, `/api/intrare`, `/api/iesire`; restul `/api/*` cere sesiunea.
  - Parola: doar `scrypt$N$r$p$sare$hash` în `utilizator.parola_hash`
    (`parola.ts`, N = 2^15), comparată în timp constant; minimum 10 caractere,
    fără cele mai folosite. Email necunoscut și parolă greșită: același mesaj
    și același timp (`verificaInGol`).
  - 5 parole greșite la rând → blocat 15 minute **contul de pe acel
    calculator** (cheia e emailul scris + adresa, în memorie,
    `blocariIntrare`); de pe alt calculator contul intră. Până pe 23
    octombrie 2026 blocarea era pe cont, în bază: cu un singur cont activ și
    adresa lui în repo-ul public, oricine ținea firma afară (migrarea 0017 a
    scos coloanele). De pe aceeași adresă cel mult 20 de încercări în 15
    minute, pe orice conturi (`limitaIncercari`; adresa e ultima din
    `x-forwarded-for`, pusă de proxy-ul Render). Amândouă se golesc la
    repornire.
  - Sesiunea: token aleator în cookie `izorep_sesiune` (HttpOnly,
    SameSite=Lax, Secure pe https, 7 zile), în bază doar sha256-ul lui.
    Schimbarea parolei închide celelalte sesiuni; contul dezactivat nu mai
    merge nici cu sesiunea deschisă.
  - Parola temporară (`npm run om`, `--reseteaza`): până nu-și alege alta,
    omul primește 403 pe tot în afară de `/api/parola`.
  - Conturile din linia de comandă (`src/server/om.ts`): `npm run om --
    <email> "<nume>" [rol] [--parola-stdin]`, `--reseteaza`, `--dezactiveaza`,
    `--lista`. Fără ecran de administrare. Seed-ul nu mai face conturi de test.
  - Pe Render (fără acces de scriere la bază din afară): `IZOREP_CONT_EMAIL`,
    `IZOREP_CONT_NUME`, `IZOREP_CONT_PAROLA` fac contul la pornire
    (`asiguraCont`) și îl lasă singurul activ; după prima pornire parola se
    golește din mediu, iar contul rămâne în bază (doar hash-ul).
  - Antete pe orice răspuns (`securitate.ts`): CSP (scripturi doar de pe
    server, plus amprenta scriptului inline al temei, calculată la pornire din
    `dist-web/index.html`), `frame-ancestors 'none'`, `nosniff`,
    `Referrer-Policy`, HSTS pe https, `Cache-Control: no-store` pe `/api`.
  - Documentele atașate: doar poze (jpeg, png, webp, gif, heic) și PDF; un SVG
    ar fi fost o pagină cu scripturi deschisă de pe domeniul nostru.
- **Jurnalul** (`jurnal.ts`, tabelul `jurnal`, doar adăugare): după fiecare
  scriere reușită, omul, ce a făcut („a trimis comanda”) și id-ul atins; și
  intrările în aplicație. `GET /api/jurnal` (câte 200, `?inainte=`).
- **Schimbările, pe loc** (plan v2, Faza 2, 21 decembrie 2026): `GET /api/evenimente` (SSE, `evenimente.ts`), un
  mesaj după fiecare scriere care intră în jurnal (cine, ce, id-ul, `semnSesiune`), ping la 30 s; canalul e în
  memorie, al serverului din `creeazaServer` (un singur server pe Render). `GET /api/date` are `ETag` (sha1 pe
  conținut): `If-None-Match` egal → 304 fără corp.
- **Versiunea pe cerere și necesar** (0016): salvarea trimite versiunea
  citită; alta în bază → 409 „salvată de X la ora Y, după ce ai deschis-o
  tu”. Înainte câștiga tăcut ultimul.
- **CSRF:** orice metodă în afară de GET cere antetul `X-Izorep: 1`.
- **Plafoane** (10 octombrie 2026): mărimea cererii după rută (`LIMITE`, 5 MB
  implicit, 413 peste).
- **Plafonul zilnic pe model** (16 octombrie 2026, migrarea 0015,
  `limita-model.ts`): cel mult 3.000 de rânduri din Excel și 100 de poze și
  avize pe zi (ziua de la București), peste 429 cu mesaj în română; ecranele îl
  arată așa cum e. Se numără în `folosire_model`, nu în memorie: serverul
  gratuit de pe Render adoarme și ar porni de la zero. Un singur
  `insert … on conflict` cu condiția în el, deci cereri deodată nu trec peste.
  Variabile: `IZOREP_PLAFON_LINII`, `IZOREP_PLAFON_POZE`. Îl pune doar
  `porneste.ts`; testele și CLI-ul rămân fără. Nu apără de o cheie OpenAI
  scăpată: acolo ține doar limita de cheltuieli din contul OpenAI.
- **Situația se șterge cu id-ul ei** (`DELETE …/situatii/<nr>?id=<id>`):
  numărul spune că e ultima, id-ul că e aceeași pe care a văzut-o omul.
- **Pagina** o servește tot serverul, construită cu `npm run build:server`
  (`VITE_BASE=/`, `VITE_DATE=server`). Construită pentru Pages, serverul n-o
  servește și spune de ce.
- **Modelul** (`model.ts`, 10 octombrie 2026): `/api/extrage` și `/api/poza`
  pe server. Cheia din `OPENAI_API_KEY`; fără ea, „indisponibil”. Funcțiile
  modelului se primesc în `creeazaServer({ model })`, deci testele nu ating
  OpenAI.
- **Erorile** din trigger-e și chei (23001, 23503, 23505) ies 409, cu mesaj în
  română; `Refuz` din `repo.ts` poartă mesajul pentru ecran.

### Tabelele noi

Migrarea 0005 (generată), 0006 (scrisă de mână). Id-urile sunt **text, cele din
browser**, cu cheie primară `(tenant_id, id)`: mutarea datelor din browser nu
traduce referințe (necesar → șantier, mișcare → depozit), iar repetată nu
dublează nimic (`on conflict do nothing`).

| Tabel | Regula |
|---|---|
| `cerere` | importul, cu fișierul (`bytea`) și lucrul omului (`jsonb`); nu se șterge cât are ofertă |
| `oferta` | versiuni pe cerere; `continut` = `CerereOferta`; fără UPDATE / DELETE; `mutata` = venită din browser, doar sumar |
| `santier` | planul (jsonb) înghețat la prima situație (trigger) |
| `situatie` | fără UPDATE; DELETE doar pe ultima (trigger) |
| `anexa_santier`, `masuratoare`, `miscare` | doar INSERT |
| `depozit` | `central` (al firmei RADOIA, din seed) și câte unul pe șantier, cu firma |
| `articol`, `ambalaj`, `necesar`, `furnizor` | se editează |

Banii și cantitățile sunt `numeric`; trec în `number` în `repo.ts`, la
granița cu logica din `src/stoc/` și cu ecranele, care lucrează deja cu numere
rotunjite la bani. Valoarea ofertei nu se crede din browser: o socotește
serverul din liniile salvate (`valoareOferta`).

### Ștergerea unui tenant

Trigger-ele lasă să treacă doar `purjare_permisa(tenant)`: setarea
`app.purjare` pe acel tenant **și** alt rol decât `izorep_app`. Calea e
`purjeazaTenant(dbProprietar, id)`, pentru testele care își fac tenanții lor.
`db:seed` nu mai șterge tenantul: completează ce lipsește și reface listele.

### Comenzile (Faza 4, 11 octombrie 2026)

Migrarea 0008. `comanda` ține `Comanda` din `src/stoc/comenzi.ts` în
`continut`, plus `trimisa_la` și `anulata_la`. Ciorna se rescrie și se șterge;
trimisă, trigger-ul `comanda_trimisa_inghetata` refuză orice schimbare în afară
de anulare, și ștergerea. Recepția **nu are tabel**: e intrarea în `miscare`,
cu coloanele noi `comanda_id`, `comanda_linie`, `document` (jsonb: aviz sau
factură), `furnizor`, `pret_lei`, `curs`. Verificare în bază: doar intrarea
poartă comandă, și atunci poartă și linia.

Rutele sunt operații, nu diferențe de stare: `PUT /api/comenzi/:id` (ciorna),
`DELETE`, `POST …/trimite`, `…/anuleaza`, `…/receptii`, `…/facturi`. La
recepție și factură serverul recalculează intrările din comanda **din bază**
(`intrariDinReceptie`, `inlocuiesteCuFactura`), cu id-urile trimise de browser:
retrimisă, nu se dublează (`on conflict do nothing`). Migrarea 0007 adaugă
`articol.forma`; articolele de dinainte rămân cu ea nulă.

### Documentele, returul, prețurile (Faza 4, 11 octombrie 2026, după-amiază)

Migrarea 0009. `document_furnizor`: poza sau PDF-ul avizului / facturii,
atașat comenzii trimise (`POST /api/comenzi/:id/documente`, 15 MB), deschis cu
`GET /api/documente/:id`; doar se adaugă (trigger `doar_adaugare`). În
`/api/date` vine doar lista, fără fișiere (`StareDepozit.documente`).
`POST /api/aviz` e ruta modelului pentru aviz și factură, lângă `/api/poza`,
cu același model; răspunsul trece prin `CitireAviz` (502 dacă nu).

Returul la furnizor: `POST /api/comenzi/:id/retururi`, calculat pe server din
comanda și mișcările din bază, cu id-ul trimis de browser (retrimis, nu se
dublează). În bază e o `miscare` `retur` fără `spre`, cu `furnizor` și linia
comenzii: `miscare_comanda_chk` permite acum comanda și pe retur, iar
`miscare_retur_chk` cere `spre` sau `furnizor`.

Prețurile de achiziție pe ciornă nu sunt în bază: `data/preturi-furnizori.json`,
importat static ca listele de vânzare (`npm run preturi-furnizori`), plus
facturile trecute în aplicație. Ciorna le poartă pe linie (`pret` cu `sursa`).

### Locurile (Faza 5, 11 octombrie 2026)

Fără migrare: `depozit` avea deja `tip` (central | atelier | santier),
`firma_id` și `responsabil`. Seed-ul adaugă atelierul. `PUT /api/depozite/:id`
scrie responsabilul (centralul și atelierul se creează la nevoie; un șantier
necunoscut, 404); `/api/date` îl întoarce în `StareDepozit.responsabili`.
Tabla pusă deoparte în atelier e o `miscare` `transfer` cu `lucrare_id`.

### Situația fără bani, aprobarea, recepția (0020, 30 noiembrie 2026)

`situatie.stare` (`de_trimis` | `trimisa` | `aprobata`), `trimisa_la`, `aprobata_la`; cele de dinainte au
intrat `aprobata`. Trigger-ul `situatie_doar_ultima` lasă acum UPDATE cât nu e aprobată (cantitățile, nota,
data), cu starea doar înainte, fără să se schimbe santierul, numărul sau id-ul; `situatie_dupa_aprobare` refuză
o situație nouă cât una așteaptă; `situatie_santier_deschis` prinde și UPDATE. `santier_plan_inghetat` lasă
planul cu situații să primească poziții **doar la sfârșit, doar cu `peste: true`** (lucrare în plus, N11).

Rute: `POST …/situatii` (pune serverul `de_trimis`, fără consum), `PUT …/situatii/:nr` (`{ id, data,
cantitati, nota }`), `POST …/situatii/:nr/trimisa` (`{ id, cand }`), `POST …/situatii/:nr/aprobata`
(`{ id, cand, cantitati }`: cantitățile clientului și **consumul**, în aceeași tranzacție; retrimisă, 0),
`POST /api/santiere/:id/pozitii` (`{ denumire, um, pretUnitar }`, socotit din planul din bază,
`cuPozitiePeste`). Închiderea refuză un șantier cu situație neaprobată (409). La mutarea din browser,
consumul se completează doar pe ultima aprobată.

### Consumul din situații (Faza 6, 11 octombrie 2026)

Migrarea 0011: `miscare.situatie_id` (text, fără cheie străină) și
`miscare_situatie_chk` (doar `consum` o poartă). `POST /api/santiere/:id/situatii`
scrie situația și, în aceeași tranzacție, consumul ei, calculat pe server din
planul, necesarul și mișcările din bază (`consumDinSituatie`); răspunde
`{ ok, consum }`. `DELETE …/situatii/:nr?id=` scrie storno-urile consumului, tot
în tranzacție. Id-urile se fac din depozit, situație și articol, deci sunt
aceleași cu ale browserului: retrimis sau mutat, consumul nu se dublează.
`POST /api/miscari` refuză o mișcare cu `situatieId` (400). La mutare,
situațiile intră fără consum, iar consumul ultimei se completează după mișcări.

### Pornirea și inventarul (Faza 8, 11 octombrie 2026)

Fără migrare: `miscare.motiv` exista (0010). Două operații, calculate pe
server din mișcările din bază cu funcțiile din `src/stoc/inventar.ts`:

- `POST /api/depozite/:id/pornire` `{ id, data, articol, cantitate, pret?, nota? }`:
  intrarea `motiv = "stoc de pornire"`, doar pe `central` sau `atelier` (altfel
  400), cu prețul ultimei cumpărări când lipsește. Retrimisă (același id), 0.
- `POST /api/depozite/:id/inventar` `{ numarat: [{ articol, cantitate, motiv? }], motiv, nota?, ids, data }`:
  câte un id pe linie numărată; ajustările se socotesc față de soldul din bază
  (un coleg care a mutat ceva între timp e luat în calcul). Un id deja scris =
  retrimis, 0. Loc necunoscut (șantier necreat) 404; fără motiv 400.

`adaugaMiscare` refuză și pe `/api/miscari` o intrare „stoc de pornire” pe un
șantier, ca regula S48 să nu se poată ocoli.

### Închiderea șantierului (Faza 7, 11 octombrie 2026)

Migrarea 0012: `santier.inchis_la`, plus trei trigger-e scrise de mână:
`santier_inchis` (închis, nu se mai schimbă — nici planul, nici data — și nu se
șterge), `situatie_santier_deschis` (nicio situație adăugată sau ștearsă pe un
șantier închis) și `miscare_santier_deschis` (nicio mișcare cu `din` sau `spre`
= depozitul șantierului închis; id-ul depozitului e id-ul șantierului).
Intrările din central cu `lucrare_id` = șantierul rămân voie: factura lor poate
veni după. Purjarea trece, ca la restul.

`POST /api/santiere/:id/inchide` (`src/server/inchidere.ts`) primește
inventarul (cheie, cât arăta registrul, numărat, destinații), id-urile și data;
calculează mișcările din bază (`miscariInchidere`), le scrie, verifică stocul
zero și pune `inchis_la`, totul într-o tranzacție. Un registru schimbat de când
s-a numărat dă 409; trimisă din nou, nu face nimic. `adaugaMiscare` și
`adaugaSituatie` refuză din aplicație, cu mesaj („Șantierul X e închis …”),
înainte de trigger; o mișcare retrimisă, scrisă înainte de închidere, trece.
`/api/date` întoarce `PlanSantier.inchis` din coloană; în `plan` (jsonb) nu
intră.

### Pe Render (12 octombrie 2026)

`render.yaml`, `docs/plan-deploy.md`. Două conexiuni: `DATABASE_URL_PROPRIETAR`
(migrări, seed, teste; `URL_PROPRIETAR` îl citește) și aplicația cu
`izorep_app`, a cărei adresă o compune `urlAplicatie` din cea a proprietarului
și `IZOREP_APP_PAROLA`. `DATABASE_URL`, dacă e scris, bate. `db:migrate` pune
parola rolului după migrări. Proprietarul de pe Render nu e superuser: cu
`FORCE ROW LEVEL SECURITY` e și el supus politicilor (verificat pe o bază de
probă). Are însă nevoie de `CREATEROLE` pentru 0002.

**Fără `CREATEROLE`** (13 octombrie 2026): 0002 sare crearea rolului, iar
`alegeAplicatia` vede din bază că `izorep_app` lipsește și dă aplicației
adresa proprietarului. Fără nimic de configurat. `verificaRolul` refuză
pornirea cu un rol superuser sau cu `BYPASSRLS`, oricare ar fi adresa.
Proba: `npm run ca-pe-render [-- --fara-createrole] [--teste]`
(`scripts/ca-pe-render.sh`, Postgres 18 pe 5434, serverul pe 8799).

**0013:** `purjare_permisa` întorcea NULL pentru orice rol în afară de
`izorep_app` fără `app.purjare`, deci `NOT purjare_permisa(...)` nu refuza
nimic. Trigger-ele cu `IF purjare_permisa(...)` erau corecte; cele cu `NOT`
(planul înghețat, lista activă) nu opreau proprietarul. Acum `coalesce(…, false)`.

Parola comună (Basic Auth, `IZOREP_PAROLA`) a plecat pe 21 octombrie 2026,
odată cu conturile; `porneste.ts` doar avertizează dacă variabila mai e pusă.
`GET /api/viu` rămâne deschisă, pentru verificarea lui Render.

### Ștergerea de tot (15 octombrie 2026)

Migrarea 0014: `purjare_permisa` e adevărată și cu `app.sterge_lucrare` pus pe
tenant, de orice rol. Doar `stergeLucrarea` (`repo.ts`) o pune, local
tranzacției, după ce a calculat din bază ce se șterge (`ceSeSterge` din
`web/stergere.ts`). Purjarea unui tenant întreg rămâne a proprietarului.
Ordinea: documente, mișcări, comenzi, necesare, situații, anexe, măsurători,
depozitul și șantierul, apoi ofertele și cererea (cheile sunt `restrict`).

### Ce învață importul, pe firmă (14 noiembrie 2026, planul UX, Faza 6)

Migrarea **0018**: `mapare_coloane` (cheia `(tenant_id, amprenta)`, RLS cu
FORCE): coloanele unei foi de client, `mapare` (jsonb, `MapareFoaie`),
`acceptata`, `sursa` (model | om), de unde și cine. Rutele în
`src/server/import-firma.ts`, montate lângă `ruteModel`: `GET /api/mapari`,
`POST /api/mapare` (modelul propune, `valideazaMapare` decide; plafonul
zilnic, 502 pe răspuns stricat, 503 fără cheie; un antet deja în bază nu mai
cheamă modelul), `PUT /api/mapari` (alegerea omului, 400 dacă nu trece
verificarea; `mapare: null` o scoate). Modelul e injectabil (`OptiuniModel.mapeaza`).

Migrarea **0019**: `sablon_import` (cheia `(tenant_id, tipar)`, RLS cu
FORCE): memoria de șabloane a importului (L4), care stătea în `localStorage`.
`GET /api/sabloane`, `PUT` (unul; ultima corectură pe același tipar câștigă),
`DELETE` (`{ tipar }`), `POST /api/sabloane/mutare` (ce era în browser,
`on conflict do nothing`: fără dubluri și fără să scrie peste firmă; șabloanele
care nu trec de schemă se lasă deoparte).

`GET /api/cereri-dupa-fisier?amprenta=<sha256 hex>` (tot în
`import-firma.ts`): id-urile cererilor cu exact acel fișier, cele mai noi
întâi, din `cerere.sha256` (din 0025; înainte, `encode(sha256(fisier), 'hex')`);
amprenta greșită, 400.

## Fazele 4–8 din planul v2 (21 decembrie 2026)

- **0021, dosarele**: `beneficiar` (unic pe firmă și `cheie`; `unit_in` = unit cu altul), `dosar` (al unei cereri, al unui
  șantier fără cerere, sau al omului), `fisier` (`bytea`, sha256, unic pe loc + fel + amprentă), RLS cu FORCE.
  `fisier_neschimbat_trg`: un fișier se poate doar muta; documentele aplicației se șterg doar cu `purjare_permisa`.
  Rutele în `src/server/dosare.ts`, fișierele mereu ca atașament. `npm run dosare [-- --scrie]`: dosarele ofertelor vechi.
- **0022, `situatie.locuri`** (jsonb, cheia = numărul poziției), prin `locuriCurate`; PUT fără `locuri` le păstrează,
  aprobarea nu le atinge, trigger-ul din 0020 le blochează după aprobare.
- **`POST /api/facturi`** (`factura.ts`): comandă trimisă + recepție + document, sub `pg_advisory_xact_lock`; retrimisă 0,
  dublură 409, șantier închis 409.
- **0023, `POST /api/santiere/:id/redeschide`** `{ inchis }`: 0 dacă e deja deschis, 409 dacă s-a închis din nou între timp.
  `santier_inchis` lasă doar `inchis_la` să se golească, cu `app.redeschide_santier = <tenant>:<șantier>`, local tranzacției.
- **Listele de prețuri** (`liste.ts`): o schimbare = o versiune nouă în `lista_preturi`; `sursa` spune dacă e din fișiere
  sau a omului (`src/db/surse-liste.ts`), iar `db:seed` reface doar listele neatinse de om. `PUT` cere `id` și `baza`; altă
  bază = 409. Serverul nu instalează niciodată un catalog (ar amesteca firmele). Semnul listelor e în `/api/date`.
- **Lista Pirorock** (22 decembrie 2026, fără migrare: `sistem` e text liber, indexul unic e pe tenant + sistem +
  destinație): `sistem = 'protectie_foc_pirorock'`, destinația `rezidential`, `GET`/`PUT /api/liste/pirorock` (`listaPirorock`
  / `schimbaPirorock` în `repo.ts`, pe același drum cu Conlit: `listaPeMp`, `schimbaPeMp`), jurnalul „a schimbat prețurile
  Pirorock”. Ca Conlit, e mereu a firmei: `refacuteDeSeed` le sare pe amândouă.
- **Accesoriile** (22 decembrie 2026, fără migrare): `articol.sistem = 'accesoriu'`, denumirea în cheie
  (`accesoriu|<um>|<denumire>`, `denumireAccesoriu`), `grosime_mm` și `rand` nule; `POST /api/facturi` le cere `denumire` și
  `um` (`UM_ACCESORII`). Cheile izolației nu s-au schimbat.
- **Plăcile de foc în stoc** (22 decembrie 2026, fără migrare): nu mai sunt vată minerală. `articol.sistem` e
  `conlit_ei60` / `conlit_ei120` / `conlit_ei180` (Conlit pe clasă: EI60 și EI120 sunt materiale diferite și la aceeași
  grosime), `conlit` (clasa nescrisă sau necitită sigur, de ales de om) sau `pirorock` (Techrock, pe grosime: 40, 60);
  forma `placa`, m². Un singur loc: `src/stoc/placi-foc.ts` (`SISTEME_PLACI_FOC`, `estePlacaFoc`, `sistemConlit`,
  `numePlacaFoc`: „Conlit EI60 60 mm”, „Conlit 60 mm (clasa nescrisă)”, „Pirorock (Techrock) 40 mm”). Factura și avizul le
  citesc cu `articolDinDenumire` (regula clasei, cu dovada din prețuri, la `conlitDin` în `produse.ts`); necesarul dă
  Conlit pe `clasaEI` a rândului, iar rândurile din lista Pirorock (`protectie_foc_pirorock`) dau `pirorock` pe grosimea
  lor (`sistemPlacaFoc` în `necesar.ts`). `POST /api/facturi` le primește (`estePlacaFoc`). Stocul trecut înainte ca
  `vata_minerala|placa|…` din facturi Conlit / Techrock rămâne cum e: mișcările nu se rescriu.

## Fișierele în depozitul S3 (R2), nu în bază (0025, 22 decembrie 2026, `docs/plan-r2.md`)

- `creeazaServer({ fisiere })` e obligatoriu (`DepozitFisiere`, `src/server/depozit-fisiere.ts`): pe Render Cloudflare R2
  (`R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; fără ele, refuz la pornire), local SeaweedFS din
  `docker-compose.yml` (`npm run db:up`), în teste `depozitInMemorie()` (`serverCuCont` îl pune singur).
- Cheia e `<tenant>/<tabel>/<id>/<scriere>` (`cheieFisier`; `<scriere>` nou la fiecare obiect), pe `cerere.cheie`, `fisier.cheie`, `document_furnizor.cheie`,
  `masuratoare.cheie`. Scrierea: `puneFisier` înaintea `insert`-ului, în tranzacție (depozit căzut: 503, niciun rând).
  Citirea: `octetii` după tranzacție, din depozit.
- **0026** (Faza 5, ramura `r2-faza-5`): coloanele `bytea` au ieșit (`cerere.fisier`, `fisier.continut`,
  `document_furnizor.fisier`, `masuratoare.poza`), `cheie` e `NOT NULL` (afară de `masuratoare`: fără ea, pagina scrisă de
  mână); CHECK-urile, `mutare_fisier_permisa` și ramura de mutare din trigger-e au plecat (`doar_adaugare`,
  `fisier_neschimbat` ca înainte de 0025). Migrarea refuză (în DO, cu mesaj) dacă mai e vreun rând cu fișierul în bază:
  se mută întâi cu `25b85f2` (`npm run fisiere-r2 -- --scrie`), apoi se rulează din nou.
- `cereri-dupa-fisier` citește `cerere.sha256`, nu mai calculează din fișier.
- Ștergerea (Faza 2): orice `delete` pe un rând cu fișier are `returning cheie` → `deSters(ctx, …)`; `inTenant` șterge
  obiectele **după commit** (`stergeDupaCommit`, fără să aștepte; ce rămâne e doar în log). Un `delete` nou pe aceste
  patru tabele care uită `deSters` lasă obiecte orfane (le strânge curățenia, Faza 4).
- Mutarea rândurilor vechi (`muta-fisiere.ts`, `fisiere-r2 --scrie`) a plecat cu 0026; e în `25b85f2`. Orice SQL rulat
  ca proprietar cere `tenant_id` explicit: local proprietarul e superuser și ocolește RLS.
- Curățenia și copia (Faza 4, `curatenie-fisiere.ts`): `--orfani` (obiectele fără rând mai vechi de o zi, rândurile fără
  obiect), `--sterge-orfani` (refuză când un rând n-are obiect sau baza e goală lângă un depozit plin: perechea greșită),
  `--copie <dosar>` / `--restaureaza <dosar>` (doar ce lipsește; fără bază). `DepozitFisiere.lista(prefix)` le servește.
  `--copie-in <depozit>` (`copiazaInDepozit`): în alt depozit S3, doar ce lipsește sau are altă mărime, fără să șteargă
  din țintă; cron job-ul `izorep-copie-fisiere` de pe Render îl rulează duminica (`render.yaml`), apoi `--orfani`.
  Fără Bucket Lock pe R2: ar opri ștergerile voite. Pașii: `docs/productie.md`, „Fișierele”.
- `/api/marime`: `baza` (`pg_database_size`), `separat` (suma `marime` pe rândurile cu `cheie`), `total` = suma lor.
- Cum stau împreună Render, baza și R2, ce se întâmplă când cade unul și cât de des se face fiecare backup:
  `docs/productie.md`, „Cum e făcută” și „Backup”.

## Faza 9 din planul v2, anularea (22 decembrie 2026)

- **0024**: `situatie_doar_ultima` lasă un pas înapoi (trimisă → de trimis, aprobată → trimisă, doar pe ultima) numai cu
  `app.situatie_inapoi = <tenant>:<șantier>:<id>`, local tranzacției; restul rândului trebuie să rămână neschimbat.
- `POST …/situatii/:nr/netrimisa` `{ id }`; `POST …/situatii/:nr/neaprobata` `{ id, cand }`: stornează consumul în
  aceeași tranzacție (`anuleazaConsumSituatie`); reaprobată, consumul primește id-uri cu sufix (`idLiber` în `consum.ts`).
- `POST /api/comenzi/:id/receptii/anulare` `{ document, ids, data }`: stornourile tuturor intrărilor documentului
  (`anulareReceptie`, `cheieDocument` în `src/stoc/comenzi.ts`); 409 la sold negativ sau șantier închis; retrimisă, 0.

## Ce lipsește

- Permisiunile pe rol (rolurile se stabilesc cu firma). Conturile și jurnalul
  există din 21 octombrie 2026.
- Restul tabelelor: deviz, contract, factura de vânzare.
- Regula după care se alege destinația unei lucrări. Coloana există și e
  populată; în aplicație segmentul se alege manual la import, dar nu se
  deduce de nicăieri și nu se scrie încă pe o lucrare din bază (întrebarea 12).
- Motorul primește încă listele prin import static, nu ca argument. Pasul
  următor pentru ca serverul să tarifeze per tenant.
