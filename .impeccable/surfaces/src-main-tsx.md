---
version: 1
slug: "src-main-tsx"
primary_target: "src/main.tsx"
related_targets: ["src/style.css"]
---

# Brusklubben app shell and test surfaces

Scope: the whole authenticated app (global pages and everything inside one test). Mode: Operate.

Audience and job: a Norwegian family around a table on December evenings. Each person scores today's soda on their own
phone, and the test leader passes one phone round to the guests. The leader sets the calendar up once. On desktop people compare results.

Constraints: data model and read API stay compatible (Home Assistant). Norwegian bokmål UI. Light and dark themes, both first-class;
theme follows the system by default with a manual switch (the owner asked for dark mode on top of the chosen light world).
Future sodas are hidden behind closed doors; the test leader sets the peek rule per test.

Memorable moment: the calendar as a cast roster, every opened door a soda character with its name plate, today's door in its soda colour.

Unresolved: none blocking.

## Direction contract

THESIS: The sodas are a cast. The test's home is a calendar of numbered doors where each opened door is a soda's portrait
with a name plate, and the standings are that cast ranked. It refuses the dashboard of stat panels with a sidebar that
mixes global and per-test pages.

OWN-WORLD: Character-goods catalog. Pastel cells (mint, sky, butter, pink) with an inner keyline, flat fills, 18px radii,
pills for every control, one rounded family (M PLUS Rounded 1c) at heavy display weights, numbered tabs on cells, name
plates, a ribbon colour per soda taken from the soda's own colour, round rank medals. Dark theme: plum-ink ground with
deepened pastels and the same ribbons.

STORY: The visitor sees which door is today's, taps it, scores four criteria in four taps and saves; the leader passes
the phone to the next guest without leaving the sheet. Everyone trusts that future doors stay closed, and that
nobody's points show until the whole table is done. Afterwards they read who is winning without hunting for it.

FIRST VIEWPORT: Neutral global bar (brand, the calendar's name, Kalendere, Alle bruser, search, account). Below it the pink band
with only the tabs Luker, Resultater and, for the test leader, Oppsett. Main: six-column door grid
on the left (opened doors as portrait cells, closed doors as quiet numerals, today's door in full ribbon colour); on the right
today's soda with the primary action "Gi poeng" and who has scored, then the top three. When the table is behind, the panel holds the oldest soda the viewer is missing and the list of the rest (see
`src-pages-calendar-tsx.md`). On phones: the panel first with
"Gi poeng", then a three-column door grid (four from 480px), tabs as a bottom bar.

Signature interaction: opening today's door goes straight to the score sheet for the right person; for a leader, saving
advances to the next guest still missing ("Lagre og neste"); everyone else goes on with "Neste" to their own next soda. Motion grammar: state changes only, 150–250ms ease-out; one small settle when a door
opens or takes focus.

FORM: dealt challenger "character goods catalog page" (not from the grounded list), chosen by the owner over the assigned
direction; seed:fb57463abbb8eeac.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
