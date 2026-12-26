# Forenkling av Brusklubben

Status: **venter på godkjenning**. Ingen appkode er endret.

Planen bygger på tolv analyser: én per hovedoppgave, én for struktur og én for språk. Appen er prøvd med fiktive data, mest på mobilbredde i et nettleservindu. Ekte mobil, Safari, kamera og Home Assistant er ikke prøvd. Tall for «etter» er regnet ut, ikke målt. Faktisk bruk er ukjent, og det usikre er merket **(usikker)**.

## Kort sagt

1. **Neste brus står klar.** Kalenderen viser hva som gjenstår, og etter lagring er det ett trykk til neste brus.
2. **Feiltasting kan rettes.** Halve poeng blir enklere, og egne poeng kan endres til hele bordet er ferdig.
3. **Færre steder.** Deltakere får to faner i stedet for tre. Forside og fanen Deltakere forsvinner, for innholdet finnes andre steder.
4. **Testlederen klarer seg selv.** Feil farge, navn eller bilde kan rettes uten administrator.
5. **Ett ord per ting.** «Test», «produkt» og «vurdering» forsvinner fra skjermen.

## Dette må du avgjøre

«Godkjent» betyr at du sier ja til anbefalingen på alle ti. Skriv ellers numrene du vil ha annerledes.

| # | Spørsmål | Anbefaling | Hvorfor du må velge |
| --- | --- | --- | --- |
| 1 | Når skal poengene låses? | Når hele bordet er ferdig med brusen, ikke ved lagring. Andres poeng er skjult fram til da, så ingen kan tilpasse seg. Den som lagrer sist, låser med en gang. | **Endrer noe du har godkjent.** |
| 2 | Hva skal øverste kort vise når dere ligger etter? | Den eldste brusen du mangler. Dagens brus står i listen rett under. | I dag viser kortet alltid dagens brus. |
| 3 | Når kåres vinneren? | Når ingen bruser mangler poeng. Til da står det «Leder nå». Testlederen får knappen «Avslutt kalenderen», som lar de som mangler, stå over resten. | Knappen er ny. Uten den får dere aldri en vinner hvis en brus aldri blir smakt. |
| 4 | Kan Forside fjernes? | Ja. Navnet i toppen går til lukene. | Siden ble laget som egen funksjon. Stort bilde, samlet snitt og plass 4–5 i kortform forsvinner. |
| 5 | Kan fanen Deltakere fjernes? | Ja. Poeng per person ligger i Resultater, og testlederen styrer listen i Oppsett. | Egne poeng koster ett trykk mer. Oversikten over snitt og favoritt per person forsvinner, men tallene står på hver persons ark. |
| 6 | Skal testlederen kunne rette navn, farge, sukker, emballasje og bilde? | Ja. Brukes brusen også i en kalender testlederen ikke styrer, gjelder rettingen bare egen kalender. | **Ny rettighet.** |
| 7 | Hvordan skal nye personer få konto? | Er testlederen også administrator, lages kontoen rett fra «Legg til deltaker», og innloggingen kan kopieres. | Alternativet er en engangslenke som alle testledere kan dele. Den er enklere for den nye, men endrer sikkerheten og er mer å bygge. |
| 8 | Kan API-nøkler og Home Assistant flyttes fra Konto til Admin? | Ja. Gamle nøkler virker som før. Har en vanlig konto en nøkkel, kan den fortsatt slettes på Konto. | Testledere som ikke er administrator, kan ikke lenger lage nøkler i appen. **(usikker)** |
| 9 | Kan diagrammet og fem av sju filtre på Bruser fjernes? | Ja. Tabellen vises med en gang, og Søk og Kalender blir igjen. Gamle filterlenker virker. | Sier du nei til å fjerne sukkerfilteret, beholder vi det. **(usikker)** |
| 10 | Kan «Åpen kalender» fjernes for nye kalendere? | Ja. Det blir ett av/på-valg: «La deltakerne tjuvtitte». | Kalendere som alt er åpne, og API-et, beholder verdien. |

## Struktur

| Sted | Før | Etter | Hvorfor |
| --- | --- | --- | --- |
| Start | Kalenderen som pågår, ellers listen | Som før, men også en avsluttet kalender der bruser mangler poeng | I dag havner alle i listen dagen etter siste luke |
| Navnet i toppen | Forside | Lukene | Én forside |
| Faner, deltaker | Kalender, Resultater, Deltakere | **Luker, Resultater** | Smake og se resultatet |
| Faner, testleder | Kalender, Resultater, Deltakere, Oppsett | **Luker, Resultater, Oppsett** | «Deltakere» finnes ett sted |
| Oppsett | Bruser, Deltakere, Innstillinger | Samme, med Aktivitet og «Vis som deltaker» under Innstillinger | Alt testlederen styrer, på ett sted |
| Hovedmeny | Kalendere, Bruser | Kalendere, **Alle bruser** | «Bruser» er også en fane i Oppsett |
| Konto | Profil, Dine poeng, passord, API-nøkler, Home Assistant | Profil, passord, utseende, legg til på hjemskjerm | Bare det som er ditt eget |
| Admin | Brukere, Brusvalg, Produkter, Database | **Kontoer, Brusregister, Home Assistant, Data** | Farger og andre valglister ligger lukket i Brusregister |

