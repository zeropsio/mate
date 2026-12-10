# Project Board

The Board at `/group/$groupId/board` is the one home of a project's work: every task and change in
one of six phases, each row in one named state, the Merged gate to Production, and who on the team
waits on whom. It draws the accepted concept (`components/boardConcept` and `design/board-concept.*`
on the board-concept design branch) on real answers. This page says which source and owner each
element reads, who may act on it, its named states, what of today's Board each slice deletes, and
the facts no source gives yet. Concept terms follow the [domain terms](../internals/zerops/primer.md);
data rules follow the [client data layer](../internals/zerops/data-layer.md), UI rules the
[design system](../internals/zerops/design-system.md).

## 1. Rules this page holds

- **A state is a name.** Every row is in exactly one named state of its phase (§3). The state is a
  fact answer with the facts it carries (who it waits on, a version, a number); its words, ink,
  pulse and press come from that name by one function in client-runtime. No component writes a
  state's words, and no fixture does.
- **One derivation per state.** A row's state is computed once, in the projection that owns the
  row's facts (§2), from the object's key. The Board row, the task card's head, Needs you, the
  pill's badge, the team line and the phone read that answer and draw it with one kit piece
  (`StateWord`, §6).
- **"Waits on" always names the person.** A state that waits on people carries them as Zerops user
  ids with names. It reads "Waits on you" when the viewer is among them, else "Waits on Ana" or
  "Waits on Ben or Ana". Only a waiting state on the viewer is amber, and only that viewer gets
  its press.
- **Permissions come from their owner.** Presses read HQ's verdicts and the verb rules
  (`boardOffers`, `projectRelease`, `projectOffers`, `MateState.verbs`, `readerReach`). A
  component never reads a role. The concept's `may()` and `isOn()` are not ported.
- **Card-only presses.** Accept, Accept and merge, Merge, Answer and Approve live in the task card
  only; the row shows the state word and Needs you points to the card. A row keeps a press that is
  one repair needing no reading: Take, Stop waiting, Sign in, Let its Mate try again, Run Stage
  again.
- **One home per fact and action** (§4). Other places point to the home with the same words.
- **The pill stays on top.** The project pill (Mate · Board · project with its version · Release)
  is the Board's head in every state and the way between places; the Board draws no head of its own
  that repeats it. Its Release segment is the gate's word (§3.9).
- **No New task on the Board.** Tasks are put from the main chat. The empty Board says so.
- **An optional step is one quiet line.** Only the Merged gate and a project blocker are blocks.
  Problems are a word in the status ink with a dot; no one-sided coloured stripe anywhere.
- **The concept's mock model is not ported.** Its model, its state rule and the fixtures' records
  become no product type; product types are the projections' answers.

## 2. Owners

