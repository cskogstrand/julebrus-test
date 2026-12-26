# Changelog

## 0.2.27

<!-- release-source: 36b494dff75a5d57306450ac8b518002d94d74e3 -->

- feat: say when you are changing saved points
- fix: keep the save message off the next guest's row
- feat: return to the door after every saved score
- fix: ask before the last person sits a soda out
- fix: keep points closed to those who sat a soda out
- docs: mark the simplification plan as done
- docs: show the simpler app in the screenshots
- fix: keep door counts and points aligned
- fix: ask in the app before deleting your points
- docs: describe sitting out and unfinished calendars
- fix: show the winner after ending the calendar
- feat: show sodas you are missing in the calendar list
- fix: tell my missing sodas from the others'
- fix: let people sit a soda out until its points lock
- fix: show full names around the table on phones
- fix: ask before the same person or soda is added twice
- fix: call sugar the same everywhere in the soda register
- fix: keep a soda's place when searching all sodas
- docs: say how peeking is turned on and off
- docs: bring the design system up to date with the app
- docs: describe the simpler app in the guides
- fix: say how to set up the first account in the log
- refactor: remove unused code and tighten closed cards
- fix: explain accounts, keys and data in plain words
- fix: shorten the help texts in setup
- fix: use the same plain words for doors and results
- fix: say what to do next in error messages
- feat: go straight to the next soda after saving points
- fix: keep the score inside narrow doors on desktop
- feat: add participants with one form and one peeking switch
- feat: fill the calendar from one list of sodas
- feat: suggest a name and next December for a new calendar
- style: remove unused chart colours
- feat: rename colours everywhere and ask before merging sodas
- feat: show your own points across all sodas
- feat: show sodas left first and name a winner only when done
- feat: let test leaders correct, move and swap a soda in one dialog
- feat: make participant sheets easier to read
- feat: put the standings first in results
- feat: say what the download holds and what deleting removes
- feat: set up Home Assistant with one key and one address
- feat: simplify the accounts list and new account form
- feat: simplify account page and protect unsaved changes
- feat: say who to ask about a forgotten password
- docs: shape catching up on several sodas
- fix: say where the calendar picture is shown
- feat: simplify menus, tabs and where things live
- fix: show a new calendar before moving to it
- feat: share rules for remaining and finished sodas
- feat: carry a renamed colour, sugar or container to all sodas
- feat: let test leaders correct a soda in their calendars
- feat: let the test leader finish a calendar
- fix: leave the old photo behind when a door gets a new soda
- fix: stop saving over points given in the meantime
- feat: let participants change points until all are done
- fix: open a new calendar instead of reporting it missing
- fix: keep standings when a participant joins late
- test: make photo test independent of the date
- docs: mark simplification plan as approved
- docs: add simplification plan for approval

## 0.2.26

<!-- release-source: e062ca897a778a0fe6a11cc1a3cb86995067357b -->

- feat(api): add signed picture links to unscored sodas

## 0.2.25

<!-- release-source: 707fcd3d230a5ece7c84929c6a202e9d42569c2a -->

- feat(api): serve soda pictures by id
- feat(api): list sodas still missing scores

## 0.2.24

<!-- release-source: 8e1628304b3b6b3ab93e64d2bc1b4766eb60effd -->

- fix: keep the bottom menu in place after scoring
- fix: keep users logged in while they use the app

## 0.2.23

<!-- release-source: 183c2c058be5f1d115706e4f9affc36e725d833e -->

- feat(people): add search, sorting and own places to score sheet
- feat(scores): block sitting out once scoring starts
- feat(scores): let participants edit notes on saved points

## 0.2.22

<!-- release-source: a385bf2ddbed008f279c41787c2de8f697921d76 -->

- feat(scores): lock saved points for participants

## 0.2.21

<!-- release-source: 081fa05af58afb15c6b12c3cfcf0c8cda4a624c0 -->

- style(results): tint 2nd and 3rd place rows silver and bronze
- style(finale): use silver and bronze on the podium
- style(results): use silver and bronze for 2nd and 3rd place

## 0.2.20

<!-- release-source: 576b3513bfa0339a521eb53dfeabbb9fb4bcae77 -->

- feat(calendar): show 2nd and 3rd place medals on doors
- feat(calendar): show soda picture on today's door
- style(calendar): keep add-soda cue at door label size
- style: match hidden and waiting scores to neighbour type

## 0.2.19

<!-- release-source: 721bb5da298b049fc29840883170908e5db9b09a -->

- feat(admin): split the admin page into tabs
- feat(setup): flag duplicate sodas in a calendar

## 0.2.18

<!-- release-source: bfa433b8e323a925f40b200b047326addae48033 -->

- revert(day): remove vibration on taps
- fix(nav): stop Safari reloading the app on every page change

## 0.2.17

<!-- release-source: cc8c720eb6bc2f132afa8a8fb616fe00ce988a58 -->

- feat(day): vibrate on ½ key and sitting out
- feat(day): vibrate on score taps and door peeks
- style(calendar): show "Gi poeng" cue on doors

## 0.2.16

<!-- release-source: 37a2a0cde4cd79ee742d604db7e943302c486198 -->

- docs: add repository instructions and task-specific documentation
- feat(scores): hide points until the whole table has scored

## 0.2.15

<!-- release-source: 637973644a76110d45117ac9b01b119c14723edb -->

- style(day): give skip button a border like cancel
- feat(sync): push changes to open screens over SSE

## 0.2.14

<!-- release-source: 938b2470d2f8e6c2aa6342c97e528591a789c5f7 -->

