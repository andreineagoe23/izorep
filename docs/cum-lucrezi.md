# Cum lucrezi în aplicație

Aplicația face oferta din Excelul primit de la client, ține materialele șantierului și
face situațiile de lucrări. Se deschide din browser, la **https://izorep.onrender.com**.
Nu se instalează nimic.

> Prima deschidere din zi poate dura până la un minut: serverul „se trezește”. După
> aceea merge repede.

## 1. Intri în cont

Scrii emailul și parola contului firmei, apoi **Intră**. Ochiul din dreapta casetei arată
parola scrisă. Contul rămâne deschis 7 zile pe același calculator; **Ieși** (sus, în
dreapta) îl închide.

![Intrarea](cum-lucrezi/1-intrare.png)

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

**Întrebările pentru client.** Ce lipsește din cerere (grosimea, materialul, din ce e tabla,
dimensiunea golului) aplicația adună într-o listă: **Scrie întrebările** → **Copiază textul**
(pentru email) sau **Descarcă Excel**. Răspunsul îl scrii pe rând, iar rândul trece la **Gata**.

![Întrebările](cum-lucrezi/8-intrebari.png)

## 4. Oferta

Fila **Ofertă**: completezi beneficiarul, obiectivul (numele șantierului) și „În atenția”.
Numărul se propune singur; la prima ofertă a unei firme în aplicație îl scrii tu.

- **Descarcă oferta**: oferta în formatul firmei, cu logo.
- **Descarcă în fișierul clientului**: fișierul lui, neschimbat, cu prețul și valoarea adăugate
  la sfârșitul fiecărui rând.

În cardul **Prețul**: ajustarea pe toată oferta (10 = cu 10 % mai scump) și discountul. Pe un
singur rând, procentul se pune la verificare, în căsuța „± %” de sub preț.

![Oferta](cum-lucrezi/6-oferta.png)

## 5. Clientul a răspuns

Pe pagina lucrării, la **Urmează**: **Clientul a acceptat** sau **A refuzat**. La acceptare,
aplicația spune ce poziții nu sunt în ofertă (deci nici în situații) și pornește șantierul:
planul și lista de materiale.

![Acceptarea](cum-lucrezi/7-acceptare.png)

## 6. Materialele

Fila **Materiale** a lucrării: ce trebuie, ce a venit, ce s-a pus, ce mai trebuie și ce e în
plus pe șantier. **Comandă ce lipsește** ia întâi ce e în depozit, apoi face comenzile pe
furnizori. Ce e în plus se mută în depozit cu **Mută … în depozit**.

![Materialele șantierului](cum-lucrezi/9-materiale.png)

**Materiale** › **Comenzi**: **Trimite comanda** (textul de email și Excelul), apoi **A venit
marfa** (avizul) și **A venit factura**.

![Comenzile](cum-lucrezi/10-comenzi.png)

## 7. Situațiile de lucrări

Fila **Situații**:

1. **Situație nouă**: scrii cât s-a executat în perioadă (**Tot restul** pune ce a mai rămas).
   **Salvează**.
2. **Situația în Excel** sau **Situația în PDF**: situația **fără prețuri**, pentru șeful de lucrări al clientului.
   O trimiți și apeși **Am trimis-o**.
3. Când o aprobă: **A aprobat-o**. Unde a tăiat din cantități, schimbi cifra, apoi **Aprobă**.
   Abia acum materialul pus se scade de pe șantier.
4. **Recepția în Excel** sau **Recepția în PDF**: aceeași situație, **cu prețuri** și cu materialul pus.

Situația următoare se face după ce cea de dinainte e aprobată. Ce s-a cerut în plus pe
șantier se adaugă în formular, la **Adaugă o lucrare care nu e în ofertă**.

![Situațiile](cum-lucrezi/11-situatii.png)

## 8. Închiderea șantierului

Când totul e executat și aprobat: fila **Închidere**. Scrii ce ai numărat pe șantier și unde
pleacă fiecare material (înapoi în depozit, la furnizor, pierdut). Închis, șantierul nu se mai
schimbă, iar pagina arată cât a costat materialul față de ofertă.

## 9. Prețurile Conlit (protecția la foc a tubulaturii)

**Setări** › **Liste de prețuri** › **Conlit** › **Schimbă prețurile**: prețul pe m² la EI60,
EI120 și EI180 și ziua de la care se aplică. Ofertele făcute înainte rămân cu prețurile lor.
O clasă fără preț iese la import „Fără preț”, cu prețul pus de mână.

![Lista Conlit](cum-lucrezi/12-conlit.png)

## 10. Pozele din carnet

Pozele de pe șantier se încarcă la **Cerere nouă** › **Poze din carnet** (pentru ofertă) sau
din fila **Situații** › **Situație din poze**. Aplicația citește fiecare pagină; tu o compari
cu poza, corectezi și apeși **Am verificat pagina**. Nicio pagină nu pleacă neverificată.

## Când ceva nu merge

| Vezi | Ce faci |
|---|---|
| Pagina se încarcă greu dimineața | aștepți un minut: serverul pornește |
| „Intră din nou în cont” | sesiunea s-a încheiat: scrii parola din nou |
| „Un coleg a schimbat ceva între timp” | pagina s-a reîncărcat: faci din nou ultima modificare |
| „Descarcă oferta” nu face nimic | o casetă obligatorie e goală (numărul, obiectivul): browserul o arată |
| Ceva arată greșit | o captură de ecran și ce ai făcut înainte, la Andrei |
