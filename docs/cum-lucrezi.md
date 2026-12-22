# Cum lucrezi în aplicație

Aplicația face oferta din Excelul primit de la client, ține dosarele beneficiarilor,
materialele șantierului și situațiile de lucrări. Se deschide din browser, la
**https://izorep.onrender.com**. Nu se instalează nimic.

> Prima deschidere din zi poate dura până la un minut: serverul „se trezește”. După
> aceea merge repede.

## 1. Intri în cont

Scrii emailul și parola contului firmei, apoi **Intră**. Ochiul din dreapta casetei arată
parola scrisă. Contul rămâne deschis 7 zile pe același calculator; **Ieși** (sus, în
dreapta) îl închide.

![Intrarea](cum-lucrezi/1-intrare.png)

În stânga e meniul: **Acasă**, **Lucrări**, **Beneficiari**, **Materiale** și **Setări**.

## 2. Acasă: ce ai de făcut

Pagina **Acasă** strânge, pe fiecare lucrare, pasul care urmează: o ofertă de terminat,
un client care n-a răspuns, o comandă care n-a venit, o situație care așteaptă aprobarea.
Fiecare rând are butonul care te duce exact acolo.

![Acasă](cum-lucrezi/13-acasa.png)

## 3. O ofertă dintr-un Excel de la client

1. **Lucrări** → **Cerere nouă**.
2. Alegi firma (**RADOIA** sau **ISORAD**) și tipul ofertei (**rezidențială** sau **industrială**).
3. **Alege fișierul Excel** și alegi fișierul primit de la client.

![Cerere nouă](cum-lucrezi/3-cerere-noua.png)

Dacă fișierul a mai fost încărcat, aplicația îți spune la ce lucrare e: **Deschide-o**, ca
să nu faci două oferte pentru aceeași cerere.

Aplicația citește fiecare rând și îi pune prețul din listele firmei. Sus vezi câte rânduri
are fiecare stare:

| Starea | Ce înseamnă | Ce faci |
|---|---|---|
| **Gata** | prețul e sigur | nimic |
| **De verificat** | aplicația a presupus ceva (scrie ce, sub descriere) | te uiți și apeși **E bine**, sau schimbi caseta |
| **Fără preț** | lipsește ceva din cerere, sau lista n-are prețul | întrebi clientul, sau pui prețul de mână |
| **Lăsate afară** | rânduri cu cantitate care nu par izolație | dacă e izolație, apeși **E izolație** |

![Verificarea](cum-lucrezi/4-verificare.png)

Tot ce scrii în casete se vede pe loc: prețul se reface la fiecare tastă. Dacă aplicația a
citit cantitatea sau diametrul din altă coloană, apeși **schimbă** lângă „Cantitatea e în
coloana …” și alegi coloanele bune.

**Ai greșit ceva?** Mesajul de jos are **Anulează**. Poți apăsa și **Ctrl+Z** (pe Mac
**Cmd+Z**) de mai multe ori: fiecare apăsare pune la loc un pas, de la ultimul spre primul.

**Întrebările pentru client.** Ce lipsește din cerere (grosimea, materialul, din ce e tabla,
dimensiunea golului) aplicația adună într-o listă: **Scrie întrebările** → **Copiază textul**
(pentru email) sau **Descarcă Excel**. Răspunsul îl scrii pe rând, iar rândul trece la **Gata**.

![Întrebările](cum-lucrezi/8-intrebari.png)

## 4. Oferta, în euro sau în lei

Fila **Ofertă**: completezi beneficiarul, obiectivul (numele șantierului) și „În atenția”.
Numărul se propune singur.

La **Moneda ofertei** alegi **Euro** sau **Lei**. În lei, aplicația ia cursul BNR din ziua
de dinainte; îl poți schimba, iar prețurile se refac pe loc.

- **Descarcă oferta în fișierul clientului**: fișierul lui, cu foile lui neschimbate.
  Prețurile intră în coloanele lui de preț, iar totalul și calculul sunt pe o foaie nouă,
  „Calcul”.
- **Descarcă oferta în formatul nostru**: oferta firmei, cu logo.

În cardul **Prețul**: ajustarea pe toată oferta (10 = cu 10 % mai scump) și discountul. Pe un
singur rând, procentul se pune la verificare, în căsuța „± %” de sub preț.

![Oferta](cum-lucrezi/6-oferta.png)

Oferta descărcată intră singură în dosarul lucrării, la beneficiar (vezi punctul 6).

## 5. Clientul a răspuns

Pe pagina lucrării, la **Urmează**: **Clientul a acceptat** sau **A refuzat**. La acceptare,
aplicația spune ce poziții nu sunt în ofertă (deci nici în situații) și pornește șantierul:
planul și lista de materiale.

![Acceptarea](cum-lucrezi/7-acceptare.png)

## 6. Beneficiarii și dosarele

**Beneficiari** are fiecare client al firmei, cu un dosar pentru fiecare lucrare. Oferta,
situațiile, recepțiile și comenzile descărcate intră singure în dosar. Cu **Adaugă fișiere**
pui și fișierele tale (contractul, pozele, emailul clientului).

![Beneficiarii](cum-lucrezi/16-beneficiari.png)

![Dosarul unei lucrări](cum-lucrezi/17-dosar.png)

## 7. Materialele

Fila **Materiale** a lucrării: ce trebuie, ce a venit, ce s-a pus, ce mai trebuie și ce e în
plus pe șantier. **Comandă ce lipsește** ia întâi ce e în depozit, apoi face comenzile pe
furnizori.

