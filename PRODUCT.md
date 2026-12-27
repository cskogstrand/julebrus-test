# Brusklubben

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Brukeren delegerte valget og foretrekker TypeScript. React, Node.js og SQLite gir én tjeneste og én database å drifte.

## Users

Primærbrukerne er husstander som smaker julebrus rundt et bord på desemberkveldene, sammen med familie og venner. Eierens egen husstand er én av dem, og alle teller likt. Hver deltaker gir egne poeng på mobilen, og testlederen gir poeng for gjestene på én enhet. Testlederen setter opp kalenderen, bruser og deltakere én gang og styrer om deltakerne kan tjuvtitte. På stor skjerm sammenligner de resultatene.

En husstand installerer appen selv, som Home Assistant-app eller med Docker eller Node.js. Den skal kunne sette opp og bruke appen uten å kjenne eieren eller historien til appen.

## Product Purpose

Brusklubben gjør julebrussmakingen til en julekalender. Hver dag åpnes en ny luke, bordet smaker dagens brus og gir poeng, og stillingen oppdateres når alle er ferdige. Ligger bordet etter, viser appen brusene som er igjen og hvem dere venter på. Vinneren kåres når siste luke er åpnet og ingen bruser mangler poeng. Over flere år samler appen alle smakingene, så dere kan se hvilke merker som vinner over tid.

Suksess er at alle rundt bordet gir poeng på sekunder uten å lete, at ingen ser morgendagens brus før tiden, og at det er lett å lese hvem som leder.

## Positioning

Fire ting sammen, som en poeng-app eller et regneark ikke gir:

- **Julekalender-formen.** Én luke om dagen. Kommende bruser er hemmelige for deltakerne, og testlederen bestemmer om de kan tjuvtitte.
- **Bruser over flere år.** En konto samler egne poeng på tvers av kalendere, og Alle bruser sammenligner merker og bruser år for år.
- **Lokal.** Ingen sky. Alt ligger i én SQLite-database hjemme. Som Home Assistant-app blir den med i sikkerhetskopien der, og dagens brus, stillingen og hele kalenderen kan vises på dashbordet.
- **Ett bord, én telefon.** Testlederen kan gi poeng for alle og velger hvem under «Rundt bordet». De som har konto, bruker egen mobil.

## Operating Context

- Kjøres som Home Assistant-app, eller uten Home Assistant med Docker eller Node.js. Docker-bildet finnes for AMD64 og ARM64. Deltakerne på samme nett åpner adressen til maskinen, vanligvis på port 3000, og kan legge appen på hjemskjermen.
- Koden har MIT-lisens. Appen er gratis og uten reklame, og ingenting er låst. Støtte er frivillig: én knapp til Ko-fi nederst i Admin, bare for administratorer. Appen spør aldri om støtte rundt bordet og minner ikke om den.
- Bruken skjer rundt et bord om kvelden, med mobiler i hånda og én telefon som av og til sendes rundt. Stor skjerm brukes til å sammenligne resultater.
- En kalender har en periode, én brus per luke, bonusbruser og egne deltakere. I koden og API-et heter den `test`.
- Poeng gis for lukt, smak, konsistens og julescore fra 0 til 10, med halve poeng. Julescore kan slås av for smakinger som ikke handler om jul, til noen har gitt poeng i kalenderen. Snittet regnes av kategoriene kalenderen har. Lukt kom til i 2026; eldre poeng uten lukt er snittet av de andre.
- Home Assistant leser data gjennom et autentisert lese-API med API-nøkler: REST-sensorer, brusene som kalender og dagens brus med bilde.

## Capabilities and Constraints

