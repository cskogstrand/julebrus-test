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

## Fra ny test til første poeng

1. Administratoren oppretter kontoer for dem som skal logge inn. Hver innlogget bruker kan opprette en test og blir testleder og deltaker i den.
2. Legg til de andre deltakerne. Velg en konto for personlig statistikk på tvers av tester, eller skriv inn et gjestenavn. En gjest kan knyttes til en konto senere med poengene i behold.
3. Legg en brus på en dato i testperioden. Har dagen allerede en ordinær brus, kan du velge bonusbrus. Hver flaske i kalenderen har egne vurderinger. Under **Bilde av brusen** kan du ta et bilde eller velge et fra enheten. Du kan bytte eller fjerne det senere under **Rediger brus**.
4. En deltaker med konto kan føre egne poeng fra mobilen. Testlederen og administratorer kan også føre og rette poeng for de andre rundt bordet.

Smak, konsistens og julescore vektes likt på skalaen 0–10. Desimaler er tillatt. Å lagre samme brus for samme deltaker på nytt oppdaterer den eksisterende vurderingen. Rangeringen bruker gjennomsnittet av innsendte vurderinger per brus. Null teller som en vurdering. En brus kommer på listen med sin første vurdering. Like gjennomsnitt deler plassering.

Administratoren kan importere 2025-testen fra appen. Importen bruker et kontrollert uttrekk av det vedlagte regnearket med 25 datoer, fire navngitte gjester og 100 vurderinger. Gjentatt import åpner samme test.

For å fylle den lokale databasen med 2025-testen fra terminalen, kjør `npm run seed:2025`. Skriptet bruker samme database som serveren og kan kjøres på nytt. På en tom database får den første administratoren eierskap når du fullfører oppsettet. I en eksisterende database blir den tidligst opprettede administratoren eier. Du kan også bruke en separat testdatabase:

```sh
JULEBRUS_DB=data/prove.sqlite npm run seed:2025
JULEBRUS_DB=data/prove.sqlite PORT=3001 npm start
```

## Administrasjon

På **Administrasjon** kan en innlogget administrator opprette brukere og flytte smaksdata mellom installasjoner.

- **Last ned JSON** eksporterer alle tester med deltakere, datoer, bonusbruser, bilder, vurderinger, kommentarer og hendelseslogg. Filen inneholder brukernavn til kontoer som testene refererer til. Passord, økter og API-nøkler inngår ikke.
- **Importer fil** leser en Brusklubben-eksport på opptil 32 MiB. For å bevare statistikk på tvers av tester, opprett kontoene med samme brukernavn før import. Deltakere uten treff blir gjester med poengene i behold. Ved manglende testleder overtar administratoren som importerer filen.
- Import legger til nye tester og hopper over identiske tester. En konflikt, for eksempel samme test-ID med ulike vurderinger, avbryter hele importen. Eksisterende data beholdes.
- **Tøm database** sletter alle tester, brukere, økter og API-nøkler. Handlingen krever at du skriver `TØM DATABASE` og bekrefter. Deretter kreves nytt administratoroppsett. Oppsettsnøkkelen finnes i serverloggen eller i `JULEBRUS_SETUP_KEY`. For å gjenopprette hele installasjonen, inkludert kontoer, bruk SQLite-sikkerhetskopien beskrevet nedenfor.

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

Opprett en lesetilgang i appen med kontoen integrasjonen skal bruke. Kopier nøkkelen når den vises. Send `Authorization: Bearer <nøkkel>` ved hvert kall. Tilgangen følger kontoens rolle og deltakelse. En vanlig konto kan lese egne tester og tester der den er tilknyttet som deltaker. Administratorer kan lese alle tester. Eieren kan tilbakekalle nøkkelen i appen.

| GET | Innhold i JSON-svaret |
| --- | --- |
| `/api/v1/tests` | `tests` med én oppsummering per tilgjengelig test. Hver har `id`, `name`, `startDate`, `endDate`, `entryCount`, `participantCount` og `scoreCount`. |
| `/api/v1/tests/{id}` | Alle oppsummeringsfeltene på toppnivå, pluss `calendar`, `leaderboard`, `winners` og `participants` med `id` og `name`. |
| `/api/v1/tests/{id}/calendar` | `calendar` med `id`, `date`, `name`, `bonus`, `color`, `sugar` og `container` per brus. Datoer følger `YYYY-MM-DD`. |
| `/api/v1/tests/{id}/leaderboard` | `leaderboard` og `winners`. Begge er lister med `entryId`, `name`, `rank`, `average` og `count` (antall vurderinger). Alle på delt førsteplass er med i `winners`. Begge lister er tomme før første vurdering. |

For å finne test-ID-en kan du sette nøkkelen i skallvariabelen `JULEBRUS_TOKEN` og hente listen.

```sh
curl --fail-with-body -H "Authorization: Bearer ${JULEBRUS_TOKEN}" http://127.0.0.1:3000/api/v1/tests
```

## Home Assistant

Ett REST-kall gir to sensorer. Den ene viser hvem som leder og beholder alle delte vinnere som attributt. Den andre viser antall bruser i dag og inneholder hele smaksplanen, inkludert bonusbruser. Bruk en adresse Home Assistant kan nå, og bytt ut test-ID-en og nøkkelen i `secrets.yaml`. Eksemplet bygger på [Home Assistants REST-integrasjon](https://www.home-assistant.io/integrations/rest/).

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

Kalenderen er tilgjengelig i sensorens `calendar`-attributt som daterte oppføringer til et familiedashboard. API-svarene inngår i de automatiske testene. YAML-oppsettet er kontrollert mot dokumentasjonen og gjenstår å prøve i en kjørende Home Assistant-instans.
