# Plan pentru v2: notițele din 21 decembrie 2026

> Pentru Andrei, Adrian și agenții lor. Scris pe 21 decembrie 2026, pe `main` la `905d796` (același pe GitHub și
> pe Render). Pornește de la notițele lui Andrei din aceeași zi (D1–D27, mai jos), fiecare citită pe cod.
> **Se lucrează pe faze, în ordinea de aici**, fiecare pe ramura ei, unită pe `main` după verificare.

## Starea de la care pornim

- v1.1 e pe `main` și pe Render: 883 de teste, constatările lui Adrian închise afară de C-14, C-15 / C-28, C-34.
- Pe Render nu mai e nicio lucrare. Au rămas doar trei intrări „stoc de pornire” în depozitul central (16 sept.).
- Serverul e tot pe planul gratuit: adoarme, prima deschidere durează aproape un minut (Starter cere cardul firmei).

## Notițele, pe scurt, și unde intră

| | Ce cere firma | Faza |
|---|---|---|
| D1 | Filă nouă **Beneficiari**, cu dosarul fiecăruia și toate documentele; **Lucrări rămâne cum e** | 4 |
| D2 | Un dosar pe client, sub firma lui: RADOIA › beneficiar › câte un dosar pe lucrare | 4 |
| D3 | Dosare făcute de om | 4 |
| D4 | Un client are mai multe lucrări, fiecare cu dosarul ei | 4 |
| D5 | După „E bine”, o schimbare pe rând îl lasă „Gata”: ar trebui iar „E bine” | 1 |
| D6 | Rând cu preț 0 care rămâne în ofertă, fără să intre în valoare | 1 |
| D7 | Tubulatura rectangulară în m² rămâne fără preț („se blochează la ø/DN”); rândul scos, „Anulează”, scos iar: nu mai iese, dar mesajul spune că a ieșit | 1 |
| D8 | „Pune 13 mm” face rândul să dispară de pe ecran | 1 |
| D9 | După ofertă, înapoi la Cerere, descrierea schimbată („material K flex”) șterge diametrul și prețul, și nu se păstrează | 1 |
| D10 | La ofertă se face singur dosarul beneficiarului (sau se adaugă lucrarea la cel existent) | 4 |
| D11 | Comutator lei / euro la ofertă, cu cursul BNR al zilei, pe care tehnicul îl poate schimba | 3 |
| D12 | În fișierul clientului, prețurile în coloanele lui (preț unitar, total), nu în coloane noi | 3 |
| D13 | Oferta salvată în fișierul lor, plus o foaie de calcul: antetul firmei, subtotalurile foilor, totalul, discountul, tabelele de echivalență | 3 |
| D14 | Aplicația merge greu, se blochează, nu e la zi când lucrează doi | 2 |
| D15 | Factura venită fără comandă: atașată, citită, iar comanda se completează din ea | 6 |
| D16 | La situații, pe fiecare poziție, unde s-a executat (centrală, etajul 1…); situația în PDF și Excel, în formatul din poza 2 | 5 |
| D17 | La situații, avertisment când materialul nu se potrivește cu executatul (50 m comandați, 40 m executați: ce faci cu 10 m?) | 5 |
| D18 | Excelul situației fără coloana „Aprobat”, în formatul din poza 2 | 5 |
| D19 | Citirea pozei pentru situație: „manșetă” și toate piesele din tabelul de echivalență | 5 |
| D20 | Tot acolo: fără „preț dublu”, cu preț pe rând; situația descărcată fără preț, recepția cu preț | 5 |
| D21 | Înapoi / anulare unde s-a apăsat greșit („Tot restul” nu se poate întoarce) | 5 și 9 |
| D22 | La închidere, „furat” devine „nejustificat” | 7 |
| D23 | Șantierul închis se poate redeschide | 7 |
| D24 | Prețurile pentru rafinărie | 8 (datele de la firmă) |
| D25 | Setări › Liste de prețuri: toate listele se modifică de mână | 8 |
| D26 | Fără clipire la navigare (schelet de încărcare) | 2 |
| D27 | Datele la zi pe loc: cei doi de la tehnic lucrează pe același cont | 2 |

## Ce trebuie de la firmă

| Ce | Pentru | Blochează |
|---|---|---|
| ~~**Poza 2**: situația în formatul lor~~: primită pe 21 decembrie, pagina 2 din 3. Mai trebuie paginile 1 și 3 (întrebarea 65) | D16, D18 | nimic: titlul, totalurile și semnăturile sunt ale noastre |
| Poza 1 (rândul de tubulatură rectangulară) | D7 | nu: reproducem din descriere; cu poza, mai sigur |
| Prețurile rafinăriei (lista sau fișierul) | D24 | doar datele; ecranul de editare vine în Faza 8 |
| Cardul pe Render, pentru Starter | D14 | prima deschidere din zi rămâne lentă până atunci |

Andrei le cere. Ce nu vine, hotărâm noi (ca în v1) și scriem hotărârea în `.claude/stare.md`.

## Cum lucrăm (pentru fiecare fază)

- Ramura `v2-faza-N-…` din `main`. Gata = verificată, unită fast-forward pe `main`, publicată pe Render, ramura ștearsă.
- Teste noi pentru fiecare comportament, pe fișiere reale unde se poate; suita întreagă trece pe `izorep_v1`, nimic sărit.
- Unde se atinge importul sau prețul: A/B pe toate fișierele de client și pe exemple (`scratchpad/ab.mts`, ca pe
  21 decembrie), ofertele semnate (284, NISAL, Matari) la ban, oracolul 86 / 86. O diferență se explică sau se repară.
- În browser, pe `build:server`: 390 / 1440 px (și 1920 la tabele), ambele teme, zero erori, zero derulare laterală.
- Fișierele descărcate se deschid în Excel (e pe laptop) fără „fișierul are probleme”.
- La sfârșit: `.claude/stare.md` (ce s-a făcut, ce am hotărât noi), intrarea din `.claude/istoric.md`.
- Migrările, alocate dinainte, ca fazele să poată merge în paralel: **0021** Beneficiari, **0022** situațiile (locul),
  **0023** redeschiderea șantierului. Listele de prețuri (Faza 8) n-au nevoie de migrare: `lista_preturi` are deja versiuni.

## Faza 0: pregătirea (scurtă)

1. Măsurat pe Render, înainte de orice schimbare (ca să știm ce a ajutat): timpul și mărimea lui `GET /api/date`,
   timpul de la clic la ecran pe Acasă, Lucrări, o lucrare, Materiale; pornirea la rece; pe import, cât durează
   redesenarea la o tastă pe un fișier de 400 de rânduri (spitalul, Book15).
