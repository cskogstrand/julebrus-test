# Utvikling

## Start lokalt

Bruk Node.js 24.12 eller nyere. Kjør fra prosjektmappen.

```sh
npm ci
npm run dev
```

Åpne appen på adressen Vite skriver i terminalen, vanligvis [localhost:5173](http://localhost:5173). Ved første oppstart skriver API-serveren en **oppsettsnøkkel** i samme terminal. Bruk nøkkelen for å lage den første kontoen i appen. For en fast nøkkel ved installasjon kan du sette miljøvariabelen `JULEBRUS_SETUP_KEY` før oppstart.

Drift, innstillinger, HTTPS og sikkerhetskopi står i [Drift](drift.md). `npm run build` og `npm start` kjører den ferdigbygde appen og API-et på [localhost:3000](http://localhost:3000).

## Publiser en appversjon

Kjør `npm ci` med Node.js 24.12 eller nyere. Fra en ren `main` med ferdig committede endringer kjører du én av kommandoene nedenfor. Du trenger Docker og en innlogget GitHub CLI.

```sh
./deploy.sh        # patch, f.eks. 0.1.0 → 0.1.1
./deploy.sh minor  # f.eks. 0.1.0 → 0.2.0
./deploy.sh major  # f.eks. 0.1.0 → 1.0.0
```

Skriptet oppdaterer `VERSION`, tester appen og Docker-imaget, pusher `main`, venter på GitHub Actions og henter den publiserte versjonen. Alle lokale commits på `main` inngår i pushen. `npm run deploy -- minor` fungerer også.

Home Assistant henter ferdigbygde images fra `ghcr.io/cskogstrand/julebrus-test:<versjon>`. Actions tester begge arkitekturer og kontrollerer at de kan lastes ned anonymt før den oppdaterer `config.yaml` og `CHANGELOG.md`. Senere utgivelser blir tilgjengelige som oppdateringer i Home Assistant.

Repoet må være offentlig for denne publiseringsflyten. Ved første push til GHCR må også pakken settes til **Public** under GitHub **Packages → julebrus-test → Package settings**. Hvis kontrollen av anonym tilgang feiler, velg **Re-run failed jobs** på samme kjøring. Når kjøringen er ferdig, hent `main` med `git pull --ff-only origin main`. Repoets grenregler må tillate at GitHub Actions pusher versjon og endringslogg til `main`. Se Home Assistants veiledninger for [app-repoer](https://contributors.home-assistant.io/apps/guides/repository/) og [publisering](https://contributors.home-assistant.io/apps/guides/publishing/).

## Tester

```sh
npm test
```

Kommandoen bruker midlertidig lagring og lokale HTTP-porter.
