# Brusklubben

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Brukeren delegerte valget og foretrekker TypeScript. React, Node.js og SQLite gir én tjeneste og én database å drifte.

## Users

Primærbrukeren er eierens egen familie og venner som smaker julebrus rundt et bord på desemberkveldene. Hver deltaker gir egne poeng på mobilen, eller testlederen fører poeng for flere på én enhet. Testlederen setter opp kalenderen, bruser og deltakere én gang og styrer om deltakerne kan tjuvtitte. På desktop sammenligner de resultatene.

Appen er også publisert som Home Assistant-app, så andre husstander kan installere den. De er sekundærbrukere: det familien trenger, går foran.

## Product Purpose

Brusklubben gjør julebrussmakingen til en julekalender. Hver dag åpnes en ny luke, bordet smaker dagens brus og gir poeng, og stillingen oppdateres for alle. Når siste luke er smakt, kåres vinneren. Over flere år samler appen alle smakingene, så familien kan se hvilke merker som vinner over tid.

Suksess er at alle rundt bordet gir poeng på sekunder uten å lete, at ingen ser morgendagens brus før tiden, og at det er lett å lese hvem som leder.

## Positioning

Fire ting sammen, som en poeng-app eller et regneark ikke gir:

- **Julekalender-formen.** Én luke om dagen. Kommende bruser er hemmelige for deltakerne, og testlederen bestemmer om de kan tjuvtitte.
- **Bruser over flere år.** Kontoer knytter egne vurderinger sammen på tvers av kalendere, og Bruser-siden sammenligner merker og smakinger år for år.
- **Lokal i Home Assistant.** Ingen sky. Alt ligger i én SQLite-database i appen og blir med i Home Assistant-sikkerhetskopien. Dagens brus, lederen og smaksplanen kan vises på dashbordet.
- **Ett bord, én telefon.** Testlederen kan føre poeng for hele bordet på én enhet og gå rett videre til neste person.

## Operating Context

- Kjøres som Home Assistant-app på AMD64 og ARM64, eller frittstående med Node.js. Deltakerne på samme nett åpner `http://<HA-vert>:3000` på mobilen.
- Bruken skjer rundt et bord om kvelden, med mobiler i hånda og én telefon som av og til sendes rundt. Desktop brukes til å sammenligne resultater.
- En test har en periode, en kalender med ordinære bruser og bonusbruser, og egne deltakere.
- Poeng gis for lukt, smak, konsistens og julescore fra 0 til 10, med halve poeng. Lukt kom til i 2026; eldre vurderinger uten lukt snittes over de tre andre.
- Home Assistant leser data gjennom et autentisert lese-API med API-nøkler: REST-sensorer, smaksplanen som kalender og dagens brus med bilde.

## Capabilities and Constraints

- En konto knytter egne vurderinger sammen over flere tester. En gjest kan delta med navn alene.
- Kalenderen med nummererte luker er forsiden i hver test, og dagens luke skal være lett å finne. Kommende luker er lukket for deltakerne.
- Det som gjelder alle tester (kalenderlisten, konto og administrasjon) holdes adskilt fra det som hører til én test (kalender, resultater, deltakere og oppsett).
- Bildene hører til produktet, med dato: fra en luke får de lukens dato, lagt til på produktet får de dagens dato. Det nyeste er produktbildet. En luke peker på ett av bildene og viser det foran produktbildet, eller viser produktbildet når den ikke har noe eget. Alle bildene av et produkt kan blas i, uten bilder fra luker man ikke kan se ennå.
- Alle bruser har et produkt. En brus som bare har et navn, får navnet delt i merke og navn.
- Lese-API-et og datamodellen må forbli kompatible med eksisterende Home Assistant-oppsett.
- Grensesnittet er på norsk bokmål.

## Brand Commitments

- Navnet er Brusklubben.
- Lyst og mørkt tema er likeverdige. Temaet følger systemet og kan velges i menyen.
- Brusene vises som figurer med brusens farge og emballasje.

## Evidence on Hand

- `server/fixtures/2025.json` og `server/fixtures/2025-products.json`: ekte smaking fra 2025, med ekte bruser og poeng. Dataene er private og skal ikke vises offentlig, for eksempel i README eller skjermbilder.
- `docs/images/kalender.png`, `mobil.png` og `resultater.png`: skjermbilder med fiktive deltakere, til bruk i README og veiledninger.
- Det finnes ingen brukeruttalelser, tall om antall installasjoner eller presseomtale. Slikt skal ikke diktes opp.

## Product Principles

1. **Bordet først.** Det som skjer rundt bordet på kvelden går foran alt annet: gi poeng raskt, send telefonen videre, se hvem som leder.
2. **Hemmeligheten holder.** En lukket luke røper aldri brusen før testlederen tillater det.
3. **Historien hører familien til.** Data blir lokalt i Home Assistant og bygger seg opp år for år.
4. **Familien går foran installasjonsbasen.** Andre husstander kan bruke appen, men behov de har alene skal ikke gjøre den tyngre for bordet.