| Antall skjermer | Før | Etter |
| --- | --- | --- |
| Deltaker | 13 | 11 |
| Testleder | 17 | 14 |
| Administrator | 21 | 18 |

**Gamle lenker:** `…/forside` går til lukene. `…/deltakere` går til poeng per deltaker, og `…/deltakere/<person>` virker som før. `#/admin/brusvalg` går til Brusregister. `…/oppsett?dato=` åpner Oppsett med dialogen for den luken. Alle andre ruter og filterlenker virker som før. Lenker huskes også gjennom innlogging, det gjør de ikke i dag. Lese-API-et endres ikke.

## Oppgaver

Trykk på mobil. Skriving teller ikke som trykk.

| # | Oppgave | Før | Etter | Viktigste endring |
| --- | --- | --- | --- | --- |
| 1 | Gi egne poeng | 6 trykk, 2 skjermbytter | 6, 2 | Allerede kort. Halvt poeng etter tallet: +2 → +1 trykk |
| 1b | Rette egne poeng | Kan ikke | 4 | Se spørsmål 1 |
| 2 | Ta igjen seks bruser | 46 trykk, 17 bytter, 6 valg av luke | 36, 12, 0 | «Neste: 10 Nordlys» |
| 3 | Se hvem som mangler på seks uferdige bruser | 7 trykk og rulling | 0 | Navnene står i øverste kort |
| 4 | Se hele resultatet i en avsluttet kalender | 3 trykk, første rad ca. 900 px ned | 3, ca. 200 px | Pallen vises bare på Luker |
| 5 | Lage kalender med innlimt liste | 10 trykk, 5 valg | 6, 1 | Navn og datoer er foreslått, og en feil er rettet |
| 5b | Legge inn 24 bruser én og én | 127 trykk | ca. 52 | Én brusliste i stedet for merke og navn hver for seg |
| 6 | Få med én ny person | 9 trykk, 5 felt | ca. 6, 3 | Gjelder når testlederen også er administrator |
| 7 | Gi egne poeng og føre for to gjester | 17 trykk, 4 valg | 16, 0 | «Lagre og neste» går bare til gjester uten konto |
| 8 | Rette farge som testleder | 9 trykk og skriving | 3 | Samme dialog for testleder og administrator |
| 8b | Flytte en brus fem dager | 8 trykk, flytter fem andre bruser | 5, flytter ingen andre utenom et eventuelt bytte | Velg dag i stedet for piler |
| 9 | Egne poeng for én brus i tre kalendere | 7 trykk, 6 bytter | 3, 1 | Ny kolonne «Du» på Alle bruser |
| 10 | Gi en farge nytt navn på fem bruser | 21 trykk | 6 | Navnet følger med overalt |

### Slik blir det å ta igjen flere bruser

Øverste kort på Luker, når dere ligger etter:

    6 bruser igjen
    [flaske]  Kystbryggeriet Julebrus
              Luke 9 · tirsdag 22. desember
    [ Gi poeng ]
    ------------------------------------
    8   Fjellbrus     Mangler Kari
    10  Nordlys       Ingen har smakt
    13  Elvebakken    I dag

Etter lagring:

    Mens noen mangler               Når alle er ferdige
    Venter på Ola og Bestemor       6,5 · 2. plass av 10 bruser
    [ Neste: 10 Nordlys ] svak      [ Neste: 10 Nordlys ] hovedknapp

- Knappen blir tydelig på alle mobilene samtidig. Slik holder bordet følge uten en egen modus.
- Én som er borte, stopper ikke resten.
- Ligger dere ikke etter, er kortet som i dag.
- Med mange bruser igjen viser listen de fem første og «Vis alle».
- Vurdert og valgt bort: en felles smaking som testlederen styrer (ny modus, stopper hvis testlederen går), og å hoppe rett til neste brus ved lagring (da går folk glipp av snittet).

## Funksjoner

### Fjern

