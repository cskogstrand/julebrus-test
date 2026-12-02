# Brusklubben

**Brusklubben** gjør julebrussmakingen til en julekalender. Hver dag åpner dere en ny luke, smaker dagens brus og gir poeng fra mobilen, mens stillingen oppdateres for hele bordet.

![Julekalender med 25 luker, en brusfigur og et snitt i hver luke, og vinneren av kalenderen ved siden av](https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/kalender.png)

*Eksempel med fiktive deltakere.*

## Kort fortalt

- **En luke om dagen.** Kalenderen viser én brus per dag, med bonusbruser når dere vil smake flere. Kommende bruser holdes hemmelige til dagen kommer, eller dere kan la deltakerne tjuvtitte.
- **Poeng på sekunder.** Alle gir poeng for lukt, smak, konsistens og julescore fra 0 til 10 på sin egen mobil. Testlederen kan også føre poeng for hele bordet på én enhet.
- **Stillingen i sanntid.** Resultatene viser plassering, snitt per kategori og hva hver deltaker mente, og vinneren kåres når siste luke er smakt.
- **Sammenlign år for år.** **Bruser** samler alle smakinger fra alle kalenderne. Se hvilke merker som vinner over tid, og sammenlign opptil seks bruser i et diagram.
- **Hele familien kan være med.** Gi alle en konto for statistikk på tvers av år, eller legg til gjester med bare et navn.
- **Lyst og mørkt.** Brusene vises som figurer i sin egen farge og emballasje, på mobil og desktop.
- **Smakingen hjemme i Home Assistant.** Vis dagens brus med bilde, hvem som leder og hele smaksplanen som kalender på dashbordet.

Alt lagres lokalt i én SQLite-database i appen og blir med i Home Assistant-sikkerhetskopien.

## Kom i gang

1. Legg til `https://github.com/cskogstrand/julebrus-test` under **Innstillinger → Apper → Installer app → ⋮ → Repositorier**, eller bruk [Legg til Brusklubben i Home Assistant](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fcskogstrand%2Fjulebrus-test).
2. Velg **Brusklubben → Installer → Start**.
3. Åpne fanen **Logg** og kopier oppsettsnøkkelen.
4. Velg **Åpne webgrensesnitt**, opprett administratoren og lag den første kalenderen med **Ny kalender**.

Deltakerne på samme nett åpner `http://<HA-vert>:3000` på mobilen. Appen kjører på AMD64 og ARM64.

## Rundt bordet

Mobilen viser dagens luke, snittet og poengene fra alle rundt bordet.

![Kalenderen og dagens luke på mobil, med poeng fra fire deltakere](https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/mobil.png)

## Hvem vant?

![Resultatliste med plassering, smak, konsistens, julescore og snitt for hver brus](https://raw.githubusercontent.com/cskogstrand/julebrus-test/main/docs/images/resultater.png)

## Les mer

| Veiledning | Innhold |
| --- | --- |
| [Bruk og administrasjon](https://github.com/cskogstrand/julebrus-test/blob/main/docs/bruk.md) | Lag en kalender, legg inn bruser og deltakere, hemmelige luker, kontoer, eksport og import |
| [Home Assistant og lese-API](https://github.com/cskogstrand/julebrus-test/blob/main/docs/home-assistant.md) | API-nøkler, REST-sensorer, smaksplanen som kalender og dagens brus med bilde |
| [Drift og utvikling](https://github.com/cskogstrand/julebrus-test/blob/main/docs/utvikling.md) | Kjør uten Home Assistant, HTTPS-proxy, sikkerhetskopi, tester og publisering |
| [Appdokumentasjon](https://github.com/cskogstrand/julebrus-test/blob/main/DOCS.md) | Nettverk og sikkerhetskopi i Home Assistant |
