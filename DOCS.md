# Brusklubben i Home Assistant

1. Velg **Installer** på appsiden, og deretter **Start**.
2. Åpne fanen **Logg** og finn linjen «Oppsettsnøkkel for første administrator».
3. Velg **Åpne webgrensesnitt**. Lag den første kontoen med nøkkelen fra loggen. Den kan styre alt i appen. Deretter lager du en kalender og kontoer til de andre.

På samme nett kan deltakerne åpne `http://<HA-vert>:3000` fra telefonen. Hvis porten er opptatt, kan du endre vertsporten under **Konfigurasjon → Nettverk** og starte appen på nytt.

SQLite-databasen ligger i `/data/julebrus.sqlite` og beholdes ved oppdatering. Inkluder Brusklubben i Home Assistant-sikkerhetskopien for å ta vare på kontoer, bilder og poeng. Appen stopper kort mens kopien tas.

Vil du vise kalenderen i Home Assistant, åpner du **Admin → Home Assistant** i Brusklubben. Der er adressen og **Lag nøkkel**. Nøkkelen ser bare det deltakerne ser, så kommende bruser er fortsatt hemmelige på dashbordet. [Veiledningen for Home Assistant](https://github.com/cskogstrand/julebrus-test/blob/main/docs/home-assistant.md) har eksempler med REST-sensorer og kalender med Remote Calendar.
