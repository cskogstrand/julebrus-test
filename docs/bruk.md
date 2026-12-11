# Bruk og administrasjon

## Fra ny kalender til første poeng

Appen har to nivåer. **Kalendere** viser alle testene du har tilgang til. Konto og administrasjon ligger i menyen øverst til høyre. Inne i en kalender finner du fanene **Kalender**, **Resultater**, **Deltakere** og, for testlederen, **Oppsett**.

1. Administratoren oppretter kontoer under **Administrasjon** for dem som skal logge inn. Hver innlogget bruker kan lage en kalender med **Ny kalender** og blir testleder og deltaker i den.
2. Under **Oppsett → Bruser** står hver dato i perioden som en rad. Velg merke og navn nedover, eller lim inn en liste med én brus per linje. Farge, sukker, emballasje og bilde vises i tabellen, men settes i dialogen **Ny brus …** eller av en administrator med **Rediger** på raden. Bildet legges til produktets bilder, og luken viser det. En luke uten eget bilde viser produktbildet, som er det nyeste bildet av produktet. Har luken et eget bilde mens produktet har et nyere, får bildet et lite klokkemerke. Trykk på bildet for å bla i alle bildene av produktet. Flytt en brus til en annen dato med pilene eller ved å dra raden. En dato som allerede har en brus, kan få bonusbruser med egne vurderinger. Står samme brus (samme merke, navn, farge, sukker og emballasje) i flere luker, også før endringene er lagret, varsler tabellen om det øverst og på hver av radene, og i navnelisten er en brus som allerede står i en annen luke, grået ut. Ingenting lagres før du trykker **Lagre endringer**, og da lagres enten alle endringene eller ingen. En brus som har fått poeng, er låst til datoen og kan ikke fjernes.
3. Under **Oppsett → Deltakere** legger du til resten av bordet. Velg en konto for personlig statistikk på tvers av kalendere, eller skriv inn et gjestenavn. En gjest kan knyttes til en konto senere med poengene i behold. En deltaker som ikke har gitt poeng, kan fjernes igjen.
4. På dagen åpner deltakerne dagens luke i kalenderen og gir poeng fra mobilen. Testlederen og administratorer kan føre poeng for de andre rundt bordet og gå videre til neste person med **Lagre og neste**. Lagrede poeng er låst for deltakerne: bare testlederen og administratorer kan endre dem. Deltakeren kan fortsatt endre notatet sitt med **Endre notat**. En deltaker som ikke smaker, velger **står over denne brusen** på poengarket. Har deltakeren begynt å fylle inn poeng, er valget sperret, så ingen står over ved et feiltrykk. Testlederen og administratorer kan alltid la noen stå over, og nullstiller da poeng som allerede er lagret.

Hver brus peker på et produkt: merke, navn, farge, sukker og emballasje. Merke og variant velges fra lister over det som er brukt før. Farge, sukker og emballasje følger produktet og vises bare i brustabellen; en administrator endrer dem under **Admin → Produkter**. En brus som ikke står i listene, legges til med **Ny brus …**, som åpner et skjema for alle fem verdiene. Samme fem verdier gir samme produkt, uansett store og små bokstaver, så samme brus kan sammenlignes på tvers av kalendere. En annen emballasje eller farge er et eget produkt. En liste som limes inn, kan være kolonnene Merke, Navn, Farge, Sukker og Emballasje kopiert rett fra et regneark. Ellers deles hver linje i merke og navn. Ved første oppstart etter oppdateringen kobles alle lagrede bruser til produkter, og 2025-arkivet får rettede merkenavn.

Under **Oppsett → Innstillinger** velger testlederen hvor mye deltakerne får se av kommende bruser. Valget heter `reveal` i API-et.

- `hidden` er standard. Kommende bruser er hemmelige til dagen kommer. Deltakerne ser at luken finnes, men ikke hva den inneholder, og kan først gi poeng på dagen.
- `peek` holder lukene lukket til deltakeren selv velger å kikke.
- `open` viser hele kalenderen.

Testlederen og administratorer ser alltid alt. Tester fra før valget fantes har skjulte luker til testlederen endrer det.

Lukt, smak, konsistens og julescore vektes likt på skalaen 0–10. Lukt kom til i 2026. Vurderinger uten lukt, som hele 2025-testen, snittes over de tre andre. Testlederen kan legge til lukt på en tidligere luke med **Endre** for hver deltaker, og **Lagre og neste** går videre til neste deltaker som mangler lukt. Desimaler er tillatt. Når testlederen eller en administrator lagrer samme brus for samme deltaker på nytt, oppdateres den eksisterende vurderingen. Rangeringen bruker gjennomsnittet av innsendte vurderinger per brus. Null teller som en vurdering. En brus kommer på listen med sin første vurdering. Like gjennomsnitt deler plassering.

