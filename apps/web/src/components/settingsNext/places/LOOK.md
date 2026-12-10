# Settings Places

- Use light at 1786 × 1000 and 390 × 844. `wizzard` shows one running Production with what it brought. Addresses has no count. “On a Zerops address only” stands above “weather-example.prg1.zerops.app · weather”. The “No Stage” slot describes trying changes on a copy of Production. Drafts comes last and its section line describes how a Mate starts the next draft and where it builds.
- `drafts-unavailable` at 390 px fits “Draft settings are unavailable.” on the Drafts row. `reading` shows the Drafts placeholder.
- In `/design-project-home.html?state=places-wizzard` and `wizzard`, Vault says “1 value” and Drafts shows “Step by step”, “Ask before starting the next draft” and Change. Change opens the Draft settings dialog with the current choices selected. In a signed-in project `?tab=places` names its draft mode when the read settles.
- After pressing `button[aria-label="Change how your drafts start"]`, capture Draft settings once its opening transition has finished. The dialog role is present while the popup is still transparent. The image should show the title and all three groups of mode choices at full opacity.
- `harbor-failing` shows Production Down, the failed hairline and two failure actions above Addresses. Four Production addresses have four Copy buttons. Two Stages precede the “Another Stage” slot, which describes keeping another copy. Drafts comes last. At 390 px the failure actions sit below the status and the cards fit the viewport.
- `fresh` shows why Production is empty, the Owner's setup action and the solid Drafts card. `harbor-read-only` shows View values and leaves out structure and failure actions.
- `git-stage` shows Stage's CI result, destination branch, Open on GitHub and Who reaches it. Production has Addresses and Vault. Drafts follows both places.
- In `git-stage`, each Who reaches it row carries a chevron and opens Access for the same project.
- In `/design-project-home.html?state=places-wizzard`, press Add a Stage. The setup sheet names Wizzard. Closing it returns to the Places tab behind it.
- `harbor-dns` opens Production with the records for `www.harbor.example` visible in Addresses. The live `harbor.example` address shows “Your domain” as plain text. In a signed-in project, open `?tab=places&place=<id>&domain=<name>` and check that the corresponding card and its pending DNS records open.
- `wizzard-vault-reading` shows “Reading values” in the Owner's Vault row while the offer is pending. The settled `wizzard` row has “Open values”. The values sheet names the same place.
- `wizzard-vault-failed` shows “Couldn't read values”. Open “View values” and check that Production's sheet offers “Try again”.
- `reading`, `outside`, `withheld`, `unfinished` and `unavailable` show the remaining read and setup states in the same card layout.
