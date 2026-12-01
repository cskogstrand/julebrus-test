# Drift og utvikling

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

### Testdata fra 2025

For å fylle den lokale databasen med 2025-testen fra terminalen, kjør `npm run seed:2025`. Skriptet bruker samme database som serveren og kan kjøres på nytt. På en tom database får den første administratoren eierskap når du fullfører oppsettet. I en eksisterende database blir den tidligst opprettede administratoren eier. Du kan også bruke en separat testdatabase:

```sh
JULEBRUS_DB=data/prove.sqlite npm run seed:2025
JULEBRUS_DB=data/prove.sqlite PORT=3001 npm start
```

## Publiser en appversjon

Kjør `npm ci` med Node.js 24.12 eller nyere. Fra en ren `main` med ferdig committede endringer kjører du én av kommandoene nedenfor. Du trenger Docker, Python 3 og en innlogget GitHub CLI.

```sh
./deploy.sh        # patch, f.eks. 0.1.0 → 0.1.1
./deploy.sh minor  # f.eks. 0.1.0 → 0.2.0
./deploy.sh major  # f.eks. 0.1.0 → 1.0.0
```

Skriptet oppdaterer `VERSION`, tester appen og Docker-imaget, pusher `main`, venter på GitHub Actions og henter den publiserte versjonen. Alle lokale commits på `main` inngår i pushen. `npm run deploy -- minor` fungerer også.

Før første release bygger Supervisor versjon 0.1.0 fra kildekoden. Deretter hentes ferdigbygde images fra `ghcr.io/cskogstrand/julebrus-test:<versjon>`. Actions tester begge arkitekturer og kontrollerer at de kan lastes ned anonymt før den oppdaterer `config.yaml` og `CHANGELOG.md`. Senere utgivelser blir tilgjengelige som oppdateringer i Home Assistant.

Repoet må være offentlig for denne publiseringsflyten. Ved første push til GHCR må også pakken settes til **Public** under GitHub **Packages → julebrus-test → Package settings**. Hvis kontrollen av anonym tilgang feiler, velg **Re-run failed jobs** på samme kjøring. Når kjøringen er ferdig, hent `main` med `git pull --ff-only origin main`. Repoets grenregler må tillate at GitHub Actions pusher versjon og endringslogg til `main`. Se Home Assistants veiledninger for [app-repoer](https://contributors.home-assistant.io/apps/guides/repository/) og [publisering](https://contributors.home-assistant.io/apps/guides/publishing/).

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
