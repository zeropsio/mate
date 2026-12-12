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
- What people want first is to see and try whether the result is what they asked for.
- One model, no modes. A team's steps appear through settings (V: **Mode**). Copy never splits
  the world into "mine" and "ours".
- Work shows your own things and your own crew first.
- Access: what a person's Zerops role can do, they can do in Mate. Access to a Mate opens
  everything in it. A read-only colleague cannot start a run. A person without a Production token
  is not offered a release. V: **Person standing**.
- When a person leaves, their work stays as it is.
- Team communication is a light note on a conversation, for the person running its agent; Mate
  does not duplicate what a team already does in its other tools.

## 3. What a project holds

| Word                   | What a design must know beyond the definition                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Vocabulary               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Project                | The page a person lands on from a project click. It opens on Overview.                                                                                                                                                                                                                                                                                                                                                                                                                                                      | V: **Application**       |
| Project without a Mate | Its production still runs, so people keep seeing it: the menu and Overview's Mine stand it like a project of their own, and its page shows Production's live state and address (the owner, 2026-12-12: people should still see somewhere that its production runs). A Production deleted in Zerops is simply gone: the project reads as one that never had one, with Put it live (the owner, 2026-12-12: Mate reflects what is, it does not track what was and is not).                                                     | V: **Application**       |
| Mate                   | Has its own Zerops project, its computer and its conversations.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | V: **Mate**              |
| Mate computer          | The name `zcp` appears only in a tooltip.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | copy glossary            |
| Task                   | Closes naturally when its work reaches Production.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | V: **Task**              |
| Draft                  | Runs in its own sandbox, like a Git branch, at its own address. Everyone with access sees it; only its author writes in its conversation and Accepts it. A conversation that only asks, plans or audits has no Draft; the Mate decides when one is needed.                                                                                                                                                                                                                                                                  | V: **Draft**, **Author** |
| #N                     | Born with the Draft; travels to Production in each phase's colour for as long as it makes sense.                                                                                                                                                                                                                                                                                                                                                                                                                            | V: **Accepted version**  |
| change                 | Born when Accept's Preview build passes CI: the PR, the public part of the project. It stays its author's; anyone allowed may merge or close it.                                                                                                                                                                                                                                                                                                                                                                            | V: **Accept**, **Merge** |
| Preview                | A change's own: it runs its latest accepted version, with the parts that call it at main, while no newer work stopped it. Its Open is the Draft before Accept and the preview after, never both. Each part's stage is its main's preview, at Merged.                                                                                                                                                                                                                                                                        | V: **Preview**, **Open** |
| Dev                    | The personal phase: each Mate's own project with its Drafts, its changes' previews and its main's previews. Shown as one phase, grouped per Mate.                                                                                                                                                                                                                                                                                                                                                                           | V: **Dev**               |
| Stage                  | Optional, shared by everyone. While a project has none, the project page's stage row shows where merged work runs instead: its parts' main's previews, with their addresses where they have one (each part's stage, see Preview), never _Add stage_, which stays in the project's menu; once every Mate's runs report is read and names no main's preview the row offers _Add stage_, and while one is unread it offers nothing (2026-12-12: the page offered it while the Mate told the person the app runs on its stage). | V: **Stage**             |
| Production             | Isolated from the agent. A release puts work there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | V: **Production**        |
| Address                | Overview tells all of them by phase; each work's own card gives its own.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | V: **Place**             |

## 4. How work moves

Backlog (lane) → take → **In progress** (Draft, Dev) → Accept, CI → **In review** (change on
Preview, Dev) → Merge → **Merged** (main, Stage when present) → Release → **Live** (Production).
V: the work ladder table (**Backlog**, **In progress**, **In review**, **Merged**, **Live**,
**Done**, **Stopped**).

- Every piece of work goes through the person's own work, then through CI. That is the core;
  Stage is optional.
- Accept is the author's alone. Merge may be done by anyone allowed.
- One conversation may hold several Drafts; a screen shows what each one builds on. V: **Base**.
- Stage and Production are offered quietly, never pushed. Long iteration before Production is
  valid, and Mate does not end at Production.
- Every stop keeps its phase colour and the work's number on every surface.
- The Board and the projects page show every open change HQ's Work lists, a recipe change
  ("Setup files") among them, in the lane of its standing with the same presses. A surface that
  shows fewer (the application menu lists code changes alone) narrows at its own place.

## 5. Surfaces