2. Cerute firmei lucrurile din tabelul de mai sus.
3. Notițele D1–D27 și hotărârile de mai jos trecute în `docs/intrebari-firma-3.md`, la J, unde sunt întrebări pentru ei.

**Făcut (21 decembrie 2026, `v2-faza-0-pregatire`), după Fazele 1–3:** punctele 2 și 3 (întrebările 57–64 din
`intrebari-firma-3.md`, de trimis firmei de Andrei). Punctul 1 nu se mai poate face: Fazele 1–3 sunt deja pe Render.
Tot aici: testul lui `schimbatDeOm`, care lipsea din `0a58252` (`tests/inlocuire.test.ts`), iar testele pe fișierele
demo-ului din 16 noiembrie se sar vizibil pe un calculator fără `attachments/clienti/demo-16-nov`.

## Faza 1: verificarea fără surprize (D5–D9)

Buguri pe care tehnicul le vede la fiecare cerere. Cauzele sunt găsite pe cod; fiecare primește întâi un test care
pică, apoi reparația.

**D8, rândul care dispare după „Pune 13 mm”.** `pune-grosime` (`web/ecrane/import.ts`) face rândul al omului
(`corecteaza`), deci trece de la „Fără preț” la „Gata”, iar filtrul „Fără preț” îl ascunde pe loc. `randInLucru`
(care ține rândul pe ecran cât scrii) nu se pune la butoane. Reparația: după orice buton de pe un rând (pune grosimea,
„E bine”, alegerile din „⋯”), rândul rămâne pe ecran sub filtrul curent până schimbi filtrul, cu mesajul „Rândul e
acum Gata.” și „Anulează”.

**D5, „E bine”, apoi o schimbare.** Azi orice casetă schimbată face rândul `sursa: "om"`, iar pe rândurile omului
notele „de verificat” ale prețului nu se mai aprind: o schimbare după „E bine” rămâne „Gata”, oricât ar fi de
îndoielnică. Hotărât de noi: **„E bine” confirmă exact rândul pe care l-ai văzut.** Rândul ține ce s-a confirmat
(extragerea și prețul); o schimbare care mută prețul sau citirea îl scoate din confirmare, iar rândul e judecat iar
după reguli: cu un motiv de verificat, înapoi la „De verificat”, cu „Ai schimbat rândul după «E bine»”; fără niciun
motiv, „Gata”. Schimbările omului rămân ale lui (nu se recitesc din text), dar nu mai sting singure motivele.
A/B obligatoriu: nicio poziție a fișierelor de client nu se mișcă la import (se schimbă doar după o editare).

**D9, descrierea schimbată pierde diametrul și prețul.** Cauza, în `reevalueaza` (`src/import/nucleu.ts`): o descriere
schimbată face rândul să se recitească de la zero, doar cu regulile, fără model. Ce citise modelul (sau scrisese omul)
și regulile nu știu citi dispare: diametrul, materialul, prețul. Pe drum: „K flex” cu spațiu nu e citit ca elastomer
(„K-Flex” și „Kflex” da). Reparația:
- recitirea **completează**, nu înlocuiește: un câmp pe care textul nou îl spune altfel se ia din text; unul pe care
  textul nu-l spune rămâne cum era (al omului sau al modelului), iar rândul trece „De verificat”, cu propoziția
  „Descrierea s-a schimbat: am păstrat diametrul DN50 de dinainte.”;
- un rând citit de model se trimite iar la model la ieșirea din casetă (nu la fiecare tastă), dacă regulile nu-l citesc întreg;
- „K flex”, „K Flex”, „Kaiflex”, „Armaflex” (cu și fără spațiu sau cratimă) sunt elastomer; mărcile, într-o listă cu test;
- „nu persistă”: de verificat că descrierea scrisă și câmpurile păstrate se salvează și ies la fel după reîncărcare
  (test pe sesiunea salvată, apoi în browser).

**D7, tubulatura rectangulară.** Probat azi: în m², cu materialul și grosimea, prețul iese (vată 50 + tablă: 79,73).
În ml, fără A × B, rămâne „Fără preț” („n-are diametru”), iar în verificare **nu are unde să scrii A × B**: coloana
Diametru știe doar DN / Ø / Di. Reparația:
- pe un rând de tubulatură rectangulară, coloana Diametru devine „A × B” (două casete), care merg pe
  `mpPeMlRectangular`, deja dovedită;
- unitatea se poate schimba în m² (lista UM din C-19, sau din „⋯” când foaia n-are coloană UM): rândul se socotește pe m²;
- propoziția de sub rând spune ambele drumuri („Scrie dimensiunile A × B sau trece rândul pe m²”).

Bugul de ștergere: de reprodus întâi cu Playwright, exact pe pașii lui Andrei (scos, „Anulează”, scos iar), pe un
rând pus din „Lăsate afară” și pe unul obișnuit. Bănuiala: „Anulează” pune la loc rezolvarea veche a rândului
(`sursa: "model"`, motivul `PUS_DE_OM`), iar a doua scoatere ajunge pe o ramură care îl readuce ca rând lăsat afară
și apoi ca poziție. Testul rămâne în suită.

**D6, rândul cu preț 0.** Azi 0 la prețul pus de mână înseamnă „scoate prețul de mână” (`scriePretul`, editorul).
Reparația: gol = prețul din listă, **0 = preț 0 voit**. Rândul rămâne în ofertă, cu 0,00 la preț și la valoare,
„Gata · preț 0”, fără să intre în total; în „Cum a fost calculată oferta”, rândurile cu preț 0 sunt numărate.
Se poate pune și pe un rând „Fără preț” (din „⋯”: „Lasă-l în ofertă cu preț 0”). Necesarul de material ia straturile
lui, dacă are (ca la prețul de mână).

Gata când: fiecare din cele cinci are test și e văzut în browser pe pașii din notiță; A/B fără nicio mișcare la import.

**Făcut (21 decembrie 2026, `v2-faza-1-verificare`):** toate cinci, cu teste în `tests/plan-v2-faza1.test.ts` și
`tests/oferta.test.ts`; A/B pe 4.082 de rânduri fără nicio mișcare; văzute în browser la 1440 și 390 px. D7 „scos,
Anulează, scos iar”: reprodus (al doilea „scos” nu scotea rândul, `randInLucru` îl ținea pe ecran), reparat.
Neverificat: retrimiterea la model la ieșirea din descriere (D9) doar cu test, fără cheie de model locală.
Hotărâte de noi: „E bine” trece tot la rândul următor (rândul confirmat iese din „De verificat”, ca într-o listă de
lucru), nu rămâne pe ecran; A × B stă în câmpurile golului (`gol_latime_mm` / `gol_inaltime_mm`), fără câmp nou.