- En konto samler egne poeng fra flere kalendere. En gjest kan delta med navn alene.
- Egne poeng kan endres til alle rundt bordet er ferdige med brusen. Andres poeng er skjult til da. Etterpå kan bare testlederen og administratorer rette poeng, mens notatet fortsatt kan endres.
- I nye kalendere kan hver deltaker gi én tier per kategori. Den kan flyttes til en ny brus, og da får den gamle et lavere tall i samme lagring. Det er det eneste en deltaker kan endre etter at en brus er låst, og det står i aktivitetsloggen. Loggen viser aldri poeng for en brus noen fortsatt mangler. Testlederen kan slå regelen av.
- En brus får plass i stillingen når ingen mangler. Den som står over, regnes som ferdig, og når brusen er ferdig, kan bare testlederen og administratorer ta personen med igjen. En ny deltaker står over brusene de andre er ferdige med.
- Likt snitt avgjøres av smak, julescore når kalenderen har den, konsistens og lukt, i den rekkefølgen, og appen sier hva som skilte brusene. Er førsteplassen fortsatt delt når kalenderen er ferdig, kan testlederen eller en administrator velge vinneren, og angre.
- Testlederen kan avslutte en kalender med bruser som aldri blir smakt. Alle som mangler, står da over.
- Testlederen og administratorer kan slette en kalender og fjerne en deltaker, med poengene. Bildene av brusene blir i registeret.
- En administrator kan slette andres kontoer, men ikke sin egen. Personen blir gjest med samme navn og poeng i kalenderne, og administratoren overtar kalenderne kontoen ledet.
- Slettede kalendere, kontoer og poeng kan ikke hentes tilbake i appen. Appen sier først hva som forsvinner, med antall, og navnet på en kalender med poeng må skrives inn.
- Har noen andre lagret poeng for samme person i mellomtiden, får brukeren se dem og velge. Ingen poeng overskrives i stillhet.
- Fanen Luker er det første du ser i en kalender. Øverst står det du skal gjøre nå: dagens brus, eller den eldste du mangler. Kommende luker er lukket for deltakerne.
- Det som gjelder alle kalendere (Kalendere, Alle bruser, Konto og Admin) holdes adskilt fra det som hører til én kalender (Luker, Resultater og Oppsett).
- Testlederen kan rette, flytte og bytte brusene i kalenderen. En rettelse gjelder ikke i kalendere testlederen ikke styrer. Bare administratorer endrer listene over farger, sukker og emballasje.
- Bildene hører til brusen i registeret (`product` i koden), med dato: fra en luke får de lukens dato, lagt til i Brusregister får de dagens dato. En luke viser sitt eget bilde, ellers det nyeste. Bytter luken brus, blir bildet hos den gamle brusen. Alle bildene av en brus kan blas i, uten bilder fra luker man ikke kan se ennå.
- Alle bruser i lukene peker på en brus i registeret. En brus som bare har et navn, får navnet delt i merke og navn.
- Deltakerne ser ikke aktivitetsloggen i appen.
- API-nøkler lages i Admin → Home Assistant. Vanlige kontoer kan bare slette nøkler de har fra før.
- Lese-API-et og datamodellen må forbli kompatible med eksisterende Home Assistant-oppsett.
- Grensesnittet er på norsk bokmål, med korte setninger og ett ord for hver ting: kalender, luke, brus, poeng, snitt, deltaker, gjest, konto, testleder.

## Brand Commitments

- Navnet er Brusklubben.
- Lyst og mørkt tema er likeverdige. Temaet følger enheten og kan velges under Konto, og i menyen før innlogging.
- Brusene vises som figurer med brusens farge og emballasje.

## Evidence on Hand

- `docs/images/kalender.png`, `mobil.png` og `resultater.png`: skjermbilder med oppdiktede deltakere, bruser og poeng, til bruk i README og veiledninger.
- Det finnes ingen brukeruttalelser, tall om antall installasjoner eller presseomtale. Slikt skal ikke diktes opp.

## Product Principles

1. **Bordet først.** Det som skjer rundt bordet på kvelden går foran alt annet: gi poeng raskt, send mobilen videre, se hvem dere venter på og hvem som leder.
2. **Hemmeligheten holder.** En lukket luke røper aldri brusen før testlederen tillater det.
3. **Historien hører husstanden til.** Data blir hjemme og bygger seg opp år for år.
4. **Alle husstander teller likt.** En ny husstand skal klare seg selv: installere appen, lage den første kalenderen og komme inn igjen etter et glemt passord. Et behov bare noen få har, skal likevel ikke gjøre appen tyngre rundt bordet.
