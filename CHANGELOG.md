# Changelog

## 0.3.0

<!-- release-source: 67ac2211a81eec65f90a45aca03052b00fe48bf1 -->

- feat: show Ko-fi's own symbol on the support button
- feat: make the support link in Admin a button
- feat: move the support link to Ko-fi
- docs: say that the app is free and support is voluntary
- feat: let administrators support the app if they want
- docs: correct when deletion asks first
- docs: make every household an equal user of the app
- docs: say that julescore can be turned off
- docs: describe optional julescore, deletion and running without Home Assistant
- docs: describe touch, motion, navigation and doors as built
- docs: describe how to delete calendars, participants and accounts
- feat: delete accounts under Admin
- feat: delete calendars and participants with points
- fix: name the julescore choice in the log as in the settings
- feat: suggest a name without jul for other tastings
- feat: delete an account
- feat: explain each category until your first points in a calendar
- feat: score sodas without julescore where the calendar has none
- docs: describe results without julescore
- fix: keep every category visible in Alle bruser with large text
- fix: keep dates and points inside the card with large text
- feat: delete a calendar
- docs: mention the explanations of the categories
- docs: describe the julescore choice and kept points
- feat: choose whether a calendar gives julescore
- build: say where the source of the image's packages is
- feat: remove a participant who has given points
- fix: open the list of licenses in the browser
- feat: follow each calendar's categories in the results
- docs: describe the bottom bar and the new doors
- feat: let the soda figure fill its door
- feat: keep unsaved points when the page closes
- build: ship the licenses of what the app includes
- docs: add the MIT license
- feat: let a calendar leave out julescore
- feat: add a bottom bar on phones outside a calendar
- docs: describe the December start and the login message
- feat: open the copied login with a greeting
- feat: start a calendar made in December today
- docs: point to the guide for running without Home Assistant
- docs: describe the first calendar, the soda list and the home screen tip
- docs: describe the evening's result and hidden criteria
- fix: hyphenate names on the podium only where the steps are narrow
- fix: fit the winner's name in the title with very large text
- feat: leave out criteria nobody has scored in the results
- feat: end the evening on the result and the next door
- fix: tidy the empty doors and the wait for the first door
- fix: keep long names whole on the podium with large text
- fix: show whole names on the doors that are not open yet
- fix: keep the medal inside its door
- feat: let today's door swing open the first time you see it
- fix: show the logged-out message only on the login form
- docs: describe the question before the last points and the top three
- feat: put the podium beside the sodas left on a wide screen
- feat: say that the choices in the calendar settings save at once
- style: give the calendar filter the same edge as other fields
- style: give the soda figures a light edge in the dark theme
- style: draw checkboxes in the app's own look
- feat: say colour, container and sugar in words on the door page
- fix: open the score sheet without cutting the top bar in half
- fix: let points and medals grow with large text
- fix: keep the focused field clear of the buttons in a long dialog
- feat: show the top three as figures above all sodas
- fix: give every page inside a calendar the same width and centre
- feat: show how many doors have a soda in an empty calendar too
- feat: ask the test leader before the last points are saved
- fix: keep the next button in place when the points are shown
- feat: tell you when you have been logged out
- fix: keep the theme button at the right edge when logged out
- feat: name the winner in the finale title
- fix: stand the podium on one floor
- feat: tell first-time tasters what to do on Luker and Resultater
- fix: let calendar files up to 64 MB be imported
- fix: open a door without a flash of the loading page
- feat: let the podium rise when a winner is declared
- feat: turn over the points when everyone is done
- feat: show the Brusklubben icon in the app store
- docs: explain backup, forgotten password and HTTPS proxy
- fix: keep the login on HTTPS when a proxy is set up
- fix: limit login attempts per person behind a proxy
- feat: let dialogs, the menu and messages open and close softly
- feat: show which way you go when the page changes
- style: keep login help and next step close to the form
- fix: accept calendar files up to 64 MB
- feat: offer the home screen where phone users see it
- fix: return to the same place on the page when going back
- feat: reset a forgotten password from the app options
- feat: lead a new test leader from sodas to participants to the doors
- fix: send others' points only once a soda is finished
- feat: start the first calendar right after the first account
- feat: show what Brusklubben is on login and first start
- fix: keep sodas behind closed doors out of the soda list
- fix: give each field the right phone keyboard
- fix: show when buttons, rows and cards are pressed on a phone

## 0.2.29

<!-- release-source: b7cf584ba9fc090faf9035a203699b6b30573309 -->

- fix: make moving a ten and picking a winner easier to follow
- fix: keep points of unfinished sodas out of the activity log
- fix: keep backups restorable when the picked winner is removed
- feat: allow one ten per category in each calendar
- feat: settle equal averages by taste and let the leader pick

## 0.2.28

<!-- release-source: 9c681640258c95fee238166b0bcd2681fb250590 -->

- chore: point release notes at the rewritten history
- feat: drop the built-in 2025 calendar

## 0.2.27

<!-- release-source: 67bd3280f173b486b77d261584d2770199bd0929 -->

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

<!-- release-source: 39f3739ad0acc5a7df8617168f93b9e738eaf75e -->

- feat(api): add signed picture links to unscored sodas

## 0.2.25

<!-- release-source: 02eaeb859fd6df91106edfe80556e8b83a1deca6 -->

- feat(api): serve soda pictures by id
- feat(api): list sodas still missing scores

## 0.2.24

<!-- release-source: 5cd21ea17a9eace370a4bb175c735fb5f9211b24 -->

- fix: keep the bottom menu in place after scoring
- fix: keep users logged in while they use the app

## 0.2.23

<!-- release-source: 17f2deaed55e35722442658653a68001f88a1ee6 -->