## Faza 2: repede și la zi, pentru doi oameni pe același cont (D14, D26, D27)

Cauza clipirii și a așteptării, găsită pe cod: la fiecare navigare `navigheaza` (`web/main.ts`) golește ecranul
(„Se încarcă…”), aduce **toate datele** (`GET /api/date`) și abia apoi desenează. Ce scrie colegul se vede doar la
următorul clic. Pe deasupra, serverul gratuit adoarme.

1. **Fără ecran gol.** Ecranul vechi rămâne până vin datele; după 150 ms fără date, un schelet al ecranului nou
   (forma tabelului sau a cardurilor, fără text). `.schelet` în `style.css`, pe tokenii temei.
2. **Datele din memorie, apoi la zi.** Pagina ține ultima copie și desenează din ea pe loc; serverul răspunde cu
   versiunea datelor (`ETag`), iar o copie neschimbată nu se mai trimite (304). Navigarea nu mai așteaptă rețeaua.
3. **Schimbările vin singure** (D27). `GET /api/evenimente` (server-sent events), cu un mesaj după fiecare scriere
   reușită, din același loc în care se scrie jurnalul („ce, ce id, de pe ce sesiune”). Pagina:
   - ignoră mesajele sesiunii ei;
   - fără nimic în lucru, reîmprospătează datele și redesenează ecranul;
   - cu ceva în lucru pe același lucru (o cerere, o situație, o comandă), nu redesenează sub cursor: bandă „Colegul a
     schimbat lucrarea. Vezi schimbarea”. Salvarea peste o versiune mai nouă e deja refuzată (409); mesajul spune ce
     s-a schimbat, nu doar că s-a schimbat;
   - un singur server pe Render, deci mesajele trec prin memorie, fără Redis; o legătură ruptă se reface singură,
     cu un ping la 30 s, ca proxy-ul lui Render s-o țină deschisă.
4. **Același cont pe două calculatoare.** Sesiunile sunt deja independente (intrarea nu le închide pe celelalte,
   `src/server/intrare.ts`). Se adaugă în jurnal și în bandă „de pe celălalt calculator”, din sesiune, ca să se vadă
   cine a schimbat, chiar cu același nume.
5. **Importul la tastă.** Dacă măsurătoarea din Faza 0 arată peste ~50 ms pe redesenare la 400 de rânduri, se
   redesenează doar rândul atins (restul tabelului rămâne).
6. **Starter**, când e cardul: fără el, prima deschidere din zi rămâne de un minut, oricât am lucra aici.

Hotărât de noi: SSE, nu WebSocket (merge prin proxy fără nimic în plus, iar pagina doar ascultă); fără blocarea unei
lucrări deschise de colegul (ajung banda și 409).

Gata când: două browsere pe același cont, pe Render: o schimbare dintr-unul apare în celălalt sub 2 s fără clic;
navigarea între ecrane fără „Se încarcă…”; cifrele din Faza 0 măsurate din nou, puse lângă cele vechi în `stare.md`.

**Făcut (21 decembrie 2026, `v2-faza-2-la-zi`), local:** punctele 1–5 (6 așteaptă cardul). Două browsere pe același
cont, pe `izorep_v1`: schimbarea apare în celălalt în ~0,4 s, fără clic; navigarea fără „Se încarcă…”; tasta pe spital
de la ~37 la ~20 ms (cu procesorul de 4 ori mai încet, de la ~150 la ~80 ms). Cifrele în `stare.md`.
**Rămâne:** proba pe Render (după publicare) și cifrele din Faza 0 măsurate acolo, înainte și după.
Hotărâte de noi: „de pe celălalt calculator” apare în bandă, nu și în jurnal (jurnalul ar cere o coloană și o
migrare; cu câte un cont pe om, cum se poate face din `npm run om`, întrebarea dispare); pe pagina unei lucrări
schimbarea colegului vine mereu ca bandă, nu ca redesenare (pagina ține importul, cu „Anulează”).

## Faza 3: oferta în lei și în fișierul clientului (D11, D12, D13)

1. **Lei sau euro** (D11), în cardul „Prețul”: comutatorul „Euro · Lei”; la lei, „Cursul” cu cursul BNR al zilei
   (`/api/curs`, deja pe server), pe care tehnicul îl schimbă, și ziua cursului. Hotărât de noi:
   - prețul unitar în lei = prețul în euro × curs, rotunjit la ban; valoarea = preț unitar × cantitate; totalul,
     adaosul de foc și discountul se socotesc în lei, ca în Excelul firmei;
   - oferta salvată ține moneda, cursul și ziua lui; valoarea în euro rămâne în bază (listele, Acasă), iar lucrarea
     arată valoarea în moneda ofertei;
   - situațiile și recepția ies în moneda ofertei, la cursul din ofertă (cursul nu se schimbă de la o situație la alta).
     De întrebat firma: dacă vor alt curs la fiecare situație, e o casetă în plus pe situație.
2. **Prețurile în coloanele clientului** (D12), în `web/oferta-client.ts`: coloanele de preț unitar și valoare ale
   foii (din coloanele citite la import, `pret_unitar` / `pret_total`, sau din antet: „Preț unitar”, „P.U.”, „Valoare”,
   „Total”, „Rate”). „lei” sau „euro” din antet nu contează: moneda e cea aleasă. Coloane noi doar pe o foaie care n-are
   deloc coloane de preț. O formulă a clientului în coloana de valoare, de forma cantitate × preț pe același rând,
   rămâne (dă aceeași valoare); orice altă formulă pe rândurile noastre se înlocuiește cu valoarea. Formulele lor de
   subtotal rămân, iar fișierul se recalculează la deschidere.
3. **Foaia „Calcul”** (D13), adăugată la fișierul lor, fără rândurile ofertei: antetul firmei (sigla, numele, numărul
   și data ofertei, beneficiarul, obiectivul), subtotalul fiecărei foi, totalul, adaosul de foc, discountul, totalul
   general, moneda și cursul; dedesubt, **tabelele de echivalență** ale materialelor din ofertă (benzile de diametru ×
   ml, manșetă, cot / teu / reducție, robinet / vană / flanșă / contor, pompă / filtru / distribuitor, din
   `multiplicatori`). Nu mai scriem totaluri în foile lor.
