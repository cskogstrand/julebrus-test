# Brusklubben

Planlegg julebrussmakingen i kalenderen, gi poeng for smak, konsistens og julescore, og følg stillingen på mobil eller desktop. Appen bruker React og TypeScript. Node.js lagrer vurderingene fra alle enhetene i én SQLite-database.

## Installer som Home Assistant-app

I Home Assistant OS 2026.11 åpner du **Innstillinger → Apper → Installer app → ⋮ → Repositorier** og legger til `https://github.com/cskogstrand/julebrus-test`. Du kan også bruke [Legg til Brusklubben i Home Assistant](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fcskogstrand%2Fjulebrus-test).

Velg **Brusklubben → Installer → Start**. Hent oppsettsnøkkelen fra apploggen og velg **Åpne webgrensesnitt** for å opprette første administrator. Standardporten er 3000. Appen støtter AMD64 og ARM64. Se [appdokumentasjonen](DOCS.md) for nettverk og sikkerhetskopi.

### Publiser en appversjon

Kjør `npm ci` med Node.js 24.12 eller nyere. Fra en ren `main` med ferdig committede endringer kjører du én av kommandoene nedenfor. Du trenger Docker, Python 3 og en innlogget GitHub CLI.

```sh
./deploy.sh        # patch, f.eks. 0.1.0 → 0.1.1
./deploy.sh minor  # f.eks. 0.1.0 → 0.2.0
./deploy.sh major  # f.eks. 0.1.0 → 1.0.0
```

Skriptet oppdaterer `VERSION`, tester appen og Docker-imaget, pusher `main`, venter på GitHub Actions og henter den publiserte versjonen. Alle lokale commits på `main` inngår i pushen. `npm run deploy -- minor` fungerer også.

Før første release bygger Supervisor versjon 0.1.0 fra kildekoden. Deretter hentes ferdigbygde images fra `ghcr.io/cskogstrand/julebrus-test:<versjon>`. Actions tester begge arkitekturer og kontrollerer at de kan lastes ned anonymt før den oppdaterer `config.yaml` og `CHANGELOG.md`. Senere utgivelser blir tilgjengelige som oppdateringer i Home Assistant.