- feat(day): lead the back link to the page a door was opened from
- feat(results): fit per-participant table and sort on phones
- feat(day): fill missing soda facts and edit sodas in place
- fix(day): widen colour prompt and line up table values
- build: retry npm ci on stalled registry connections

## 0.2.13

<!-- release-source: 039556f4e5196405f24547c446e123005f6132aa -->

- feat(day): show soda edit link as a pencil icon
- fix(day): put colour prompt on its own row
- feat(ui): add calendar front page, name in top bar

## 0.2.12

<!-- release-source: bd8c3cbb8b5d7e515560b55d1f6f970d35fa7116 -->

- feat(setup): pick soda facts with icons
- feat(setup): use soda fact icons in the soda list
- feat(ui): put soda fact icons under the photo
- feat(ui): show sugar as icon-only soda fact
- feat(calendar): add icons to door counters

## 0.2.11

<!-- release-source: c55c27065d6dbe398ace7a5d5bcc1866343ed0f4 -->

- fix(ui): give avatar initials their own text color
- feat(score): show avatars on the sheet's next and skip buttons
- feat(ui): show avatars at the table and in the activity log
- feat(score): always show avatar on scorer chips
- feat(score): put ½ back on the pad, add criterion icons
- feat(ui): show avatars beside names in search, matrix and sheet
- feat(score): edit notes in a dialog, show them as tags
- feat(score): show one criterion pad at a time
- feat(score): keep save disabled until every criterion has points
- fix(dev): let Vite reload past the leave guard
- feat(sodas): pick sodas from the product catalog
- fix(dev): stop when the API port is taken
- feat(photos): product photo history with doors pointing at one
- feat(photos): keep a soda's photo on its product
- feat(score): add Lukt as a fourth criterion
- fix: keep photo thumbnails in the left column on phones

## 0.2.10

<!-- release-source: 9a019e2c7cd70dfaf8793d9cc2492560538d078f -->

- docs: refresh design records after the review round
- fix: one-Escape search, soda figures in search, smaller font payload
- style: put every radius on the token scale
- perf: cache content-addressed photos for a year
- fix(copy): say "kalender", quieter peek, running calendar first
- feat: show the calendar photo as a framed cover
- feat(standings): provisional leaders and a season finale
- feat(score): pass the phone on with one tap
- fix(responsive): 44px compact controls on touch, survive 200% text
- fix(a11y): working photo zoom, visible focus, 3:1 control edges
- docs: refresh product and design records
- feat: tidy soda edit card on phones

## 0.2.9

<!-- release-source: b09449559237a1412ddb53e805c3bdf3ebca5bed -->

- feat: zoom soda photos, edit one soda, compact soda table on phones

## 0.2.8

<!-- release-source: ee85599131c93c438d931e9928bfcabc6bd23ec8 -->

- feat: let a participant sit a soda out

## 0.2.7

<!-- release-source: 172e24bcaca0de89efdffcbef9768ed24db3cdff -->

- feat: show a refresh notice when a new version is installed

## 0.2.6

<!-- release-source: 7e03a4c32ad6d474bac468f6b08aaa5f9ce2c2a0 -->

- feat: make the app installable on the homescreen

## 0.2.5

<!-- release-source: 0e164d11f47e9a8923f7c5068a45de04723e4604 -->

- docs: make README an inviting app page with screenshots

## 0.2.4

<!-- release-source: 65217efa6e9c71d870cc3c114706cfb0b9d9b77a -->

- feat: show brand and soda name apart everywhere

## 0.2.3

<!-- release-source: 8ed18cff7f3038869d92d7fcb4cf52f8852676f4 -->

- feat: add today's soda and photo to the read API
- fix: copy buttons work over plain HTTP

## 0.2.2

<!-- release-source: 136550a30fa5b83157df725c236617d5a9115c3c -->

- feat: show the header picture on calendar cards
- feat: list ended tests in their own section
- feat: add a header picture to each test
- feat: rename the setup tab Test to Innstillinger
- feat: show colour, sugar and container in the soda name list
- feat: let the leader set an unknown soda colour on the day
- feat: split account names into first and last name
- feat: send logged-out visitors to the login page
- feat: make your own score sheet the default
- fix: keep date fields inside their card on phones
- feat: show three calendar doors per row on phones
- fix: keep the setup table from restyling calendar doors
- feat: add per-key API access levels and ICS calendar feed

## 0.2.1

<!-- release-source: ded7cca3b4c7b3192ae9108916c879e2ff44109d -->

- No changes beyond release metadata.

## 0.2.0

<!-- release-source: 1e26f4c2f3755f714aba126410096efabb1e4f0f -->

- chore: add a dev preview launch config
- docs: describe the calendar redesign, product catalog and dashboard
- feat: add a soda dashboard comparing products across calendars
- feat: let users edit their profile and avatar, and admins edit users
- feat: plan sodas in a batch table linked to brands and products
- feat: redesign the app as a christmas calendar with light and dark themes
- feat: hide future doors with a peek rule set by the test leader

## 0.1.1

<!-- release-source: c6c0a3c0d43cebc4b80654e8936b9b44b90beb30 -->

- feat: add Home Assistant app and GHCR releases
- feat: add soda photos and style detail dropdowns
- feat: add admin data tools and 2025 seed
- feat: add family julebrus tasting app
- Add Julebrus test 2025 template
- Add .gitignore to exclude IDE configuration files

## 0.1.0

- Første versjon som kan installeres fra Brusklubbens app-repo i Home Assistant.
