# Ghid pentru prezentarea din 16 noiembrie

> Pentru Adrian. Tot ce e aici a fost rulat pe izorep.onrender.com pe 15
> noiembrie noaptea, cu versiunea nouă; cifrele sunt cele ieșite atunci.
> Omul din fața ta e cel care va lucra în aplicație: lasă-l pe el să apese
> cât mai mult.

## Înainte să pleci (10 minute)

1. **Trezește serverul.** Deschide izorep.onrender.com cu 2–3 minute înainte:
   prima deschidere a durat 42 de secunde. Intră în cont și lasă fila deschisă.
2. **Curăță datele de probă.** Pe Render sunt acum lucrarea „test”
   (beneficiar „1 Fabrica Demo Abur”, trei comenzi trimise) și „Mătari”, care
   cere „12 poziții cer să te uiți”. Șterge „test” (⋯ → Șterge lucrarea) sau
   hotărăște cu Andrei dacă rămâne.
3. **Fișierele la îndemână**, într-un folder pe desktop:
   - `attachments/clienti/cerere-de-oferta-transavia-abur.xlsx` (îl cunosc);
   - din `exemple-AI/exemplu-1-abur-industrial/`: cererea, avizul de cochilii
     (PDF), factura (PDF);
   - `exemple-AI/exemplu-2-cladire-rezidential/1-cerere-…xlsx`, de rezervă.
4. **Hârtii:** `intrebari-firma-3.md` tipărit (52 de întrebări, 19 cu ★) și un pix.
5. **Dacă Render nu merge:** în `izorep`, `npx vite --port 5183`, apoi
   `http://localhost:5183/izorep/`. Merge tot în afară de citirea automată
   (AI) și de avizul din PDF; datele stau doar în browserul tău.

## Meniul, într-o propoziție

Patru locuri: **Acasă** (ce e de făcut azi), **Lucrări** (fiecare cerere, cu
oferta și șantierul ei), **Materiale** (De cumpărat · Comenzi · Depozit),
**Setări** (Clienți, Liste de prețuri, Calcul rapid, Istoric, Contul meu).
O lucrare are o singură pagină cu cinci file, în ordinea muncii:
**Cerere → Ofertă → Materiale → Situații → Închidere**. Rândul „Urmează” de sus
spune mereu pasul următor și are butonul lui.

## Scenariul (30–40 de minute)

### 1. O ofertă pe care o știu: TRANSAVIA (5 minute)

*De ce:* să vadă că aplicația dă exact prețurile lor.

1. Lucrări → **Cerere nouă** → Ofertă rezidențială → alegi
   `cerere-de-oferta-transavia-abur.xlsx`. Fișierul e deja pe Render (lucrarea
   TRANSAVIA ALBA-IULIA, din datele de demo), deci aplicația întreabă ce faci:
   alege **„Încarcă-l ca lucrare nouă”** (întrebarea în sine e de arătat: nu
   se face aceeași ofertă de două ori). Pasul ăsta nu l-am rulat aseară pe
   Render; încearcă-l o dată înainte de întâlnire.
2. Sus scrie „Toate cele 99 au preț.” Arată două-trei rânduri: caseta DN100
   (121,67 €), cotul Di114 (76,43 €), distribuitorul (2.296,70 €).
3. Fila **Ofertă**: 94.575,06 €; scrie discount 3 → 91.737,81 €, cât Oferta 284.
4. Spune: „Nimic nu a fost scris de mână. Grosimea casetelor a luat-o de la
   țeava de același diametru din cerere.”

*Întreabă aici:* 10 (distribuitorul × 2,47 e regula?), 50 (numărul ofertei cu
„RAD” sau fără).

### 2. O cerere scrisă prost: exemplul 1 (10 minute)

*De ce:* aici se vede ce face aplicația când clientul scrie pe jumătate, și
aici sunt cele mai importante întrebări.