4. **Ce se descarcă.** Hotărât de noi: la o cerere `.xlsx`, butonul principal e fișierul clientului cu „Calcul”;
   oferta în formatul nostru rămâne, ca a doua descărcare (și singura la cererile din poze).

Gata când: pe toate cele 13 fișiere de client și pe exemple, celulele lor neatinse ies la fel (ca testul din 26
noiembrie), prețurile stau în coloanele lor, totalul din „Calcul” = totalul ofertei salvate, în euro și în lei;
deschise în Excel, cu formulele lor recalculate la aceeași sumă.

**Făcut (21 decembrie 2026, `v2-faza-3-oferta`), local:** toate patru. Lei: „Moneda ofertei” Euro · Lei în cardul
„Prețul”, cursul BNR propus, schimbabil, suma la tastă; situațiile și recepția în lei la cursul ofertei. Fișierul
clientului: prețurile în coloanele lui pe Book15, Flower City, Matari, NISAL, Oferta 284, anexa de manoperă; coloane noi
pe restul (spital, SRU, TRANSAVIA, exemplele, Sun Plaza, LISTA BOQ); foaia „Calcul” cu sigla, sumele pe foi, totalurile,
moneda, notele și tabelele de echivalență. TRANSAVIA: 94.575,06 € / 91.737,81 € cu 3 %; la 4,9771 lei/euro 470.706,16 /
456.584,98 lei, aceleași pe ecran, în „Calcul” și în formatul nostru. Deschise în Excel (Book15, Flower City, TRANSAVIA
în lei): fără reparare, formulele recalculate.
**Rămâne:** Book15 iese în foaia clientului cu 32,15 peste total: `SUBTOTAL(9,I4:I415)` al lor numără și `I153`, o sumă
simplă, deci rândul 164 de două ori. Formulele lor nu le schimbăm; „Calcul” are totalul corect (319.994,25).
Hotărâte de noi: o foaie cu manoperă separată (LISTA BOQ) sau cu două coloane de preț unitar primește coloane noi
(prețul nostru le cuprinde pe amândouă); o formulă de valoare rămâne doar dacă e preț × cantitatea noastră (Book15
`E*H` rămâne, Flower City `E*H` pe „cantitate / unitate” nu); un curs scris de mână nu mai poartă data BNR; lucrarea în
plus pe un șantier în lei se scrie tot în €, iar lista Clienți rămâne în €.

### Proba pe Render a Fazelor 1–3 (21 decembrie 2026, noaptea, `a8a3b31`)

Pe lucrarea „TEST FAZE 1-3” (cererea TRANSAVIA plus un rând), ștearsă după; datele firmei neatinse.

- Lucrarea nouă apare în al doilea browser la 0,64 s după salvare; `GET /api/date` 59 kB, 123–315 ms, neschimbată 304.
- Lei, la 5,3493: 94.575,06 € → 505.909,40 lei, cu 3 % 490.732,12, aceleași pe ecran, în „Calcul” și în formatul nostru.
- **Găsite și reparate** (`v2-repara-proba-render`, nepublicate): recitirea de către model pierdea câmpurile păstrate
  (D9: DN50 dispărea, „Fără preț”); simpla deschidere a unei cereri o salva, deci îi urca versiunea și colegul care o
  avea deschisă primea 409 la prima lui schimbare (`web/cerere-neschimbata.ts`).
- Neverificat: fișierele deschise în Excel (Excel n-a răspuns la comenzi).

## Faza 4: Beneficiari, cu dosare (D1–D4, D10)

**Meniul:** Acasă · Lucrări · **Beneficiari** · Materiale · Setări. Lucrări nu se atinge. Setări › Clienți pleacă
(lista lui trece aici); adresa veche duce la Beneficiari.

**Ce vede omul:**
- filele RADOIA · ISORAD (ca la Lucrări), apoi beneficiarii firmei, cu căutare;
- beneficiarul: câte un dosar pe lucrare (numit după obiectiv), plus dosarele făcute de om;
- dosarul lucrării: documentele aplicației, pe grupe, și ce a pus omul:
  - Cererea clientului (fișierul încărcat);
  - Oferte (fiecare fișier descărcat, pe versiuni);
  - Comenzi, avize, facturi;
  - Situații și recepții;
  - Poze din carnet;
- „Dosar nou” și „Adaugă fișiere” pe beneficiar și pe dosarul lucrării; dosarele omului se redenumesc și se șterg
  (cu panoul de ștergere, doar goale); fișierele lui se descarcă și se șterg.

**Singur (D10):** la descărcarea ofertei, beneficiarul se caută după firmă și nume (fără diferențe de litere mari,
spații, „SRL”); dacă nu e, se face; dosarul lucrării se face sau se găsește, iar fișierul descărcat se pune în
„Oferte”. Doi beneficiari care sunt același („Nisal” și „NISAL SRL”) se unesc dintr-un buton.

**Datele (migrarea 0021):**

| Tabel | Ce ține |
|---|---|
| `beneficiar` | firmă, denumire, cheia normalizată (unică pe firmă) |
| `dosar` | beneficiar, părinte, lucrarea (cerere sau șantier) dacă e dosarul ei, nume, făcut de om sau de aplicație |
| `fisier` | dosar, nume, tip, mărime, sha256, conținut (`bytea`), de unde vine (încărcat, ofertă, situație, recepție, comandă) și ce document leagă |

Toate cu RLS și FORCE, ca restul.

Hotărâte de noi:
- **documentele oficiale se păstrează ca fișiere**, exact cum au plecat: oferta, oferta în fișierul clientului,
  situația, recepția, comanda în Excel. Azi se refac la fiecare descărcare; pentru evidență trebuie exact fișierul trimis.
  La aceeași amprentă, nu se dublează;
- ce e deja în bază nu se copiază, doar se arată: fișierul cererii, avizele și facturile din `document_furnizor`,
  pozele din `masuratoare`;
- **fișierele omului**: poze, PDF, Excel, Word, email (`.eml`), cel mult 15 MB fiecare, descărcate ca atașament,
  niciodată deschise ca pagină (fără HTML și SVG, ca la documentele furnizorilor);
- „Șterge lucrarea” șterge și dosarul lucrării, cu fișierele aplicației; fișierele puse de om se mută la beneficiar,
  nu se pierd. `ceSeSterge` le listează în panou;
- ofertele salvate deja primesc dosarele printr-un script, o dată (pe Render nu e nimic azi; local da);
- mărimea bazei se vede în Setări. Fișierele stau în Postgres; dacă trec de câteva sute de MB, le mutăm în afara bazei.