- feat(people): add search, sorting and own places to score sheet
- feat(scores): block sitting out once scoring starts
- feat(scores): let participants edit notes on saved points

## 0.2.22

<!-- release-source: e4c2d683e59a106396fa130ff19229d42582dd7f -->

- feat(scores): lock saved points for participants

## 0.2.21

<!-- release-source: 4329f762d532a5e14c249102c720b07b14d10a66 -->

- style(results): tint 2nd and 3rd place rows silver and bronze
- style(finale): use silver and bronze on the podium
- style(results): use silver and bronze for 2nd and 3rd place

## 0.2.20

<!-- release-source: 80fd5ee2dd24abc25dd8589e84669f0e23a67217 -->

- feat(calendar): show 2nd and 3rd place medals on doors
- feat(calendar): show soda picture on today's door
- style(calendar): keep add-soda cue at door label size
- style: match hidden and waiting scores to neighbour type

## 0.2.19

<!-- release-source: 94e032b41c058a6a7bb0b51e043a9defc3612db2 -->

- feat(admin): split the admin page into tabs
- feat(setup): flag duplicate sodas in a calendar

## 0.2.18

<!-- release-source: fb80534d0b65229e8aa2f49f0b87fd5fb652457f -->

- revert(day): remove vibration on taps
- fix(nav): stop Safari reloading the app on every page change

## 0.2.17

<!-- release-source: 1f8e6daba8139505b78a6a2b304d81f5a55a28c6 -->

- feat(day): vibrate on ½ key and sitting out
- feat(day): vibrate on score taps and door peeks
- style(calendar): show "Gi poeng" cue on doors

## 0.2.16

<!-- release-source: e4f2f4d22bb2c6574c5dc3a60a59c06f347423bd -->

- docs: add repository instructions and task-specific documentation
- feat(scores): hide points until the whole table has scored

## 0.2.15

<!-- release-source: ca7de31440ead8e434dda7471b697796a982b2bf -->

- style(day): give skip button a border like cancel
- feat(sync): push changes to open screens over SSE

## 0.2.14

<!-- release-source: 853dec700a0b2dff7c995779f3ee8040e5b068de -->

- feat(day): lead the back link to the page a door was opened from
- feat(results): fit per-participant table and sort on phones
- feat(day): fill missing soda facts and edit sodas in place
- fix(day): widen colour prompt and line up table values
- build: retry npm ci on stalled registry connections

## 0.2.13

<!-- release-source: 99c7f8221bd87ad1dc68dfc6a28b97dd5fec8b4a -->

- feat(day): show soda edit link as a pencil icon
- fix(day): put colour prompt on its own row
- feat(ui): add calendar front page, name in top bar

## 0.2.12

<!-- release-source: 3dcaa37300aee3f8ea14d00886f434184cd37af7 -->

- feat(setup): pick soda facts with icons
- feat(setup): use soda fact icons in the soda list
- feat(ui): put soda fact icons under the photo
- feat(ui): show sugar as icon-only soda fact
- feat(calendar): add icons to door counters

## 0.2.11

<!-- release-source: bb461eb0b37505bdfbe900d01ddb2145985cd899 -->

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

<!-- release-source: 76b96f1c033e1bd3df5faa451496dc669f923914 -->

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

<!-- release-source: 7674e2361c2a5b472321b4a22655f227fe166f73 -->

- feat: zoom soda photos, edit one soda, compact soda table on phones

## 0.2.8

<!-- release-source: 3426b20652b9e990e58a24e116fa93293619c8cf -->

- feat: let a participant sit a soda out

## 0.2.7

<!-- release-source: 0ff18f7b3a0bd68088b76f4f0901c64584e785aa -->

- feat: show a refresh notice when a new version is installed

## 0.2.6

<!-- release-source: aa9648a724bd939bb08952f15bc53ca26fe8b24a -->

- feat: make the app installable on the homescreen

## 0.2.5

<!-- release-source: ac7e70701b517bdea41553d6b3b54c11152fc04f -->

- docs: make README an inviting app page with screenshots

## 0.2.4

<!-- release-source: 1aa20019be0f755aeed3831ab3020fd109a8447f -->

- feat: show brand and soda name apart everywhere

## 0.2.3

<!-- release-source: 79b09d8e2244772257c61c8ac257feb7cf3a3a67 -->

- feat: add today's soda and photo to the read API
- fix: copy buttons work over plain HTTP

## 0.2.2

<!-- release-source: fcb1779f8eec09b5924cd42ef7054e0dff15360a -->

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

<!-- release-source: 5fbd110d051ef9b00ad156eb8d33f8451fe293a0 -->

- No changes beyond release metadata.

## 0.2.0

<!-- release-source: aa9237b4e9a835a57c4b1cb8ccc64df267b88b90 -->

- chore: add a dev preview launch config
- docs: describe the calendar redesign, product catalog and dashboard
- feat: add a soda dashboard comparing products across calendars
- feat: let users edit their profile and avatar, and admins edit users
- feat: plan sodas in a batch table linked to brands and products
- feat: redesign the app as a christmas calendar with light and dark themes
- feat: hide future doors with a peek rule set by the test leader

## 0.1.1

<!-- release-source: d0012e05dd077d964b6bc38b681a52c9ab3b188b -->

- feat: add Home Assistant app and GHCR releases
- feat: add soda photos and style detail dropdowns
- feat: add admin data tools and 2025 seed
- feat: add family julebrus tasting app
- Add Julebrus test 2025 template
- Add .gitignore to exclude IDE configuration files

## 0.1.0

- Første versjon som kan installeres fra Brusklubbens app-repo i Home Assistant.