| Funksjon | Grunn |
| --- | --- |
| Forside | Kopi av andre skjermer (spørsmål 4) |
| Pallen i Resultater | Samme pall som på Luker |
| Søk i Resultater og på deltakerens ark | Rundt 25 rader. Søket i toppen finner også brus |
| ½ som må trykkes før tallet | Gir feil poeng på neste kriterium. Blir «+½» på raden etterpå |
| Personvelgeren øverst i poengarket | Samme liste som «Rundt bordet» under |
| «Rundt bordet» under poengarket, for deltakere | Vises allerede på Luker og i luken |
| Pilene for å flytte bruser | Erstattes av valg av dag |
| «Dine poeng» på Konto | Erstattes av «Du» på Alle bruser. Snitt på tvers av år står fortsatt på eget ark |
| Diagram, kolonnen Utvikling og fem filtre på Alle bruser | Lite å lese med få kalendere (spørsmål 9) **(usikker)** |
| «Importer 2025-arkivet» i Admin | Finnes når appen er tom **(usikker)** |
| «Logg ut» på Konto | Finnes i menyen |

### Slå sammen

| Funksjon | Til |
| --- | --- |
| Fanen Deltakere og «Per deltaker» | «Per deltaker» i Resultater, med din egen kolonne først |
| Testlederens og administratorens «Rediger brus» | Én dialog med bilde, navn, farge, sukker, emballasje, dag og «Bytt til en annen brus» |
| Merke og navn når kalenderen fylles | Én liste gruppert etter merke |
| Gjest og konto når deltakere legges til | Ett skjema |
| Brusvalg og Produkter | Brusregister |
| API-nøkler og Home Assistant | Én side i Admin |
| Produkt / Merke og navn / Merke på Alle bruser | Bruser / Merker |

### Flytt eller skjul

| Funksjon | Hvor |
| --- | --- |
| Aktivitet | Oppsett → Innstillinger, lukket **(usikker)** |
| «Vis som deltaker» | Oppsett → Innstillinger |
| Hva deltakerne får se | Bort fra Ny kalender. «Hemmelig til dagen» er standard og endres i Innstillinger |
| Utseende, legg til på hjemskjerm | Konto |
| Farge-, sukker- og emballasjelistene | Lukket del i Brusregister |
| Snitt for hele kalenderen | Under listen i Resultater |
| Bruser uten plass i Resultater | Egen del under listen: «Mangler poeng» |

### Behold
Startadressen rett til kalenderen, luker som åpner poengarket, automatisk hopp til neste kriterium, skjulte poeng til bordet er ferdig, «Står over», bonusbrus, bildevisningen, innliming av liste, føring for andre, sortering på desktop, søket i toppen, og sikringen rundt å slette alle data.

## Feil som rettes samtidig

Alle er sett i appen av minst én økt. Årsaken er kontrollert i koden der det er merket med ✓.

| Feil | Følge |
| --- | --- |
| ✓ En ny deltaker låser alle ferdige bruser igjen | Hele stillingen forsvinner. Den nye skal stå over bruser de andre er ferdige med |
| ✓ Ny kalender ender med «Fant ikke kalenderen» | Kalenderen er laget, men det ser ut som det feilet |
| ✓ Testlederen kan overskrive poeng deltakeren nettopp ga selv | Poeng og notat blir borte uten varsel |
| ✓ Bytte av brus tar med bildet av den gamle | Feil bilde, som testlederen ikke kan fjerne |
| Bytte av brus med poeng spør ikke | Den nye brusen arver poengene |
| ✓ «Endre poeng» åpner et låst ark | Knappen lover noe som ikke går |
| ✓ Krysset på poengarket og flere skjemaer kaster endringer uten å spørre | Tapte tall og innstillinger |
| ✓ Lenker glemmes ved innlogging | Delte lenker og dashbord ender på feil side |
| Delt tredjeplass vises ikke i topp 3 | En brus mangler |
| ✓ En test bruker en dato som er passert | `npm test` og `./deploy.sh` feiler, også på `main`. Rettes først |

## Ordliste

