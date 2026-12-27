# Bruk og administrasjon

## Finn fram

Appen åpner kalenderen som pågår. Navnet på kalenderen står øverst. Fanene er rett under, og på mobil nederst på skjermen:

- **Luker** viser hva du skal gjøre nå, alle lukene og stillingen. Når alle er ferdige med dagens brus, ser du plassen, snittet og når neste luke åpner.
- **Resultater** viser stillingen og poengene til hver deltaker.
- **Oppsett** er for testlederen og har **Bruser**, **Deltakere** og **Innstillinger**.

I en luke som er åpnet, viser merket på figuren snittet. En blyant betyr at du ikke har gitt poeng, og **+1** at det er en bonusbrus bak luken. De tre beste har medalje. Kalendere med få luker får større luker.

**Kalendere**, **Alle bruser** og **Søk** gjelder alle kalenderne og ligger øverst. **Konto** er i menyen øverst til høyre, og der er også **Admin** for administratorer. På mobil ligger **Kalendere**, **Alle bruser**, **Konto** og **Admin** nederst på skjermen når du er utenfor en kalender. Trykk på merket øverst til venstre for å gå ut av kalenderen, eller velg siden i menyen øverst til høyre.

## Fra ny kalender til første poeng

1. **Lag kalenderen.** Er du administrator og ingen har laget en kalender ennå, står skjemaet rett på **Kalendere**. Ellers velger du **Ny kalender**. Navn og datoer er fylt ut for 1. til 24. desember. Lager du kalenderen etter 1. desember, begynner den i dag, og etter julaften gjelder forslaget neste jul. Du kan endre alt. Handler ikke smakingen om jul, fjerner du krysset for **Gi julescore**. Den som lager kalenderen, blir testleder og første deltaker.
2. **Legg inn brusene.** Se [Bruser](#bruser).
3. **Legg til deltakerne.** Se [Deltakere](#deltakere).
4. **Smak og gi poeng.** Se [Gi poeng](#gi-poeng).

Innloggingen varer i 14 dager og fornyes når appen brukes.

### Bruser

**Oppsett → Bruser** har én rad per luke. Brusen du velger, lagres med en gang.

- Trykk på en tom luke og velg fra listen. Etter hvert valg åpnes neste tomme luke. **Ny brus** legger til en brus som ikke står der.
- **Lim inn liste** tar én brus per linje, eller kolonnene Merke, Navn, Farge, Sukker og Emballasje kopiert fra et regneark. Du ser hva som havner i hver luke før du lagrer. Brus uten ledig luke blir stående i feltet. I en tom kalender er feltet alt åpent og heter **Skriv eller lim inn brusene**.
- **Legg til bonusbrus** gir en luke en brus til, med egne poeng.
- Med mus kan du dra en brus til en annen luke.

Trykk på en brus for å endre den. Blyanten på dagens brus og i luken åpner det samme skjemaet, **Endre brus**. Her kan testlederen:

- rette merke, navn, farge, sukker og emballasje. Rettelsen gjelder også i andre kalendere testlederen styrer, men ikke i andres.
- legge til, bytte eller fjerne bildet
- velge en annen dag. Er luken opptatt, bytter de to brusene plass.
- velge **Bytt til en annen brus**. Er den allerede i kalenderen, bytter de to plass. Bildet følger den gamle brusen.
- velge **Fjern fra luken**. Brusen blir i listen, så den kan brukes igjen.

En brus som har fått poeng, kan ikke flyttes eller fjernes. Bytter du den til en annen, følger poengene med, og appen spør først. Står samme brus i to luker, er begge merket.

Hver brus har merke, navn, farge, sukker og emballasje. Er alle fem like, uansett store og små bokstaver, er det samme brus i alle kalendere. En annen farge eller emballasje er en egen brus. Blir en brus lik en som finnes fra før, spør appen om de skal slås sammen. Får den bare samme merke og navn, spør appen om det er samme brus, og viser hvilke verdier som blir stående. Velg **Behold begge** hvis det er to utgaver. Mangler en brus farge, sukker eller emballasje, kan en administrator fylle det ut i luken.

En luke uten eget bilde viser det nyeste bildet av brusen. Trykk på bildet for å bla i alle.

### Deltakere

**Oppsett → Deltakere** har ett skjema for alle:

- Har personen konto, trykker du på navnet.
- Ellers skriver du navnet og velger **Legg til**. Personen blir gjest, og testlederen gir poeng for gjesten.
- En administrator kan samtidig lage en konto. Appen foreslår brukernavn og passord og viser en ferdig melding med hilsen, adresse, brukernavn og passord. Ta den med deg med **Kopier innloggingen**. Passordet vises bare den gangen.

Heter kontoen det samme som en gjest i kalenderen, spør appen om det er samme person. Svarer du ja, kobles gjesten til kontoen.

En gjest kan få nytt navn eller kobles til en konto senere. Poengene følger med. En ny deltaker står over brusene de andre er ferdige med, så resultatene ikke endres. Testlederen eller en administrator kan trykke **Angre** i luken, så deltakeren kan gi poeng likevel.

**Fjern** tar en deltaker ut av kalenderen. Poengene og notatene deltakeren har gitt, slettes, og stillingen regnes ut på nytt. Appen sier først hvor mange bruser det gjelder. Bruser som bare ventet på denne deltakeren, blir ferdige, så poengene til de andre vises. Det kan ikke angres.

### Innstillinger

Her endrer testlederen navn, datoer og bilde av kalenderen. **Vis som deltaker** viser lukene slik deltakerne ser dem. **Aktivitet** viser hvem som har gjort hva, men aldri poengene til en brus noen fortsatt mangler. Bare testlederen og administratorer ser den.

**La deltakerne tjuvtitte** bestemmer om deltakerne kan åpne en luke før dagen kommer. Valget lagres med en gang og heter `reveal` i API-et:

- `hidden` er standard, når det ikke er krysset av. Deltakerne ser at luken finnes, men ikke hva den inneholder.
- `peek` er valgt når det er krysset av. Lukene er lukket til deltakeren selv velger å tjuvtitte.
- `open` viser hele kalenderen. Det kan ikke lenger velges for nye kalendere, men en kalender som har det, beholder det til krysset fjernes.

**Gi julescore** er på når en kalender lages. Slå det av for smakinger som ikke handler om jul. Da gir alle poeng for lukt, smak og konsistens, og snittet regnes av de tre. Valget lagres med en gang, og kan ikke endres etter at noen har gitt poeng.

**Bare én tier per kategori** er på i nye kalendere og av i kalendere fra før regelen fantes. Da kan hver deltaker gi én tier for lukt, én for smak, én for konsistens og én for julescore, hvis kalenderen har den. Tiere som alt er gitt når du slår det på, blir stående. Se [Gi poeng](#gi-poeng).

**Slett kalenderen** står nederst. Lukene, deltakerne, poengene, notatene, aktiviteten og bildet av kalenderen slettes, og det kan ikke angres. Har noen gitt poeng, må du skrive navnet på kalenderen for å bekrefte. Brusene og bildene av dem blir igjen i registeret, så de kan brukes i andre kalendere. Bildet fra en luke som ikke var åpnet, vises først når dagen kommer. Kontoene blir også igjen. Sensorer i Home Assistant som leser kalenderen, slutter å virke. En administrator kan laste ned kalenderne først under [Admin → Data](#data).

Har noen gitt eller slettet poeng mens spørsmålet om å slette en kalender eller fjerne en deltaker står åpent, stopper appen og viser det nye tallet før du kan prøve igjen.

Testlederen og administratorer ser alltid alt. Deltakerne kan først gi poeng på dagen.

## Gi poeng

Alle gir poeng fra 0 til 10 for lukt, smak, konsistens og julescore. Har testlederen slått av [julescore](#innstillinger), er det bare de tre første. **+½** legger til et halvt poeng. **Legg til notat** er for det du likte, og det som trakk ned. Til du har gitt dine første poeng, står det en kort forklaring til hver kategori.

Lukkes appen før du har lagret, ligger poengene og notatet på enheten i opptil en uke. De hentes fram når du åpner arket igjen. Forkaster du dem eller logger ut, blir de borte.

- **Dine egne poeng** kan du endre til alle rundt bordet er ferdige. Da låses de, og du kan bare endre notatet. Testlederen og administratorer kan alltid rette poeng. Øverst på arket står det når du endrer poeng som er lagret.
- **Andres poeng** er skjult til alle er ferdige. Imens ser du hvem dere venter på.
- **Bare én tier per kategori:** har du alt gitt tieren din for smak til en annen brus, spør appen når du velger 10. **Flytt tieren hit** gir den andre brusen 9,5, eller et lavere tall du velger. **Endre** under kategorien lar deg velge et nytt tall før du lagrer. **Velg et annet tall** lar alt være som før. Ingenting endres før du trykker **Lagre**, og begge brusene lagres samtidig. Spør appen først når du lagrer, heter knappen **Flytt tieren og lagre**. Du kan flytte tieren selv om alle er ferdige med den andre brusen, men da kan du ikke sette poengene opp igjen selv. Er alle ferdige med den andre brusen, står det gamle og det nye tallet i **Aktivitet**. Ellers står det bare at poengene er endret. Sletter du poengene eller står over, er tieren ledig igjen.
- **Jeg smaker ikke denne** gjør at du står over brusen. Du kan velge det så lenge du kan endre poengene dine. Har du lagret poeng, spør appen først, for de blir slettet. **Angre** tar deg med igjen, helt til alle er ferdige med brusen. Etterpå må testlederen eller en administrator gjøre det. Er du den siste som mangler, spør appen først.
- **De siste poengene:** Når testlederen eller en administrator lagrer poengene til den siste som mangler, spør appen først, for da vises poengene for alle.
- **Neste** går rett til neste brus du mangler. Knappen blir rød når alle er ferdige med brusen dere smaker.

Testlederen kan gi poeng for alle. Trykk **Gi poeng** ved navnet under **Rundt bordet** i luken, eller på navnet i listen under et åpent ark. **Lagre** går alltid tilbake til luken.

Har noen andre lagret poeng for samme person mens arket var åpent, sier appen fra og viser det som er lagret. Du velger selv om du vil beholde det eller lagre det du har ført.

Ligger dere etter, viser **Luker** hvor mange bruser som er igjen, hvor mange av dem du mangler, den eldste av dem, og hvem som mangler på de andre. Mangler du ingen, står det **Du er ferdig**, og hvor mange bruser som venter på andre.

**Kalendere** viser hvor mange bruser du mangler i hver kalender.

## Resultater

Snittet er gjennomsnittet av poengene for kategoriene i kalenderen, og alle deltakere teller likt. En kalender uten julescore viser den heller ikke i resultatene. Null teller som poeng. En brus får plass i stillingen når alle rundt bordet er ferdige med den, og de som står over, regnes som ferdige. Likt snitt avgjøres av hvem som har høyest snitt for smak, så julescore hvis kalenderen har den, så konsistens og til slutt lukt. Er brusene like på alt, deler de plassen. Har en av dem ingen poeng for lukt, teller ikke lukt. Under navnet står det hva som skilte dem, for eksempel **Foran på smak**. **Foran på desimalene** betyr at snittene bare ser like ut fordi de er avrundet. Lukt kom til i 2026. Eldre poeng uten lukt er snittet av de andre, og testlederen kan legge til lukt med **Endre poeng**.

- **Stilling** viser bruser med plass. Et kriterium ingen har gitt poeng for, vises ikke. **Mangler poeng** under viser resten, og hvem dere venter på.
- **Per deltaker** viser hva hver deltaker ga hver brus. Trykk på et navn for å se poengene til én deltaker.

Vinneren kåres når siste luke er åpnet og ingen bruser mangler poeng. Fram til da står det hvem som leder. Er førsteplassen delt når alle er ferdige, kan testlederen eller en administrator trykke **Velg vinneren** øverst på **Luker**, og **Angre valget av vinner** etterpå. Valget gjelder så lenge brusen fortsatt deler førsteplassen. Det påvirker ikke en deltakers egne plasser eller **Alle bruser**. Blir noen bruser aldri smakt, kan testlederen velge **Avslutt kalenderen**. Da står alle som mangler, over brusene, og vinneren vises øverst på **Luker**. Under **Kalendere** er en kalender merket **Mangler poeng** når siste dag er passert og noen fortsatt mangler, og **Avsluttet** først når alle er ferdige.

## Alle bruser

**Alle bruser** samler brusene fra alle kalenderne du er med i. En brus kommer hit når alle rundt bordet er ferdige med den. Vis **Bruser** eller **Merker**, søk, velg kalendere og sorter. Plassen er den samme når du søker, og likt snitt avgjøres på samme måte som i en kalender. Så lenge listen står etter plass og du ikke søker, står de tre beste øverst som figurer. **Smakt i** viser antall kalendere for bruser som er smakt i flere enn én. Et kriterium ingen av brusene har poeng for, vises ikke. Snittet for julescore regnes bare av kalenderne som har den, og er tomt for bruser som bare er smakt i kalendere uten. **Du** er ditt eget snitt. Trykk på en rad for å se hver kalender, med lenke til luken.

Huk av under **Sammenlign** på to til seks rader for å se snittene deres side om side, kalender for kalender. Søk, valg og sortering ligger i adressen, så en delt lenke viser det samme. Eldre lenker med filter på merke, farge, sukker eller emballasje virker fortsatt.

## Konto

Under **Konto** endrer du navn, brukernavn, profilbilde, passord og utseende (lyst, mørkt eller som enheten). Et nytt navn gjelder i alle kalendere du er med i. Et nytt passord logger deg ut på de andre enhetene. Under **På mobilen** legger du appen på hjemskjermen, og på mobil og nettbrett kan tipset om det også stå nederst på **Luker**. API-nøkler lages i [Admin → Home Assistant](#home-assistant). Har du en gammel nøkkel uten å være administrator, kan du slette den her.

## Admin

Nederst på alle fanene står knappen **Spander en julebrus**, som går til Ko-fi. Der kan du støtte utviklingen. Det er frivillig og låser ikke opp noe. Siden åpnes i en ny fane, og bare administratorer ser knappen.

### Kontoer

Lag kontoer, og endre navn, brukernavn, rolle, bilde og passord. Et nytt passord logger kontoen ut overalt. Det er alltid minst én administrator.

**Endre → Slett kontoen** fjerner en konto for godt. Personen blir logget ut, men står igjen i kalenderne som gjest med samme navn og poeng. Du blir testleder for kalenderne kontoen styrte, og API-nøklene til kontoen slutter å virke. Din egen konto kan du ikke slette.

### Brusregister

Her er alle brusene, med hvor mange luker hver av dem er i.

- **Endre** retter brusen i alle kalendere og viser alle bildene av den. Blir den lik en annen brus, spør appen om de skal slås sammen. Finnes det flere bruser med samme merke og navn, kan du slå dem sammen her. Den du slår sammen med, beholder verdiene sine, og det som er ukjent, fylles ut fra den andre.
- **Endre navn på et merke** endrer merket på alle brusene på én gang. Bruk det når samme merke er skrevet på flere måter.
- **Slett** finnes bare for bruser som ikke er i noen luke.
- **Farger, sukker og emballasje** er listene testlederen velger fra. Gir du en farge et nytt navn, følger brusene med. Det samme gjelder sukker og emballasje. Fjerner du et valg, beholder brusene det til noen endrer dem.

### Home Assistant

Her er adressen til kalenderen, API-nøklene og oppsettet for sensorer. Se [Home Assistant og lese-API](home-assistant.md).

### Data

- **Last ned kalenderne** gir en fil med kalendere, deltakere med brukernavn, bruser, bilder, poeng, notater og aktivitet. Kontoer, passord, profilbilder, API-nøkler og valglister er ikke med.
- **Hent inn kalendere** leser en slik fil på opptil 64 MB. Lag kontoene med samme brukernavn først, ellers blir deltakerne gjester. Poengene er med uansett. Mangler testlederen, blir du testleder. Kalendere som er like, hoppes over. Er en av dem endret her, hentes ingenting inn. Eldre filer virker også.
- **Slett alt** sletter kalendere, poeng, bruser, kontoer og API-nøkler, og setter valglistene tilbake til standard. Skriv `SLETT ALT` for å bekrefte. Etterpå setter du opp appen på nytt med oppsettsnøkkelen, som står i loggen eller i `JULEBRUS_SETUP_KEY`.

Filen har ikke kontoer. For å ta vare på alt, bruk sikkerhetskopien i [drift](drift.md#sikkerhetskopi).