Under **Deltakere** har hver deltaker sitt eget ark med poengene brus for brus og en egen plassering etter deltakerens poeng. Søk etter brus og sorter på plass, luke, navn, hvert kriterium eller poeng. Gjester er merket **Gjest**; deltakere uten merke har konto.

**Bruser** i topplinjen samler alle bruser med minst én vurdering fra alle kalenderne du har tilgang til, og viser hvordan de står seg mot hverandre. Velg om radene skal være hvert produkt, hvert merke og navn (alle varianter slått sammen) eller hvert merke. Snittene regnes over alle enkeltvurderinger. Du kan søke, filtrere på kalender, merke, farge, sukker, emballasje og minste antall vurderinger, og sortere på hver kolonne. Trykk på en rad for å se hver smaking med lenke til luken. Huk av **Sammenlign** på opptil seks rader for å se poengene deres per kalender i et diagram. Filtre, sortering og valg ligger i lenken, så en delt lenke viser det samme. Bruser som er hemmelige for deg, er ikke med.

Administratoren kan importere 2025-testen under **Administrasjon**. Importen bruker et kontrollert uttrekk av det vedlagte regnearket med 25 datoer, fire navngitte gjester og 100 vurderinger. Gjentatt import åpner samme test.

## Administrasjon

På **Administrasjon** kan en innlogget administrator opprette brukere og flytte smaksdata mellom installasjoner. Siden er delt i fanene **Brukere**, **Brusvalg**, **Produkter** og **Database**, og hver fane har sin egen adresse. Ulagrede endringer i brusvalgene beholdes når du bytter fane.

Under **Database**:

- **Last ned JSON** eksporterer alle tester med deltakere, datoer, bonusbruser, produkter, bilder, vurderinger, kommentarer og hendelseslogg. Filen inneholder brukernavn til kontoer som testene refererer til. Passord, økter og API-nøkler inngår ikke.
- **Importer fil** leser en Brusklubben-eksport på opptil 32 MiB. For å bevare statistikk på tvers av tester, opprett kontoene med samme brukernavn før import. Deltakere uten treff blir gjester med poengene i behold. Ved manglende testleder overtar administratoren som importerer filen. Eldre eksportfiler uten `reveal` importeres med skjulte luker, og bruser i filer uten produkter kobles til produkter på samme måte som ved oppdateringen. Brusbilder i eldre filer flyttes til produktene.
- Import legger til nye tester og hopper over identiske tester. En konflikt, for eksempel samme test-ID med ulike vurderinger, avbryter hele importen. Eksisterende data beholdes.
- **Tøm database** sletter alle tester, brukere, økter og API-nøkler, og setter brusvalgene tilbake til standardlistene. Handlingen krever at du skriver `TØM DATABASE` og bekrefter. Deretter kreves nytt administratoroppsett. Oppsettsnøkkelen finnes i serverloggen eller i `JULEBRUS_SETUP_KEY`. For å gjenopprette hele installasjonen, inkludert kontoer, bruk SQLite-sikkerhetskopien beskrevet i [drift og utvikling](utvikling.md#lagring-og-kontroll).

Under **Brukere** kan administratoren redigere en konto: navn, brukernavn, rolle, profilbilde og nytt passord. Et nytt passord logger brukeren ut overalt, og appen beholder alltid minst én administrator. Hver bruker kan selv endre navn, brukernavn, profilbilde og passord under **Konto**. Et nytt navn gjelder i alle kalendere brukeren deltar i, og profilbilder er ikke med i eksporten.

Under **Brusvalg** styrer administratoren hvilke farger, sukkervalg og emballasjer testlederne kan velge for en brus. En farge har navn og fargekode og gir fargen på brusens figur og poengmerke, en emballasje har en figurform (glassflaske, plastflaske eller boks), og et sukkervalg kan merkes som sukkerfritt. Listene gjelder hele installasjonen og er ikke med i eksporten. En brus beholder verdien sin selv om den fjernes fra listen, til testlederen velger en ny.

Under **Produkter** står alle produktene med hvor mange bruser som bruker hvert av dem. **Rediger** retter merke, navn, farge, sukker og emballasje for alle brusene med produktet. Blir verdiene like som et annet produkt, slås de to sammen. **Gi merket nytt navn** endrer et merke på alle produktene på én gang og er måten å rydde opp i ulike skrivemåter på. Et produkt kan bare slettes når ingen brus bruker det. Under **Bilder** i samme dialog står alle bildene av produktet med hvor de kom fra. **Legg til bilde** og **Ta bilde** gir produktet et bilde med dagens dato, som dermed blir produktbildet. **Slett** fjerner et bilde for godt, og luker som viste det, viser produktbildet i stedet.
