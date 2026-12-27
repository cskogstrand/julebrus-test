---
version: 1
slug: "src-pages-calendar-tsx"
primary_target: "src/pages/Calendar.tsx"
related_targets: ["src/pages/Day.tsx", "src/pages/Finale.tsx", "src/pages/CatchUp.tsx", "src/pages/left.ts", "src/pages/calendar.css", "src/pages/catch-up.css", "src/pages/day.css"]
---

# Catching up on several sodas: the top card on Luker and the door after saving

Scope: the top card on Luker, the result field on a door, and the podium after the last day. Mode: Operate.
Built 26 December 2026. The approved plan (`FORENKLING.md`) stands in for the owner's interview; lines marked (assumed)
were decided here to fill a gap in it. The world is the one in `DESIGN.md`: no new colours, type, radii or components.

## Job

The table is behind and wants to taste several sodas in one evening, each on their own phone. Nobody should have to
work out what is left, hunt for the next door, or ask who everyone is waiting for. Success: from the first "Gi poeng"
to the last soda without choosing a door once, and all phones on the same soda without a shared mode.

Thesis: the card answers "what now", the reveal answers "are we ready", and the same "Neste" button turns from quiet
to red on every phone when the last person has scored. That turn is the memorable moment. Nothing moves by itself.

## Rules (all from `src/model.ts`; no variants)

- Left for the table: `unscored(test, today)`. Its length is the number shown, the same for everyone.
- Behind: at least one row in it is older than today. Otherwise the card is today's card, unchanged.
- Mine: `myUnscored(test, p.me)`; the first is the soda in the card. Next after saving: `nextUnscored(test, entry, p.me)`.
- Over: `finished(test)`. Only then is there a winner.
- Only opened doors are counted. Never name, count or hint at a door after today, except where the viewer may see it already.

## Top card on Luker, when behind

    6 bruser igjen                          h2
    [portrait]  Kystbryggeriet Julebrus     h3, links to the door
                [9] tirsdag 22. desember
                Ingen har smakt
    [ Gi poeng ]                            the only red button on the screen
    ------------------------------------
    [8]   Fjellbrus     Mangler Kari        each row links to its door
    [10]  Nordlys       Ingen har smakt
    [13]  Elvebakken    I dag

- The card's soda is the oldest one I am missing, not the table's oldest. Someone who is away stops nobody.
- "Gi poeng" opens my sheet for that soda.
- The list holds the other sodas left, in the order of `unscored`: oldest first, today's last. The card's soda is not repeated.
- Row: `DoorTab`, small figure, name, and who is missing. At least 44 px high; the whole row is the link.
- The heading tells mine from the others': "6 bruser igjen", with "Du mangler 5 av dem" under it when others are missing
  more. When I am done it says "Du er ferdig", with "5 bruser venter på andre" under it.
- Who is missing: "Ingen har smakt" with no scores at all, else "Mangler deg", "Mangler Kari og Ola",
  "Mangler Kari, Ola og 2 til". Today's row says "I dag". A bonus soda says "Bonusbrus" before the rest.
- At most five rows, then a quiet "Vis alle 12" that opens the rest in place. If today's soda falls outside the five, it
  takes the fifth row (assumed), since the plan promises it right under the card.
- "Rundt bordet" with its person chips is left out of the card for an older soda: the text says who is missing.
  Today's card keeps it, since today's soda is not in the list then.
- The red button and the first list rows fit in 375 × 812 above the bottom bar.

| State | Card | List |
| --- | --- | --- |
| Behind, I am missing some | My oldest, "Gi poeng" | The others |
| Behind, I am done | Today's card as it is now, under "Du er ferdig" and "3 bruser venter på andre" | Every soda left except today's, with names |
| Behind, no soda today, I am done | "Ingen brus i dag" as now | The same |
| Not behind | Today's card as it is now, no count, no list | – |
| Test leader who is not at the table | Today's card with "Gi poeng for Bestemor": guests first, then those with an account | A row opens the door, where they can score |
| Planned calendar, or no sodas | As now | – |

