# Gjennomføringsplan for Brusklubben

Målet er at en deltaker kan åpne dagens brus, vurdere de tre kriteriene og lagre. Testlederen skal kunne sende samme telefon videre til neste deltaker. På desktop er sammenligning av resultater hovedoppgaven.

| Leveranse | Arbeid | Akseptansekriterium |
| --- | --- | --- |
| Datagrunnlag | Les dato, brus, egenskaper, deltakere, tre kriterier og notater fra fjoråret. Behold en egen ID per smaking. | Sammenlign hver av de 100 vurderingene og alle 25 oppføringene mot regnearket. Null og desimaler skal overleve importen. Gjentatt import åpner samme test. |
| Konto og tilgang | Opprett første administrator med oppsettsnøkkel. La administrator opprette kontoer, og testeiere velge konto eller gjestenavn. | En deltaker kan føre egne poeng. Eier og administrator kan føre for gruppen. En uvedkommende konto skal ikke kunne lese en privat test. |
| Test og kalender | Velg periode og deltakere, sett brus på datoer, foreslå ledig dato og tilby bonusbrus ved kollisjon. | Én ordinær brus og flere bonusbruser kan ha samme dato og separate vurderinger. Oppretting av to ordinære bruser på samme dato skal avvises. |
| Poeng og resultater | Gi smak, konsistens og julescore fra 0 til 10 med valgfritt notat. Beregn plassering, kriteriegjennomsnitt og aktivitet fra lagrede vurderinger. | Endring av en vurdering oppdaterer resultatet én gang. Like snitt gir delt plassering. Brukerkontoer kan følge egne tall på tvers av tester. |
| Grensesnitt | Mørkt dashboard med dagens smaking, resultatliste, kalender, søk, deltakere og logg. | Begge registreringsmåtene kan fullføres fra grensesnittet. Viktige handlinger er tilgjengelige på mobil og desktop. Eksempeldata skal være gjenkjennelige som eksempler. |
| Familieintegrasjon | Gi hver integrasjon en tilbakekallbar lesenøkkel. Tilby testliste, sammensatt oversikt, kalender og resultatliste. | En klient med gyldig nøkkel får riktig innhold og alle delte vinnere. En tilbakekalt nøkkel avvises. Home Assistant får et kopierbart REST-eksempel. |

## Teknisk gjennomføring

React og TypeScript utgjør klienten. En Node.js-tjeneste håndterer økter, validering, innsyn og skriving til SQLite. Nettklienten og lese-API-et bruker samme rangeringsfunksjon. Serveren serverer også den bygde klienten, slik at én prosess og en varig datakatalog er nok til drift.

Arbeidet ble fordelt mellom server og tilgangskontroll, skjemaer for de to registreringsmåtene og kontrollert uttrekk fra Excel med sekundærsider. Hovedarbeidet samlet kontraktene, navigasjonen, dashboardet og testene av hele brukerreisen. En egen gjennomgang kontrollerte skjermbildene på mobil og desktop.

## Kontroll før bruk

1. Kjør produksjonsbygg, API-tester og kontroll av Excel-uttrekket.
2. Prøv oppsett, import, testbytte, eget poengskjema og registrering på vegne av andre i en isolert nettleserøkt.
3. Les kalender og foreløpig vinner med en nøkkel som er opprettet i appen. Kontroller at tilgang og tilbakekalling virker.
4. Kontroller dashboardet ved 320, 390 og 1440 pikslers bredde.
5. Ved installasjon på familiens server kobles Home Assistant til den faktiske adressen med en lokal lesenøkkel. Oppstart, sikkerhetskopi og YAML-eksempel ligger i `docs/`.
