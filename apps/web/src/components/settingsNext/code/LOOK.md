# Project Settings Code

- Open `/design-project-code.html?state=owner-not-on-github` in light at 1440 and 390 px. Weather has a neutral dot, “Kept in Mate · not on GitHub”, and one Connect to GitHub button.
- `state=developer` shows the authority sentence once and the same repository without a connect button.
- `state=three-states` has three rows. Harbor-web offers Open on GitHub, harbor-api offers Reconnect, and harbor-infra offers Connect to GitHub. All three have a dot and full state words. At 390 px, the controls and long state words fit inside the card.
- `state=syncing-and-diverged` shows the push and pause separately. Each row opens the GitHub repository.
- `state=github-return` opens “Connect weather to GitHub” for the selected repository. Close it and check that it stays closed.
- `state=reading` shows the waiting read. `state=empty` shows that the project has no code repository.
- For a signed-in Look, open Settings → Code on a project with repositories. Use
  `--wait '[data-zerops-surface="project-code"] ul > li'` at 1786 and 390 px. The section appears
  during the HQ read. The selector waits for a repository record to render.
- As an Owner or Admin, check that the description about where code is kept appears once under
  Repositories. As a Developer or read-only member, check that the role sentence appears there
  once. At both widths, compare the rendered rows, dots, state words and actions with the
  project's repository records and the viewer's role. Check that the full rows fit at 390 px.
