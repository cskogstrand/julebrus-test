# Home Assistant og lese-API

## Lese-API

En administrator lager API-nøkler under **Admin → Home Assistant**. Kopier nøkkelen med en gang, for den vises bare én gang. Send `Authorization: Bearer <nøkkel>` ved hvert kall. Klienter som bare støtter Basic auth, kan sende nøkkelen som passord med et vilkårlig brukernavn. Et avvist kall svarer 401 med `WWW-Authenticate: Basic`. I API-et heter en kalender `test`. Nøkler fra en administrator kan lese alle kalendere. En vanlig konto kan ikke lage nye nøkler i appen, men de den har fra før, virker og leser kalenderne kontoen er med i. Eieren kan slette en nøkkel i appen, og da slutter den å virke med en gang. Sletter en administrator kontoen, gjelder det samme alle nøklene dens. Adressene til en slettet kalender svarer 404.

Hver nøkkel har et tilgangsnivå, som heter `access` i API-et.

- `participant` (**Ser det deltakerne ser**) er det **Lag nøkkel** gir. Nøkkelen ser kalenderne slik en deltaker gjør, også når kontoen er testleder eller administrator. I kalendere med `peek` skjuler den også kommende bruser, fordi et dashbord ikke kan velge å tjuvtitte.
- `full` (**Full tilgang**) ser alt kontoen ser, også bruser i lukkede luker. Den lages under **Nøkkel med full tilgang**. Nøkler fra før tilgangsnivåene fantes har dette nivået, og det gjelder også når `access` ikke er med i `POST /api/tokens`.

I en kalender med hemmelige luker (`reveal` er `hidden`, eller `peek` for nøkler som ser det deltakerne ser) får bare nøkler med full tilgang fra testlederen og administratorer se kommende bruser. For andre nøkler kommer en brus med senere dato enn i dag, norsk tid, med `hidden: true`, tomme verdier i `name`, `color`, `sugar` og `container` og uten produktfeltene. Poengene til slike bruser holdes utenfor `scoreCount`, `leaderboard` og `winners` til dagen kommer.

| GET | Innhold i JSON-svaret |
| --- | --- |
| `/api/v1/tests` | `tests` med én oppsummering per kalender nøkkelen kan lese. Hver har `id`, `name`, `startDate`, `endDate`, `entryCount`, `participantCount` og `scoreCount`. |
| `/api/v1/tests/{id}` | Alle oppsummeringsfeltene på toppnivå, pluss `calendar`, `leaderboard`, `winners` og `participants` med `id` og `name`. |
| `/api/v1/tests/{id}/calendar` | `calendar` med `id`, `date`, `name`, `bonus`, `color`, `sugar` og `container` per brus, og `productId`, `brand` og `productName` for bruser som er koblet til et produkt. Datoer følger `YYYY-MM-DD`. Skjulte kommende bruser har også `hidden: true`. |
| `/api/v1/tests/{id}/leaderboard` | `leaderboard` og `winners`. Begge er lister med `entryId`, `name`, `rank`, `average` og `count` (hvor mange som har gitt poeng). En brus er med når alle rundt bordet er ferdige med den. Likt snitt avgjøres av snittet for smak, så julescore (hvis kalenderen har det), konsistens og lukt. Er brusene like på alt, deler de `rank`, og alle på delt førsteplass er med i `winners`. Velger testlederen en vinner i en ferdig kalender, er bare den med, og de andre får `rank` 2. Begge lister er tomme til den første brusen er ferdig. |
| `/api/v1/tests/{id}/calendar.ics` | Ikke JSON, men en iCalendar-feed (`text/calendar`). Hver brus er en heldagshendelse med brusens `id` som `UID`. Bonusbruser har «(bonus)» etter navnet, og skjulte kommende bruser heter «Skjult brus». Bruser alle er ferdige med, har snitt, antall vurderinger og plass i beskrivelsen. |
| `/api/v1/tests/{id}/today` | `date` (i dag, norsk tid), `photo` (om dagens brus har bilde) og `entries` med dagens bruser, hovedbrusen først og bonusbruser etter. Hver brus har feltene fra `calendar`, pluss `average`, `count` og `rank` fra resultatlisten. `average` og `rank` er `null` til alle er ferdige med brusen. |
| `/api/v1/tests/{id}/today.jpg` | Ikke JSON, men bildet av dagens brus (`image/jpeg`). Hovedbrusens bilde brukes først, ellers bildet til første bonusbrus som har et. En luke uten eget bilde bruker det nyeste bildet av brusen. Svarer 404 når ingen av dagens bruser har bilde. |
| `/api/v1/tests/{id}/unscored` | `date` (i dag, norsk tid) og `entries` med bruser til og med i dag som minst én deltaker ikke har gitt poeng, eldste først. Hver brus har feltene fra `calendar`, pluss `missing` med `id` og `name` for deltakerne som mangler, og `image`, en signert lenke til bildet, eller `null` uten bilde. Deltakere som står over brusen, regnes som ferdige. Listen er tom når alle er ajour. |
| `/api/v1/tests/{id}/entries/{entryId}.jpg` | Ikke JSON, men bildet av brusen med denne `id`-en (`image/jpeg`). En luke uten eget bilde bruker det nyeste bildet av brusen. Svarer 404 når brusen ikke finnes, ikke har bilde eller er skjult for nøkkelen. |