Gata când: două lucrări pentru același beneficiar ajung în același dosar, pe firma lor; un beneficiar cu lucrări la
ambele firme apare la amândouă; fișierul descărcat e cel din dosar, octet cu octet; izolarea între firme-client (RLS)
are test; pe telefon dosarele se deschid fără derulare laterală.

**Făcut (21 decembrie 2026, `v2-faza-4-beneficiari`), scris fără bază și fără browser:** fila „Beneficiari” (filele
firmelor, căutare la tastă și după lucrare, pagina beneficiarului, dosarul lucrării pe grupe), migrarea 0021, dosarul
făcut la salvarea ofertei, documentele descărcate păstrate cu aceiași octeți dintr-un singur loc (`descarcaInDosar`,
`web/pastrare.ts`), „Șterge lucrarea” cu dosarul, unirea beneficiarilor, mărimea bazei în Setări › Contul meu,
`npm run dosare` pentru ofertele vechi (fără `-- --scrie` doar arată).
**Rămâne:** testele pe Postgres (`tests/dosare-server.test.ts`) rulate în CI; ecranul văzut la 390 și 1440 px, ambele
teme; `npm run dosare` rulat o dată după publicare.
Hotărâte de noi: beneficiarul e al firmei emitente (la ambele firme, câte unul la fiecare); dosarul își urmează lucrarea
când beneficiarul, firma sau obiectivul se schimbă pe o versiune nouă; după unire, ofertele pe numele vechi merg la cel
ales, iar unirea nu se desface; ora clicului iese din Excel, altfel aceeași ofertă ar da de fiecare dată altă amprentă;
documentele aplicației nu se șterg de mână, doar odată cu lucrarea; dosarele omului au un singur nivel; comanda pentru
depozitul central n-are lucrare, deci doar se descarcă; pe linkul demo rămâne lista beneficiarilor din oferte.

## Faza 5: situațiile (D16–D21)

1. **Unde s-a executat** (D16), pe fiecare poziție a situației: o casetă text („centrală”, „etajul 1”), cu
   propuneri din situațiile de dinainte și din zonele cererii. Se ține pe situație (migrarea 0022, o coloană `locuri`),
   se modifică cât situația nu e aprobată (trigger-ul din 0020 verifică doar santierul, numărul și id-ul, deci o lasă).
2. **Formatul nou** (D16, D18): Excelul pentru aprobare fără coloana „Aprobat”, în formatul din poza 2, și același
   conținut în **PDF**. Aprobarea cu cantitățile tăiate rămâne în aplicație („A aprobat-o”), doar nu mai e în fișier.
   PDF-ul se face în browser, cu o bibliotecă încărcată doar la descărcare (ca ExcelJS) și cu un font cu diacritice.
   Recepția: Excel și PDF, cu prețuri. Poza 2 a venit pe 21 decembrie.
3. **Materialul față de executat** (D17), sub caseta cantității, la tastă: din planul pozițiilor și din materialul
   venit pe șantier (`consumDinSituatie`, `stocSantier`):
   - executatul cere mai mult material decât a venit: „Pentru 60 m trebuie 60 m de vată ø60; pe șantier au venit 50 m.”;
   - poziția ajunge la tot ce era în ofertă și pe șantier rămâne material pentru ea: „Rămân 10 m de vată ø60: îi
     muți în depozit sau pe alt șantier.” (cu legătura la „Mută … în depozit” de pe fila Materiale).
   Doar spune, nu oprește salvarea.
4. **Poza pentru situație** (D19, D20):
   - piesele citite cresc la tot tabelul de echivalență: ml, manșetă, cot, teu, reducție, robinet, vană, flanșă,
     contor, pompă, filtru, distribuitor (`ELEMENTE` în `src/santier/schema.ts`, promptul, `spre-cerere.ts`,
     `amprenta`), fiecare cu multiplicatorul lui;
   - „preț dublu” iese din tabel; în locul lui, „Preț” pe rând, completat din poziția găsită în plan, scris de mână
     la rândurile fără poziție (care devin „lucrare în plus” cu prețul ăsta);
   - situația pentru aprobare nu are preț, recepția are. Comparația modelelor pe pozele Ecoterm (`compara-poze`) se
     rulează iar și nu are voie să scadă.
5. **„Tot restul” se anulează** (D21): după el, „Anulează” pune la loc ce era scris în casete; la fel la orice
   completare în masă din formularul situației.

Gata când: o situație cu locuri scrise iese în Excel și PDF ca poza 2, avertismentele apar pe TRANSAVIA
la 40 din 50 și la 60 din 50, o pagină de carnet cu manșete și vane ajunge în situație cu prețul pe rând.

**Făcut (21 decembrie 2026, `v2-faza-5-situatii`), în cod și în teste:** punctele 1, 3, 4 și 5; din punctul 2, Excelul
pentru aprobare fără „Aprobat”, cu „Unde s-a executat” (și la recepție). Migrarea 0022. Cazurile 40 din 50 și 60 din
50 pe TRANSAVIA: `tests/material-situatie.test.ts`; pagina cu manșete și vane: `tests/poze-pret.test.ts`.
**Formatul din poza 2 și PDF-ul (tot 21 decembrie, `v2-fazele-4-8`):** `src/lucrari/format-situatie.ts` grupează pe loc,
tipul izolației și diametru (din amprentă), `web/document-situatie.ts` ține textele și coloanele, `web/situatie.ts`
scrie Excelul, `web/situatie-pdf.ts` PDF-ul (pdfmake cu Roboto, încărcat doar la descărcare). Pagina din poză e test:
`tests/format-situatie.test.ts`. Hotărâte de noi: aprobarea rămâne fără prețuri; poziția fără loc scris ia capitolul
cererii, altfel „Fără loc precizat”; aceeași piesă la același preț e un singur rând; ce n-are diametru are tabel cu
denumirea; executat înainte și cumulat stau pe foaia „Cumulat” (în PDF nu). Întrebările 65–69.
**Rămâne:** `compara-poze` cu promptul nou, înainte de publicare; testele pe bază (scrise în `tests/server.test.ts`, nerulate pe
laptopul fără Postgres); browserul, 390 / 1440 px, ambele teme; fișierele deschise în Excel.
Hotărâte de noi: „preț dublu” scris pe foaie se citește în continuare și dublează prețul ofertei din poze, dar nu mai
e coloană, ci o notă pe rând, cu „Nu e dublu”; coloana „Preț” e doar la pozele pentru situație, în euro; un rând din
afara ofertei fără preț scris rămâne la „Nu sunt în oferta șantierului”; zona din carnet devine locul execuției; un
material se spune o singură dată, nu sub fiecare poziție; dacă oferta mai are de executat, materialul rămas e o
informație, nu un îndemn de mutat.