| Answer                                               | Owner (file)                                                                                                                                                              | Reads                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An open change's state and whom it waits on          | `changeRowState` (`zerops/work/rowState.ts`)                                                                                                                              | the change's one work cell (`changeStandingLine`: HQ's Draft and change standing, whom HQ names next, `ChangeWorkPeople`), HQ's offers order (`may`), the Work verdict's `acceptedBy`                                                                                                                       | S1                                                                                                                                                                                                                                                                     |
| A row state's words, ink, pulse, press label         | new `rowStateView` (`zerops/work/rowState.ts`, beside `phaseWords.ts`)                                                                                                    | the state alone and the viewer's id                                                                                                                                                                                                                                                                         | S1                                                                                                                                                                                                                                                                     |
| Task rows (Backlog, a task without a Draft, History) | `boardRows` (`data/projections/work/index.ts`, its rule `boardRowsOf` in `boardRows.ts`)                                                                                  | `taskSourceSetting` (hqAppTasks), each automated Mate's placed `mate.task` (`projectMates`), `needsYou`, `boardWaits`, `hqAppDetail`, `appWork`, `zeropsPeople`, `mateRow`, `hqPersonFacts`; the key carries the surface's clock and the reader's Mates at work (a socket fact no store read holds)         | the web reads it through `useBoardRows`; a taken task's route into the conversation this page holds is the one view join                                                                                                                                               |
| Change rows (In progress, In review, Merged)         | `boardChanges` (`data/projections/work/index.ts`, its rule `boardChangesOf` in `boardChanges.ts`)                                                                         | `hqAppDetail` changes (but the recipe's), `appWork` open keys and build rows, `needsYou`, `projectMates` and their placements, `mateRow`, `zeropsPeople`, `appEnvironments`; the key carries HQ's address. No row word says a time, so no reader's clock is read                                            | the web reads it through `useAppChanges`; its Mates' faces are the one view join                                                                                                                                                                                       |
| The Merged gate                                      | new `mergedGate` (`data/projections/project/mergedGate.ts`; its rule `mergedGateOf` and words `mergedGateView` in `zerops/work/mergedGate.ts`)                            | `projectRelease` (with HQ's `releasers` and `asked`), HQ Work `release` (gate, reason, tag, inFlight, carries), `projectOffers` (`merge_change`: whether the viewer develops in it), `zeropsPeople`, Production's rollout (`ReleaseRollout`), Production's first open address (`applicationPlaces`), `live` | S3                                                                                                                                                                                                                                                                     |
| The pill's Release segment and Board badge           | `mergedGateView`, `needsOfViewer` per application                                                                                                                         | as above                                                                                                                                                                                                                                                                                                    | S3, S5                                                                                                                                                                                                                                                                 |
| Needs you                                            | `boardNeeds` (`data/projections/work/index.ts`, its rule `boardNeedsOf` in `boardNeeds.ts`)                                                                               | `needsOfViewer` (`viewer/needsYou.ts`) work asks of the application, `boardRows` and `boardChanges` (each row's title, number and `view`)                                                                                                                                                                   | the web reads it through `useBoardNeeds` and draws it with `BoardNeeds`: each item opens its card (`?work=`, the change's once the task made one) in its row's words; a failed release is the gate's (S6)                                                              |
| Team line                                            | `boardTeam` (`data/projections/work/index.ts`, its rule `boardTeamOf` in `boardTeam.ts`)                                                                                  | `boardRows` and `boardChanges` (each open row's named state and its `of`, each working row), `projectMates`, `mateRow`, Mate owners (`hqProjectPeople`), `zeropsPeople`, `organizationBilling`                                                                                                              | the web reads it through `useBoardTeam` and draws it with `TeamLine`; a Mate's face is the one view join. An automated Mate reads `stopped` while the organization is out of credit                                                                                    |
| Person filter                                        | `boardWhose` (`data/projections/work/index.ts`, its rule `boardWhoseOf` in `boardTeam.ts`)                                                                                | `boardRows` and `boardChanges` in every phase (putter, holder, each state's `of`, the change a task became), Mate owners (`hqProjectPeople`), `zeropsPeople`                                                                                                                                                | `?who=<Zerops user id>`; the web reads it through `useBoardWhose`, keeps the rows whose Work key it names, and says "Showing Ales · Show all" under the team line                                                                                                      |
| Project blockers                                     | `boardBlockers` (`data/projections/work/index.ts`, its rule `boardBlockersOf` and words `boardBlockerView` in `boardBlockers.ts`)                                         | `organizationBilling` (tone `out`), the Discord channel's source health (`hqAppDiscord`, G8), each open change's next move `reconnect` and HQ's `asks` (`changeReconnect`), `mateSignIn` of the viewer's Mates holding work; the key carries the viewer's billing access and task-source offer              | the web reads it through `useBoardBlockers` and draws it with `BoardBlockers` between the team line and Needs you                                                                                                                                                      |
| Phase headings                                       | `boardHeadings` (`data/projections/work/index.ts`, its rule `boardHeadingsOf` and words `boardHeadingView` in `boardHeadings.ts`)                                         | `boardRows` and `boardChanges` (each phase's rows, each open change's named state), the application's automated Mates and the reader's own (`projectMates`, `mate.automated`, Mate owners), `organizationBilling` (tone `out`); the key carries whether the reader may add a Mate (`useAddMateOffer`)       | the web reads it through `useBoardHeadings` and draws it beside each phase's name (`LaneHeading`'s line): `order`, `free`, `blocked`, `allOnYou` (its Accept all N… confirmed in `AcceptAllDialog`, sent by `useAcceptAll`); `folded` and `liveHead` are still to come |
| Release sheet                                        | `releaseSheet` (`data/projections/project/releaseSheet.ts`; its rule `releaseSheetOf` and the choice `releaseChoose`/`releaseSelection` in `zerops/work/releaseSheet.ts`) | `hqAppDetail.releaseChanges` (every carried change, its title), Work `release` (`carries`, `needs`, G1), each change's Work row (Mate, merge, Stage)                                                                                                                                                        | the release review reads it through `useReleaseSheet` and draws it with `ReleaseSheet`: all of main by default; "Release only part of main…" checks each repository's merges (`releaseChoose`), the request names the chosen Work keys (`selection`)                   |
| Releases, Compare, Log                               | `releasesEnded`, HQ release comparison, `ReleaseRollout.failed`                                                                                                           | as today                                                                                                                                                                                                                                                                                                    | S7                                                                                                                                                                                                                                                                     |
| Sources panel                                        | `hqTaskSources` and today's `sourceRows`                                                                                                                                  | as today                                                                                                                                                                                                                                                                                                    | kept                                                                                                                                                                                                                                                                   |

## 3. Elements and states

Each row of these tables is one named state. "Fact → source" names what HQ or the client already
holds, or a gap (§8). "Who may press" names the offer that decides it.

### 3.1 Backlog (HQ `notStarted`)

| State      | Fact → source                                                                | Words                            | Press → who may · executor                                   |
| ---------- | ---------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| `queued`   | task `queued` → `hqAppTasks`                                                 | none                             | Take → `boardOffers.tasks[id].takeInto` · today's take write |
| `held`     | task `held`, `needs` → `hqAppTasks`                                          | Waits for #16                    | Stop waiting for #16 → `dropNeed` · `onDropNeed`             |
| `approval` | a message from outside the team waiting approval → **G3**                    | Waits on you to approve / on Ana | Accept · Dismiss → G3                                        |
| `signin`   | the Mate next to take it is signed out → `hqAutomation` order + `mateSignIn` | Waits on Ana to sign Nova in     | Sign Nova in → `readerReach` (its owner) · `useMateSignIn`   |

### 3.2 In progress (HQ `making`, no accept ask)

| State     | Fact → source                                                                                                                                | Words                                        | Press                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------ |
| `working` | `busy` holds `preview`, or the task's Mate is at work (`progress.state` working) → `appWork`, `hqAppTasks`                                   | Working (pulse)                              | –                                                                  |
| `taken`   | taken, no Draft, Mate idle → `hqAppTasks`                                                                                                    | No Draft yet                                 | card ⋯ only                                                        |
| `asks`    | ask `answer` (viewer), else task `waiting` with its question → `appWork.ask`, `hqAppTasks.detail`; `of` = the Mate's owner (`holderOwnerId`) | Asks you / Asks Ana                          | Answer, card only → the Mate's owner                               |
| `failed`  | ask `fix`/`try-again`/`rebuild`, or `failed` holds `preview`/`task` → `appWork`                                                              | Check didn't pass / No longer builds on main | Let its Mate try again → the ask's holder · today's recovery press |
| `clash`   | the change's standing `conflict` → `appWork.standing`; the clashing change → **G7**                                                          | Clashes with #91                             | Let its Mate try again                                             |
| `credit`  | the Mate stopped on credit → `organizationBilling` tone `out`                                                                                | Out of credit                                | none (the blocker owns it)                                         |
| `paused`  | the Mate holding it is signed out → `mateSignIn`                                                                                             | Waits on Ana to sign Kai in                  | Sign Kai in → its owner                                            |

### 3.3 In review (ask `accept`/`accept-merge`, and HQ `checked`)

| State         | Fact → source                                                                                                                 | Words                                   | Press                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------- |
| `accept`      | `making`, the standing's next move `accept`/`accept-merge` → `appWork` (`ask` for the viewer, `holderOwnerId` for the author) | Waits on you / Waits on Ana             | Accept and merge (ask `accept-merge`) or Accept, card only → the Draft's author |
| `checking`    | `checked`, `acceptedBy`, no merge ask yet → `appWork`                                                                         | Accepted by Ana · checking (pulse)      | –                                                                               |
| `merge`       | `checked` with ask `merge` (viewer) or `askedOf` (others) → `appWork`                                                         | Waits on you to merge / on Ben to merge | Merge, card only → `askedOf`                                                    |
| `merging`     | accepted with merge after its check → `appWork` (`acceptedBy` + ask none + `busy`)                                            | Merging after its check (pulse)         | –                                                                               |
| `blocked`     | a project blocker stops merging (ask `reconnect`) → `appWork.ask`                                                             | none; the heading says it once          | –                                                                               |
| `checkFailed` | `checked` and its check failed → `appWork.failed`                                                                             | Check didn't pass                       | Let its Mate fix it → the Mate's owner                                          |

### 3.4 Merged (HQ `merged`)

| State           | Fact → source                                                              | Words                         | Press                             |
| --------------- | -------------------------------------------------------------------------- | ----------------------------- | --------------------------------- |
| `inMain`        | merged, nothing else → `namedWork`                                         | none                          | –                                 |
| `toStage`       | `busy` holds `stage` → `appWork` rows                                      | Going to Stage (pulse)        | –                                 |
| `onStage`       | `stands.stage` → `namedWork`                                               | On Stage                      | –                                 |
| `stageFailed`   | `failed` holds `stage` → `appWork` rows                                    | Stage didn't build            | Run Stage again → `projectOffers` |
| `goes`          | in the candidate's `carries` → HQ Work `release`; a chosen subset → **G1** | Goes in v0.1.6                | (sheet)                           |
| `needed`        | not chosen but a chosen change builds on it → **G1**                       | Goes in v0.1.6 · #56 needs it | –                                 |
| `releasing`     | `inFlight` and carried → HQ Work `release`                                 | Going out in v0.1.9 (pulse)   | –                                 |
| `notProduction` | `stands.reason` `not-production`                                           | Not in Production             | –                                 |

### 3.5 Live and 3.6 History

| State         | Fact → source                                                      | Words                           |
| ------------- | ------------------------------------------------------------------ | ------------------------------- |
| `live`        | `live` with `liveTag`, `liveAt` → `appWork`                        | In v0.1.8 · Nov 18              |
| `liveUnknown` | `stands.reason` `history-unknown`                                  | Live since Nov 18               |
| `done`        | task `done`/`merged`, `endedAt` → `hqAppTasks`                     | Done · Nov 28                   |
| `stoppedBy`   | stopped by a person → **G4**                                       | Stopped by Ana                  |
| `stoppedWhy`  | stopped by a cause, `detail` → `hqAppTasks`; "became #21" → **G4** | Stopped · its Mate ran 0.16.439 |

### 3.7 Phase headings (one line, never a block)

| State      | Fact → source                                         | Press                                                     |
| ---------- | ----------------------------------------------------- | --------------------------------------------------------- |
| `count`    | rows in the phase → `boardRows`                       | –                                                         |
| `free`     | In progress empty → `boardRows`, the viewer's Mate    | –                                                         |
| `order`    | who takes the Backlog's top → `hqAutomation`          | Add an automated Mate (quiet) → `projectOffers`           |
| `allOnYou` | ≥2 rows wait on the viewer for one press → row states | Accept all N… → the Draft's author; one HQ accept per row |
| `blocked`  | a blocker stops the phase → `boardBlockers`           | none                                                      |
| `folded`   | more rows than drawn                                  | Show N more                                               |
| `liveHead` | Production's version and since → `mergedGate`         | opens Releases                                            |

### 3.8 Project blockers (one band, the worst first)

| State        | Fact → source                                                 | Press → who                          | Others see              |
| ------------ | ------------------------------------------------------------- | ------------------------------------ | ----------------------- |
| `credit`     | spend cap reached → `organizationBilling`                     | Raise the limit → billing access     | Ask Ana to raise it     |
| `sourceDown` | a source disconnected or removed → **G8**                     | Add the bot again… → `projectOffers` | Ask Ana                 |
| `github`     | GitHub disconnected → ask `reconnect`, `hqKeptGit`            | Reconnect GitHub… → the ask's holder | Ask Ana                 |
| `mateSignin` | the viewer's Mate is signed out and holds work → `mateSignIn` | Sign Kai in → its owner              | the row names the owner |

### 3.9 The Merged gate (one component; the pill's Release segment uses its word)

Every gate state answers, in order: can the viewer go now · with what · to where · who else can.

| State              | Fact → source                                                                                                                              | Press → who                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `nothing`          | gate closed, `nothing-new`/`nothing-merged` → HQ Work `release.reason`                                                                     | –                                                                     |
| `ready`            | `projectRelease.offered`, `count`, `suggestion`; Production's address → `applicationPlaces`; runs → `live.tag`; who else → **G5**          | Release vX… → `projectRelease.offered`; opens the sheet               |
| `choosing`, `deps` | a chosen subset and its dependencies → **G1**                                                                                              | –                                                                     |
| `releasing`        | `inFlight` → `projectRelease`; steps → **G6** (`ReleaseRollout` says planned, ended, landed only)                                          | Show the log                                                          |
| `released`         | nothing new, and Work's `live` (the latest landed release) ended within a day; its changes → `phases.live`; after a day it reads `nothing` | – (Open Production ↗ waits for the gate to read Production's address) |
| `failed`           | `projectRelease.failed`, cause → `ReleaseRollout.failed[].reason`                                                                          | See why; Release again → `offered`                                    |
| `noRelease`        | gate refused for a viewer who does not develop in it → `projectRelease.refused`; who may release → `releasers`                             | –                                                                     |
| `ask`              | gate refused for a developer (`merge_change` theirs or refused `not_app_merger`) → `projectOffers`; who may release → `releasers`          | Ask Ben or Ana (quiet) → `POST …/release/ask`                         |
| `asked`            | an ask stands for this candidate → `releaseOffer.asked` (`by`), the same to every reader                                                   | –                                                                     |
| `noReleaser`       | the limit names nobody who may release now → `releasers` `[]`                                                                              | –                                                                     |
| `noProduction`     | reason `first-setup`                                                                                                                       | Set up Production → `projectOffers`                                   |
| `outside`          | reason `outside-production`                                                                                                                | –                                                                     |
| `unknown`          | open, and HQ records nothing some Production part runs → `releaseOffer.fromRoot`                                                           | Release vX… (Compare with Production: no web surface yet)             |
| `parts`            | several parts, some outside Production → **G2**                                                                                            | Add parts to Production…                                              |
| `hidden`           | Production is in `hiddenEnvironments` (tier `production`)                                                                                  | – (Ask for access is still to come)                                   |

### 3.10 Places

| Place                          | Home of                                                                                                                  | Door                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Pill                           | Board badge (Needs you count), Production's version, Release word                                                        | every project surface's top                   |
| Board                          | team line → blocker band → Needs you → Backlog → In progress → In review → Merged (gate first) → Live → History (folded) | pill's Board                                  |
| Task card (`?work=`)           | one task's facts, people, presses, question, answer, Try it, Send back, Hand to…, Stop                                   | a row, a Needs you item                       |
| Release sheet                  | choosing and pressing a release                                                                                          | the gate's press, the pill's Release          |
| Release log, Releases, Compare | one release's steps and cause; Live's history; Production against main                                                   | See why; Live's heading; the gate's `unknown` |
| Sources panel (`?sub=sources`) | where tasks come from, health, settings, account spend                                                                   | the team line's sources chip                  |

## 4. Homes

| Fact or action                            | Home                                    | Points to it                                                           |
| ----------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
| A row's state and its press               | the row and the card (the same answer)  | Needs you, the team line's counts                                      |
| Who asked                                 | the row's end and the card's "Asked by" | –                                                                      |
| Whom the Mate works for                   | the team line and the card's "Mate"     | –                                                                      |
| Can I release, with what, where, who else | the Merged gate                         | the pill's Release, Needs you (only a failed release, for its presser) |
| Choosing what goes                        | the release sheet                       | the gate's press                                                       |
| Production's version                      | the pill and Live's heading             | the gate's "which runs vX"                                             |
| A project blocker and its fix             | the blocker band                        | the blocked phase's heading                                            |
| New task                                  | the main chat composer                  | the empty Board says so                                                |

## 5. Team

The team line is one line under the pill: each person with work on the Board, then automated
Mates. A person reads "N wait on you/him" (rows whose `of` names them), else "Lark on #7" (their
Mate's `working` row), else "free". An automated Mate reads "on #24" while it holds a task, working
on it or asking about it, else "free"; "stopped", in the failed ink, while the organization is out
of credit. Over the task sources
the head's line is the organization's spend this month instead. Pressing a
person filters the Board to rows they asked, their Mates do, or that wait on them, per view
(`?who=`), never an account switch: the person's entry stands pressed, a line under it says
"Showing Ales · Show all", and pressing the entry again or Show all shows everyone. A task and
the change it became are one work: either being theirs shows both. A Reader sees the same rows, words and people with no
presses and no Needs you. The answer is `boardTeam` (§2).

## 6. Kit elements

| Element       | Kit piece                                                                                                 | Today                                                                           | Change  |
| ------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------- |
| State word    | `ui/state-word.tsx` (`StateWord`: word in its ink, pulsing dot while something runs, a dot for a failure) | `WorkStateLine`'s word and person mark, `TaskRowState`, the sheet's status line | new; S1 |
| Board row     | `board/BoardRow.tsx` (Mate face · title · number · state word · asker at the end; one press slot)         | `BoardLanes` rows, `TaskRowLead`                                                | new; S2 |
| Person        | `ui/person-avatar.tsx` (kept), asker mark beside a panel                                                  | `BoardPersonMark`, `PutMark`                                                    | S2      |
| Team line     | `board/TeamLine.tsx`                                                                                      | pool line (`PoolLine`), head faces                                              | new; S5 |
| Merged gate   | `board/MergedGate.tsx` (heading line · detail · cause · presses, kit wash card with a full hairline)      | the Merged lane's release step                                                  | new; S3 |
| Release sheet | `board/ReleaseSheet.tsx`                                                                                  | the release review sheet's change list                                          | S7      |

Each new `ui/` piece lands with its kit section and playground.

## 7. Today's Board: what is replaced and deleted

| Today                                                                                         | Replaced by                                                            | Deleted in |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------- |
| `rowLook`'s change words and person mark (`heldMoveStanding`, `BoardChangeRow.waitsOnAuthor`) | `BoardChangeRow.view` (`changeRowState`, `rowStateView`) + `StateWord` | S1         |
| `boardOf`, `boardLanes`, `rowLook`, `rowLead`, `taskLife`'s row words, `TaskRowState`         | `boardRows` + `BoardRow`                                               | S2         |
| the Board's New task dialog and press                                                         | the empty Board's line pointing to the main chat                       | S2         |
| the Merged lane's release step and release words on rows                                      | `mergedGate` + `MergedGate`                                            | S3         |
| row Accept / Accept and merge / Merge / Answer presses                                        | the card's presses                                                     | S4         |
| `PoolLine`, `ProjectPagePill`, `SpendMeterLine` on the Board head                             | `TeamLine`, spend in the Sources panel                                 | S5         |
| lane step bands, the failed-release band                                                      | blockers and headings                                                  | S6         |

## 8. Gaps

| #   | Fact                                                                                                                                        | Owner                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| G1  | A partial release: a release cut from Production's commit plus chosen merges, with each chosen change's dependencies on unchosen ones named | mate-hq releases      |
| G2  | Production's parts: which repositories Production runs, and a release grouped by part                                                       | mate-hq releases      |
| G3  | Approval of a task from outside the team: a waiting-approval task state with Accept and Dismiss                                             | mate-hq intake        |
| G4  | Who stopped a task, and the cause it was stopped by (became #21, its Mate's version)                                                        | mate-hq tasks         |
| G5  | Who else may release now: the people HQ's gate would open for (shipped as `releasers` under a merge limit; none named without one)          | mate-hq release offer |
| G6  | A release's steps (Build · Deploy · Check · Live) while it runs                                                                             | mate-hq rollouts      |
| G7  | The change a clashing Draft clashes with                                                                                                    | mate-hq changes       |
| G8  | A task source's health: disconnected or removed, since when, why                                                                            | mate-hq intake        |
| G9  | Ask a releaser to release: a verb that tells the named people (shipped: `release/ask`, `asked`)                                             | mate-hq release offer |
| G10 | Send back: return a ready Draft to In progress with the accepter's note delivered to its Mate as its next message                           | mate-hq changes       |

A state that waits on a gap is not drawn: the row falls back to the state its known facts name
(`goes` for every carried change while G1 is open; `clash` reads "Clashes with main" while G7
is open, which is what HQ's standing says).

## 9. Slices

Each slice ends at something a person sees on the dev server, deletes what it
replaces, and adds its cases to the unit its answer lives in.

| Slice                            | Write set                                                                                                                                                     | Tests                                                                                                                                                         | Look                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| S1 Row state, thin               | `zerops/work/rowState.ts`, `ui/state-word.tsx` + kit, `BoardList.tsx` `WorkStateLine`, `work/boardChanges.ts`, `taskBoard.logic.ts` (`rowLook` change branch) | WSA+: a ready Draft waits on its author, by name or as you; merge waits on the merger HQ names; no longer builds on main vs check failed; merging vs checking | In progress and In review rows of a test project |
| S2 Task rows and the empty Board | `work/boardRows.ts`, `board/BoardRow.tsx`, `BoardList.tsx`, `BoardPage.tsx`; deletes the New task dialog, `boardOf`, `rowLook`, `taskLife` row words          | PJ+: queued, held, taken, asks, done, stoppedWhy from recorded tasks                                                                                          | every phase's rows; board-empty                  |
| S3 Merged gate and pill          | `project/mergedGate.ts`, `board/MergedGate.tsx`, the pill's Release segment; Merged and Live row states                                                       | PJ+: ready, nothing, releasing, failed, noProduction, outside, unknown, hidden, noRelease                                                                     | Merged with the gate; the pill                   |
| S4 Task card                     | the card's head (`StateWord`), card-only presses, Send back in the foot                                                                                       | MN+: a card offers Accept and merge only to the author                                                                                                        | a card in review                                 |
| S5 Needs you and team            | `work/boardTeam.ts`, `board/TeamLine.tsx`, Needs you items                                                                                                    | PJ+: a person's count is the rows waiting on them; a Mate's line                                                                                              | team line; a person filter                       |
| S6 Blockers and headings         | `work/boardBlockers.ts`, headings in `boardRows`                                                                                                              | PJ+: credit, github, mateSignin; free, order, allOnYou                                                                                                        | a blocked Board                                  |
| S7 Release sheet, log, Releases  | `project/releaseSheet.ts`, `board/ReleaseSheet.tsx`                                                                                                           | PJ+: the sheet lists `releaseChanges` whole; failed cause                                                                                                     | the sheet; the log                               |
| S8 Sweep                         | 390 pass on every state, remove leftovers                                                                                                                     | none new                                                                                                                                                      | every phase at 390 and 1360                      |

S2 is built in three steps so far: the New task dialog is gone and the empty Board points to a
Mate's chat; a task row's state is named by `taskRowState` (`zerops/work/rowState.ts`) from the
facts the Board joins to the task (`queued`, `held`, `taken`, `working`, `asks`, `waits`,
`done`, `stopped`) and drawn by `StateWord`; done and stopped tasks share one History phase,
the one that ended last first. Every surface that draws a task row (the Board, the Overview card, a conversation's Board card) reads the same `boardRows` answer.

S3 is built in two steps so far: the Merged gate (`mergedGate`, worded by `mergedGateView`)
stands first in Merged in the states `nothing`, `ready`, `noRelease`, `releasing`,
`failed`, `noProduction` and `outside`, and replaced the Merged heading's release press; the
pill's Release segment draws the same state's `pill` word (`MateBarRelease`), so the pill and
the gate never say two things. The states `released` (needs a clock in the gate's owner),
`unknown` (HQ's release offer names no `history-unknown` for the whole release) and `hidden`
are still to come.

S4 is built in two steps: `boardRows` names each task row's state (`BoardRow.state`) and its
view for the reader (`BoardRow.view`), whom it waits on read from HQ's facts in the projection;
the task card's head draws that view with `StateWord`, in the row's words. Rows already offered
only Take and Let its Mate try again (`ROW_VERBS`); Accept, Accept and merge and Merge are the
change sheet's presses in HQ's order (`changeReviewWriteOffers`), so who may accept and merge is
HQ's offer (MN243), not a web rule. Send back waits on G10: HQ has no verb that returns a ready
Draft with a note.

S5 is built in two steps: the team line (`boardTeam`), then the person filter (`boardWhose`,
`?who=`) and the Board's Needs you (`boardNeeds`) between the head and Backlog, each item
opening its card in its row's words.

S6 is built in one step so far: the blocker band (`boardBlockers`, worded by `boardBlockerView`)
stands between the team line and Needs you in the states `credit`, `sourceDown` (Discord's source
health, G8), `github` (once per repository; Reconnect GitHub… only where HQ asks the reader) and
`mateSignin` (the reader's own Mate holding work); a press the reader may not make reads "Ask an
Owner or Admin" until HQ names who may. It replaced the lane heading's shared hold (`laneHold`).
The second step put the phase headings (`boardHeadings`, worded by `boardHeadingView`) beside
each phase's name: the Backlog's `order` (its automated Mates by name; "Nobody takes these by
themselves" with a quiet Add an automated Mate where the reader may add one; "waits until there is
credit again" while out of credit), In progress `free` (standing with no row while a Mate could
take work) and `blocked` on the phase holding a change GitHub's lost connection holds, whose row
(`blocked`) then says nothing. A third step put `allOnYou` on the phase where two or more Drafts wait on the reader's
Accept (In progress, where HQ's `making` Drafts stand): the heading says only its quiet Accept all
N…, which asks first, listing each Draft by number and title ("then merges" where HQ's first Accept
merges), then sends one `accept-revision` per Draft, each pinned to the revision HQ holds ready
(`FlowPullRequest.revision`) and to HQ's first Accept (`headingAcceptOf`); a Draft HQ offers no
Accept or no ready revision is left out, and HQ's refusal of one is said by its number in the
dialog. `blocked` stands over it. `folded`, `liveHead` and a failed release in Needs you are still
to come.

S7 is built in one step so far: the release review's change list is the `releaseSheet` answer drawn
by `ReleaseSheet` (`list`, `choosing`). It lists every change HQ's `releaseChanges` names, a change
Work has no row of included, each repository's newest merge first. Releasing all of main stays the
one press; where HQ names each carried change's `needs` and more than one change goes, a quiet
"Release only part of main…" checks merges: checking one takes every earlier merge of its repository,
unchecking one leaves every later one in Merged, and other repositories go whole. The review and the
release then name the chosen Work keys as `selection`, and HQ cuts `main` at the newest chosen merge
of each repository. Put it live and a production ask read the same answer. The release log (G6
steps, a failed release's cause) and Releases are still to come.

S7 is built in two steps so far: the second puts HQ's ask to release on the gate. Where HQ's gate
refuses a developer, `ask` names who may release (HQ's `releasers`, present only under a limit on
who merges) with a quiet Ask Ben or Ana, or Ask to release where HQ names nobody; it sends
`ask-release` (`POST /api/apps/:appId/release/ask`), the press reading Asking… and HQ's refusal in the
ask's own words (`askReleaseRefusalWords`: `ask_not_needed`, `release_not_offered`, `no_releaser`)
under the gate. A standing ask (`asked`) reads to every reader, "You asked Ben or Ana to release" or
the asker's name, and the pill says Release asked; a releaser's `ready` gate says who asked for the
release. A reader who does not develop sees who can release and no press (`noRelease`); a limit
naming nobody says Nobody can release this now (`noReleaser`).

S8 is built in one step so far: at 390 px a lane's words column (shared down the lane) takes at most
two fifths of the lanes' width, so one long failure no longer cuts every title in its lane to one
letter. Every phase was looked at, at 390 and 1360, in the harness and on alfa. The task row's old
words (`rowLook`, `rowLead`, `taskLife`, `TaskRowState`, `WorkStateLine`, `TaskRowLead`) still draw
the rows beside `StateWord`; deleting them is the sweep's next step.

The concept sweep (12-10) brought every row to the concept's grammar: it leads with the face of
the Mate that has it (`TaskRowLead`, else its stop's glyph), then its title, then one words
column down the lane: `#N`, its `StateWord`, how long it has stood there (`BoardRow.age`) and who
asked for it or where it came from (`BoardOrigin`); on a phone the words stand under the title. The
phases stand apart by a hairline. Needs you offers one press per need, named by
`NeedOnBoard.act` (`needAct`: Answer a question, Review a Draft or a merge, else Open), each
opening its card. History stands folded to "Done N · Stopped M" until opened. While a release
runs the gate names HQ's steps (`ReleaseRollout.steps` through `gateStepsView`). A Board HQ
refuses to the reader is its own page in words (`APP_DENIED_WORDS`), never HQ's reason code.
A task whose run failed is one named state, `runFailed` ("Failed · its reason", the failure's
ink): it outranks the standing of the Draft it made (`madeWorkState`), so its row, its card and
Needs you say the same. While its rows are read the Board stands as rows to come (`Loading`),
and its pill is `ProjectPagePill`'s, whose seat stays empty until the project's name is read.

S1, S2, S5 and S6 need no gap. S3 draws every gate state but `choosing`, `deps`, `parts`
(G1, G2); "who else can" on `ready` (G5) is still to come.
