# Brusklubben

## Plattform og bruk

Responsiv webapp for julebrussmaking rundt et bord. Deltakerne veksler mellom å gi egne poeng på mobilen og å la testlederen registrere for flere på én enhet. Desktop skal gjøre resultatene enkle å sammenligne.

En test har en periode, en kalender med ordinære bruser og bonusbruser, og egne deltakere. En konto knytter egne vurderinger sammen over flere tester. En gjest kan delta med navn alene. Home Assistant trenger et autentisert lese-API.

## Stack

Brukeren delegerte valget og foretrekker TypeScript. React, Node.js og SQLite gir én tjeneste og én database å drifte.

## Visuelt

Lyst og mørkt tema er likeverdige. Temaet følger systemet og kan velges i menyen. Kalenderen med nummererte luker er forsiden i hver test, og dagens luke skal være lett å finne. Kommende luker er lukket for deltakerne. Testlederen bestemmer om de kan tjuvtitte. Brusene vises som figurer med brusens farge og emballasje. Resultatene skal være enkle å sammenligne på desktop.

Det som gjelder alle tester (kalenderlisten, konto og administrasjon) holdes adskilt fra det som hører til én test (kalender, resultater, deltakere og oppsett).