1. Cerere nouă → **Ofertă industrială** → `1-cerere-de-oferta-fabrica-demo-abur.xlsx`.
   Durează de la 10 secunde la 3 minute (citește fiecare rând neclar de două
   ori). Cât aștepți, spune ce face.
2. Trebuie să iasă: **22 Gata · 8 De verificat · 2 Fără preț · 2 Lăsate afară**.
3. Fila **De verificat**. Fiecare rând spune în cuvinte ce a presupus și are
   „Schimb” și „E bine”. Citește cu el trei:
   - rândul 10: „Rândul spune «tablă», fără material: am pus tablă de
     aluminiu, 38,51 €.” → **întrebarea 1**;
   - rândul 14: „Grosimea nu e scrisă… am pus 100 mm, grosimea obișnuită a
     firmei (cea mai apropiată țeavă, ø169, are alta).” → **întrebarea 2**;
   - rândul 13 („vată min. + tb. Al”): „Prețul e fără tablă: 9,94 €.” Alege
     la Protecție „Tablă aluminiu”: prețul devine 29,70 € pe loc.
4. Fila **Fără preț**: „Casetă armături DN80” cere „Alege izolația” →
   **întrebarea 3** (ce material, după ce curge prin țeavă). Alege vată 50 +
   tablă și **pune piesa pe „flanșă”** (altfel rămâne pe metru: 39,26 în loc
   de 78,52 €) → întrebarea 52. Rezervorul: scrie 980 la preț („preț pus de mână”).
5. Fila **Lăsate afară**: demontarea și robinetul. „Dacă unul e izolație,
   apeși «E izolație».” → întrebarea 9.
6. Lasă-l pe el să dea „E bine” pe ce a rămas. La sfârșit: „Toate cele 32 au preț.”

*Întreabă aici:* 1, 2, 3, 4, 5, 6, 12.

### 3. Oferta (3 minute)

1. „Urmează” → **Mergi la ofertă**. Numărul e propus singur (următorul liber).
2. Completează **Beneficiar** (INSTAL DEMO MONTAJ SRL; implicit e numele
   fișierului), **Obiectiv** (FABRICA DEMO SEBES), „În atenția”, discount 3.
   Suma se schimbă la tastă: 59.750,36 → **57.957,85 €**.
3. „Cum iese oferta”, mai jos, e exact Excelul. **Descarcă oferta** și
   deschide-l: antet, poziții, total, discount, tabelele de elemente speciale.
4. Arată „Ajustare prețuri (%)”: 10 urcă tot cu 10 %; prețul pus de mână nu
   se mișcă. Pune înapoi 0.

*Întreabă aici:* 20 (cine schimbă listele, discountul, valabilitatea), 18 (PVC
pe industrial), 8.

### 4. Clientul a acceptat: materialele (5 minute)

1. „Urmează” → **Clientul a acceptat** → „Da, pornește șantierul”. Ajungi pe
   fila **Materiale**: 18 materiale, toate „Lipsește”.
2. **Schimbă regulile de calcul**: „Tuburi până la 3 țoli”, pierderile, „Peste
   prag, comandă tot tuburi la ø114 · ø140…”. → **întrebarea 22** (saltele sau
   cochilii), 23, 24. Apasă „Renunță”.
3. **Comandă ce lipsește**: trei comenzi, pe furnizor (Banda Tech, Isoline,
   Direct Line Inox), la ambalaj întreg. → întrebarea 27 (tabla e pe Banda
   Tech: de la cine o luați?), 25, 26. Apasă „Fă cele 3 comenzi”.

### 5. Comanda, avizul, factura (7 minute)

Ești în **Materiale → Comenzi**.

1. Pe comanda Isoline: **Detalii** (prețul vine din ultima factură a
   furnizorului), apoi **Trimite comanda** → „Textul de email” și „Descarcă Excel”.
