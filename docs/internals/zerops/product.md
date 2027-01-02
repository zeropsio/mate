# Mate: the product a design starts from

Every UI design reads this page whole before its first sketch. It states the consensus only. A
product decision rewrites it in the same change. Concepts are defined once, in
`zeropsio/mate-hq:docs/architecture/vocabulary.md`; **V: Term** below names that term's entry, and
this page adds only what a design needs on top. User-facing words are the
[copy glossary](design-system.md#2-copy-glossary); the look is the kit
([design system §7](design-system.md#7-building-with-the-kit)).

## 1. What Mate is

- A tool that takes a person's project simply all the way to production and keeps it running,
  round and round the development cycle.
- A Mate is a colleague, always called by name, with a computer of its own and one conversation
  you come back to. V: **Mate**.
- Three systems: **HQ** decides who, what and where; the **Mate server** with the web is the Mate
  you talk to; the **Mate computer** (zcp, named only in its tooltip) runs the Mate's work.
  V: **Mate**, copy glossary **Mate computer**.
- HQ knows what runs and what does not.

## 2. Who uses it

- One interface serves every kind of user: a first visit, a solo builder, rapid development and a
  team. No group is served at another's cost.
- Three journeys: (a) from nothing to production, (b) iterating over production, (c) several
  people working over production. Design for (a) first: a newcomer asks for something and
  iterates to the first launch.
- The loop binds every surface: a person states an intent and wants to see the result, look it
  over and adjust it, or turn to something else in parallel, or keep several things going at once.
  Once satisfied, they want it to become a pull request, merged into main or released. Mate stays
  out of the way where it is not needed and is exactly where it is needed when the person may want
  it. What people want first is to see and try whether the result is what they asked for.
- One model, no modes: nothing accepts a Draft but a person's Accept, and it merges only by their
  Merge or the merge their Accept asked for. The one exception, until the core-model review
  decides it: an automated Mate's Draft with no author is accepted by HQ's Rule without a press.
  Copy never splits the world into "mine" and "ours".
- Work shows your own things and your own crew first.
- Access: what a person's Zerops role can do, they can do in Mate. Access to a Mate opens
  everything in it. A read-only colleague cannot start a run. A person without a Production token
  is not offered a release. A person watching another's Mate gets every press HQ offers them on its
  changes (Check again, Merge, Accept); only acts in its conversation stay its operator's.
  V: **Person standing**.
- When a person leaves, their work stays as it is.
- Team communication is a light note on a conversation, for the person running its agent; Mate
  does not duplicate what a team already does in its other tools.

## 3. What a project holds

- **Project** (V: **Application**): The page a person lands on from a project click. It opens on
  Overview.
- **Project without a Mate** (V: **Application**): Its production still runs, so people keep seeing
  it: the menu and Overview's Mine stand it like a project of their own, and its page shows
  Production's live state and address, because people should still see somewhere that its production
  runs. A deleted Production reads as never offered on the Production screen, with Put live.
- **Mate** (V: **Mate**): Has its own Zerops project, its computer and its conversations.
- **Mate computer** (copy glossary): The name `zcp` appears only in a tooltip.
- **Task** (V: **Task**): Closes naturally when its work reaches Production.
- **Draft** (V: **Draft**, **Author**): Runs in its own sandbox, like a Git branch, at its own
  address. Everyone with access sees it; only its author writes in its conversation and Accepts it.
  A conversation that only asks, plans or audits has no Draft; the Mate decides when one is needed.
- **#N** (V: **Accepted version**): Born with the Draft; travels to Production in each phase's
  colour for as long as it makes sense.
- **change** (V: **Accept**, **Merge**): Born when Accept's Preview build passes CI: the PR, the
  public part of the project. It stays its author's; anyone allowed may merge or close it. Its pull
  request step opens it on GitHub, in a new tab.
- **Preview** (V: **Preview**, **Open**, **Check again**): A change's own: its accepted version
  joined with main as it was when the Preview was built. Two settings, **After Accept** and
  **After Merge** (folded under **Advanced** on a project's and a Mate's page), decide what builds again by itself; the organization sets them, a project or a Mate may
  choose otherwise, and the nearest choice wins. _After Accept_: **Check once** (default) keeps the
  Preview built at Accept and Merge stays open on it while other changes merge, unless the change
  clashes with main: its Mate's repair then builds it again, as after any failed check (primer.md); **Check after every merge** builds it again on
  today's merged code by itself (**Checking again on today's merged code**) and Merge waits for that build.
  _After Merge_: **Every merge** (default; a push on GitHub counts too) updates the Mates' merged
  apps right away; **Only its own merges** does so for that Mate's own merges alone; **Only by hand**
  leaves them until someone presses **Update merged app** (Out of date · N changes behind). Each Stage, its
  own Zerops project, has its own source and rule: it builds the merged code or a branch people push to,
  on every push or only manually, as its row says (release · manually). Newer work
  after Accept stops the Preview until the next Accept; Out of date says so beside its press, naming
  the version it takes. Each part's merged app runs the merged code, at Merged; it is never called Stage.
- **Dev** (V: **Dev**): The personal phase: each Mate's own project with its Drafts, its changes'
  previews and its merged app. Shown as one phase, grouped per Mate.
- **Stage** (V: **Stage**): Optional, shared by everyone. While a project has none, the project
  page's stage row shows where merged work runs instead: its parts' merged app, with their
  addresses where they have one (each part's stage, see Preview), and always offers _Add stage_:
  the previews are each Mate's own, the Stage is the project's, and it stays made until removed.
- **Production** (V: **Production**): Isolated from the agent. A release puts work there.
- **Address** (V: **Place**): Overview tells all of them by phase; each work's own card gives its
  own, and code brought in that runs as it is has main's under the answer that says so.

## 4. How work moves

Backlog (lane) → take → **Draft** (Dev) → Accept, CI → **Pull request** (change on Preview, Dev)
→ Merge → **main** (Stage when present) → Release → **Production**.
V: the work ladder table (**Backlog**, **Drafts**, **Pull requests**, **main**, **Production**,
**Done**, **Stopped**).

- Every piece of work goes through the person's own work, then through CI. That is the core;
  Stage is optional.
- Accept is the author's alone. Merge may be done by anyone allowed.
- One conversation may hold several Drafts; a screen shows what each one builds on. V: **Base**.
- Stage and Production are offered quietly, never pushed. Long iteration before Production is
  valid, and Mate does not end at Production.
- Every stop keeps its phase colour and the work's number on every surface.
- Releasing all of Merged is the default, one press; a partial release (main up to a chosen merge)
  is a quiet, lightly advanced option, and production always runs a commit of main.
- The Board and the projects page show every open change HQ's Work lists, a recipe change
  ("Setup files") among them, in the lane of its standing with the same presses. A surface that
  shows fewer (the application menu lists code changes alone) narrows at its own place.

## 5. Surfaces

- **Pill**: Mate · Board · Project with its version, then Release only where it does something.
  The project's own page has no Release in the pill: the page itself offers it.
  On the Board the pill stands as on the project's page, its Task Board press held in: pressed again,
  it goes back to the page the Board was opened from. The Board's Merged lane offers the release;
  whoever can't release asks for one there.
  In a Mate's conversation the release stands at the foot of the panel of its work instead: folded to
  how it stands, opening whole there from a press anywhere on its head. The panel is as tall as what
  it holds, up to the window. The panel's button wears a mark while a release runs or failed, and while
  the reader can release merged changes, a rocket with their count in place of its own tasks' count.
  The top bar belongs to the Mate you are in; the side
  panel's button sits beside it. No Mate list or home icon in it.
- **Menu**: Orientation and notifications. A group has a project link on its row; a button goes
  straight to a Mate's settings. A Mate's row line is its main conversation's last message, never a
  step, a status or its Work; only a Mate that cannot answer says that instead, and a Mate whose
  turn ended while its subagents or jobs run on names that work, with its clock, so running background
  work is seen.
- **Chat**: The whole journey happens here through cards, up to approving the change. Only the
  author writes. A persona is independent of the model. A message sent while the Mate works goes
  into its running turn (Steer, the default) or waits after it (Queue): steered, it stands in the
  run's card with a line saying whether the Mate has read it yet and why; the Mate answers it in
  its next note or, judging it another task, moves it to a turn of its own after the current one.
  Queued, it stands after the card with Take it back.
  A stopped Mate says so above its conversation with its Start, and names who stopped it and when to
  its owner alone.
- **Work card**: Plays Accept and Merge inside itself, then offers Stage and Production in one quiet
  line. Merged and live, it folds to one line, **Merged #N · Live**, for
  everyone; pressed, it opens the change's sheet.
- **Draft site**: Opens in the side panel's browser with a quick version switch, a full view and a
  new tab. Shows the phase colour and the number.
- **Production site**: Opens at its own address in a new tab, never in Mate's browser, and every
  press that opens it reads as a link out (↗). Production keeps the app's strict framing, and its
  address is the person's real site. Draft, Preview and Stage stay in the browser.
- **Framed page**: Every pane that frames a Draft, Preview or Stage page (the browser, the Draft
  pane) draws it through one framing part, which asks the page's Mate first whether the page refuses
  framing and, when it does, says so with a link to a new tab; Reload asks again.
- **Board**: Shared, per project (V: **Board**). In the hierarchy the Mate part comes first, then
  the Board, with the project above them.
- **Project page**: Project only, a signpost: its Production and Stage, its Mates (each card opens
  its detail), its Automation, its Board as the one drawing that heads it, which
  opens it, its designs with the way to a new one, one card of what is set up once (access, merging, spend, code), then the project's
  quiet verbs. The work itself (what waits on the person, changes, the next release) is the Board's.
- **Automation**: the product's second side, equal to the Mates a person talks to: Mates that take
  tasks by themselves, and what they depend on. It stands on every project's page, set up or not,
  and has one page there, in the order a task passes: where tasks come from, the automated Mates,
  what they run on, what they may spend. What is the organization's (the connections, the key and
  model, the limits) is shown and changed on that page as its own, said to be every project's, and
  connected or pasted where a step needs it: no step sends its person to the organization's
  settings. The menu, the overview and the Board each have one way to that page, and say the one
  thing that stops it.
- **Add a Mate**: one press on the project's page, the menu and the overview, one dialog: a Mate to
  talk to. Its face, its name and Add lead, and all there is to choose stands in sight with them
  (how it looks, its persona, who can work with it), nothing behind a fold. Automated ones are added where Automation stands, in a dialog of their own (one to three,
  what they take and may spend); with no key in the organization it starts at the key.
- **Places**: Each place with its services, resources and cost. For Stage and Production: add, put
  live, set a domain, see the addresses (V: **Place**).
- **Onboarding**: three screens, one form between them.
  - _First run_: the page beside the menu while an account holds nothing. One who may start a
    project meets its first Mate by name and names the project on the New project form itself;
    one who may not is told why the list is empty (`projects/firstRun.logic.ts`). The menu beside
    it draws its empty state (three projects' cards with their Mates' faces) centred in the column
    and, on the free tier, its foot shows the room used of the 2 and what a $10 top-up unlocks,
    with Top up in HQ or Ask an owner (`SidebarFreeTier.tsx`).
  - _New project_: name, Mate, region and access, Start only by its button (Enter in Add people's
    search picks a person, never creates). Region tiles mark the nearest _Fastest_ once every
    region is measured. Who was chosen for access survives editing the Mate. An organization on
    the free tier at its project limit is told so, with Top up in HQ or Ask an owner, and
    Start holds; below the limit nothing is said. A refused New project, first run and the menu's +
    (New project's one press; Overview's head has no action) say HQ's refusal in one wording (`client-runtime/zerops/hq/refusals.ts`).
  - _Arrival_: the new Mate's page, its face, headline, one sentence and a slot. Coming up, its
    progress stands in the headline's place and the headline stays the page's (hidden) h1, where
    focus lands. Its agent's sign-in is the slot: each card's foot says whose account it runs on
    and offers _Show what's happening_; Claude's pasted code reads _Checking the code…_ until the
    sign-in answers, and a refusal is said under the code. A sign-in left at its provider's page
    stands for an hour, for its person alone: they find its card open on any device. One that
    failed, or that a restart of the Mate cut, opens saying so until they try again or go back.
  - Owners: `ZeropsNewProjectForm.tsx`, `NewProjectStage.tsx`, `projects/FirstRun.tsx`,
    `ZeropsMateEmptyState.tsx`, `ZeropsAgentSignIn.tsx`; states to look at in
    `/design-firstrun.html`, `/design-newproject.html`, `/design-arrival.html`.
- **Mate settings**: Reached from the menu, not the pill. Version, restart, stop, update, agents and
  sign-in. The Mate computer is kept apart from other services. Deleting a Mate keeps its
  production by default: deleting the production with it takes its own toggle and a slide, since a
  production is what people use.

## 6. Standing UI principles

- The design kit is the source of truth for the look; every UI change goes through it.
- Each fact has one place that computes it. HQ gives standard fields; the web composes only
  across several sources (Mate server, Zerops, HQ), once. Screens show facts and never reword or
  reinterpret them ([engineering rules §2](../../engineering-rules.md#2-one-name-one-owner-one-source)).
- A Mate's state is said in the words of its one owner, `mateStands`
  (`packages/client-runtime/src/data/projections/mate/mateStands.ts`): one word and one dot per
  state on every surface; a design adds no state word. V: **Lifecycle state**.
- A platform error and the application's state are two separate states, each shown as itself.
  V: **Zerops platform error**.
- Work the Mate did not make, and what GitHub holds a change for, are told as someone else's, with
  the next step; the [GitHub surface](../../architecture/github-surface.md) says each state.
- A sign-in made outside Mate, with no person recorded, counts as not signed in.
- Optional next steps are one quiet line, never pushed.
- Words follow the person (Karel 2026-12-21): every text is written for one person at one moment, who they are,
  what they want next, what they can do or must wait for and what they gain; never what Mate does underneath
  (what is built, set up, freed, queued) nor the problem the change was made to solve. A state is said first by the
  thing itself (a tile's mark, a stop, a press's name), then by its tooltip, and by a line only where the person
  would otherwise act wrongly. Before copy ships, walk each state as the person who acts and the one who waits, at
  1440 and 390, and delete every sentence whose absence changes neither's understanding or decision.
- The normal state goes unsaid (Karel 2026-12-21): a screen speaks when the person must act or wait, never to
  confirm that all is as usual.
- Long work never depends on an open tab (Karel 2026-12-21): a build, a release or a place's birth runs and ends
  in HQ or the Mate; closing the page or the laptop neither stops nor loses it, and the next page shows where it is.
- First and later releases look the same (Karel 2026-12-21): Production's row draws one meter, its step count and
  its clock whether Production is being created or released into, on every surface that draws the row.
- Emphasis means a state. A menu row lights no icon to draw attention; a mark that stands for a
  state (unread, running, failed) stays lit while that state holds and goes out when it ends.
- The Mate is named in the third person, and its personality shows in its own body's animation, not
  in props or icons. Its copy is plain and specific: "Nova merged #12 into main", not "Woohoo, #12
  is in!"; "Nova can't reach Zerops and tries again when it answers", not "Oops, something went
  wrong".
- Show a person where who did it changes what the reader understands: who wrote a message, who must
  answer, whose change it is. A surface where nobody acts shows no one.
- The project pill (Mate · Board · project with its version · Release where it does something) is how a person moves
  between a project's places and states, so every project surface keeps it on top and no page
  draws a head that replaces or repeats it.
- The pill's controls keep their place when the view changes, so a hand finds each where it was; a
  control that does nothing in a view stays in place, greyed out. Release is the exception: it
  stands only where it does something and never on the project's own page, and the version chip then
  ends the pill.
- Notices sit in one place, by the composer, stacked and expandable. One event shows as one
  coherent thing, and an HQ outage shows as one calm notice, never as a flicker of many.
- The UI is instant and live: the menu changes the moment its data does and never re-renders
  without new data; a Mate opens nearly at once ([data layer](data-layer.md#where-a-fact-lives), 6).
- Mate's style is restrained and professional: colour is a small accent (a dot, a word's ink), not
  a fill. No card, row or block gets a thick coloured stripe on one side: a problem shows by its
  word and a small dot, a block by an even hairline border at most.
- A table fits the viewport, sorts by its columns and pages; the operator's pages share one width.
- People are told reliably when their Mate must update.
- Outside never blocks: what happens outside Mate (a pull request merged, closed or pushed on GitHub, a branch deleted, a change merged in only some of its repositories) never blocks Accept, Merge or Release and is never repaired by a guess. Mate takes it as it is, shows the fact where the person decides ("#5 merged in web, not in api"), and a release takes what is merged.
- No surprise automation: Mate acts by itself only where the person set up or understood that flow from its start. An exception is shown with its fact and a named press, never repaired by a guess, even when the guess is usually right. A routine repair can later become a visible default or setting. Handing a change over or accepting it sets up such a flow: when it clashes with main, its Mate is told at once and brings main in while its Accept or Merge waits, as after a failed check; where no Mate takes the notice, the clash is shown plainly with the way on.
- No trap (Karel 2026-12-21): whatever state a repository or long-running step (GitHub sync, build, domain) is in, the person sees what it is and has a way on; Mate handles the states it can, says plainly what it cannot, never leaves the person stuck.

## 7. Words

Draft · Preview · Dev, Stage, Production · Mate computer · Draft, Pull request, main, Production ·
Backlog · change · #N: each as the vocabulary and the copy glossary define it. Engineering words
such as pool, lease, appdev and appstage never appear in the UI. The interface is English for every
person, whatever language they write in, and these words stay as they are: neither is a defect to
fix. The Mate answers in the person's own language.