For å finne test-ID-en kan du sette nøkkelen i skallvariabelen `JULEBRUS_TOKEN` og hente listen.

```sh
curl --fail-with-body -H "Authorization: Bearer ${JULEBRUS_TOKEN}" http://127.0.0.1:3000/api/v1/tests
```

## Home Assistant

Ett REST-kall gir to sensorer. Den ene viser hvem som leder, med alle på delt førsteplass som attributt. Den andre viser antall bruser i dag, med hele kalenderen og bonusbrusene som attributt. Er lukene hemmelige, trengs en nøkkel med full tilgang for å se navnene på kommende bruser. Bruk en adresse Home Assistant kan nå, og bytt ut test-ID-en og nøkkelen i `secrets.yaml`. Eksemplene bruker `https://brus.eksempel.no`. Har du ikke satt opp [HTTPS](drift.md#https-med-egen-proxy), skriver du `http://<HA-vert>:3000` i stedet. Teksten under **Sensorer** i **Admin → Home Assistant** har adressen til kalenderen din fylt ut. Eksemplet bygger på [Home Assistants REST-integrasjon](https://www.home-assistant.io/integrations/rest/).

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
          {% if ledere | length == 0 %}Ingen poeng ennå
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

Brusene kan bli en ekte kalender-entitet med [Remote Calendar](https://www.home-assistant.io/integrations/remote_calendar/). Da vises den i kalendervisningen og kan starte automasjoner med triggeren for kalenderhendelser.

1. Åpne **Admin → Home Assistant** i Brusklubben, velg kalenderen, kopier adressen og trykk **Lag nøkkel**. Nøkkelen avslører ikke kommende bruser.
2. I Home Assistant går du til **Innstillinger → Enheter og tjenester → Legg til integrasjon → Remote Calendar**. Lim inn adressen, for eksempel `https://brus.eksempel.no/api/v1/tests/SETT_INN_TEST_ID/calendar.ics`.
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

`/today` gir navn, detaljer og poeng for dagens brus, og `/today.jpg` gir bildet. Navnet er synlig på dagen for alle nøkler, så en vanlig nøkkel holder.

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

### Bruser som mangler poeng, med bilder

`/unscored` gir brusene noen ikke har gitt poeng, med en lenke til bildet av hver av dem. Legg til en ressurs til i `rest:`-listen.

```yaml
# secrets.yaml
julebrus_unscored_url: "https://brus.eksempel.no/api/v1/tests/SETT_INN_TEST_ID/unscored"
```

```yaml
# configuration.yaml, under rest:
  - resource: !secret julebrus_unscored_url
    headers:
      Authorization: !secret julebrus_authorization
    scan_interval: 300
    sensor:
      - name: "Julebrus ikke smakt"
        unique_id: julebrus_ikke_smakt
        icon: mdi:bottle-soda-outline
        value_template: "{{ value_json.entries | length }}"
        json_attributes: [date, entries]
```

Et kort kan bruke `image` rett i `<img src>`, uten nøkkel, innlogging eller Generic Camera. Dette er den anbefalte måten å vise bildene på.

- **Adresse:** lenken bruker `PUBLIC_ORIGIN` når den er satt, ellers adressen i API-kallet. Skjermen som viser kortet, må nå den samme adressen. Bruk derfor ikke `localhost` eller et internt containernavn i `julebrus_unscored_url`. Bak en HTTPS-proxy uten `PUBLIC_ORIGIN` må proxyen sende `Host` og `X-Forwarded-Proto: https`.
- **HTTPS:** nettleseren kan blokkere bilder over `http` når dashbordet kjører på `https`.
- **Varighet:** lenken er lik hele døgnet (UTC) og virker i minst 24 og høyst 48 timer. Den byttes også når brusen får nytt bilde, og da slutter den gamle å virke.
- **Tilgang:** alle som har lenken, kan se det ene bildet til den utløper. Lenken slutter å virke når API-nøkkelen som ga den, slettes, eller når kontoen mister tilgang til kalenderen. Et bilde nettleseren alt har lastet, kan fortsatt ligge i hurtiglageret. Ugyldige og utløpte lenker svarer 403.

Trenger du en kamera-entitet i stedet, kan Generic Camera hente `/api/v1/tests/{id}/entries/{entryId}.jpg` med API-nøkkelen, på samme måte som for dagens brus.

API-svarene og ICS-feeden inngår i de automatiske testene. YAML-oppsettet og Remote Calendar-oppsettet er kontrollert mot dokumentasjonen og gjenstår å prøve i en kjørende Home Assistant-instans.