## Faza 6: factura fără comandă (D15)

În Comenzi, lângă „Comandă nouă”, **„Am primit o factură”**:
1. Alegi pentru ce e (un șantier sau depozitul central) și încarci factura (poză sau PDF).
2. Modelul o citește (`/api/aviz`, deja folosit la recepție): furnizorul, seria și numărul, data, moneda, rândurile
   cu cantitate, UM și preț. Fiecare rând se potrivește cu un material (necesarul șantierului, apoi lista de articole),
   „Alege materialul” unde nu se potrivește.
3. Omul corectează și apasă „Trece factura”. Serverul face într-o singură tranzacție: comanda (trimisă, cu nota „din
   factura X”), intrarea pe stoc cu prețurile, factura atașată la comandă (și în dosarul lucrării, din Faza 4). Trimisă
   de două ori, nu se dublează (id-ul vine din browser, ca la recepție). Fără model: rândurile se scriu de mână.

Gata când: factura din `exemple-AI/exemplu-1` trece fără comandă și dă același stoc și aceleași prețuri ca drumul cu
comandă; testul de server acoperă tranzacția și retrimiterea.

**Făcut (21 decembrie 2026, `v2-faza-6-7-factura-inchidere`), fără migrare:** cardul „Am primit o factură” deasupra lui
„Comandă nouă”, pe Comenzi. Factura devine o comandă trimisă și recepția ei (`src/stoc/factura-directa.ts`), iar
intrările le socotește tot `intrariDinReceptie`; pe server, `POST /api/facturi` (`src/server/factura.ts`), o tranzacție
cu tot cu fișier. Hotărât de noi: rândul care nu se potrivește oprește salvarea până alegi materialul sau „Nu e material
de stoc” (banda adezivă din exemplu), iar totalul arată cât a rămas afară; o denumire necunoscută cu ø și grosime
(„COCHILII VATA CASERATE 48/40”) se propune, cu „verifică materialul”; aceeași factură (furnizor, serie, număr, pe orice
comandă) e refuzată; când furnizorul mai are o comandă în așteptare, formularul o spune, fără să oprească. Legătura cu
dosarul lucrării rămâne la Faza 4. Testele pe bază n-au rulat aici (fără Postgres), ci în CI.

## Faza 7: închiderea (D22, D23)

1. **„Nejustificat”** în loc de „Furat” (D22), la închidere și la motivele inventarului. Cheia din bază rămâne
   `furat` (mișcările vechi nu se rescriu); se schimbă doar ce vede omul.
2. **Redeschiderea șantierului** (D23), din „⋯” pe lucrarea închisă: „Redeschide șantierul”, cu întrebarea „Sigur?” și
   ce se întâmplă (materialul mutat la închidere rămâne unde a plecat; șantierul pornește cu stocul gol și primește
   material ca la început). Migrarea 0023: trigger-ul `santier_inchis` lasă `inchis_la` să redevină gol doar pe
   ruta `POST /api/santiere/:id/redeschide` (setare locală tranzacției, ca `app.sterge_lucrare`), cu rând în jurnal.
   După, lucrarea e iar „În lucru”, „Urmează” cere ce cerea, iar o a doua închidere se face ca prima.

Gata când: un șantier închis, redeschis, cu o situație nouă și închis iar, are aceleași cifre ca unul închis o dată
cu aceleași mișcări; trigger-ul refuză redeschiderea pe orice altă cale (test pe bază).

**Făcut (21 decembrie 2026, `v2-faza-6-7-factura-inchidere`), migrarea 0023 (doar trigger-ul, fără schimbare de
schemă):** `motivAfisat` (`src/stoc/motiv.ts`) schimbă cuvântul doar la afișare, deci și pe mișcările vechi, în
aplicație și în Excelul de evidență. „⋯” › „Redeschide șantierul” › panoul „Sigur redeschizi …?”. Hotărât de noi:
browserul trimite închiderea pe care o vedea omul, deci o cerere întârziată nu redeschide un șantier închis din nou, iar
prima închidere, ajunsă a doua oară după redeschidere, nu-l închide la loc; fără bifă, fiindcă nu se pierde nimic.
Setarea (`app.redeschide_santier`) numește firma și șantierul și lasă doar `inchis_la` să se golească. Testele pe bază
(`tests/redeschidere-server.test.ts`) n-au rulat aici (fără Postgres), ci în CI.

## Faza 8: listele de prețuri de mână, și rafinăria (D24, D25)

Azi doar lista Conlit se schimbă din Setări; restul listelor sunt în cod (importate static), iar motorul le citește
de acolo, deci prețurile nu se pot schimba fără noi.

1. **Motorul ia catalogul activ.** `PE_DESTINATIE` (`src/pricing/lists.ts`) devine catalogul instalat: implicit cel
   din fișiere (testele, CLI-ul), în pagină cel din bază, adus o dată la pornire (`GET /api/liste`) și reinstalat la o
   schimbare (mesajul din Faza 2). Echivalența fișiere = bază are deja test (`tests/db.test.ts`) și rămâne gard.
2. **Setări › Liste de prețuri**: fiecare listă (sistem × segment) ca tabel ø × grosime, cu celulele scrise ca în
   Excel (`web/celula.ts`), prețul pe m² și tabelul de echivalență; „Salvează” face o versiune nouă (lista activă
   veche rămâne în bază, ofertele salvate nu se schimbă); „Versiunile” arată cine și când, cu „Pune la loc”.
   O celulă goală rămâne „nu se ofertează”, nu 0.
3. **Rafinăria**: când există liste pe rafinărie, la Cerere nouă apare al treilea tip de ofertă. Listele se scriu din
   fișierul firmei (ETL-ul de azi) sau de mână, în ecranul de la punctul 2.

Gata când: o celulă schimbată în Setări schimbă prețul unei cereri noi (și al uneia redeschise, după „retarifează”),
nu și oferta salvată; oferta poartă în „Cum a fost calculată” versiunile listelor; suita motorului trece neatinsă pe
catalogul din fișiere.

