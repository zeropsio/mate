# Project page looks

- Open `/design-project-home.html?state=overview-wizzard` in light at 1786 × 1000 and 390 × 1000.
  The pill stands above the page with Wizzard lit; its press unfolds the places popover, and
  Amos's part opens Amos's chat in one press. Overview leads back to the list. Wizzard has the
  project actions and no Board press: the Board is the pill's. Overview is picked and all five tab
  names fit on both widths. At narrower widths the inactive tabs fold to icons and the picked tab
  keeps its name.
- `state=overview-harbor` shows “Production is down” and “Ask Juno to fix it”. Compare the three
  Places rows with the Places tab. Production shows “Down · the last deploy failed” with a red dot,
  one address and “+3 more”. Stage EU has an amber dot, the branch once and the deploying
  commit. Each of the four Mate cards shows a change chip, activity and time. The three Code rows
  show the same repository summaries as Code, with a dot on the repository that needs attention.
  Open goes to the Code tab. Check both widths.
- `state=overview-fresh` shows “Add a Mate to start work here” as the only Add a Mate press, and
  “No Mates yet” alone under Mates.
  `state=overview-reader` adds “You can read this project” and drops the project actions. It has no
  next step or Add a Mate press. Its Access link reads “View”.
- `state=overview-unavailable` shows “Places are unavailable.”, “Mates are unavailable.” and
  “Repositories are unavailable.” after the project read settles.
- `places-wizzard`, `mates-wizzard`, `access-wizzard` and `code-wizzard` show the same pill and
  header. `mate-harbor` is Finch's settings: the pill names Finch, where Overview's names Juno.
  Mates lists Amos above Automated Mates. Access lists the project's 17 people above Merging.
- For a signed-in local look, set `VITE_HQ_ORIGIN` to the project's Mate HQ before starting
  `vp run dev`. Open `/group/<groupId>/settings` and compare the Overview Places and Code rows
  with their tabs. Check the Mate cards' chips, activity and times. Choose Access and reload. The
  address keeps Access selected. Check the people and Merging at phone width.
- Open a matching GitHub return at `/group/<groupId>/settings?mirror=<groupId>&repo=<name>`.
  Code opens its repository picker and the address becomes `?tab=code`. Reload keeps Code open.