![Materialele șantierului](cum-lucrezi/9-materiale.png)

**Materiale** din meniu are trei file: **De cumpărat**, **Comenzi** și **Depozit**. La
**Comenzi**: **Trimite comanda** (textul de email și Excelul), apoi **A venit marfa** (avizul)
și **A venit factura**.

![Comenzile](cum-lucrezi/10-comenzi.png)

**Marfă cumpărată fără comandă în aplicație?** La **Comenzi** › **Am primit o factură**: alegi
pentru ce e marfa (depozitul sau un șantier), scrii furnizorul, numărul facturii și
rândurile, apoi **Trece factura**. Comanda apare la „Primite”, iar marfa intră în stoc.

![Factura fără comandă](cum-lucrezi/14-factura.png)

**Ai trecut o recepție greșit?** Deschizi comanda (**Detalii**) și, la „Ce a venit”, apeși
**Anulează recepția**, apoi încă o dată, ca să confirmi. Tot ce a intrat cu avizul sau factura
aceea iese din stoc. Dacă din marfă s-a mutat sau s-a pus deja ceva, aplicația îți spune ce
lipsește și unde.

## 8. Situațiile de lucrări

Fila **Situații**:

1. **Situație nouă**: scrii cât s-a executat în perioadă și, sub fiecare cantitate, **unde**
   (etajul, zona). **Tot restul** pune ce a mai rămas. **Salvează**.
2. **Situația în Excel** sau **Situația în PDF**: situația **fără prețuri**, în formatul firmei,
   pentru șeful de lucrări al clientului. O trimiți și apeși **Am trimis-o**.
3. Când o aprobă: **A aprobat-o**. Unde a tăiat din cantități, schimbi cifra, apoi **Aprobă**.
   Abia acum materialul pus se scade de pe șantier.
4. **Recepția în Excel** sau **Recepția în PDF**: aceeași situație, **cu prețuri**.

![O situație nouă, cu locul](cum-lucrezi/15-situatie-loc.png)

![Situațiile](cum-lucrezi/11-situatii.png)

Situația următoare se face după ce cea de dinainte e aprobată. Ce s-a cerut în plus pe
șantier se adaugă în formular: **Adaugă o lucrare care nu e în ofertă** (denumirea, unitatea,
prețul), apoi **Adaugă poziția**.

**Ai apăsat din greșeală?**

- **Nu am trimis-o încă**: situația trimisă se întoarce la „de trimis” și o poți modifica.
- **Anulează aprobarea** (doar pe ultima situație): situația așteaptă din nou aprobarea, iar
  materialul scris la aprobare se pune înapoi pe șantier.

## 9. Închiderea și redeschiderea șantierului

Când totul e executat și aprobat: fila **Închidere**. Scrii ce ai numărat pe șantier și unde
pleacă fiecare material (înapoi în depozit, la furnizor, pierdut). Închis, șantierul nu mai
primește situații sau material, iar pagina arată cât a costat materialul față de ofertă.

Dacă mai e de lucru după închidere: butonul **⋯** de pe pagina lucrării › **Redeschide
șantierul** › **Da, redeschide șantierul**. Ce s-a făcut până atunci rămâne; la sfârșit îl
închizi din nou.

![Redeschiderea](cum-lucrezi/18-redeschide.png)

## 10. Lucrați doi pe același cont

Dacă un coleg schimbă ceva (de pe alt calculator, chiar cu același cont), ecranul tău se
pune la zi singur. Când ești în mijlocul unei lucrări, apare sus o bandă, de exemplu
„Tehnic, de pe celălalt calculator, a salvat o situație de lucrări”. Termini ce scrii și
apeși **Vezi schimbarea**.

![Banda colegului](cum-lucrezi/19-banda-coleg.png)

## 11. Listele de prețuri

**Setări** › **Liste de prețuri**: listele firmei, pe material și pe tipul ofertei
(rezidențial, industrial, rafinărie). Schimbi prețurile direct în tabel și salvezi. Fiecare
salvare păstrează versiunea veche: dacă ai greșit, o pui la loc. Ofertele făcute înainte
rămân cu prețurile lor.

La **Conlit** (protecția la foc a tubulaturii) e prețul pe m² la EI60, EI120 și EI180. O
clasă fără preț iese la import „Fără preț”, cu prețul pus de mână.

![Listele de prețuri](cum-lucrezi/12-liste.png)

## 12. Pozele din carnet

Pozele de pe șantier se încarcă la **Cerere nouă** › **Poze din carnet** (pentru ofertă) sau
din fila **Situații** › **Situație din poze**. Aplicația citește fiecare pagină; tu o compari
cu poza, corectezi și apeși **Am verificat pagina**. Nicio pagină nu pleacă neverificată.

## Când ceva nu merge

| Vezi | Ce faci |
|---|---|
| Pagina se încarcă greu dimineața | aștepți un minut: serverul pornește |
| „Intră din nou în cont” | sesiunea s-a încheiat: scrii parola din nou |
| Banda „… a schimbat …” sus | apeși **Vezi schimbarea** când termini ce scrii |
| „Un coleg a schimbat ceva între timp” | pagina s-a pus la zi: faci din nou ultima modificare |
| „Descarcă oferta” nu face nimic | o casetă obligatorie e goală (numărul, obiectivul): browserul o arată |
| Ceva arată greșit | o captură de ecran și ce ai făcut înainte, la Andrei |