**Făcut (21 decembrie 2026, `v2-faza-8-liste`), local, fără migrare:** toate trei. Catalogul motorului se instalează
doar în pagină (`instaleazaCatalog`, din `web/date.ts`); serverul ține listele pe firmă și nu instalează nimic.
Setări › Liste de prețuri are o filă pe material; „Salvează lista” și „Pune la loc” fac versiuni noi, iar cine salvează
peste o versiune mai nouă primește 409, cu numele colegului. Hotărât de noi: fișierele rămân lista de pornire până la
prima schimbare a firmei, apoi `db:seed` nu mai atinge lista aceea; golurile la foc au o singură listă; „Clientul a
acceptat” face planul șantierului cu prețurile din oferta salvată, nu cu cele din listele de azi. Rafinăria apare la
Cerere nouă după prima ei listă, pornită de la alt tip sau goală. Rămân: testele pe Postgres
(`tests/liste-server.test.ts`, scrise fără bază la îndemână), proba în browser și prețurile rafinăriei, de la firmă.

## Faza 9: anularea, unde lipsește (D21, restul)

O listă a acțiunilor care azi nu se pot întoarce și, pe fiecare, una din trei: anulare în pagină (ca „Tot restul”),
operația inversă pe server, sau confirmare înainte. Ce știm deja:

| Acțiunea | Azi | Hotărât de noi |
|---|---|---|
| „Anulează” din import | 7 secunde, un nivel | rămâne până la următoarea acțiune; Ctrl+Z / Cmd+Z, mai multe niveluri pe sesiune |
| „Am trimis-o” (situația) | fără drum înapoi | „Nu am trimis-o încă”, cât nu e aprobată (trigger-ul din 0020 lasă doar înainte: se schimbă) |
| „A aprobat-o” | fără drum înapoi | „Anulează aprobarea” doar pe ultima situație și fără situație după ea: consumul se stornează în aceeași tranzacție |
| „A venit marfa” | se anulează doar din Depozit › Mai multe › Istoricul, mișcare cu mișcare | „Anulează recepția” pe comandă: toate mișcările ei, odată (același storno ca în Istoric) |
| „Închide șantierul” | fără drum înapoi | Faza 7 |

Restul listei, trecut prin fiecare ecran:

| Acțiunea | Hotărât de noi |
|---|---|
| „Scoate toată lista” (De cumpărat › Schimbă lista) | confirmare în doi pași: „Sigur scoți toată lista? Nu se mai poate pune la loc.” (făcut) |
| „Trimite comanda” | rămâne: trigger-ul `comanda_trimisa_inghetata` o îngheață (furnizorul a primit-o deja); drumul e „Anulează comanda” și o comandă nouă |
| „Anulează comanda” | rămâne, are deja confirmare în doi pași |
| Unirea a doi beneficiari | rămâne, hotărâre din Faza 4 |
| Ștergerea unui fișier sau dosar, „Șterge lucrarea”, „Scoate pagina” | au deja bifa „Am înțeles” sau „Sigur…?” |
| Factura peste aviz, returul, inventarul, „Mută material”, stocul de pornire, consumul de mână | se întorc din Istoric (storno pe mișcare) |
| „A refuzat” | are „A acceptat până la urmă” |
| „Pornește șantierul” | „Șterge șantierul” cât nu are situații |
| Salvarea unei liste de prețuri | „Pune la loc” (versiunile, Faza 8) |

**Făcut** (22 decembrie 2026, `v2-faza-9-anulare`). Migrarea **0024** (doar trigger-ul `situatie_doar_ultima`: pasul
înapoi trece doar cu `app.situatie_inapoi = <tenant>:<șantier>:<id>`, local tranzacției, și schimbă doar starea și data
pasului). Rute: `POST /api/santiere/:id/situatii/:nr/netrimisa` `{ id }`, `…/neaprobata` `{ id, cand }`,
`POST /api/comenzi/:id/receptii/anulare` `{ document, ids, data }`; retrimise, 0. Hotărâte de noi:

- La „Anulează aprobarea” cantitățile aprobate rămân pe situație (omul le vede la „A aprobat-o” din nou); consumul se
  stornează, iar la reaprobare se scrie din nou, cu id-uri cu sufix (`…-2`, `…-3`), ca stornoul să nu fie suprascris.
- Ambele întoarceri cer șantierul deschis (redeschiderea e în „⋯”).
- Recepția se anulează pe document (avizul sau factura), toate intrările lui odată. Factura care a înlocuit un aviz se
  anulează întreagă; avizul rămâne stornat, cum era. Dacă din marfă s-a mutat, s-a pus sau s-a returnat ceva și pe un
  loc ar ieși minus (sau e deja minus), refuz cu locul, cantitatea și materialul; pe un șantier închis, refuz.
- Importul: mesajul cu „Anulează” rămâne până la următorul mesaj; stiva are cel mult 50 de pași, pe sesiunea de import
  (altă cerere o golește). Un șablon se învață când un pas nou ajunge peste cel care l-a adus; un pas învățat și anulat
  mai târziu rămâne în memorie. Ctrl+Z nu lucrează cât cursorul e într-o casetă (acolo e anularea browserului).
- Testele pe bază (`tests/anulari-server.test.ts`, 6) au rulat pe 22 decembrie pe Postgres 18 local, cu toată suita
  (1091 de teste) și migrarea 0024; cele patru anulări, încercate și în browser. Refuzul pe șantierul închis se testează
  pe factură: un aviz fără factură oprește închiderea.
- Pe o recepție intrată pe un șantier închis nu mai apare butonul (ar fi refuzat mereu), ci nota „Șantierul e închis:
  nu se mai anulează.”

## Faza 10: proba finală și predarea

Ca la v1: suita, A/B, ofertele semnate și oracolul; toate ecranele la 4 lățimi și ambele teme; **două browsere pe
același cont**, pe Render, pe tot drumul (cerere → ofertă în lei în fișierul clientului → dosarul beneficiarului →
comandă și factură fără comandă → situație cu locuri, în Excel și PDF → închidere, redeschidere, închidere); fișierele
deschise în Excel; backup restaurat o dată. `docs/cum-lucrezi.md` / `.pdf` cu ce e nou. Tag `v2.0`.

### Făcut (22 decembrie 2026, pe `v2-faza-10-proba`)

- **Suita**: 1093 de teste pe Postgres (ofertele semnate, golden, oracolul), typecheck, build.
- **A/B** față de `a8a3b31` (înainte de Fazele 4–8): 24 de fișiere × 2 tipuri, 4.728 de rânduri, **0 diferențe**.
- **Ecranele**: 48 de adrese × 4 lățimi × 2 teme (384 de vizite), plus cele 15 file ale lucrărilor (120): zero erori,
  zero derulare laterală. Singurele ținte mici sunt casetele de fișier ascunse în zonele mari de încărcare.
