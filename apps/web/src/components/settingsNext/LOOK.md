# Project page looks

- Open `/design-project-home.html?state=overview-wizzard` in light at 1786 × 1000 and 390 × 1000.
  Projects leads back to the list. Wizzard has Board with a count of one, All sites and the project
  actions. Overview is picked and all five tab names fit on both widths. At narrower widths the
  inactive tabs fold to icons and the picked tab keeps its name.
- `state=overview-harbor` shows one “Production is down” card with a failed hairline and “Ask Juno
  to fix it”. The Places card has three rows and Production has four addresses. Mates shows
  four cards and the personal Mate count. Access and Spend sit beside each other at desktop width
  and Access comes first at 390 px. The Code rows open Code.
- `state=overview-fresh` shows “Add a Mate to start work here” as the only Add a Mate press.
  `state=overview-reader` adds “You can read this project” and drops the project actions. It has no
  next step or Add a Mate press. Its Access link reads “View”.
- Open a stale project link. Once the project read settles as unavailable, Overview shows
  “Places are unavailable.” and “Mates are unavailable.”
- `places-wizzard`, `mates-wizzard`, `access-wizzard` and `code-wizzard` show the same header.
  Mates lists Amos above Automated Mates. Access lists the project's 17 people above Merging.
- Open the signed-in project at `/group/<groupId>/settings`, choose Access, and reload. The
  address keeps Access selected. Check the people and Merging at phone width.
- Open a matching GitHub return at `/group/<groupId>/settings?mirror=<groupId>&repo=<name>`.
  Code opens its repository picker and the address becomes `?tab=code`. Reload keeps Code open.