Repoet må være offentlig for denne publiseringsflyten. Ved første push til GHCR må også pakken settes til **Public** under GitHub **Packages → julebrus-test → Package settings**. Hvis kontrollen av anonym tilgang feiler, velg **Re-run failed jobs** på samme kjøring. Når kjøringen er ferdig, hent `main` med `git pull --ff-only origin main`. Repoets grenregler må tillate at GitHub Actions pusher versjon og endringslogg til `main`. Se Home Assistants veiledninger for [app-repoer](https://contributors.home-assistant.io/apps/guides/repository/) og [publisering](https://contributors.home-assistant.io/apps/guides/publishing/).

## Start lokalt

Bruk Node.js 24.12 eller nyere. Kjør fra prosjektmappen.

```sh
npm ci
npm run dev
```

Åpne appen på adressen Vite skriver i terminalen, vanligvis [localhost:5173](http://localhost:5173). Ved første oppstart skriver API-serveren en **oppsettsnøkkel** i samme terminal. Bruk nøkkelen for å opprette første administrator i appen. For en fast nøkkel ved installasjon kan du sette miljøvariabelen `JULEBRUS_SETUP_KEY` før oppstart.

For å kjøre den ferdigbygde appen og API-et på én port bruker du følgende etter `npm ci`.

```sh
npm run build
npm start
```

Åpne [localhost:3000](http://localhost:3000). Standard lytteadresse er `127.0.0.1`. For å prøve appen fra telefonen på det lokale nettet kan du starte den ferdigbygde appen med `HOST=0.0.0.0 npm start` og åpne `http://<serverens-lokal-IP>:3000` på telefonen. `PORT` styrer API-porten og porten til den ferdigbygde appen.

Ved drift bak en HTTPS-proxy peker du proxyen til Node-serveren og setter `PUBLIC_ORIGIN` til appens offentlige adresse, for eksempel `https://brus.eksempel.no`, uten avsluttende skråstrek. Dette aktiverer også Secure på innloggingskapselen. Du kan sette `COOKIE_SECURE=true` direkte når proxyen beholder Host-headeren. Bruk HTTPS når trafikken går over et ubeskyttet nett.

## Fra ny kalender til første poeng

Appen har to nivåer. **Kalendere** viser alle testene du har tilgang til. Konto og administrasjon ligger i menyen øverst til høyre. Inne i en kalender finner du fanene **Kalender**, **Resultater**, **Deltakere** og, for testlederen, **Oppsett**.

1. Administratoren oppretter kontoer under **Administrasjon** for dem som skal logge inn. Hver innlogget bruker kan lage en kalender med **Ny kalender** og blir testleder og deltaker i den.
2. Under **Oppsett → Bruser** står hver dato i perioden som en rad. Velg merke og navn nedover, eller lim inn en liste med én brus per linje. Farge, sukker, emballasje og bilde settes i samme tabell. Flytt en brus til en annen dato med pilene eller ved å dra raden. En dato som allerede har en brus, kan få bonusbruser med egne vurderinger. Ingenting lagres før du trykker **Lagre endringer**, og da lagres enten alle endringene eller ingen. En brus som har fått poeng, er låst til datoen og kan ikke fjernes.
3. Under **Oppsett → Deltakere** legger du til resten av bordet. Velg en konto for personlig statistikk på tvers av kalendere, eller skriv inn et gjestenavn. En gjest kan knyttes til en konto senere med poengene i behold. En deltaker som ikke har gitt poeng, kan fjernes igjen.
4. På dagen åpner deltakerne dagens luke i kalenderen og gir poeng fra mobilen. Testlederen og administratorer kan føre og rette poeng for de andre rundt bordet og gå videre til neste person med **Lagre og neste**.

Hver brus peker på et produkt: merke, navn, farge, sukker og emballasje. Merke og navn velges fra lister over det som er brukt før, eller med **Nytt merke …** og **Nytt navn …**. Når du velger et kjent merke og navn, fylles farge, sukker og emballasje inn fra den varianten som er brukt mest, og kan endres etterpå. Samme fem verdier gir samme produkt, uansett store og små bokstaver, så samme brus kan sammenlignes på tvers av kalendere. En annen emballasje eller farge er et eget produkt. En liste som limes inn, kan være kolonnene Merke, Navn, Farge, Sukker og Emballasje kopiert rett fra et regneark. Ellers deles hver linje i merke og navn. Ved første oppstart etter oppdateringen kobles alle lagrede bruser til produkter, og 2025-arkivet får rettede merkenavn.

Under **Oppsett → Innstillinger** velger testlederen hvor mye deltakerne får se av kommende bruser. Valget heter `reveal` i API-et.

- `hidden` er standard. Kommende bruser er hemmelige til dagen kommer. Deltakerne ser at luken finnes, men ikke hva den inneholder, og kan først gi poeng på dagen.
- `peek` holder lukene lukket til deltakeren selv velger å kikke.
- `open` viser hele kalenderen.

Testlederen og administratorer ser alltid alt. Tester fra før valget fantes har skjulte luker til testlederen endrer det.

Smak, konsistens og julescore vektes likt på skalaen 0–10. Desimaler er tillatt. Å lagre samme brus for samme deltaker på nytt oppdaterer den eksisterende vurderingen. Rangeringen bruker gjennomsnittet av innsendte vurderinger per brus. Null teller som en vurdering. En brus kommer på listen med sin første vurdering. Like gjennomsnitt deler plassering.

**Bruser** i topplinjen samler alle bruser med minst én vurdering fra alle kalenderne du har tilgang til, og viser hvordan de står seg mot hverandre. Velg om radene skal være hvert produkt, hvert merke og navn (alle varianter slått sammen) eller hvert merke. Snittene regnes over alle enkeltvurderinger. Du kan søke, filtrere på kalender, merke, farge, sukker, emballasje og minste antall vurderinger, og sortere på hver kolonne. Trykk på en rad for å se hver smaking med lenke til luken. Huk av **Sammenlign** på opptil seks rader for å se poengene deres per kalender i et diagram. Filtre, sortering og valg ligger i lenken, så en delt lenke viser det samme. Bruser som er hemmelige for deg, er ikke med.

Administratoren kan importere 2025-testen under **Administrasjon**. Importen bruker et kontrollert uttrekk av det vedlagte regnearket med 25 datoer, fire navngitte gjester og 100 vurderinger. Gjentatt import åpner samme test.

For å fylle den lokale databasen med 2025-testen fra terminalen, kjør `npm run seed:2025`. Skriptet bruker samme database som serveren og kan kjøres på nytt. På en tom database får den første administratoren eierskap når du fullfører oppsettet. I en eksisterende database blir den tidligst opprettede administratoren eier. Du kan også bruke en separat testdatabase:

```sh
JULEBRUS_DB=data/prove.sqlite npm run seed:2025
JULEBRUS_DB=data/prove.sqlite PORT=3001 npm start
```

## Administrasjon

På **Administrasjon** kan en innlogget administrator opprette brukere og flytte smaksdata mellom installasjoner.

- **Last ned JSON** eksporterer alle tester med deltakere, datoer, bonusbruser, produkter, bilder, vurderinger, kommentarer og hendelseslogg. Filen inneholder brukernavn til kontoer som testene refererer til. Passord, økter og API-nøkler inngår ikke.
- **Importer fil** leser en Brusklubben-eksport på opptil 32 MiB. For å bevare statistikk på tvers av tester, opprett kontoene med samme brukernavn før import. Deltakere uten treff blir gjester med poengene i behold. Ved manglende testleder overtar administratoren som importerer filen. Eldre eksportfiler uten `reveal` importeres med skjulte luker, og bruser i filer uten produkter kobles til produkter på samme måte som ved oppdateringen.
- Import legger til nye tester og hopper over identiske tester. En konflikt, for eksempel samme test-ID med ulike vurderinger, avbryter hele importen. Eksisterende data beholdes.
- **Tøm database** sletter alle tester, brukere, økter og API-nøkler, og setter brusvalgene tilbake til standardlistene. Handlingen krever at du skriver `TØM DATABASE` og bekrefter. Deretter kreves nytt administratoroppsett. Oppsettsnøkkelen finnes i serverloggen eller i `JULEBRUS_SETUP_KEY`. For å gjenopprette hele installasjonen, inkludert kontoer, bruk SQLite-sikkerhetskopien beskrevet nedenfor.

Under **Brukere** kan administratoren redigere en konto: navn, brukernavn, rolle, profilbilde og nytt passord. Et nytt passord logger brukeren ut overalt, og appen beholder alltid minst én administrator. Hver bruker kan selv endre navn, brukernavn, profilbilde og passord under **Konto**. Et nytt navn gjelder i alle kalendere brukeren deltar i, og profilbilder er ikke med i eksporten.

Under **Brusvalg** styrer administratoren hvilke farger, sukkervalg og emballasjer testlederne kan velge for en brus. En farge har navn og fargekode og gir fargen på brusens figur og poengmerke, en emballasje har en figurform (glassflaske, plastflaske eller boks), og et sukkervalg kan merkes som sukkerfritt. Listene gjelder hele installasjonen og er ikke med i eksporten. En brus beholder verdien sin selv om den fjernes fra listen, til testlederen velger en ny.

Under **Produkter** står alle produktene med hvor mange bruser som bruker hvert av dem. **Rediger** retter merke, navn, farge, sukker og emballasje for alle brusene med produktet. Blir verdiene like som et annet produkt, slås de to sammen. **Gi merket nytt navn** endrer et merke på alle produktene på én gang og er måten å rydde opp i ulike skrivemåter på. Et produkt kan bare slettes når ingen brus bruker det.

## Lagring og kontroll

Databasen ligger i `data/julebrus.sqlite`. Sett `JULEBRUS_DB` til ønsket absolutt filsti for å bruke en annen plassering. Behold katalogen ved oppdatering av appen. Med SQLite-verktøyet installert kan du ta en konsistent sikkerhetskopi mens appen kjører.

```sh
sqlite3 data/julebrus.sqlite ".backup 'data/julebrus-backup.sqlite'"
```

Flytt kopien til et privat sikkerhetskopiområde. Den inneholder vurderinger, navn og innloggingsdata. Ved gjenoppretting stopper du appen, peker `JULEBRUS_DB` på den gjenopprettede kopien i en egen katalog og starter appen igjen.

```sh
npm test
python3 tests/check-archive.py
```

Den første kommandoen bruker midlertidig lagring og lokale HTTP-porter. Den andre sammenligner 2025-uttrekket med Excel-filens verdier.

## Lese-API

Opprett en API-nøkkel under **Konto → API-nøkler**. Kopier nøkkelen når den vises. Send `Authorization: Bearer <nøkkel>` ved hvert kall. Klienter som bare støtter Basic auth, kan sende nøkkelen som passord med et vilkårlig brukernavn. Et avvist kall svarer 401 med `WWW-Authenticate: Basic`. En vanlig konto kan lese egne tester og tester der den er tilknyttet som deltaker. Administratorer kan lese alle tester. Eieren kan tilbakekalle nøkkelen i appen.

Hver nøkkel har et tilgangsnivå, som heter `access` i API-et.

- `participant` (**Deltakervisning**) er forvalget i appen. Nøkkelen ser testene som en deltaker gjør, selv om kontoen er testleder eller administrator. I tester med `peek` skjuler den også kommende bruser, fordi et dashboard ikke kan velge å kikke. Bruk den på dashboards der kommende bruser ikke skal avsløres. Da trenger du ikke logge inn med en annen konto for å lage den.
- `full` (**Full tilgang**) ser alt kontoen ser. Nøkler fra før tilgangsnivåene fantes har dette nivået, og det gjelder også når `access` ikke er med i `POST /api/tokens`.

I en test med skjulte luker (`reveal` er `hidden`, eller `peek` for nøkler med deltakervisning) får bare nøkler med full tilgang fra testlederen og administratorer se kommende bruser. For andre nøkler kommer en brus med senere dato enn i dag, norsk tid, med `hidden: true`, tomme verdier i `name`, `color`, `sugar` og `container` og uten produktfeltene. Vurderingene av slike bruser holdes utenfor `scoreCount`, `leaderboard` og `winners` til dagen kommer.

| GET | Innhold i JSON-svaret |
| --- | --- |
| `/api/v1/tests` | `tests` med én oppsummering per tilgjengelig test. Hver har `id`, `name`, `startDate`, `endDate`, `entryCount`, `participantCount` og `scoreCount`. |
| `/api/v1/tests/{id}` | Alle oppsummeringsfeltene på toppnivå, pluss `calendar`, `leaderboard`, `winners` og `participants` med `id` og `name`. |
| `/api/v1/tests/{id}/calendar` | `calendar` med `id`, `date`, `name`, `bonus`, `color`, `sugar` og `container` per brus, og `productId`, `brand` og `productName` for bruser som er koblet til et produkt. Datoer følger `YYYY-MM-DD`. Skjulte kommende bruser har også `hidden: true`. |
| `/api/v1/tests/{id}/leaderboard` | `leaderboard` og `winners`. Begge er lister med `entryId`, `name`, `rank`, `average` og `count` (antall vurderinger). Alle på delt førsteplass er med i `winners`. Begge lister er tomme før første vurdering. |
| `/api/v1/tests/{id}/calendar.ics` | Ikke JSON, men en iCalendar-feed (`text/calendar`). Hver brus er en heldagshendelse med brusens `id` som `UID`. Bonusbruser har «(bonus)» etter navnet, og skjulte kommende bruser heter «Skjult brus». Bruser med vurderinger har snitt, antall vurderinger og plassering i beskrivelsen. |
| `/api/v1/tests/{id}/today` | `date` (i dag, norsk tid), `photo` (om dagens brus har bilde) og `entries` med dagens bruser, hovedbrusen først og bonusbruser etter. Hver brus har feltene fra `calendar`, pluss `average`, `count` og `rank` fra resultatlisten. `average` og `rank` er `null` før første vurdering. |
| `/api/v1/tests/{id}/today.jpg` | Ikke JSON, men bildet av dagens brus (`image/jpeg`). Hovedbrusens bilde brukes først, ellers bildet til første bonusbrus som har et. Svarer 404 når ingen av dagens bruser har bilde. |

For å finne test-ID-en kan du sette nøkkelen i skallvariabelen `JULEBRUS_TOKEN` og hente listen.

```sh
curl --fail-with-body -H "Authorization: Bearer ${JULEBRUS_TOKEN}" http://127.0.0.1:3000/api/v1/tests
```

## Home Assistant

Ett REST-kall gir to sensorer. Den ene viser hvem som leder og beholder alle delte vinnere som attributt. Den andre viser antall bruser i dag og inneholder hele smaksplanen, inkludert bonusbruser. Med skjulte luker viser planen navnene på kommende bruser bare med en nøkkel med full tilgang fra testlederen eller en administrator. Bruk en adresse Home Assistant kan nå, og bytt ut test-ID-en og nøkkelen i `secrets.yaml`. Eksemplet bygger på [Home Assistants REST-integrasjon](https://www.home-assistant.io/integrations/rest/).

```yaml
# secrets.yaml
julebrus_test_url: "https://brus.eksempel.no/api/v1/tests/SETT_INN_TEST_ID"
julebrus_authorization: "Bearer SETT_INN_NØKKEL"
```

```yaml
# configuration.yaml
rest:
  - resource: !secret julebrus_test_url
    headers:
      Authorization: !secret julebrus_authorization
    scan_interval: 60
    sensor:
      - name: "Julebrus foreløpig vinner"
        unique_id: julebrus_test_vinner
        value_template: >-
          {% set ledere = value_json.winners %}
          {% if ledere | length == 0 %}Ingen vurderinger
          {% elif ledere | length == 1 %}{{ ledere[0].name }}
          {% else %}Delt førsteplass ({{ ledere | length }}){% endif %}
        json_attributes: [winners]
      - name: "Julebrus i dag"
        unique_id: julebrus_test_i_dag
        value_template: >-
          {{ value_json.calendar | selectattr('date', 'eq', now().date().isoformat()) | list | length }}
        json_attributes: [calendar]
```

### Kalender i Home Assistant

Smaksplanen kan bli en ekte kalender-entitet med [Remote Calendar](https://www.home-assistant.io/integrations/remote_calendar/). Da vises den i kalendervisningen og kan starte automasjoner med triggeren for kalenderhendelser.

1. Opprett en nøkkel med **Deltakervisning** i Brusklubben, så avslører ikke kalenderen kommende bruser.
2. I Home Assistant går du til **Innstillinger → Enheter og tjenester → Legg til integrasjon → Remote Calendar**. Oppgi `https://brus.eksempel.no/api/v1/tests/SETT_INN_TEST_ID/calendar.ics`.
3. Home Assistant ber om brukernavn og passord. Skriv et vilkårlig brukernavn, for eksempel `ha`, og nøkkelen som passord.

Remote Calendar henter feeden én gang i døgnet. Da kommer navnet på dagens brus og nye poeng sent. For hyppigere oppdatering slår du av **Aktiver polling for endringer** under integrasjonens systemvalg og legger til en automasjon. Bytt ut entitets-ID-en med den Home Assistant ga kalenderen.

```yaml
automation:
  - alias: "Oppdater julebruskalenderen"
    triggers:
      - trigger: time_pattern
        minutes: "/10"
    actions:
      - action: homeassistant.update_entity
        target:
          entity_id: calendar.julebrus
```

Stillingen passer best i REST-sensorene ovenfor, som oppdateres hvert minutt. Kalenderens beskrivelse viser bare snittet for brusen hendelsen gjelder.

### Dagens brus med bilde

`/today` gir navn, detaljer og poeng for dagens brus, og `/today.jpg` gir bildet. Navnet er synlig på dagen for alle nøkler, så en nøkkel med **Deltakervisning** holder.

Legg til en ressurs til i `rest:`-listen i `configuration.yaml`, og legg adressen i `secrets.yaml`. Sensoren «Dagens julebrus» viser navnet og har hele dagens liste som attributt. Sensoren «Dagens julebrus snitt» viser snittet med én desimal.

```yaml
# secrets.yaml
julebrus_today_url: "https://brus.eksempel.no/api/v1/tests/SETT_INN_TEST_ID/today"
```

```yaml
# configuration.yaml, under rest:
  - resource: !secret julebrus_today_url
    headers:
      Authorization: !secret julebrus_authorization
    scan_interval: 300
    sensor:
      - name: "Dagens julebrus"
        unique_id: julebrus_dagens
        icon: mdi:bottle-soda
        value_template: >-
          {{ value_json.entries[0].name if value_json.entries else 'Ingen brus i dag' }}
        json_attributes: [date, photo, entries]
      - name: "Dagens julebrus snitt"
        unique_id: julebrus_dagens_snitt
        icon: mdi:star
        value_template: >-
          {% set brus = value_json.entries | first | default({}) %}
          {{ ('%.1f' | format(brus.average)) | replace('.', ',') if brus.average is number else 'Ingen poeng ennå' }}
```

REST-integrasjonen kan ikke lage bilder. Bildet hentes derfor med [Generic Camera](https://www.home-assistant.io/integrations/generic/), som støtter Basic auth.

1. Gå til **Innstillinger → Enheter og tjenester → Legg til integrasjon → Generic Camera**.
2. Sett **Still image URL** til `https://brus.eksempel.no/api/v1/tests/SETT_INN_TEST_ID/today.jpg`. La **Stream source** stå tom.
3. Velg autentisering `basic`, et vilkårlig brukernavn og API-nøkkelen som passord.
4. Gi kameraet entitets-ID-en `camera.dagens_julebrus`.

Generic Camera prøver å hente bildet under oppsettet. Sett det opp på en dag der dagens brus har bilde, ellers stopper oppsettet med en feil om at bildet ikke kunne lastes. Dager uten bilde gir deretter et tomt kamerabilde, mens sensorene fungerer som vanlig.

Kortet nedenfor viser bildet med navn, detaljer og poeng under.

```yaml
type: vertical-stack
cards:
  - type: picture-entity
    entity: camera.dagens_julebrus
    name: Dagens julebrus
    show_state: false
  - type: markdown
    content: >-
      {% for brus in state_attr('sensor.dagens_julebrus', 'entries') or [] %}
      **{{ brus.name }}**{{ ' (bonus)' if brus.bonus }}
      {{ [brus.color, brus.sugar and 'Sukker: ' ~ brus.sugar, brus.container] | select | join(' · ') }}
      {% if brus.average is number %}Snitt {{ ('%.1f' | format(brus.average)) | replace('.', ',') }} fra {{ brus.count }} · plass {{ brus.rank }}{% else %}Ingen poeng ennå{% endif %}

      {% else %}Ingen brus i dag.{% endfor %}
```

API-svarene og ICS-feeden inngår i de automatiske testene. YAML-oppsettet og Remote Calendar-oppsettet er kontrollert mot dokumentasjonen og gjenstår å prøve i en kjørende Home Assistant-instans.
