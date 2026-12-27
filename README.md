# Brusklubben

**Brusklubben** gjør julebrussmakingen til en julekalender. Hver dag åpner dere en ny luke, smaker dagens brus og gir poeng fra mobilen, mens stillingen oppdateres for hele bordet.

![Julekalender med 24 luker, med brusfigurer og snitt i lukene som er åpnet. Ved siden av står brusene som mangler poeng, og stillingen](https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/kalender.png)

*Eksempel med oppdiktede deltakere, bruser og poeng.*

## Kort fortalt

- **En luke om dagen.** Kalenderen har én brus per dag, og bonusbruser når dere vil smake flere. Brusene er hemmelige til dagen kommer, eller dere kan la deltakerne tjuvtitte.
- **Poeng på sekunder.** Alle gir poeng fra 0 til 10 for lukt, smak, konsistens og julescore på sin egen mobil. Handler ikke smakingen om jul, kan julescoren slås av. Testlederen kan også gi poeng for gjestene på én mobil. Ingen ser de andres poeng før alle er ferdige.
- **Alltid klart hva som er neste.** Appen viser brusene du mangler og hvem dere venter på, også når dere tar flere bruser på én kveld.
- **Hvem leder?** Resultatene viser plass, snitt og hva hver deltaker ga. Vinneren kåres når alle brusene er smakt.
- **Sammenlign år for år.** **Alle bruser** samler brusene fra alle kalenderne. Se hvilke merker som vinner over tid, og sammenlign opptil seks bruser side om side.
- **Hele familien kan være med.** Med konto gir du poeng fra egen mobil og får med deg poengene fra år til år. En gjest trenger bare et navn.
- **Lyst og mørkt.** Brusene vises som figurer i sin egen farge og emballasje, på mobil og stor skjerm.
- **Smakingen hjemme i Home Assistant.** Vis dagens brus med bilde, hvem som leder og hele kalenderen på dashbordet.

Alt lagres hjemme hos deg, i én SQLite-database. Som Home Assistant-app blir den med i sikkerhetskopien av Home Assistant. Kjører du appen med Docker eller Node.js, tar du [sikkerhetskopien selv](https://github.com/cskogstrand/julebrus-test/blob/main/docs/drift.md#sikkerhetskopi).

## Kom i gang

Appen trenger Home Assistant Operating System. Uten det kan du [kjøre den med Docker](https://github.com/cskogstrand/julebrus-test/blob/main/docs/drift.md#kjør-med-docker). Den er på norsk bokmål og følger norsk tid.

1. Legg til `https://github.com/cskogstrand/julebrus-test` under **Innstillinger → Apper → Installer app → ⋮ → Repositorier**, eller bruk [Legg til Brusklubben i Home Assistant](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fcskogstrand%2Fjulebrus-test).
2. Velg **Brusklubben → Installer → Start**.
3. Åpne fanen **Logg** og kopier oppsettsnøkkelen.
4. Velg **Åpne webgrensesnitt**, lag den første kontoen med nøkkelen, og velg **Ny kalender**.

Deltakerne på samme nett åpner `http://<HA-vert>:3000` på mobilen. Appen kjører på AMD64 og ARM64.

## Rundt bordet

Mobilen viser hva du skal smake nå, og hvilke bruser som er igjen. Når alle er ferdige, kommer snittet og poengene fra alle rundt bordet.

![To skjermer på mobil: seks bruser som mangler poeng, og en ferdig luke med snittet og poengene rundt bordet](https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/mobil.png)

## Hvem leder?

![Resultatliste med plass, lukt, smak, konsistens, julescore og snitt for hver brus, og brusene som mangler poeng under](https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/resultater.png)

## Les mer

| Veiledning | Innhold |
| --- | --- |
| [Bruk og administrasjon](https://github.com/cskogstrand/julebrus-test/blob/main/docs/bruk.md) | Lag en kalender, legg inn bruser og deltakere, gi poeng, hemmelige luker, kontoer og data |
| [Home Assistant og lese-API](https://github.com/cskogstrand/julebrus-test/blob/main/docs/home-assistant.md) | API-nøkler, REST-sensorer, brusene som kalender og dagens brus med bilde |
| [Drift](https://github.com/cskogstrand/julebrus-test/blob/main/docs/drift.md) | Kjør uten Home Assistant, glemt passord, sikkerhetskopi og HTTPS med egen proxy |
| [Utvikling](https://github.com/cskogstrand/julebrus-test/blob/main/docs/utvikling.md) | Kjør fra kildekoden, tester og publisering |
| [Appdokumentasjon](https://github.com/cskogstrand/julebrus-test/blob/main/DOCS.md) | Innstillinger, sikkerhetskopi og oppdatering i Home Assistant |

## Støtt prosjektet

Brusklubben er gratis og uten reklame. Du kan støtte utviklingen hvis du vil. Det er frivillig og låser ikke opp noe: alle har den samme appen.

<a href="https://ko-fi.com/cskogstrand"><img src="https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/support_me_on_kofi_red.png" alt="Spander en julebrus på Ko-fi" height="40"></a>

## Lisens

Brusklubben har [MIT-lisens](https://github.com/cskogstrand/julebrus-test/blob/main/LICENSE). Lisensene til skriften, ikonene og bibliotekene som følger med, ligger i `/licenses.txt` i appen. Ko-fi-knappen og Ko-fi-symbolet tilhører Ko-fi og er ikke dekket av MIT-lisensen.