- **Două browsere pe același cont, local** (`build:server`, `izorep_f10`): cerere → ofertă în lei în fișierul
  clientului → dosar → factură fără comandă → situație cu locuri, în Excel și PDF → închidere, redeschidere, închidere
  → ștearsă; datele de dinainte neatinse. Scriptul e în scratchpad (`e2e.mjs`, ca la v1).
- Găsite de probă și reparate: **banda colegului apărea și după propriile scrieri** (pagina A vedea „Un coleg a
  schimbat datele” după ce scria ea): `web/date.ts` socotește acum scrierile proprii și le lasă fără bandă doar cât
  legătura `/api/evenimente` e deschisă și n-a venit niciun mesaj străin. **Denumirea din plan repeta segmente**
  („… | Ø100 | Ø100”, Sun Plaza): `denumirea` din `web/oferta.ts` le ia o singură dată. Teste pentru amândouă.
- **Excel**: cele 8 fișiere descărcate (oferta în fișierul clientului și în formatul nostru, comanda, recepția,
  situația, întrebările, cele două evidențe) deschise în Microsoft Excel, fără reparare.
- **Backup**: exportul bazei de pe Render restaurat în Docker (`pg_restore` fără erori, 25 de migrări, 0024 inclusă,
  rândurile pe tabele ca pe Render), apoi copia ștearsă.
- **`docs/cum-lucrezi.md` / `.pdf`** rescris pentru v2, cu 17 capturi noi (Beneficiari, lei, factura fără comandă,
  locul pe situație, anulările, redeschiderea, banda colegului, listele de prețuri).

- **Pe Render** (`2cea83e`, după CI verde), două browsere pe contul firmei, lucrarea „TEST AGENT” pe ISORAD, la
  beneficiarul existent (Sun Plaza): tot drumul de mai sus, 25 de verificări, banda la celălalt browser sub o secundă,
  nimic la cel care scrie; ștearsă după, iar dosarele, șantierele, mișcările și beneficiarii firmei sunt ca înainte
  (2 / 1 / 42 / 2). Fișierele descărcate de acolo se citesc (oferta cu foaia „Calcul”, situația, recepția).
  Pe drum: pe RADOIA prima ofertă nu are număr propus (firma n-are încă oferte în aplicație), iar beneficiarii sunt pe
  firmă, deci aceeași denumire la RADOIA face un beneficiar nou (gol după ștergere, nu se mai arată). Două încercări
  oprite de script au lăsat o cerere fiecare, șterse din aplicație.

Tag `v2.0` pe `main` după proba de pe Render.

## Fazele 4–8 în paralel (hotărât pe 21 decembrie 2026)

Pe un calculator fără Docker și fără bază locală. Patru ramuri din `v2-faza-0-pregatire`, fiecare cu copia ei de lucru
(`git worktree`, lângă repo, ca `../attachments` să se vadă):

| Ramura | Faza | Migrarea | `when` în `_journal.json` | Fișierele ei |
|---|---|---|---|---|
| `v2-faza-4-beneficiari` | 4 | 0021 | 1797879489021 | `web/ecrane/beneficiari.ts`, `src/server/dosare.ts`, meniul |
| `v2-faza-5-situatii` | 5, fără formatul din poza 2 | 0022 | 1797879489022 | `santier-panou.ts`, `src/santier/`, `situatii.ts`, `web/situatie.ts` |
| `v2-faza-6-7-factura-inchidere` | 6, apoi 7 | 0023 | 1797879489023 | `comenzi.ts`, `src/stoc/`, `inchidere*.ts`, „⋯” pe lucrarea închisă |
| `v2-faza-8-liste` | 8 | – | – | `src/pricing/lists.ts`, `web/ecrane/preturi.ts`, `src/server/liste.ts` |

- Drizzle aplică doar migrările cu `when` mai mare decât ultima aplicată: **se unesc în ordinea 0021, 0022, 0023** și
  niciuna nu ajunge pe Render înaintea celei de dinaintea ei.
- În fișierele comune (`app.ts`, `repo.ts`, `web/date.ts`, `schema.ts`) fiecare adaugă blocuri proprii; rutele și
  funcțiile noi stau în fișiere noi, montate dintr-un rând. `stare.md`, `istoric.md`, `ui.md` le scrie cine unește.
- **Testele pe bază** se scriu la fiecare fază, dar aici se sar; rulează în CI (Postgres 18), pe PR. O fază cu teste
  de bază nerulate **nu e gata** și nu intră pe `main`.
- Baza de pe Render e a firmei: pe ea nu se rulează suita (face și purjează tenanți) și nici migrări neverificate.
  Acolo se face doar proba în aplicație, pe o lucrare de probă, după ce CI-ul e verde.

Unirea: 4 → 5 → 6/7 → 8, apoi Faza 9 (are nevoie de toate), apoi Faza 10.

## Ordinea și ce merge în paralel

```
Faza 0 ─┬─ Faza 1 (importul) ─────────────┐
        ├─ Faza 2 (repede, la zi) ─┬─ Faza 4 (Beneficiari) ─┐
        │  Faza 3 (oferta) ────────┘                        ├─ Faza 9 ─ Faza 10
        ├─ Faza 5 (situațiile; formatul după poza 2) ───────┤
        ├─ Faza 6 (factura) ─ Faza 7 (închiderea) ──────────┤
        └─ Faza 8 (listele de prețuri) ─────────────────────┘
```

- Fazele 1 și 2 întâi: sunt ce simte tehnicul la fiecare cerere și când lucrează doi.
- Faza 4 după 2 și 3: dosarele se umplu din oferta în formatul lor (3) și se actualizează prin mesajele din Faza 2.
- Faza 1 atinge `web/ecrane/import.ts` și nucleul; Faza 2 `web/main.ts`, `web/date.ts`, serverul: pot merge pe agenți
  diferiți (fiecare cu baza lui, `IZOREP_DB`, și portul lui). La fel 6, 7 și 8 între ele.

| Faza | Mărime | Așteaptă ceva de la firmă |
|---|---|---|
| 1 | M | nu |
| 2 | M (L cu importul la tastă) | cardul, pentru Starter |
| 3 | M | nu |
| 4 | L | nu |
| 5 | L | poza 2, pentru format |
| 6 | M | nu |
| 7 | S | nu |
| 8 | L | prețurile rafinăriei, doar pentru date |
| 9 | M | nu |
| 10 | M | proba la firmă, dacă se poate |

S = o zi, M = două-trei zile, L = o săptămână, cu verificarea.