| Surface       | What it is for                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pill          | Mate · Board · Project · Release. The top bar belongs to the Mate you are in; the side panel's button sits beside it. No Mate list or home icon in it.                                                                                                                                                                                                                                                          |
| Menu          | Orientation and notifications. A group has a project link on its row; a button goes straight to a Mate's settings. A Mate's row line is its main conversation's last message, never a step, a status or its Work; only a Mate that cannot answer says that instead, and a Mate whose turn ended while its helpers or jobs run on names that work, with its clock (2026-12-12: running background work is seen). |
| Chat          | The whole journey happens here through cards, up to approving the change. Only the author writes. A persona is independent of the model.                                                                                                                                                                                                                                                                        |
| Work card     | Plays Accept and Merge inside itself, then offers Stage and Production in one quiet line. A hover shows the stepper.                                                                                                                                                                                                                                                                                            |
| Draft site    | Opens in the side panel's browser with a quick version switch, a full view and a new tab. Shows the phase colour and the number.                                                                                                                                                                                                                                                                                |
| Board         | Shared, per project (V: **Board**). In the hierarchy the Mate part comes first, then the Board, with the project above them.                                                                                                                                                                                                                                                                                    |
| Project page  | Project only. Opens on Overview with links to what matters most, then the tabs Places, Mates, Access and Code. Overview tells every address in phase boxes (Dev: Drafts and previews; Stage; Production), none twice, none missing.                                                                                                                                                                             |
| Places        | Each place with its services, resources and cost. For Stage and Production: add, put live, set a domain, see the addresses (V: **Place**).                                                                                                                                                                                                                                                                      |
| Mate settings | Reached from the menu, not the pill. Version, restart, stop, update, agents and sign-in. The Mate computer is kept apart from other services.                                                                                                                                                                                                                                                                   |

Pending the maintainer's answer, the recommended split of addresses:

- Overview lists every address, left to right Dev → Stage → Production, in phase colours; Dev is
  grouped per Mate, each with its Drafts and its previews.
- Places only manages addresses (add, put live, domain); its "All n addresses" opens the Overview
  group.
- Mates shows each Mate's address count, linked to its Overview group.
- A chat card shows only its own Draft's or preview's address.

## 6. Standing UI principles

- The design kit is the source of truth for the look; every UI change goes through it.
- Each fact has one place that computes it. HQ gives standard fields; the web composes only
  across several sources (Mate server, Zerops, HQ), once. Screens show facts and never reword or
  reinterpret them ([engineering rules §2](../../engineering-rules.md#2-one-name-one-owner-one-source)).
- A Mate's state is said in the words of its one owner, `mateStateChip`
  (`packages/client-runtime/src/data/projections/mate/mateStatus.ts`): one word and one dot per
  state on every surface; a design adds no state word. V: **Lifecycle state**.
- A platform error and the application's state are two separate states, each shown as itself.
  V: **Zerops platform error**.
- Work the Mate did not make is told as someone else's, with its next step: a person's push to a
  Draft's branch (HQ `draftReason` `pushed_by_person`, `draftBy`) is that person's push the Mate
  takes in (cell D11), a commit on a change's GitHub branch (sending, diverged) is GitHub work the
  Mate brings in (C7). A draft reason this client does not know reads as changed outside the Mate,
  never as the Mate's own newer version. A remote HQ marks archived, gone or paused
  (`githubState`, `pauseReason`) is said so on the repository page with its remedy (Disconnect
  beside archived or gone) and never as In sync; an unknown state or reason reads as stopped, never
  as synced (`repoState`). Merge on the card follows HQ's change standing alone, never the remote.
  A pull request whose text people edited on GitHub (`textEditedSince`) says that text is theirs and
  Mate no longer writes it. Drop says whether the change's GitHub branch stays or is deleted, as the
  app's `dropDeletesBranch` setting reads; only who HQ's `may` allows changes that setting.
- What GitHub holds a change for is said as GitHub said it (`githubWait.ts`): a wait for checks
  names the required checks HQ lists (`requiredChecks`) and reads as failed only when one of them
  failed, never for an optional check; a review that asked for changes (`githubReview`) says so with
  its words, opens the review's page and goes to the Mate as its ask; a Merge HQ refused for the
  version that still stands says it did not happen, and why, while the recheck runs.
- A sign-in made outside Mate, with no person recorded, counts as not signed in.
- Optional next steps are one quiet line, never pushed.
- Help sits behind a press, in a tooltip, or is built in. It never tracks what a user has already
  done.
- No permanently lit icon.
- The Mate is named in the third person. Its personality shows through its own body's animation,
  made to impress, never through props or icons.
- People are shown on every surface that shows work, or on none.
- The pill's controls never move when the view changes; a control that does nothing in a view
  stays in place, greyed out.
- Notices sit in one place, by the composer, stacked and expandable. One event shows as one
  coherent thing, and an HQ outage shows as one calm notice, never as a flicker of many.
- The UI is instant and live: the menu changes the moment its data does and never re-renders
  without new data; a Mate opens nearly at once ([data layer](data-layer.md#where-a-fact-lives), 6).
- A table fits the viewport, sorts by its columns and pages; the operator's pages share one width.
- People are told reliably when their Mate must update.
- Design for mobile first, with realistic data from the kit, and deliver one right variant, not
  A/B.
- Small changes are tried in the worktree on its dev server. Big conceptual ones get a prototype
  first.
- An accepted design holds only as what it landed in the kit and on this page; its canvas is not
  read afterwards.

## 7. Words

Draft · Preview · Dev, Stage, Production · Mate computer · In progress, In review, Merged, Live ·
Backlog · change · #N: each as the vocabulary and the copy glossary define it. Engineering words
such as pool, lease, appdev and appstage never appear in the UI. The interface is English for every
person, whatever language they write in, and these words stay as they are: neither is a defect to
fix (Karel, 2026-12-12). The Mate answers in the person's own language.
