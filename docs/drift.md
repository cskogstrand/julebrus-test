# Drift

Installasjon i Home Assistant står i [appdokumentasjonen](../DOCS.md). Her står det som gjelder å kjøre appen uten Home Assistant, og det som er likt for begge.

## Kjør med Docker

Har du Home Assistant i en Docker-container, finnes ikke apper der. Da kjører du Brusklubben ved siden av. Lag en mappe med filen `compose.yaml`:

```yaml
services:
  brusklubben:
    image: ghcr.io/cskogstrand/julebrus-test:VERSJON
    init: true
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - ./data:/data
```

Bytt `VERSJON` med nyeste versjon fra [endringsloggen](../CHANGELOG.md). Det finnes ingen `latest`.

1. Start med `docker compose up -d`.
2. Finn oppsettsnøkkelen med `docker compose logs`.
3. Åpne `http://<maskinen>:3000` og lag den første kontoen med nøkkelen.

Til du har laget kontoen, får appen en ny nøkkel hver gang den starter. Bruk den nyeste.

**Oppdater:** ta en sikkerhetskopi, endre versjonen i `compose.yaml` og kjør `docker compose up -d` igjen.

## Kjør med Node.js

Bruk Node.js 24.12 eller nyere.

```sh
npm ci
npm run build
HOST=0.0.0.0 npm start
```

Uten `HOST` svarer appen bare på samme maskin.

## Innstillinger

I Home Assistant ligger valgene under **Konfigurasjon** på appsiden. Ellers er de miljøvariabler.

| Home Assistant | Miljøvariabel | Hva den gjør |
| --- | --- | --- |
| **Nytt passord for** (`reset_password_for`) | `JULEBRUS_RESET_PASSWORD_FOR` | Gir en konto nytt passord. Se [Glemt passord](#glemt-passord). |
| **Egen HTTPS-proxy** (`trusted_proxies`) | `TRUSTED_PROXIES`, med komma mellom | Adressene til proxyen din. Se [HTTPS med egen proxy](#https-med-egen-proxy). |
| **Nettverk** | `PORT` | Porten appen svarer på. Standard er 3000. |
| | `HOST` | Adressen Node.js lytter på. Docker-imaget svarer på alle. |
| | `JULEBRUS_DB` | Hvor databasen ligger. Standard er `data/julebrus.sqlite`, og `/data/julebrus.sqlite` i Docker. |
| | `JULEBRUS_SETUP_KEY` | En fast oppsettsnøkkel i stedet for den i loggen. |
| | `PUBLIC_ORIGIN` | Adressen utenfra, for eksempel `https://brus.eksempel.no` uten skråstrek til slutt. Trengs bare når proxyen ikke sender `Host` videre. |
| | `COOKIE_SECURE` | `true` gjør at innloggingen bare virker over HTTPS. |

## Glemt passord

En administrator kan gi alle andre et nytt passord under **Admin → Kontoer**. Er det administratoren som har glemt sitt:

1. Skriv brukernavnet i **Nytt passord for**, eller i `JULEBRUS_RESET_PASSWORD_FOR`. Lagre.
2. Start appen på nytt.
3. Finn linjen «Nytt passord for» i loggen. Logg inn, og bytt passordet under **Konto**.
4. Tøm feltet.

Det skjer bare én gang, også om feltet blir stående. Trenger du et nytt passord til samme konto senere, starter du appen én gang med feltet tomt først. Kontoen logges ut overalt, men API-nøklene virker fortsatt. Er brukernavnet feil, viser loggen brukernavnene til administratorene.

## Sikkerhetskopi

Ta vare på **hele datamappen**. Kopierer du bare `julebrus.sqlite`, kan kopien være tom, for det nyeste ligger i `julebrus.sqlite-wal` ved siden av. Kopien inneholder poeng, navn, bilder og innloggingsdata, så oppbevar den privat.

- **Home Assistant:** se [Sikkerhetskopi](../DOCS.md#sikkerhetskopi) i appdokumentasjonen.
- **Docker:** kjør `docker compose stop`, kopier mappen `data` og kjør `docker compose start`.
- **Node.js:** stopp appen og kopier mappen `data`. Har du SQLite-verktøyet, kan appen gå mens du tar kopien:

  ```sh
  sqlite3 data/julebrus.sqlite ".backup 'data/julebrus-backup.sqlite'"
  ```

**Gjenopprett:** stopp appen, flytt den gamle datamappen til side, legg kopien på samme plass og start appen. Ikke bland filer fra to kopier. En kopi laget med `.backup` må hete `julebrus.sqlite` og ligge alene i mappen.

**Last ned kalenderne** under **Admin → Data** er ikke en full sikkerhetskopi. Filen mangler kontoer og passord. Bruk den til å flytte kalendere til en annen Brusklubben.

## HTTPS med egen proxy

Du trenger ikke HTTPS hjemme. Appen virker på `http://<vert>:3000`, men da går passord ukryptert på nettet ditt. Ikke åpne port 3000 mot internett.

Med HTTPS er innloggingen kryptert, Android kan installere appen fra nettleseren, og bilder fra Brusklubben virker på et dashbord som selv bruker HTTPS. Du trenger et domenenavn, et sertifikat og en proxy, for eksempel [Nginx Proxy Manager](https://github.com/hassio-addons/addon-nginx-proxy-manager). Har du ikke det fra før, er det mye arbeid bare for denne appen.

1. Lag en vert i proxyen, for eksempel `brus.eksempel.no`, med sertifikat.
2. Send den til Brusklubben over `http`, port 3000. Kjører begge som apper i Home Assistant, bruker du vertsnavnet som står på siden til Brusklubben, ikke IP-adressen til Home Assistant.
3. La proxyen sende `Host`, `X-Forwarded-For` og `X-Forwarded-Proto`. Nginx Proxy Manager gjør det selv.
4. Skriv adressen til proxyen i **Egen HTTPS-proxy**, og start Brusklubben på nytt. Er proxyen en app i Home Assistant, skriver du `172.30.33.0/24`. Du kan skrive en adresse eller et nett.
5. Åpne `https://brus.eksempel.no` og logg inn.

Navnet må peke på proxyen også fra nettet hjemme. Ellers virker adressen bare utenfra.

**Hvorfor punkt 4?** Uten det ser appen alle bak proxyen som én. Tolv feil passord fra én person stenger da innloggingen for alle i et kvarter. Skriv bare adresser til proxyer du styrer selv, for appen stoler på det de sier om hvem som logger inn. Alle bak samme proxy har i tillegg en felles grense på 60 feil.

**Det du har fra før, virker:** `http://<vert>:3000` er åpen som før, også for sensorene i Home Assistant. Hold deg til én adresse på hver enhet. Du logger inn for seg på hver adresse, og har de samme vertsnavn, kan innlogging over `http` slutte å virke etter at du har brukt `https`.

**Får du «Åpne appen på den vanlige adressen»** når du lagrer, sender ikke proxyen `Host` videre.

Setter du opp Nginx selv, trenger verten dette. `client_max_body_size` gjelder bilder og filer du henter inn.

```nginx
location / {
    proxy_pass http://<vert>:3000;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 64m;
}
```
