# Settings Places

- Use light at 1786 × 1000 and 390 × 844. `wizzard` shows one running Production with what it brought, a Zerops address, the Vault count and who reaches it. The “No Stage” slot describes trying changes on a copy of Production. The solid Drafts card comes last.
- `harbor-failing` shows Production Down, the failed hairline and two failure actions above Addresses. Four Production addresses have four Copy buttons. Two Stages precede the “Another Stage” slot, which describes keeping another copy. Drafts comes last. At 390 px the failure actions sit below the status and the cards fit the viewport.
- `fresh` shows why Production is empty, the Owner's setup action and the solid Drafts card. `harbor-read-only` shows View values and leaves out structure and failure actions.
- `git-stage` shows Stage's CI result, destination branch, Open on GitHub and Who reaches it. Production has Addresses and Vault. Drafts follows both places.
- `harbor-dns` opens Production with the records for `www.harbor.example` visible in Addresses. The live `harbor.example` address shows “Your domain” as plain text. In a signed-in project, open `?tab=places&place=<id>&domain=<name>` and check that the corresponding card and its pending DNS records open.
- `wizzard-vault-reading` shows “Reading values” in the Owner's Vault row while the offer is pending. The settled `wizzard` row has “Open values”. The values sheet names the same place.
- `wizzard-vault-failed` shows “Couldn't read values”. Open “View values” and check that Production's sheet offers “Try again”.
- `reading`, `outside`, `withheld`, `unfinished` and `unavailable` show the remaining read and setup states in the same card layout.