## The door after saving

The result field at the top of the soda (`soda-result`) carries both states and the way on. It shows whenever I am done
with the soda, not only right after a save, so a phone that slept shows the same as one that did not.

    While someone is missing                 When everyone is done
    [lock]  Venter på Ola og Bestemor        [6,5]  2. plass av 10 bruser
            Poengene vises når alle er ferdige      Alle er ferdige · 4 igjen
    [ Neste: 10 Nordlys ]  secondary         [ Neste: 10 Nordlys ]  primary

- "Neste" is a link to my sheet for that soda: `links.day(test.id, next.date, { entryId: next.id, participantId: me.id })`.
- The button keeps its place and size when it turns red, so a thumb on its way down never hits something else.
- Label: door number and name. A long name is cut with an ellipsis, never the number; the full name stays in the
  accessible name. A bonus soda behind the same door: "Neste: bonusbrus Nordlys".
- The turn arrives through the live update, without a reload. The average turns over, then the others' points row by row
  (see Bevegelse in `design-full.md`). Announce it politely ("Alle er ferdige. Snittet er 6,5.") and leave the focus where it is.
- Waiting names: up to three, then "Ola, Bestemor og 2 til". Sitting out counts as done.
- While someone is missing I may change my points, and the field never shows an average or anyone else's points.
- If I am still missing this soda, "Gi poeng" is the red button and "Neste" is not shown.
- From tablet width the button sits to the right on the same line as the result.

| What is left | Text | Button |
| --- | --- | --- |
| I have a next soda | "… · 4 igjen" | "Neste: 10 Nordlys" |
| I am done, others are not | "Du mangler ingen bruser", also true for someone sitting out | "Se stillingen", secondary |
| Nobody is missing anything | "Alle brusene så langt er smakt", after the last day "Alle bruser er smakt" | "Se stillingen", primary |

Leader with one phone for the table: "Lagre" returns to the door, and the guests are scored from "Rundt bordet" there or
under the open sheet. "Neste" is the leader's own next soda. A leader who is not at the table gets the next soda in
`unscored` instead, with `{ entryId }` alone, which opens the sheet for the first person missing. (assumed)

## After the last day

- Sodas left: the podium stays, titled "Tindebrus leder", with "4 bruser mangler poeng, så vinneren kan endre seg".
  Under it "Neste: 22 Fjellbrus" as the red button when I am missing one, the same list as above, and "Se alle
  resultatene" as the secondary. Shared lead: "Tindebrus og Nordlys leder".
- Sodas left and no standings yet: no podium. The card and the list as when behind.
- The test leader also gets "Avslutt kalenderen", secondary and last, with a dialog that says how many sodas are affected and
  that everyone missing will sit them out.
- `finished` with standings: "Tindebrus vant", and the podium rises the first time a device shows it. Shared first place:
  "Delt førsteplass", and the leader gets
  "Velg vinneren", then "Angre valget av vinner". `finished` without any: no winner is named.
- From 1000px the sodas left stand beside the podium, not under it.
- The podium has three steps. Anyone else sharing the last place is named under it: "Delt 3. plass med Nordlys".

## Boundaries

- No tasting mode, no timer, no automatic jump to the next soda, no progress bar, no new page.
- The score sheet shows nothing new while people taste.
- State is never colour alone: lock, check, names and button text carry it in both themes.
- "Forrige/neste luke" at the bottom of the door stays for browsing.
- One red button per screen. A door with a bonus soda shows "Neste" once, at the last soda I am done with, and
  "Gi poeng" on the other turns quiet while "Neste" is red.
- One question before a save: when the test leader or an administrator scores the last person missing, since that shows
  everyone's points and locks them for the others.
- My own new points give no message: the door shows them, and a message would cover the next sheet.
