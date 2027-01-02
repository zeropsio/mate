# Design guide

Shared principles and words for every client surface. Domain meanings live in [the primer](primer.md).

## 1. Shared principles

Five tests every screen passes, before the lines below:

1. Someone who has never seen the screen can say from it alone what it is, what its one press does
   and what happens next.
2. The same kind of act is built as its existing sibling, and every element is a kit piece drawn as
   its `/kit` section shows it; a look the kit lacks is added to the kit first (§7).
3. A press that creates a place, costs money or cannot be undone opens one confirmation (§7's modal
   dialog) saying what it makes, what it costs and who sees it. An object's own everyday step
   (Send, Accept, Merge) acts on its press and shows its word as §9 says.
4. Options with a default are folded away.
5. One state has one word on every surface; a run shows on its object's row and its details open
   from there.

A UI change that departs from a line of this guide edits that line in the same commit.

- Content does not move by itself. Transient state stays in a fixed frame.
- A list has an explicit order. Background arrivals do not rearrange the order the person chose.
- Related words share a text edge; related actions share an end edge.
- Say a state once in a row. Its mark and words belong together.
- Space goes to what matters, and what matters less recedes; the layout follows the visual
  hierarchy. Nothing repeats on a screen: one action has one press, and a fact stands once; a count
  or summary that opens its detail is no repeat. A control that cannot work now stays in its place,
  disabled, with its reason, so the layout stays stable and a hand finds each press where it was.
- Draw a fact before writing it: who is a face or an avatar, how much a `Meter` with its figures,
  where work stands its place on its line, what is going on its mark's tone and motion. Words stay
  for what cannot be drawn: a name, a title, someone's own words, a cause, a press's label, the one
  word of a state beside its mark.
- A row does not string facts together with separators. A fact with no mark or seat of its own on
  the row waits in the view the row opens; a tooltip may say it early.
- The interface does not explain itself in sentences. A press says by its own name what it does; one
  line saying what follows stands beside it only where the name cannot carry it. An empty place says
  what goes there and offers the press that fills it.
- Help stays available where it is useful: on a press, in its tooltip, or built into the design. Do
  not hide normal controls or help because a person has visited before: one person uses several
  devices, and help that disappeared once seen confused people.
- Every section, every page and every card that opens a page has a quiet ? (`SectionHelp`), always in the same place, so
  a person knows where to look: right after a title, in a card's top corner, after the pages' names in the settings
  bar. It opens one sentence a word, with its row's mark where the row has one, and a link to the docs page that says
  the rest, where there is one. It comes while the pointer is on what it explains or the keyboard on it, always stands
  under a finger, and its room is always kept. A word is explained in the same sentence wherever it stands. What a
  person needs to choose right stands on the row, never only there. `Section`, a card (`PageDoor`) and a settings page
  do not compile without theirs; `null` is for a date, for what the bar over it explains, and for the steps of one act.
