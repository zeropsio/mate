- **Global Settings lists You and Organization.** Open
  `/design-settings-nav.html?state=default` in light at 1786 × 1000 with a 435 px menu.
  Count two group headings and look for the highlighted Appearance row.

- **Global Settings opens its own section list below 821 px.** Open
  `/design-settings-sections.html?state=default` in light at 390 × 844. Count five sections
  under You and six under Organization. In `member`, Billing and Activity leave the list.
  In `without-organization`, Automation is the only Organization row. In the signed-in app,
  open Settings from the account menu, choose Appearance, then use Settings in the trail to
  return to the list. Back in the list's trail returns to the main app.

- **Account and HQ have their own Settings pages.** In light appearance at 1786 × 1000 with a
  435 px menu, open Account under You. At 390 px, open Account from the Settings section list.
  Read the identity, the active role and organization on its line, and the Sign out button.
  Open HQ under Organization and check the organization policy and HQ card after their reads arrive.
  The organization switch is in the account menu.
  Use `/design-account.html?state=default` for the Account row and
  `/design-hq.html?state=default` for HQ and policy arriving after first paint. Use the HQ
  `read-only` state for a member's view of the policy.

- **Vault.** From the Board, open Settings and check that Vault is first. In
  `design-project-page.html?state=vault-arrival`, the Places group starts with Production and
  Stage, followed by Wren in Mates. As the reads arrive, Production says three values and one
  not set, with a mark before its chevron. Open the whole row to reach the Production vault.
- **Places.** In `design-project-page.html?state=places-dns`, the Production row says
  one address and wears the same attention mark as Places while DNS is waiting. The Stage
  rows hold their standing and address counts. `places-setup` keeps the Production setup
  card and gives the optional Stage one action. Check the rows at desktop width and 390 px.
- **Project.** In `design-project-page.html?state=project`, Name shows Tea and opens the
  rename dialog. Spend shows $5.60 this month and leads to Tea in Usage. Delete project is a
  destructive row in Danger zone and opens the deletion review. In `project-reader`, Name is
  read-only and the Spend and Danger zone rows are unavailable.
- **Billing.** In `design-spend.html?state=default`, the daily chart shows 30 days of compute
  and model token costs.
- **Place details.** Open a Zerops or Git-delivered environment to see its title, verdict and
  actions inline, including recovery after a failed release. On a Zerops place, Addresses comes
  first, with each service's domains, Zerops addresses and direct access together and IP
  addresses underneath. At desktop and 390 px, Production shows Releases and its live tag on
  one row. Open the row, then expand a release to see what it carried. Open What runs to see the
  service table. Vault opens the same drawer as the Vault section. Access leads to this place's
  column in People and access. On a Zerops Stage, check Deploys. On a Git production, open
  Releases below Delivery.
  Services built from one repository share a group. Each commit that the release carried
  from that repository appears once in the group.

- **Mates lists configuration.** In `/design-project-page.html?state=mate-lines`, read the available
  ownership, sign-in and version on each Mate's row. Check that the marks point to sign-in and
  lifecycle actions that need attention. Read the Add a Mate reason in full when setup files are missing.

- **Mate details group configuration.** Read the own Mate, automated Mate, operation waiting and
  not connected states in `mate-settings` at 390 px and in the desktop column. Check that each row
  is at least 48 px tall and holds at most one control. Read failures in full and check the
  lifecycle actions, including Continue beside End when an operation waits. Name and face opens a
  single sheet. Compare the project and role beside Change and read the held reason when an
  operation waits. Who has access opens the Mate's column in People and access. On a phone, the
  list names the Mate and each person's row shows their level there. Workspace shows the version,
  Vault value count and Platform service count on their own rows. Notify me is in Only for you.
  Delete opens the review from Danger zone. In Agents, compare each row with the same Mate's agents
  in the conversation's Zerops panel and follow Provider instances and Usage sources for that Mate.
  On an automated Mate, follow the organization key row to Automation settings. While the Mate
  connects, read the pending states in Agents, Mate and Workspace alongside the Project rows.

- **Persona and Tools open from the Mate page.** In `mate-settings` state `own-mate`, open Persona
  and Tools after their summaries arrive. Compare the current persona and templates with the
  Persona tab, and the configured tools and Add a tool press with the Tools tab. The Tools tab also
  reflects its conversation's agent and proposals. At 390 px, check that each sheet fits and
  closes back to its row.

- **Automation groups its pool and task sources.** In
  `/design-project-page.html?state=mates-automated-one`, open the automated Mate's page from its
  row. The organization spend row takes admins to the budget's settings. In Task sources, the Add
  button beside the title opens the menu of source kinds, including when the group is empty.

- **People and access shows grants by person on phones.** Scroll a wide People table within its
  section at `/design-people.html?state=many`. Match its column names to Places and Mates and look
  for the `set here` badge beside an override. At 390 px, press a person's row in Settings and
  compare their summary with the levels on their own screen. Follow People in the trail to return.
  The person's screen is at `/design-people.html?state=person`, with `person-read-only` and
  `person-unavailable` for the other states. Invite from People and grant read access from a
  pending request.

- **Code links to each repository.** Compare `/design-project-page.html?state=once-full-code` with
  `/design-project-page.html?state=code-synced`. Read the remote and sync status in the line. Use
  Connect on a repository awaiting its first mirror or follow the chevron to the repository page.
  In `code-stopped`, the remote that refused its token carries an attention dot before its chevron.

- **Project Settings navigation.** At 390 px, `project-page` state `default` opens the section list
  with eight summaries. When the domain read arrives, Places shows a dot. In `places-dns`, the
  Production row carries the same dot. In `place-detail`, the trail leads through Places and
  Settings to the project. At 821 px and wider the section column sits beside the open section,
  with Vault open on entry and Back to Board in the header. In `mate-detail`, the column lists the
  project's Mates under Mates and highlights the open Mate.

- **Merging and releasing groups controls by who they affect.** At 390 px open
  `/design-project-page.html?state=merging`. Check Who decides and Automatic steps under For the
  project, and the draft mode and new work choices under Only for you. The roster arrives after
  first paint and names who set Automatic steps. At 1786 × 1000 open
  `/design-project-automation.html?merging=limited`. Choose Everyone and check that its radio is
  selected on that press. Choose the restricted policy, pick a person in the sheet, and press
  Done. The sheet closes and the restricted radio shows the new count.

- **General holds browser preferences.** Open `/design-general-settings.html?state=default` in
  light at 1786 × 1000 and `/design-general-settings.html?state=narrow` at 390 px. Under Settings ›
  General, check Notifications, Composer, Display, About and Labs. About identifies the running
  version. Open Labs to see the Adobe Express preview switch.
- On `project-page` state `mate-agent`, the trail ends in `Mates / Wren / Agents / Claude Code`.
  The editor and Claude Code logins share Wren's connection. Agents in the trail opens the list
  shown in `mate-providers`. In `mate-usage-sources`, the trail ends in `Agents / Usage sources`
  above Wren's hub sources. In `mate-agent-connecting`, the editor waits for Wren's connection and
  configuration. With view-only access to a Mate where you signed in to Claude Code, follow Manage.
  The provider editor is read-only and your login offers Sign out in Logins.
- In `notice-stack` state `N-provider-update`, the Claude Code update notice offers a Settings
  action.