| Gammelt ord | Nytt ord | Hvorfor |
| --- | --- | --- |
| test, testperiode | kalender, datoene | «Test» høres ut som en prøve av appen. «Testleder» beholdes |
| Kalender (fanen) | Luker | «Kalender» er hele kalenderen |
| Bruser (hovedmenyen) | Alle bruser | «Bruser» er også en fane i Oppsett |
| produkt, produktbilde | brus, nyeste bilde | Internt navn |
| Produkter, Brusvalg (faner i Admin) | Brusregister | Ett sted for bruser på tvers av kalendere |
| variant | utgave | Samme brus med annen farge, sukker eller emballasje |
| vurdering, smaking, avgitt | har gitt poeng | Flere ord for det samme |
| poeng (om et gjennomsnitt) | snitt | Poeng er det én person gir |
| venter (om en person) | mangler | «Lars venter» kan leses som at Lars venter på de andre |
| bruker, brukerkonto, profil | konto | «Brukernavn» beholdes |
| rediger, administrer, gi nytt navn | endre | Tre ord for det samme |
| nullstill (poeng) | slett poengene | 0 er en gyldig poengsum |
| nullstill (filter) | fjern filtrene | Samme ord skal ikke gjøre to ting |
| angre, forkast (ulagret) | forkast endringene | Ett ord. «Angre» brukes bare om noe som er gjort |
| tilbakekall | slett nøkkelen | Den er borte for godt |
| ordinær brus | vanlig brus | Vanlig ord |
| duplikat | dobbelt | Vanlig ord |
| kommentar | notat | Appen sier «notat» ellers |
| eksporter, importer | last ned, hent inn | Sier hva som skjer |
| Database, JSON, MiB | Data, fil, MB | Fagord |
| sukker «Ja» / «Nei» | Med sukker / Sukkerfri | «Rød · Ja · Glassflaske» gir ingen mening |

**Beholdes:** testleder, deltaker, gjest, luke, bonusbrus, står over, tjuvtitte, konsistens og julescore. Språkøkten foreslo «julestemning», men julescore er deres eget ord. Tekst fra lese-API-et endres ikke, for automasjoner kan bruke den.

## De ti viktigste tekstendringene

| # | Sted | Før | Etter |
| --- | --- | --- | --- |
| 1 | Pallen, når bruser mangler poeng | Vinneren er kåret | Tindebrus leder. 4 bruser mangler poeng, så vinneren kan endre seg |
| 2 | Luken, når noen mangler | Snittet vises når alle har gitt poeng | Venter på Ola og Bestemor. Poengene vises når alle er ferdige |
| 3 | Kortet, etter at poengene er låst | Endre poeng | Endre notat |
| 4 | Poengarket, over Lagre | (ingenting) | Du kan endre poengene til alle er ferdige |
| 5 | Poengarket, på egen mobil | Kari gir poeng / Kari står over denne brusen | Dine poeng / Jeg smaker ikke denne |
| 6 | Tom stilling | Stillingen kommer med første poeng | Stillingen kommer når alle har gitt poeng til den første brusen |
| 7 | Innlogget uten kalender | Lag familiens første kalender | Du er ikke med i noen kalender ennå. Be testlederen legge deg til |
| 8 | Innlogging | Kontoer opprettes av en administrator | Glemt passordet, eller mangler du konto? Spør den som styrer appen |
| 9 | Last ned kalendere | Last ned alle kalendere med … Passord og API-nøkler er utelatt | Filen har kalendere, bruser, bilder og poeng. Den har ikke kontoer, profilbilder eller valglister |
| 10 | Slette alle data | Ta en eksport først hvis du vil beholde noe | Du kan laste ned kalenderne først, men ikke kontoene |

Tekst 4 forutsetter ja på spørsmål 1. Ved nei blir den «Poengene låses når du lagrer».

## Ikke med i planen

Dette dukket opp, men er nye funksjoner eller egne saker. Si fra hvis du vil ha noe med.

- **Skjulte poeng sendes til mobilen.** Appen skjuler andres poeng på skjermen, men serveren sender dem. Den som kan lete i nettleseren, kan se dem.
- Slette en kalender, fjerne en konto, og koble en gjest fra feil konto. Ingen av delene går i dag.
- Tolv feil passord stenger alle på samme nettadresse ute i 15 minutter. Det kan ramme hele familien bak en proxy.
- Første luke i en kalender som starter midt i en måned, får datoen som nummer.

## Gjennomføring

Alt skjer på branchen `forenkling`. Bygg og tester kjøres etter hvert steg, med én commit per steg og skjerm. Ingenting går til `main` før du sier ja.

| Steg | Innhold | Hvem |
| --- | --- | --- |
| 1a | Testen med passert dato, feil i server og felles kode, felles regler for «igjen», «ferdig» og «neste» | Én økt |
| 1b | Meny, faner, ruter og videresending. `/impeccable shape` for å ta igjen bruser | Én økt |
| 2 | Skjermene, med `/impeccable distill`: Luker og luken · Resultater og Alle bruser · Oppsett og brusdialogen · Konto og Admin | Fire økter, hver med sine filer |
| 3 | Språk etter ordlisten, med `/impeccable clarify`. Dokumentasjonen følger med | Én økt |
| 4 | Nye økter prøver hovedoppgavene uten å ha sett planen | Leses av lead, maks én ekstra runde |

Alle økter som endrer UI, bruker også `ui-ux-pro-max`. Det visuelle uttrykket i `DESIGN.md` står fast.
