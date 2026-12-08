# Project Settings Code

- Open `/design-project-code.html?state=owner-not-on-github` in light at 1440 and 390 px. Weather says “Kept in Mate” in its line; the row is one press with its chevron, the card's width, and nothing beside it.
- `state=developer` shows Weather and the connected repository, each a whole-row link to its repository page.
- `state=three-states` has a 720 px card at desktop. Harbor-web says its push age, harbor-api has the trouble dot and the token refusal, and harbor-infra says “Kept in Mate”. Every row spans the card with its chevron at the right edge and no button beside it, at both widths. The Repositories heading stands alone.
- `state=syncing-and-diverged` shows the push and pause separately. Each row opens its repository page.
- `state=github-return` opens “Connect weather to GitHub” for the selected repository. Close it and check that it stays closed.
- `state=reading` shows the repository placeholders. `state=unavailable` shows the “Repositories are unavailable.” slot with Try again. `state=empty` shows that the project has no code repository.
- `state=git-stage-readers` shows `ada-git, bo-git` on harbor-web, public visibility on harbor-docs and HQ's access failure on harbor-api. Weather has only its repository state.
- `state=almost-full` shows each row's size before its chevron: harbor-web 1.68 GiB, harbor-infra 0 B, harbor-media 4.71 GiB, whose line leads with the attention dot and “Storage almost full: 4.71 GiB of 5 GiB”. The other rows have no dot.
- For a signed-in Look, open Settings → Code on a project with repositories at 1440 and 390 px.
  Use `--wait '[data-zerops-surface="project-code"] ul > li'` so the first frame with repository evidence is captured.
  Compare the rows with the project's repository records; on a kept-in-Mate repository's page, its head offers Connect to GitHub… to who may change remotes.
  On the phone, the facts at the end of a long status line truncate within the card.
