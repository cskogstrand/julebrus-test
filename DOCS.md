# Brusklubben i Home Assistant

1. Velg **Installer** på appsiden, og deretter **Start**.
2. Åpne fanen **Logg** og finn linjen «Oppsettsnøkkel for første administrator».
3. Velg **Åpne webgrensesnitt**. Opprett en administrator med nøkkelen fra loggen. Deretter kan du opprette kontoer til de andre deltakerne i Brusklubben.

På samme nett kan deltakerne åpne `http://<HA-vert>:3000` fra telefonen. Hvis porten er opptatt, kan du endre vertsporten under **Konfigurasjon → Nettverk** og starte appen på nytt.

SQLite-databasen ligger i `/data/julebrus.sqlite` og beholdes ved oppdatering. Inkluder Brusklubben i Home Assistant-sikkerhetskopien for å ta vare på kontoer, bilder og vurderinger. Appen stopper kort mens kopien tas.

Lese-API-et bruker en nøkkel opprettet i Brusklubben. Et eksempel med to REST-sensorer finnes i [prosjektets README](https://github.com/cskogstrand/julebrus-test#home-assistant).
