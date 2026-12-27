# Brusklubben i Home Assistant

Appen trenger Home Assistant Operating System. Kjører du Home Assistant i en container, finnes ikke apper der. Da kan du [kjøre Brusklubben med Docker](https://github.com/cskogstrand/julebrus-test/blob/main/docs/drift.md#kjør-med-docker) ved siden av.

## Kom i gang

1. Velg **Installer** på appsiden, og deretter **Start**.
2. Åpne fanen **Logg** og finn linjen «Oppsettsnøkkel for første administrator». Har du startet appen flere ganger, gjelder den nederste nøkkelen.
3. Velg **Åpne webgrensesnitt**. Lag den første kontoen med nøkkelen fra loggen. Den kan styre alt i appen. Deretter lager du en kalender og kontoer til de andre.

På samme nett kan deltakerne åpne `http://<HA-vert>:3000` fra telefonen. De trenger ikke konto i Home Assistant. Hvis porten er opptatt, kan du endre vertsporten under **Konfigurasjon → Nettverk** og starte appen på nytt.

## Innstillinger

La begge stå tomme til du trenger dem. Start appen på nytt når du har lagret.

- **Nytt passord for:** har du glemt passordet, skriver du brukernavnet ditt her. Etter omstart står det nye passordet i fanen **Logg**. Logg inn, bytt det under **Konto**, og tøm feltet. Det skjer bare én gang, også om feltet blir stående. [Mer om glemt passord](https://github.com/cskogstrand/julebrus-test/blob/main/docs/drift.md#glemt-passord).
- **Egen HTTPS-proxy:** bare hvis dere åpner appen gjennom en proxy, for eksempel Nginx Proxy Manager. Se [HTTPS med egen proxy](https://github.com/cskogstrand/julebrus-test/blob/main/docs/drift.md#https-med-egen-proxy).

## Sikkerhetskopi

Ta med Brusklubben i sikkerhetskopien av Home Assistant. Da følger kontoer, bilder og poeng med. Appen stopper kort mens kopien tas.

**Gjenopprett:** gå til **Innstillinger → System → Sikkerhetskopier**, åpne kopien og velg bare Brusklubben under apper. Det som er i appen nå, byttes ut med det i kopien.

**Avinstallerer du appen, slettes alle dataene i den.** Ta en sikkerhetskopi først.

## Oppdatering

Dataene beholdes når du oppdaterer. Ta en sikkerhetskopi først, så kan du gå tilbake hvis noe er galt.

## Vis kalenderen i Home Assistant

Åpne **Admin → Home Assistant** i Brusklubben. Der er adressen og **Lag nøkkel**. Nøkkelen ser bare det deltakerne ser, så kommende bruser er fortsatt hemmelige på dashbordet. [Veiledningen for Home Assistant](https://github.com/cskogstrand/julebrus-test/blob/main/docs/home-assistant.md) har eksempler med REST-sensorer og kalender med Remote Calendar.

## Hjelp

Virker noe ikke, skriv en [sak på GitHub](https://github.com/cskogstrand/julebrus-test/issues). Ta med versjonen og det som står i **Logg**, men fjern oppsettsnøkkel og passord først.