2. **A venit marfa** → „Citește avizul din poză sau PDF” → alegi
   `5-aviz-cochilii-DM-2611001.pdf`. În ~10 secunde completează numărul
   (2611001), data, seria și cantitățile; ø60 are 100 din 127 (livrare parțială).
   Sus spune ce n-a putut pune: scrie de mână **22** la ø35 și **18** la ø48.
   **Înregistrează**. Comanda devine „primită parțial”.
3. *Nu arăta factura acum:* cât comanda e primită doar parțial, butonul de
   factură nu apare (C-25). Spune că se trece cu „A venit factura”, din PDF,
   la fel ca avizul. → **întrebarea 51**.
4. Fila **Depozit**: șantierul nou are cele 6 materiale venite. Arată „Mută material”.

*Întreabă aici:* 28, 29, 30, 41 (să trimită 5–10 avize și facturi reale).

### 6. Situația de lucrări (5 minute)

1. Lucrări → „În lucru” → deschizi lucrarea → fila **Situații** → **Situație nouă**.
2. Scrie câteva cantități (poziția 1: 34; poziția 3: 48; poziția 5: 84).
   Valoarea se adună la tastă. **Salvează** → „Situația a scris consumul pe N
   materiale”. **Descarcă** Excelul.
3. A doua: **Situație nouă** → **Tot restul** → Salvează. Cumulatul trebuie să
   fie **57.957,85 €**, cât oferta.
4. Fila **Materiale**: lângă fiecare material, cât s-a pus.

*Întreabă aici, cel mai mult:* **31** (cum arată situația lor), **32**
(discount, garanție, avans), **33** (lucrări în plus), 34, 35, și cere
documentul 36.

### 7. Închiderea și Acasă (3 minute)

1. Fila **Închidere**: pe fiecare material rămas, cât s-a numărat și unde
   pleacă (depozit, alt șantier, înapoi la furnizor, pierdut, reciclat). Nu
   închide: materialele necomandate sunt cu minus și aplicația cere întâi
   intrările.
2. **Acasă**: patru grupuri (de terminat la birou, așteaptă răspunsul
   clientului, șantiere în lucru, marfă și materiale), fiecare rând cu butonul lui.
3. La sfârșit: ⋯ → **Șterge lucrarea**. Arată lista cu tot ce pleacă.

*Întreabă aici:* 44 (cine folosește și ce vede), 45 („E bine”), 46 (cine probează), 49.

## Dacă ai doar 15 minute

Pașii 2, 3 și 6, cu întrebările 1, 2, 3, 22, 31, 32, 33.

## Ce să nu arăți (știm de ele)

| Ce | De ce |
|---|---|
| Factura pe o comandă primită parțial | butonul nu apare până vine tot (C-25) |
| Tubulatura „400x300” în metri (exemplul 2) | iese prețul pe m² pus pe metru, marcat (C-06) |
| Importul fără internet sau pe linkul vechi de demo | fără AI rămân multe rânduri „Fără preț” |
| „Situație din poze” | n-avem încă poze reale din timpul lucrării |
| Liste de prețuri ca loc de modificat | doar se văd; se schimbă prin noi |

## Dacă ceva nu merge

- **Stă mult la „Se recunosc pozițiile…”**: așteaptă până la 3 minute; nu
  reîncărca pagina.
- **„Prea multe parole greșite”**: 15 minute de pauză pe acel calculator;
  intră de pe telefon.
- **Un preț arată ciudat**: treci cu mouse-ul peste diametru (arată rândul
  din listă) și deschide Setări → Calcul rapid cu aceleași date.
- **Ai stricat ceva în lucrarea de probă**: ⋯ → Șterge lucrarea și încarc-o din nou.

## Ce notezi și aduci înapoi

1. Foaia de întrebări, cu bifele (fă-i poză).
2. Orice cuvânt pe care omul nu l-a înțeles pe ecran și orice loc unde a
   căutat un buton și nu l-a găsit.
3. Ce a zis că lipsește, cu vorbele lui.
4. Promisiunile de documente (secțiunea E) și cine le trimite.
