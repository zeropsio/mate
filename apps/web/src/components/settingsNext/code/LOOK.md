# Project Settings Code

- Open `/design-project-code.html?state=owner-not-on-github` in light at 1440 and 390 px. Weather says “Kept in Mate” and has one Connect to GitHub… button on the title line.
- `state=developer` shows Weather without a button and the connected repository as a whole-row GitHub link.
- `state=three-states` has a 720 px card at desktop. Harbor-web opens GitHub from the whole row with ↗ at its end, harbor-api has the trouble dot and Reconnect…, and harbor-infra has Connect to GitHub…. The right edges of the three actions line up at both widths. At 390 px the trouble line has room for `acme/harbor-api` below the button. The Repositories heading stands alone.
- `state=syncing-and-diverged` shows the push and pause separately. Each row opens the GitHub repository.
- `state=github-return` opens “Connect weather to GitHub” for the selected repository. Close it and check that it stays closed.
- `state=reading` shows the repository placeholders. `state=unavailable` shows the “Repositories are unavailable.” slot with Try again. `state=empty` shows that the project has no code repository.
- `state=git-stage-readers` shows `ada-git, bo-git` on harbor-web, public visibility on harbor-docs and HQ's access failure on harbor-api. Weather has only its repository state.
- For a signed-in Look, open Settings → Code on a project with repositories at 1440 and 390 px.
  Use `--wait '[data-zerops-surface="project-code"] ul > li'` so the first frame with repository evidence is captured.
  Compare the rows and their one action with the project's repository records and the viewer's role.
  On the phone, the facts at the end of a long status line truncate within the card.