- A tooltip is a help on top, never the only place. A phone and a tablet have no pointer to hover with, so
  whatever only a tooltip says is missing there, and patching the phone afterwards made two interfaces out of one.
  A tooltip is not forbidden for it, nor paid for with a second press or a menu: an act that takes one press
  keeps it.
  - **The test:** cover the tooltip and take a finger. A person still understands what they see, chooses right and
    finishes with the same presses.
  - **What stands in words where the person looks:** why a press will not go or did not go; what is wrong or waits
    for them; what a press does that cannot be taken back, costs, runs something or opens something to
    others; which of two alike things this is. The words stand in the label or the state's word, on the choice's
    row in the `···` or `▾` menu it already has, in the seat of the press that cannot go or beside it, or in the
    view the press opens; else in one quiet line, only while it is true. A reason, a failure or a question wraps
    and is never cut. The answer to a press is said where it was pressed and only after it, so a list never moves
    under a hand.
  - **What a tooltip may say:** an icon's name and its key; in one short sentence, where a press leads or what it does
    (Accept, Merge), or what a path's stop is and which press leads there; the address a line of Open's list opens; a name cut or folded
    away, whole (`TooltipWhole`, only while it is cut); the exact figure behind a drawing. Never the press's label
    again (`t3code/no-tooltip-repeat`): a press whose label says it all has none.
  - **Under a finger:** what shows only under the pointer is drawn from the start (`pointer-coarse:`), and what opens
    under the pointer and says more than a name (a chart's figures, a state sign's words) opens under a tap too: the
    kit's `Popover` with `openOnHover`, one for both; what is wrong, why and its step never live in such a
    popover, they stand written in the view the press opens.
  - **On a phone:** every menu, select and popover rises from the window's foot, as wide as it, under one bar
    that pulls it shut (`FOOT_SURFACE`); its rows are 44 px tall and a menu's second level opens in the first's
    place with _Back_ over it. What only says something more (a tooltip, a hover's popover) stays beside what it
    explains. What is read takes a phone's own steps, the same in a conversation, a drawer and the menu (`phone`,
    `document.css`): words 16 px, as they are typed, what stands quieter 14, a count or a time 13, on lines close to a
    computer's height, so a row or a bar never grows with its words. What is pressed is
    a finger's: the kit's presses, fields and choices grow by themselves (`pointer-coarse:`), so a surface sets none,
    and a row that is a press already grows no more. A name no tooltip gives whole wraps instead of being cut. Every bar (the menu's, a page's, Settings') is 56 px and all that
    stands in it 40 px tall, on one line. A press drawn smaller than 44 px takes the room around it (`tap-room`), and keys (`Kbd`, Shortcuts)
    are not shown. An open release takes the lanes' place under the drawing, its slide at the foot.
- A release says itself in the slide's box, at every width: from the slide until it is live the dark track gives way
  to a faint ground with its words and its clock in the middle and a line of 2 px along its foot, late or not, and its steps open from it. The line is cut into the steps
  it counts; with no known length no line stands, only its clock: never a guessed share, never an empty track. What runs keeps
  the press's box, on a faint ground with no edge and no shade: never empty, never like a press to press. The card keeps its height, and from the slide until it is live it says what was
  sent, not the next offer; only a release that stopped puts its steps, with the way out, over the list.
- A change's card is one card at every width and keeps one height from its first Draft until it is live: no state
  adds a row. One press keeps one seat and says on itself what happens: dimmed while it is nobody's to press, turning
  once pressed, then its check or its release with the steps, the clock and the line on it, never on a row beside it.
  What only runs, and what its Mate does while nobody can press, stands flat in that seat's box, with no edge to press. **Open** stands
  beside it, and nothing else: asking its Mate for a change is a message, so it is a speech bubble in the head's corner, before the fold and the ···. Only a failure that waits for the reader puts **Check again** between them.
  Two edges hold it: its number, its stop's mark and its press start on the card's; its title and its stops' names on the title's. Merged, a reader who cannot release has no press: the row folds once and never comes dimmed for
  good. Beside a press stands only what is wrong or why it can't be pressed: how long an address lasts heads Open's
  list, main building is main's own ring turning (its tooltip says it). What else there is to know is one line: after the presses, or on a narrow card beside the one
  stop it draws, which it names where there is nothing else to say, with a dot a stop after it. It is cut before it wraps; only somebody else's words for what is
  wrong (GitHub's, a check's) and a title take a line more. Its pages on the canvas are in its ··· at every width, a narrow card's fold too.
- Drawn means literal and compact: a count is one meter, never a mark per item, and no area is
  spent on structure one line can say.
- An optional next step is offered in one quiet line, visible and never taking half a screen: the
  step is the person's choice, so the screen offers it without pushing it.
- A problem gives its cause and the action that can fix it. Do not offer an action the source refused.
- An action's label says what it opens or changes. A different decision needs a separate press.
- A command's label, tooltip, menu wording and accessible name describe the same action on the
  same object. Icon-only controls retain that meaning. Completed feedback keeps the same target.
- Wording may differ across platforms when the meaning agrees.
- Use `@t3tools/shared/timeWords` for relative ages and elapsed durations. The surface supplies
  its clock and any action text around the time.
- Condensed text never quotes credentials.
- Only new arrivals animate. Opening or restoring content places it.
- A conversation opens in its own header and real message box, from what HQ's menu says. Words still read leave
  nothing for 300 ms, then a still outline (`ConversationWait`), after 4 s one line naming whose answer it is, or
  that a message sent before a reload is checked; both end above the composer as measured. The words replace them
  in one frame. A Mate's large face is for a birth, a missing computer and a sign-in.
- A view opens or changes place when the person asks; background work does not choose it.
- Resolve a view's destination before painting it.
- Name a Mate's own state in third person; address the person directly for other facts.
- Use a member's full name when a first name is shared. Use an initial or email when members share a full name.
- Give a reset time only from source evidence. Promise automatic continuation only while enabled.
  A passed clock time does not prove work resumed.

## 2. Copy glossary

Use short declarative sentences and second person; "developer-first" is the self-description. No hype. UI text says
what a thing does and what it gives the person, never why it exists by contrast with other parts: that context belongs
in docs and tutorials (Karel 2026-12-19). Every text is written from the person's moment, not ours
([product §6](product.md#6-standing-ui-principles), Words follow the person). These are user-facing words;
identifiers, comments and test titles keep their code names. `t3code/no-legacy-vocabulary` (R4) checks user-facing copy
against `packages/shared/src/legacyVocabulary.ts` and quotes the replacement for each match. Where a developer looks for
an established technical term, our word carries it beside it, case by case, so both readers
find the thing.

One word for each thing:

- **HQ** — the shared headquarters app, with one tenant per organization. Organizations do not create an HQ project.
  hq.zerops.io (billing, top-ups, tokens) is HQ too. Copy never says "Zerops" as a place: the
  products are Platform (app.zerops.io), Box, Mate and HQ. A person in Mate does not know HQ, so no sentence
  there names it: it says what happened and what to do ("Couldn't read this repository again.", "This may
  have gone through. Check it before trying again."). HQ is named only on a link that opens it (**Top up in HQ**,
  **Open in HQ**), and in what a Mate or a log reads.
- **Mate's servers** — HQ's own state, where a person has to know it: the line while they cannot be reached or
  restart, and their row in Settings. Who looks after them is **whoever runs Mate for your organization**.
- **project** — what the menu lists. Source words: environment (a server connection), application, an HQ application.
  A Zerops project beside an application is called by its name. A Zerops-level part of a project is Dev (a Mate's
  project), a Stage, Production, or a Zerops project running no Mate that is neither Stage nor Production, called by
  its name.
- **Mate** — a colleague, always by name; the organization-wide one is the Chief. "A Mate is a coding agent with a
  workspace of its own and one conversation you come back to." Never "the agent" for a Mate.
- **coding agent** — Claude, Codex and the others, only where a Mate is signed in. Source: provider, agent. Say
  "Sign {Mate} in with Claude or ChatGPT", or "Sign this Mate in"; never "Sign in an agent". Every agent sign-in
  uses the one sign-in modal.
- **subagents** — the agents a Mate's coding agent starts for parts of its work; on a crew they are crewmates.
  Never "helpers".
- **persona** — how a Mate works and talks in every chat: a name and instructions its coding agents follow.
  It starts from a template, **from Zerops** or **{organization}'s**, or is written by hand. Persona is a page of
  the Mate's side panel (its dial), never a control in the composer; its Mate's Persona page draws the same, its
  voice last.
- **Dev** — the personal phase: each Mate's own project with its Drafts, its changes' previews and its app.
  Phases read Dev → Stage → Production.
- **Draft** — its author's working revision, running at its own address, which anyone with access may open; only its
  author writes in its conversation and accepts it. A successful Accept ends the Draft for that revision.
- **Preview** — a change's own: it runs the change's latest accepted version and stands at Pull request; newer work stops
  it until the next Accept. A change's **Open** is its Draft before Accept and its preview after, never both.
- **the merged code** — what people call `main`: every merged change together, which the next change and the next
  release start from. Never "main", "on main" or "today's main", which people without Git do not read: a change
  **clashes with the merged code**, builds again **on today's merged code**, starts **from the merged code**, and its
  merge **Adds this change to the merged code**. "main" stays only where a person sets up GitHub's own branch there
  (its rules, its sync with Mate), which names it as GitHub does.
- **{Mate}'s app** — a Mate's own running copy of the merged code (code: main preview): its parts' stage halves
  (`appstage`), standing at Merged; HQ calls it the Mate's stage. Never "Merged app", "main preview", "app on main"
  or "Preview" (a change's own word), and never the next release, which only Stage runs; where the code is meant, "the
  merged code". On its Mate's page it is always the top card's row after the Mate's work, never moved by its state: a
  dot (green runs, amber behind, red didn't build, hollow stopped or nothing yet), one line (**{Project} with
  everything merged so far** only while it runs all of it, **N changes behind** with **Update**, or what is wrong),
  its **Open** at the row's end. The Mate's menu is a pop already, so it holds the list itself, then one press to its Mate's tasks. A part whose newest deploy failed **didn't build** in that list. A change's card
  carries only that change's own facts. From its merge until main runs it, its own copy keeps opening beside **Main is
  building** (or **Main didn't build**); then main's app takes its place at the address that stays, whatever main does
  next. Live, it has none.
  Every surface reads one verdict, `mainPreviewStanding` and `mainPreviewFailure`, and one set of words,
  `MAIN_PREVIEW_WORDS`, in client-runtime's `zerops/mainPreview.ts`.
- **Stage**, **Production** — the project's shared environments; "environment" is only their collective word.
- **Release ‹version›**, **Live** — what a link to the running app opens, named by what it holds. A running copy
  of an app is opened by one button, the same component everywhere (`OpenApp`): **Open**, one word, one width
  and one face, the globe before it. It always opens the list of the apps that run there, for one app as for twelve, and
  never opens one by itself: no default, no better guess, since which app is wanted changes with what the person is doing.
  The list is headed by whose copy it is (**Production**, **Juno's app**, **Draft #12** with how long its addresses last),
  then every app by the name its repository gives it (`zeropsio/zcp:docs/spec-mate.md` §2.8g), else by its service's,
  with every address, one a line, its own domain first, each with its copy and its new tab, searched by name from nine
  apps up: never a row of links, never a **+N**, and an address breaks to a second line before it is cut. A line opens beside the chat, or in a new tab where it cannot be framed there. Only what a person opens is
  listed, with what will open once it is up (**Building**, **Asleep**, **Stopped** with **Start**) and what **didn't
  build**: never a worker or a database that only runs. A change's list says what it **Changed here**, then what **Runs
  beside it**; a reply's is **From this reply**, then its Mate's app under that app's name. How an app stands is said on
  its line, what is wrong by the row or card the button is on, never by the button. Draft, Preview and Stage are never its
  word. The signpost is domains' (**Manage domains**), the globe never is.
  On the project page a place's row and a Mate's row alike have **Vault** and Open at their end, a place that runs with no
  address **Add an address** in Open's place, and neither has a press to its conversation, which the menu has; both stand
  in straight columns, their room kept where one has nothing to open, and on a phone on one line under the row's words. A place's row is its mark, its name and one line:
  what it runs and since when, or what is wrong or under way. A place, a release and a Mate's app that run carry no dot
  of their own; a mark stands before a row's line only where that line says something is wrong or under way. A place's
  own page opens its app from the page's top, once. On the overview's card a place's line has its Vault's icon and Open,
  whose list ends with **Manage domains**, as does any place's but on its own page, which leads there itself.
  The next release is everything merged and not live, previewed on Stage alone. Stage is optional: with none, one
  quiet line no taller than Production's stands in its place (**Stage · Optional**, **Add a Stage…**,
  whose tooltip says what Stage is for; the project page's row says it itself), and no row of the project page's places stands for a release nothing runs: the
  app bar's **Release** carries it. A Mate's row counts none of its changes. A release is said by its count of changes, its makers' faces (all of them or
  none) and when it went live ("Today 10:19", "Dec 17", "Dec 17, 2025"); its changes' titles stand only where it
  is released, its sheet and the app bar's **Release**.
  It is named by the version its slide makes (**Release v0.1.27**; a merged change's card, where the reader has no
  press for it, **In v0.1.27 with N others**), as HQ suggests it until the person names another as they release it; plain words (**Release**,
  **Not live yet**) only while that version is unread, never **Next release**. Production's page says its
  live release once, by a green **Live** after its version on its Releases row; a roll back says **Rolled back to** the version, and who. Once live, a
  change's rule **Merged #N · Live in** the version opens that release. One owner of the words:
  `LINK_WORDS` in client-runtime's `zerops/phaseWords.ts`, Open's `CHANGE_SITES_WORDS` in `zerops/changeSites.ts`.
- **sign in**, **signed in**, **sign out** — never log in, logged in or log out.
- **change** — a Draft becomes a change for review when its first version passes Accept. Name a change by its title.
  A change that reached the merged code is **merged**. Its merge says **Adds this change to the merged code**. Squash
  and commit counts belong in the Commits fold. A Board task whose change merged says **Merged** until a production
  runs it, then **Live**; never "On main".
- A merged **setup change**, or a merged change that adds parts, says where it goes in one set of words: **Production takes it with its next
  release**, or **Production gets ‹services› with its next release** where it adds them, then what no release
  changes on a running service ("a release can't make its running db highly available"); **Production doesn't
  change** where HQ judged it to leave Production's setup as it was; nothing of Production where no release
  carries setup there. A release's sheet lists the services its release creates as rows under **‹n› new services in
  Production** (**in this release** where none was made), with what they cost said once in that heading (**Billed by
  use**); a row is checked once HQ says the
  service is there, or says **Not created**. Below them it names each
  setting by a person's name for it (eviction policy, maximum containers), never the setting's own name, and a
  variable by its key. One owner: `setupMergedWhere`, `creationSaid` and the setting words in client-runtime's
  `zerops/phaseWords.ts`.
- **Accept**, **Stop**, **Merge**, **Rebuild Preview**, **Ask to merge**, **Drop it** — the change presses.
- **Draft**, **Pull request**, **main**, **Production** — the four ladder stops, in that order, each named by where
  the work stands there; the Board's lanes and a Mate's work panel say them as **Drafts**, **Pull requests**,
  **main**, **Production** (`LANE_WORDS`), and the drawing over them shortens the second to **PRs**, where its steps
  stand close. **Backlog** is a lane, not a stop. HQ's Work states keep their concept names. Their one owner is
  `STOP_WORDS` in client-runtime's `zerops/phaseWords.ts`.
- **#N** — a change's number, from its first Draft through Production wherever one change is named (`showsWorkNumber`);
  Production names its release's version and lists the #N it carries ([primer](primer.md#task-and-change-vocabulary)).
  Work no Draft holds yet has no number and never a placeholder for one: where #N will stand, its card wears what
  it is known by, the Board's mark for a task taken from the Board, else a quote. Asked in the chat it has no name
  either: the person's request stands as their words, muted, never as a title (`draftlessName`), and its line says
  **Its Draft comes next**.
- **Needs you** — the one name of what blocks the person: what a Mate, its crew or a colleague asks of them by
  name (an answer, a task to take, a merge, a release, a Send of its question to another Mate, where a member's Mate may keep a repository's code, a schedule a Mate proposes, a GitHub account to accept), a key
  Zerops or a model provider refuses, and a release they pressed that failed. One list holds
  every one (`needsYouList`): who wants what, about what, one press; a failed release of theirs first, then whoever
  cannot go on, then what people ask by name, then a refused key, then work to check, the newest first in each. A project's card on
  the overview holds that list's entries of its project (`needsYouIn`), three standing, the rest behind "+ N more"
  in place. What waits in the organization itself stands on a card with its name, before the projects. An offer
  (a ready release, a merge another merger may do) is never in it: a release that is only possible is a press on
  Merged and a quiet tag in the menu, never counted as waiting, and a failed release asks whoever pressed it.
- **Accept** is the one yes, for a plan, a piece and a Draft; **Ask {maker} to change it** the one not-yet
  (on a change's card and its sheet the speech bubble in the corner, these words its tooltip);
  **Open its site** the one look. **Open the Draft's site** shows the Draft's address in the side panel's
  browser. **Drop** lives in the work's ··· menu.
- A need is said by its act, in the attention ink: Accept, Merge, Answer, Fix, Enter value, Open a Draft, Release
  again, Create crew, Use crew. A failure is its glyph and its reason, never the need word. A Mate's work in
  the app bar is the Board seen from that Mate, in the Board's lanes and names: the drawing of the way work
  goes (which heads the Board too), the Mate's face and name, its own work under way (Drafts, Pull
  requests), then past a separator the project's Task Board, named with the project and opening the whole
  Board: its Backlog (the Mate's taken tasks first), the other Mates' work under way folded under one
  toggle, off until opened, then the project's main and Production. A row that waits on a change's press carries the press HQ offers it (Accept, Merge,
  Check again), held with HQ's reason, and any other row's mark says that it waits and its press opens what
  it asks.
- A sheet stands on two grounds: its head and its foot on the card's (`bg-card`), and between them, on the ground
  under it (`bg-recess`), what it shows, in cards on one left edge. What folds is one card's rows (`SectionHeader`
  `folds="row"`), each mark at its row's end. What somebody asks the reader is a card of its own over the first one
  (`WorkSheetAsk`), never a box in a card.
- A change's sheet opens its app as its card does, by the same button at the end of its presses in the dock; under its
  path only where the dock holds none of its own (its crew leads, or it is done): no box, hostname or row per part. Who asked stands in its title row, in the face its steps draw, only where it
  is somebody other than the reader.
  What the reader may press (Accept, Merge) stands once, in the dock at the sheet's foot (`WorkSheetDock`),
  without their face, in sight however far the sheet is scrolled; the change's own page keeps the same row under its path.
  The row's first place is the next step of the change, in the same words on its card, its sheet, its page and its row:
  a black press where the reader makes it, a quiet field where the Mate or a check works, a grey press where it waits
  for what stands beside it. Open keeps its place after it from the Draft to the merge.
- A step is named by its act, in the past once done: Plan, Planned; Build, Built; Open a Draft, Draft opened.
- **Side panel** — the app bar's last press opens pages for a conversation's work. The Mate's
  settings page owns its version, computer, agents and workspace.
- **pill** — the app bar's navigation. The pill reads Mate · Board · Project with its version from every entry,
  then, off a Mate's conversation and the project's own page, Release; in a conversation the release stands in the panel of the Mate's work. With
  nothing merged that Production lacks it says **Released** and its card what Production runs, never a slide
  with nothing to release.
- **PR #n** — only for the GitHub pull request a change is mirrored to, linked to it ("PR #2 on GitHub"); Mate's
  own object stays a **change**, and **Pull request** names the ladder's stop where it stands once accepted.
- **release** — "Putting {version} live", "{service} gets {version}". No commit hash names a release.
  In the Git browser a commit's 7-character id may stand beside its subject, as a link, never alone.
- **didn't go out**, **didn't go live** — a release that did not go through, said with HQ's own words for why
  (the platform's build message, HQ's refusal, its rollout's note, a service it left out) on every surface that
  says it; **Deploy status unknown** only where HQ itself could not tell how the deploy ended. Every surface reads
  one verdict, `releaseFailure` in client-runtime's `zerops/releaseFacts.ts`.
- **key was refused**, **the key isn't accepted**, **the key couldn't be checked** — HQ's word on a Mate's key,
  told to the people in the Mate over its conversation with what its owner can do and, for a refusal, when the
  Mate asks HQ again (on a change of its env store or a restart; after Zerops' refusal also on its own, once
  Zerops takes the key), until the key works again.
  Zerops is named as the one that did not answer only where HQ says so; its `1011` at admission does not.
  Every surface reads one verdict, the Mate server's `hqKeyOf` (`ServerConfig.hqKey`).
- **planning** — HQ deciding which deploys a merge or release asks for. Until HQ has, a surface says **Waiting for
  planning**, never that nothing will deploy. Source words: rollout, plan lock.
- **setup**, **setup files** — never recipe or import files.
- **Code kept**, **Setup kept** — a project's code or only its setup remains when nothing is placed;
  **Keep its code?**, **Keep code**, **Delete code…** ask about it. Never "Kept Git" or "Keep its Git?".
- **No access** — a project HQ does not list for this person, explained under it as **Deleted or access removed**.
  HQ never says which of the two it was, so no surface does.
- **Read access**, **Full access** — sentence case, each explained once where it is chosen.
- **Owner**, **Admin**, **Developer**, **Guest** — the roles, as the invite names them; the menu's foot says
  "{organization} · {role}" for every role. A Zerops role no preset names reads by what it reaches (**Works on every
  project**, **Sees every project**); a Zerops role code appears only where a Zerops role itself is chosen.
- **Invited — accept from the Zerops email** — an organization whose Zerops invitation the account has not
  accepted: listed with the organizations, never chosen, because only the email's link accepts it.
- **free tier**, **paid tier**, **Top up in HQ** — an organization before and after its first top-up, as Zerops
  names them: "Top up $10 to unlock the paid tier and get $50 of promo credit". Never verified or unverified.
  A place is never called free because its core is (Karel 2026-12-20): a core without HA has no monthly fee, the
  services are paid by what they use; two setups are named by how they differ (**Lower cost**, **Higher cost**).
- **Put it on your domain** — the first own domain, everywhere it is offered; **Manage addresses** once
  there is one.
- **page** — what the side panel opens; never surface.
- **design**, **screen**, **component** — a design is a folder of screens in a Mate's code, drawn in
  the side panel's **Design** tab; a component is a design's reusable part. Never "board" (the task
  Board's), "artboard" or "frame" for a screen. What the canvas points at is one chip in the composer,
  named by what it is and where: **Hero in Home**, **Home**, **3 elements in Home**.
- **Mate computer** — a Mate's zcp service, led by the Mate logo; its hostname `zcp` and Zerops Control Plane
  stand only as a quiet addition or in its tooltip.
- **Zerops Mate Connector** — the program on a person's own computer, by the name that computer's own questions and
  lists show; never node, agent or helper.

Source words and the product words that replace them:

- pull request, PR → **change** for the object itself; the ladder's second stop is **Pull request**, the drawing's **PRs**
- Working on, Checked, Not started, In progress, In review, Merged, Live (as stops) → **Draft**, **Pull request**,
  **Backlog**, **main**, **Production**
- Waits for you, Waiting for you, Up next (as a list's name) → **Needs you**
- Approve, Add it, Try, Ready to try → **Accept**, **Ready to accept**
- Send it back, Change it (a press) → **Ask {maker} to change it**
- Review (as a need) → the act it waits for: **Accept**, **Merge**
- Pages (the panel's press) → **Side panel**
- rebase, merge main into it → **bring the merged code into it**
- main, on main, today's main → **the merged code**, **today's merged code**
- provider → **coding agent**
- login, a login's typed name (an agent's account) → its **address and plan**; a key's **Paid by use**; a second
  account, a key or an agent not signed in yet → **Add an account**
- pairing → **Sign in with Zerops**
- Connections → **Devices**
- worktree, Local checkout, lane → **its own copy of {Mate}'s code**
- T3 Connect, Tailscale, T3 Code → **omit**
- Open in editor → **Cloud IDE**
- zcp, Zerops Control Plane (a Mate's service, as its name) → **Mate computer**
- project-level variables → **Shared vault**, "accessible to every app"; an app's own → **{app} vault**, "only {app} can read";
  the variables of a Mate's own computer → **{Mate}'s vault**, "only {Mate} can read", a name never said of Shared or of
  an app's vault
- environment variables, Plain / Sensitive → **vault values**; sensitive: **hidden**
- control plane (product name) → **Zerops Mate**
- stage half of a dev/stage pair, appstage, Merged app → **{Mate}'s app**, never the next release
- Draft, Preview, Stage, Production as a link's word → the service's name on a change's tile; **Release
  ‹version›**; **Live**
- Next release (as a name) → **Release ‹version›**; a merged change's **In ‹version›**
- deploying a crewmate's work → **Deploy to {host}**
- group stage project → **Stage**
- a Mate's recipe proposal, recipe, import files → **setup files**
- agent on a crew → **crewmate**
- orchestrator → **lead**
- crew intent, brief → **goal**
- crewmate intent, role → **job**
- a crewmate's assignment, crew task, board → **piece**, in **the crew's plan**; never "task" or "board" (both the Board's)
- conversation tab, thread → **chat**
- land a crewmate's work → **add to {Mate}'s code; in {Mate}'s code**
- landed (a change) → **merged**
- squash-merge → **Adds this change to the merged code**
- your tree → **{Mate}'s code**
- deliver → **ship**
- crew run → **working on its own**
- budget → **what it may spend**
- Start fresh → **Clear its conversation**
- Discard → **Drop it; Drop the plan**
- Allow → **Let it; Not now**
- Back to my tree → **Back to {Mate}'s**
- parked → **Stopped**
- a change's preview stopped after an hour unused → **Asleep**; starting again → **Waking…**
- a Draft's copy whose app comes up, after its sleep or for the first time → **Starting**; **Building** only for what
  Zerops builds
- writer, reader, lead → **Builds, Reviews, Lead**
- backup set, backup store → **backup, backup bucket**
- git repositories → **repositories**
- environment deploy token, token-encryption key → **deploy tokens, key for its deploy tokens**
- connected presence → **online**
- degraded → **Needs attention**
- healthy → **Running**
- log in, logged in, log out → **sign in, signed in, sign out**
- Sign in an agent → **Sign {Mate} in**
- Basic user, Read only (an organization's role) → **Works on every project**, **Sees every project**; at least
  Basic user access (a project's) → **Edit**; Member → the role's own name
- surface → **page**
- Add your domain → **Put it on your domain**
- Set custom accesses → **Choose projects**; Advanced (a role's Zerops settings) → **Fine-tune permissions**
- container (a Mate's) → **its computer**

## 3. Visual grammar

Use tint to show depth. Blue acts; teal identifies. Palette and contrast come from shared tokens.
A status mark carries its word or an accessible name. Use scalable vector icons rather than an icon
font. Clients share meaning and copy while using their native containers.
Nested rounded edges run parallel: the outer radius is the inner radius plus the space between them.

- One scale, from `packages/shared/src/brand.ts` and projected into the web theme: thirteen type steps
  and no others (`text-caption`, `text-body`, `text-emphasis`, `text-title`, `text-display`; `text-2xs`
  to `text-5xs` for dense metadata and icon badges; `text-line` and `text-prose`, the conversation's
  quiet voice and prose; `text-typed`, a phone's field at 16 px; `text-lead`, a dialog's title at 18 px), spacing on a 4 px
  grid with 2 px half-steps (a value moving onto it moves up: room over squeezing), four nested radii (`rounded-mark` for a key, a checkbox or a swatch, inside `rounded-control`
  inside `rounded-card` inside `rounded-sheet`; `rounded-full` only for a pill or a circle), three
  durations (`--duration-quick`, `--duration-base`, `--duration-slow`) with `ease-out-strong` for
  what arrives and `ease-in-out-strong` for a paired enter and leave.
- **Plain ink is never a press.** People who see a screen for the first time pass over plain words as a note,
  so a press is on a ground, or a blue word, or a grey word with a sign, and nothing else looks like one of
  them: no blue fact, no boxed note.
  - On a ground stands a verb by itself: in a head, a card's foot, a row's end, an empty place. `primary` once
    on a surface, `secondary` for the rest; past two, the rest go under ⋯.
  - Blue is a press that belongs to the text or the list it stands in: an act or a link in a sentence or at its
    end, an address, a list's "+ Add …". It has no underline at rest.
  - Grey is the page's own structure only: a fold, a way back, more of a list. It always has its sign.
- **A sign says what comes of a press**, one on a press, in the ink of its words: words ⌄ unfold or drop right
  here (`FoldButton`, `InlineFold`), ‹ words go back, words ↗ leave Mate, always. A › ends a row that opens
  (`OpensSign`), in the rows' end column: never behind a name, a blue word or beside a button.
- A press starts on its column with its first letter; its hover ground hangs outside. A card or a row that
  opens is one press. A row that waits on the person carries its verb as a `Button` at its end: the state's
  words alone ("Ready to accept") are read as a note. The menu's own presses are quiet words, and a Mate's
  row there holds no press its page has.
- An action is a `Button`: `primary` for the one next step, `secondary` beside it, `ghost` for
  quiet tools drawn by an icon, `sidebar` for the menu's own presses on its ground, `destructive` only for what deletes, stops or acts on Production, `link` inside
  text. Buttons are rectangles, except `shape="round"`: the round icon press (the composer's send)
  and the pill press (a quiet choice under a name, like Shuffle; the app bar's, `size="bar"`, as tall
  as the place switch). A word that acts inside a sentence
  is `InlineButton`; a name that opens what it names is its `plain` tone. A list's row is `Row`,
  `xs` for a tree or a dense list.
- A hairline that parts things inside one surface is drawn in one ink, the rule (`--color-rule`),
  quieter than the surface's own edge. Like things in one column are parted by their `List`, which
  draws the rules (full, or inset to the words); two different parts, or groups on one line, by a
  `Separator`; a break in a sequence (a day, an "or") by a `Separator` with its words.
- Words are named by what they are, with `Text`: a `headline`, a `heading`, a `label`, a
  `description`, a `remark`, a `note`, a `meta` fact, an `error`, a `code` literal. The variant
  fixes the step, the ink and the weight; a kit piece that draws its own words (a row, a section
  label, a page header, an empty place, a field, a failure) keeps them.
- A stop has one mark on every surface (`StopGlyph` and `Stops` in `components/ui/stops.tsx`) and no colour of its
  own: its ring while it is ahead, its ring with the dot in it where the work stands, the dot alone once passed; main
  is always its branch, and Production's dot is green once it is live, the one green of the path. Only the failed ink
  stands over it. Work on a stop is the one turning ring, never a blink: around the Mate itself, standing in the stop's
  place, where one Mate is at it (`StopAtWork`), else the stop's own ring (a crew's work, a check, a merge, a release,
  which turns Production). Whose face stands there is not drawn again beside the words of the same card. A crew's piece
  wears no stop's mark: its crewmate leads its row, grey while it waits its turn, and a check once it is in. The steps
  under a path follow it: quiet checks behind, green for the one that went live. Work
  that waits on the reader keeps its stop's mark, and one mark says that it waits: `WaitsOnYou`, a small
  amber dot on the glyph's top-end edge (`StopGlyph`'s `waits`), drawn from HQ's ask of the reader alone, never a
  loose dot beside the row or an amber count. On a work's card the mark stands on its path's stop alone: its press says the rest. On a crew's task the mark stands on the
  task's stop and on the reader's own seat on the crew's line, never on a crewmate's face, and what waits is the
  reader's own part of the card, one block in the attention wash right under the crew's line and before its
  pieces: their move in the attention ink, in the words every list of what waits says it in (`crewNeedAct` in
  client-runtime's `zerops/crew/phrases.ts`), or why the crew stands, then their answer and the presses.
- What a crew runs on is said once, at the end of its name's line while it rests: each agent's mark with the
  models it runs, and the effort where all on that agent think alike (`crewRunsSaid`). An effort that differs stands
  under its crewmate's name, small and on one line, never wrapped; a phone's faces stand too close for a word each, so
  there the crew's line lists the efforts. At work and at rest, each crewmate's face wears its agent's mark on its lower
  corner.
- In an agent's conversation every voice but its own hangs on a rule under its face and name (`SpeakerTurn`'s
  `other`): another Mate's, a colleague's, and in a crew its lead's, a builder's or a reviewer's. The tray is the
  agent's own answer, a white card what waits on the reader. What a crew writes an agent is told by what it is
  (`crewToldOf`): a piece's title heads it once, somebody's words are theirs, the crew's own orders are one grey line
  of what happened and are never quoted, and a piece ends in one line that says where it went.
- What is wrong is said in one red ink, `status-failed-text`: a value's error, a refusal, a failed
  count, a failed step's mark. `destructive` and its foreground are a press's that deletes, stops or
  acts on Production, never the words of something wrong.
- Who or what a thing is stands before its name: a person is a `PersonAvatar` (`nobody` for the
  seat no person holds, `PersonAvatarStack` for who has access), an organization its
  `OrganizationMark`, a Mate its `MateFace`, anything else a `LogoTile` (a logo, a kind of thing's
  icon), each at the size of the row it leads. An icon in a kit slot (a `Row`'s lead, a `Button`, a `Badge`, a menu item) takes
  the slot's size, and in a row's lead the muted ink unless its ink means something; it names no
  size of its own.
- A box is the kit's: a `Card` form (`flat` on a page, `inset` set into another surface, `well`
  for the working area set into a tray or a page, `wash` for the one thing that stands out by what
  it is, `slot` for a place not yet filled, `sheet` alone among its kind), its `tone` the state of
  what it holds; a message in a conversation is a `MessageBubble` in its speaker's form; a picture
  or a page shown is in a `PictureFrame`; machine text another renderer draws stands in a
  `CodeFrame`; presses standing over what they act on sit on a `Toolbar`; a label beside its value
  is a `Fact` in `Facts`. A row's lit or picked ground is drawn by its state (`data-*`), never by a
  class branch. A row that opens something is one press from edge to edge, its arrow, its time and the line under
  its words too (`PageRow`): it lights whole, and only its own presses lie on top of it.
- A page's list whose facts run down it (a place's releases, its services) stands in columns on a wide
  screen (`PageColumns`): one-line rows 56 px tall, each one press edge to edge with its sign in the last
  column, its columns named only where they hold figures, its total in its section's head; what is wrong
  or comes next stands across the columns. On a phone each is a `PageRow` of two lines. A page's doors
  stand right under its top (`PageDoors`): tiles on one line on a wide screen, as many to a line as
  the page can have, a card of `DoorRow`s on a phone.
- A surface's ground is its `Card` form and tone and nothing else: no ground of its own (a dotted or
  patterned ground, a halo or glow around a mark, a gradient) on a card, a popover or a panel, and a
  status is the kit's `Dot` or `Badge` at its row's size, never a big mark of its own.
- A message is written in a `ComposerFrame`: the composer's ground, edge and lift, `sheet` at a
  page's foot, `card` inside a panel, `locked` where nothing can be written now. The conversation's
  composer is drawn in the same look by its shell, which joins it to its drawers and strip.

- A page stands in `Page`: its width by what it holds (`column`, `page`, `wide`, `full`), the
  frame's gutter and top, its blocks 48 px apart. `PageHeader` heads it, its trail above the title;
  a section's heading is `SectionHeader`, in the foreground on a page's ground and quiet
  (`size="panel"`) over a group inside a card, a panel or the menu; a group of rows under a
  section's title (a Board lane) is `size="group"`, 15 px semibold, a step under the title and
  above its rows; a panel's or a pane's top strip is `PanelBar`.
- A side-panel page is named once, by its tab. It opens with its first line: its search, its choice or
  its first group's heading, with the page's press at that line's end; no title and no sentence stand
  over it. With nothing in it, its first row says so in the card its rows will have.
- What a person stands on among several is raised on the one ground they share: the app bar's places
  (`PlaceSwitch`), a panel's pages and a page's own views (`Tab`). A lone tab stands there too, with its
  close: the panel's corner holds only its full screen.
- A page keeps one rhythm, and the kit carries it; no page or component picks a distance of its
  own. Its header and its sections stand 48 px apart: in `Page`, and in `PageBody` for a page drawn
  inside another's frame (a project's tab, a Mate's page). What needs the person stands 32 px under
  the header it explains. A `Section` keeps 12 px from its heading to its content and between its
  cards. A card that holds a page's content has 16 px over and under it and 20 px at its sides
  (`Card size="md"`). A two-line `Row` with a 32 px mark keeps 12 px from mark to words and 2 px
  between its lines, its mark centred on the two; rows in one card are parted by a hairline
  (`List`) or by spacing, never both.
- A Mate's page is its top card (what needs the person, each with its one fix, then **{Mate}'s work**, then
  **{Mate}'s app**), its doors (Agents, Persona, Vault, Who came in, Settings last; a reader only those they may
  open) and its services with their cost at the heading. Its ··· stays in the menu and the conversation; each of its
  verbs is a row on the Mate's Settings page. An agent's accounts are one row each (`AccountRow`), the selector's too.
- A section links to another page with `SectionLink` and shows a numeric count only when it is
  nonzero. On a phone, `actionWraps` keeps the action at the end of the title row and puts the
  description below it; where the title carries a `Badge` and the action is its full presses (the Git
  page's kept code), the presses stand on the section's card, under its words, and the badge is read whole.
- A label is a `Badge` pill in one of five tones (`neutral`, `info`, `success`, `warning`,
  `danger`), so it never reads as a press; `danger` also names Production. A status before its
  words is its `dot` form; a number is its `count` form, beside a title or on a control's corner.
  A state mark with no words of its own (a line's mark, something new on an icon's corner) is a
  `Dot` in the same tones.
- What is ready and what waits differ by tone: `info` where something is ready and the person decides
  when, `warning` where something waits for the person, the same things Needs you counts, `danger` where
  something broke and does not run. A project's release ready to go live is `info` in the menu and in
  the Mate's bar. In the menu it turns `warning` while Needs you counts it: somebody asked the person
  for it, or their release failed. A failed release is not `danger`, because the last version still runs.

- A quantity is drawn by the kit: one amount against its limit is a `Meter`, a whole split into
  parts a `ShareBar`, and a chart's legend, readout (the same under the pointer and a tap), time
  axis and plot ground are its chart pieces (`components/ui/chart.tsx`). A series takes its colour
  from a token: `--color-series-1` to `-8` in that order, a coding agent's `--color-agent-*`,
  spend's `--color-spend-*`; the words beside it stay in the ink of words.

## 4. Asks

An ask is one thing a Mate needs from a person: approve a prepared change, provide a value only
they have, connect a sign-in, reveal what the agent cannot see, send one change to GitHub once, or
choose. A composite ask is numbered steps of these. Every ask is the same card, in two densities,
both compact.

- **Send to GitHub**: one change's files as one new commit HQ makes (never the change's own
  history), pushed to a branch of a GitHub repository the person picks with the connect picker's
  own account and repository choice (an account is added by the picker's own step), with one pull
  request opened from it. It sends the change as it stands at the press, and its one quiet line
  says so while it waits: "Goes out as one commit. Nothing stays connected." It never offers to
  create a repository or a token; once the change was merged or closed it offers no press. Done,
  it links "Pull request #n on GitHub", then who and when.

- **Anatomy**: its kind and where it acts (This Mate, Stage, Production, Project or
  Organization, then the service), a title on one line that is a verb and its subject and says
  what the main press does, the Mate's why on one quiet line, and one main press with ··· for the
  rest (Not now). Under them stands only what the press needs (a value's field, a picker the press
  opens); what explains it folds behind Details. Production is the only red: its chip and its
  main press.
- **An ask keeps its card**: it stands where it was asked, after its turn's answer, and keeps its
  look for its whole life. Answered, put off or replaced, only its presses turn into a quiet line
  in their place saying what became of it, who and when; what it became (the task a Board put
  made) stands under its title. Nothing jumps or changes shape when the person answers.
- **One card per task in a conversation**: a Board task proposed in a conversation and taken into
  that conversation's Mate is headed there by its proposal's card alone, where the task stands,
  its press and ··· in place of its told line; a task taken in from anywhere else opens its
  chapter with a card of the same look, where it came from on its quiet line. Never a second
  element for the same task, never a line thrown under a card.
- **States**: waiting (the main press and Not now), working (the press as a present participle),
  done (the real result and who), Not now (who and when), failed (the source's own sentence and
  the press that retries), someone else's (who can answer, by name, and a press to ask them),
  replaced (what took its place). Each kind maps its source onto these; no other state words.
- **Truth lives at the source**: every state is read from where the setting lives (the vault,
  the engine's request record, HQ's decision record, the MCP list). A card remembers only a press
  under way and its refusal, never an answer.
- **Words**: the second press is "Not now", never Decline or Dismiss. A hidden value is
  "hidden" and "Keep hidden", never "secret". A title never says what the Mate needs or wants.
  The one exception is the start card ("Where should … start?"): its second press closes it for
  good and tells its Mate nothing, often long after its run ended, so "Not now" would promise an
  ask that never comes back. It says "Not needed", in its menu and on its closed line.
- **A value the app works without**: where a person would type a value, "Leave empty" stands beside
  it until they start typing (the card, the release sheet, Stage's lacking values). It is an answer,
  not a refusal: the row then reads "Left empty", the Mate hears it, and HQ keeps the word, so no
  later release or merge asks again. It is not offered over a value that stands, and writes only
  where the vault lacks the key.
- **Placement**: the card stands in the conversation where it was asked and is answered there.
  The same card answers it under its Needs you row on the Overview, without its frame and its
  title: the row says what it asks.
  Above the composer's trailing corner floats only the pointer, while a vault value asked here
  waits on the reader: the one value's title, or "N vault values wait", with an arrow the way the
  next one's card lies; each press goes to the next. It floats over the conversation and never
  comes, goes or moves with scrolling. The composer's top holds the ask the Mate's turn stopped
  on (an approval, a question), and nothing of its crews: they stand in the top bar and the menu.
- **Secrets go card to store**: a value travels from the card to where it is stored, as the
  person. It never enters the agent's context, the conversation, logs, telemetry or a tool
  result; cards show names, masks and facts. The Mate hears outcomes, including Not now, never
  values.
- **A revealed value** stands only on the person's screen, read with their access, and hides
  after 30 seconds or when they leave; it is recorded at HQ (who, which key, when) before it shows,
  and the Mate hears nothing of it.
- **Authority**: anyone in the conversation sees the ask; only someone with the authority acts,
  and the card names who can.

## 5. Rules — machine-checked

Each rule is held by a lint rule, a script or the typechecker; which one, and what it matches, is
listed beside the checks in [`oxlint-plugin-t3code/RULES.md`](../../../oxlint-plugin-t3code/RULES.md).

- **R1** — `client-runtime/src/zerops/**` is UI-free and platform-free
- **R2** — Protected roots render only
- **R3** — Tokens only
- **R4** — No legacy vocabulary in user-facing copy
- **R5** — One status resolver, one phrase producer
- **R6** — No continuous repaint
- **R7** — The theme is complete and legible
- **R8** — Generated copies are current
- **R9** — UI kit exports are used, not restyled
- **R10** — Class names are known and static
- **R11** — Scale values, not arbitrary ones
- **R12** — Presses, links and fields are the kit's
- **R13** — A surface draws with the kit and utilities, not a stylesheet
- **R14** — Words in a `Text` variant's look are `Text`
- **R15** — An icon in a kit slot takes the slot's size
- **R16** — A pressable item lights on `bg-item-hover` (a disclosure stays lit while open) and
  the one its list shows stands on `bg-item-picked`; a chosen value says itself in its own mark
  (`RadioRow`, `RadioCard`, a check box), never in a ground
- **R17** — A failure is said in one form: an action's refusal is `Failure size="line"` (what
  failed, why, its one action, the source's words under Details), a value's error is `Text
  variant="error"`, a place that failed is `Failure`; a notice across a panel's edge is `Alert
  surface="band"`
- **R18** — Machine text is the kit's: a block is `CodeBlock`, arriving lines `LogView`, one value to
  copy `CopyLine`, a change's size `DiffStat`
- **R19** — What floats is the kit's: a popup tied to a press or a point is `Popover`, `Tooltip` or
  `Menu` (a point is a virtual `anchor`), a layer over a surface is `Overlay`, a press over
  scrolling content is `FloatingAction`
- **R20** — A box is a kit piece: a `Card` form, a `ComposerFrame`, a `PictureFrame`, a
  `CodeFrame`, a `Toolbar`, a `MessageBubble`
- **R21** — A dot is a `Dot`, a count is a `Badge` count
- **R22** — Dividers are a `List`'s or a `Separator`
- **R23** — A quantity drawn as a shape is the kit's
- **R24** — A page's title is its `PageHeader`'s
- **R25** — Every kit module has its section and its playground
- **R26** — Every surface has a flow
- **R27** — A flow names a component and its fixtures, and decides nothing
- **R28** — A key state has one name

## 6. Exceptions

A guard exception names one finding, its owner, reason and expiry. Review a changed finding again;
remove a dead or expired exception. A permanent exception needs a reason why the finding is correct.
The machine ledgers own the entries and fingerprints; do not copy their counts into documentation.

- Keep each exception on one line in its rule's JSON array. Use an empty array when the last
  exception goes.
- The landing installs the exception merge driver and its attributes for every worktree in the
  clone; `node scripts/merge-exception-ledgers.ts --configure` from main prepares a new clone for
  rebases.

## 7. Building with the kit

The kit is the source of truth of the web client's design: the component library
(`apps/web/src/components/ui`), its workbench at `/kit`, and the flows, each a surface of the product in its
key states over fixtures (`apps/web/src/design`). Every dev server, preview and production build serves it, at
`/kit` and `/design/`; it reads no account and calls no server. A UI change is made in its terms, so the kit
shows the change the moment it lands.

- **A look is a kit piece.** Before drawing, find the piece that does the job: `/kit` groups them by what they
  are for, and each page shows its forms, a playground and its import line. A surface composes pieces and lays
  them out with utilities; it never restyles one and never draws by hand what a piece draws. If nothing fits,
  extend the kit: a variant or size when the job is the same, a new component when it differs, in its own
  commit before the surface uses it, with its doc comment, its section (`apps/web/src/kit/sections/<id>.tsx`,
  on `apps/web/src/kit/Specimen.tsx`'s tiles) and its playground (`apps/web/src/kit/playground/<id>.tsx`). A job others
  would draw by hand also gets a guard (§5).
- **A surface is drawn by its flow.** A flow (`apps/web/src/design/<id>.flow.tsx`) names the component the
  product itself renders and the fixture of each state; the mount (`apps/web/src/design/mount.tsx`) draws it,
  and alone stands in for the account, the router and the frame. A flow draws nothing itself and calls no
  product function: where a surface cannot stand on the mount, the wiring it needs moves into a component the
  product renders, and the flow names that. A new surface lands with its flow.
- **A key state is a named state of a flow:** each kind the surface's own decision returns, each reader whose
  presses differ, and missing, partial, stale and refused evidence. Each state has a fixture in the flow and
  an object directly in the literal `states` array of `apps/web/src/design/<id>.states.ts` so review can read
  its literal `id` from the commit. When a brief names a screen key, use it as the `id`.
  Its address is `/design-<id>.html?state=<state>` (`&theme=dark`). A state the product gains
  lands with its key state in the same change. Open the state's address to see it. Every design page with
  more than one state offers a state switch, from the harness page and never from the flow:
  a flow page's rail beside the frame, a legacy harness's chip in the window's corner; nothing of the
  harness covers the frame. A person clicks between the states without editing the address, and each pick
  keeps the address in step. A capture adds `&bare=1` to leave the switch out. A press that records
  nothing, such as opening a confirmation or a menu, is looked at by opening that address and pressing it.
  What a press records is evidence. A place a person returns to belongs in the route's search.
- **What a thing is decides how it opens**, one way per kind, at every width:
  - A list or one thing's page (values, addresses, tools, persona texts, a project's Automation, a Mate, a
    repository) is a sub-page in the page's column under its kept head, with its own address and a
    trail back from the second level; a phone draws it full width with `‹ <parent>`.
  - One setting with a small closed set of values (how new work starts, who merges) is a row of
    choice cards (`RadioCard`) under its heading on a settings page, where the value comes from and
    its one press beside the heading; it saves on choice (who merges, naming people, with Save).
  - A quick choice while working (model, effort, access, ⋯, context) is a popover at its control,
    a bottom menu on touch, and never navigates.
  - A place the app bar names (the project, the Mate) is a card under the pointer: its head goes to
    the place's page and its rows to what the place holds (Release, the Board, its work). The
    part's press goes to the same page; where nothing hovers, a tap opens the card. While a
    release is on its way, the project's press opens that release's sheet and no card; after one
    failed, its press opens that sheet and its card still opens under the pointer.
  - An act that cannot be undone, or a short creation with one confirmation, is a modal dialog.
  - Adding a place is one such dialog for Stage and Production alike (`AddPlaceDialog`): what the place is, what
    it shows, who opens it, what it creates and costs, its choices with a default folded under **Options**, one
    press at the bottom and no steps before anything runs. After the press its row says **Being created** and
    opens its steps.
  - Configuration opened from a conversation (a tool's sign-in, a vault ask, `/mcp`) is a sheet over
    the chat, holding the same component its sub-page draws.
  - A piece of work, a release or the Mate's work stands over the page at the window's right edge; on a phone
    it rises from the window's foot (`WORK_SHEET_PHONE`), the page dimmed behind it. A phone's sheet closes by
    its bar, by a pull down on content at its top or by a press beside it (`SheetGrab`), and draws no ×.
  - A phone's menu comes out under a finger pushed right anywhere on the page, and goes back under one pushed
    left. A drag belongs first to what it starts on (`ownsDrag`): a field, a slider, what scrolls that way.

  A list never opens as a sheet or modal from a page's column, a popover never leads to a page (the
  app bar's cards do), and one choice never takes a modal.

- **Every key state renders in the built bundle.** CI's kit render (Check Kit) opens every key state's address and the
  signed-out app on `main`. Its jobs draw a part each, the one `KIT_RENDER_SHARD` names (`2/3`); without that
  variable `node scripts/kit-render.ts` draws every page. What a page marks `data-whole` (a change
  card's sentence, the name on its press) fails the render where a phone or a desk cuts it.
- **Review draws the pinned offer.** The review flow covers change and release in the surface that
  sends the request. The caller keeps its receipt until the owning read catches up and retries an
  uncertain request with its original identity.
- **Fixtures are the only fake:** literal evidence as its source sends it, or the literal inputs of the
  component drawn. They live in `apps/web/src/design`, or in a package's own fixtures when its unit reads them
  too; never beside product code.
- **Check the look at its key state's address** in the light appearance before landing and repeat it
  in the dark appearance only when the change touches a colour, a token or a theme-sensitive style.

## 8. Surfaces

- **Browsers.** Signing in from a new browser says nothing in any browser. Settings › Browsers lists
  each one once, last used first, and every signed-in browser can sign out every other there. A code
  shows only in the dialog that the person’s own press opens: Confirm in a confirmed browser, Show
  code in one that isn’t. Elsewhere only the outcome of such a press is told.
  While Mate is open in two or more of them, the menu’s foot shows a device icon with their number, in the
  menu’s own ink. It pulses twice when another one opens and then rests. Pressed, it lists them, marks this one
  and leads to Settings › Browsers. It is information: it never warns and never asks for anything.
- **One work flow.** One person and a team work in one model of the flow; the steps a team needs
  appear by its settings, never as a separate mode. Whose work it is (mine, ours) frames the flow's
  design and never becomes words on screen; one Mate serves one person and a team alike.
- **Every event of the flow is drawn once per surface.** Each event from Draft to Production has
  one defined display on every key surface: the menu, the chat, the pills, the dropdowns, review,
  the detail and the Board.
- **Every version has its address.** Each version of a change a person can open has its own URL;
  with several Drafts open, each says what it builds on.
- **Every address has one home.** The project's Overview lists every open address once, by phase,
  seen from the Mates: under each Mate its open Drafts (number, title, where each stands, its
  address), its changes' previews and its app, then each Stage and the Production with its state in
  words and its own addresses, or the one action that adds a missing one. Places manages addresses
  (domains, records, ports); its version row opens its version as every address opens
  (`AddressLink`'s two presses); a change opens its Draft's site, and its
  Live step the Production. Every address is one element (`AddressLink`): its host in link ink
  opens it beside the conversation in the Mate browser, its one quiet ↗ in a new window.
- **The Board** keeps its waiting box, draws no beads and no Mates lane, and its strip puts the
  title first.
- **The menu.** A row says a Mate's state in words and lights no icon for attention, since a mark
  that stays lit stops meaning a state. One mark stands apart from the state: a red triangle right after the
  Mate's name while a service its project came with never built, the same on its cards and in its header
  (`MateServicesNotBuiltMark`). It is no press: the row opens the Mate, and its message box says at its top which
  service, why and the one step (`servicesNotBuiltBannerItem`). Both go when the service runs or is deleted. A Mate's own press opens that Mate's settings, for one Mate
  and in a group. A row keeps its marks (a Mate's settings, its project's page) as drawn for a group
  and for one Mate, on its title line.
- **A right press** on a Mate's or a project's row opens its menu where it was pressed, and on the app bar's project
  the project's (`PressMenus`). It leads where a person goes from there, never to what is set once: **Open** first, its
  second level every running copy under whose it is (Production, the Stages, the Mates' apps), each with its addresses
  and its vault and none picked; then the release that waits, the Board, a Mate's open work, its chat, its Start, or Restart and Stop, which ask first. A name and
  settings stay on their pages, Delete on the Mate's, and what cannot be done now is left
  out. On the row of a project's only Mate the project's come first, as its title does, and one line parts them.
- **Places** draws no grey inset block: a Mate's services read as plain rows, with few labels and
  headers and no figure repeated.

## 9. Acts: what a press causes, and where it shows

A press that waits must say at once that the action started, so a person never wonders whether it
did. Each situation a press can cause has one place to show, and the press's state has one owner in
the data layer, never a component's own flag or toast. Most answers are instant, and a second's wait
is fine.

| Piece          | Where                                                 | What it does                                                                                                                                                                        |
| -------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `actState`     | `packages/client-runtime/src/data/projections/act.ts` | an act's one state (working, unconfirmed, failed, done) derived from its attempt's operation record; `end` is `answer`, `applied` or `settled`; no clock decides it                 |
| `actView`      | `apps/web/src/zerops/act.ts`                          | the one display function: the working word in the same frame, the cue at `ACT_CUE_MS` (1 s), "Waiting on {who} · N s" at `ACT_WHOSE_MS` (10 s), the failure under the press         |
| `failureWords` | `packages/shared/src/failureWords.ts`                 | turns a caught failure into words: its `detail`, else its `message`, else the caller's fallback; lint `t3code/failure-words-owner` refuses a new `instanceof Error ? .message` copy |
| `noticeDoor`   | `apps/web/src/lib/notices.ts`                         | the only way to raise a notice (`add`, `addAnchored`, `update`, `close`, `stacked`); lint `t3code/notice-door` keeps the toast managers private to it, `lib/toasts.ts` and the kit  |

### The situations

A press is classed by the evidence that ends it; how long that takes is written beside it, never used
to decide it. The display follows the three response limits: 0.1 s feels immediate, 1 s keeps the
flow of thought, past 10 s attention leaves.

| Situation        | Ends on                                                 | Examples                                                                                                                                                             | 0 s (same frame)                                     | 1 s                   | 10 s and after                                                                                 | A failure shows                                                                          |
| ---------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **1. Here**      | the browser's own result                                | a menu, a dialog, the appearance, Ask {Mate} to fix it, copy; navigation keeps `RoutePending`                                                                        | the result                                           | -                     | -                                                                                              | at the press, or where its menu was                                                      |
| **2. Answered**  | the writer's typed answer                               | a setting, a rename, a Preview's Stop (stopped, or had already ended)                                                                                                | the press's working word; the press holds            | the wait cue          | who it waits on and how long; still working                                                    | under the press, a line; the press is ready again                                        |
| **3. Followed**  | an identified later fact for this attempt               | Accept, Merge (its own attempt, below), Stop a conversation, Drop it                                                                                                 | as 2, and the object takes the act's word everywhere | as 2                  | as 2, on the object                                                                            | on the object, where the act's word stood                                                |
| **4. A process** | the hand-over: the work now has its own observable life | a Preview's build, a Mate's start, stop and deletion, a Mate's birth, Put live, a proposal's effect, an invite, an access change, the crew's setup, the app's update | the press acknowledged as 2                          | the process on screen | its steps, how long so far, the usual length when known, its Stop where the writer permits one | before hand-over at the press; after it, on the process, which keeps it until it is read |

Send and Summarise end at their own hand-over (the turn), which may steer, queue or fall back; the
conversation is their process.

- **Why the place.** A failure is shown where its cause is while the person is there: at the press
  before hand-over, on the object or process after it. A box that leaves on a timer is no place for a
  failure that needs an action.
- **Why 1 s.** Under a second the working word in the same frame is enough; a cue that flashes for
  200 ms reads as a glitch. Past a second the cue says the wait is real. It must be stepped (R6).
- **A read a press waits on turns in the press itself.** What is still read before a press can go is a
  spinner in that press (`SpinnerOver` over its words, the globe's seat in a `SlideGo`); an area still
  read keeps the shape it will have. Never a line beside it that comes and goes: it moves what stands
  under it. The words are a screen reader's. Only a read past its own deadline is said, with Try again.
- **A press on a Mate that is not connected turns the same way.** The kit's button draws it by itself
  (`usePressWait`), told by the command that waits (`pressOnMate`): once the wait is past 300 ms, so
  an ordinary press never flickers, until its answer. No surface carries it, and a press handler calls
  its command at once, never after an `await`, or its button is not told.
- **Why a process is an object.** A minute is not a button's state: the person leaves and comes back,
  on this tab or another device. A long-running operation has a name, a status and a cancel, read where
  it lives (the change card's build step, the Mate's row, the release sheet), and the press is free.
- **The clock never decides.** Elapsed time changes only the words. Unconfirmed comes from the
  writer's evidence (the answer lost, a typed unknown) or from the observation owner's own bound; a
  healthy write answering at 12 s or 44 s stays working and is sent once (data layer: acceptance and
  reflection are separate, and a lost answer is uncertain, not failed).

### Failures and notices

- **Failure words have one owner.** A writer's failure is typed where it is received and turned into
  words once: an act words it through its declaration (`ActWords.failed`, from the owner's code and
  words); any other caught failure goes through `failureWords(cause, fallback)` in
  `@t3tools/shared`.
- **A notice is an event that is eligible in its own right** (the event's owner says so: a deletion
  outcome, a finished background task, Undo), never a press's failure re-routed. For conversation
  notices, `ThreadNotificationCoordinator` checks preferences, muted Mates and whether the app is in
  the foreground.
- **A standing fact** usually stays in its place, like a newer version at the menu’s foot. A sign-out of
  a browser that got no answer is told on any page: its stacked notice is `standing` until HQ answers.
  It has no close button or timeout and ignores swipe and Escape.
- **It is shown once, by whoever shows it.** A surface that is in a visible tab, in view and committed
  claims the outcome and draws it with its recovery; otherwise the notice door shows it with a link to
  its place. A mounted row, a covered sheet or a hidden tab claims nothing. Deduplicated by the event's
  identity.
- **An actionable notice stays until it is acknowledged**, and that acknowledgement is HQ's, not a
  tab's (a deletion warning about a kept key survives a closed tab and is seen on the other device).
  Undo keeps its own claim and its key.
- **One door.** `toastManager`, `anchoredToastManager` and `stackedThreadToast` are reached only through
  `noticeDoor` (`lib/notices.ts`); the owner map names the door the notice owner.

### One owner: act state in the data layer

`actState` is a projection beside `pressProgress` in
`packages/client-runtime/src/data/projections`, derived, never kept in a component. A surface reads
it and draws it with `actView(words, state, nowMs)`; it keeps no flag and writes no words. The
clock for the 1 s and 10 s words stays in the surface (§1's motion rule).

| State       | The press                        | Under it, or on the object                                                                                         |
| ----------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| ready       | its label                        | nothing                                                                                                            |
| held        | disabled                         | why: the offer, or an excluding decision on the same subject under way                                             |
| working     | its working word (Accepting…)    | after 1 s the wait cue; after 10 s whose wait and how long                                                         |
| unconfirmed | the recovery the writer offers   | what is known ("This may have gone through") and that recovery: ask the writer by the same id, or nothing to press |
| failed      | its label, or the writer's retry | `Failure size="line"`, from `failureWords`                                                                         |

Done is not a state of the press: the object draws what it now is. A process's own status and an
ask's steps stay with their owners (§4); the owner draws only their presses.

**Each act is declared once**: label, working word, waiting line, its end (one discriminated value: the browser, the answer, a later fact, a hand-over; its situation is read from it), failure words, and
which decisions on its subject it excludes (Continue and Delete on a waiting access change exclude each
other; one press of an act at a time by default).

**The attempt must carry its evidence.** `actState` is only as true as the attempt it reads: a write
whose attempt lacks its request id, its typed result or whether the writer took it is fixed in its
adapter, by its owner, before a press reads it.

### Left out on purpose

- **Optimistic success for a server write**: the object shows the act's word, never its outcome,
  until the writer says so.
- **A percentage** where the writer reports none: steps and time so far.
- **An activity centre or inbox**: a process is seen on its object; a notice links there.
- **Locking across tabs and devices in the web**: the writer refuses.
- **Automatic retry**: the person gets the writer's one recovery.
- **The clock deciding anything**, and a state per component.

### Principles

- Response limits 0.1 / 1 / 10 s (Miller 1968; Card et al. 1991; Nielsen 1993): the same-frame
  acknowledgement, the cue at 1 s, whose wait at 10 s.
- Visibility of system status, errors at their source (Nielsen's heuristics 1 and 9; locus of
  attention, Raskin 2000): the working word at the press, a failure at its cause.
- Progress indicators (Myers 1985; Harrison et al. 2007): a cue for seconds, steps and elapsed time for
  minutes, no false precision.
- Long-running operations as resources with a status and a cancel (Google AIP-151): a process is an
  object, not a button state.
- WCAG 2.2.1 Timing Adjustable and 4.1.3 Status Messages: a recovery is never on a timer; one
  announcement per outcome.
- One source of truth, derived state; commands apart from the reads that show their effect (CQRS); the
  data layer's own rules: record the intent before sending, acceptance and reflection apart, a lost
  answer is uncertain.
- This document's R6 (stepped motion), R17 (distinct field, action and page failures), R28 (key
  states).
