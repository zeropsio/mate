# Project Settings looks

- Open `/design-project-settings-next.html?state=index` in light at 390 px and 1480 px. At 390 px
  the index fills the page with zero rows marked current. At 1480 px the list stands alongside the
  Places pane and only Places is marked current. `state=reading-project` holds the index while the
  project name is arriving.
- Each section has a named look at `state=<section>`. At 390 px a section fills the page and its
  Settings press returns to the list. At 1480 px the list marks the section named by the address
  as current beside its open content.
- In the signed-in app, open a project from Projects. Its Settings press comes before Board and
  opens `/group/<groupId>/settings`. Open a section and reload to verify that `?setup=<section>`
  restores it.
- Section authors receive `groupId` from the frame and can wire the section's reads and presses
  inside its own folder.
