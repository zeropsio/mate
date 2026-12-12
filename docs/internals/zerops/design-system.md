# Design guide

Shared principles and words for every client surface. Domain meanings live in [the primer](primer.md).

## 1. Shared principles

Apply these by judgement to the screen in hand, each for its reason: an example shows one case,
never a form to copy, so what one place does with a mark another does with a word, a place or a
motion.

- A person can follow what happened. Whatever appears, changes or disappears does so where the
  person is looking, with its cause or result visible there, because a Mate and colleagues change
  things while the person looks elsewhere and an unexplained change reads as a fault. How depends
  on the case: a mark that drew the eye leads to what says what it meant, a change that moves from
  In review to Merged keeps its #N so it reads as the same work, and a fact its owner ended (a
  Production deleted in Zerops) is simply gone.
- Content does not move by itself. Transient state stays in a fixed frame.
- A list has an explicit order. Background arrivals do not rearrange the order the person chose.
- Related words share a text edge; related actions share an end edge.
- Say a state once in a row. Its mark and words belong together.
- Space goes to what matters: nothing shows twice on a screen, a control that cannot work
  now stays in its place, disabled, with its reason, and what matters less recedes; the layout follows the visual hierarchy (d_7ea75c07).
- Draw a fact before writing it: who is a face or an avatar, how much a `Meter` with its figures,
  where work stands its place on its line, what is going on its mark's tone and motion. Words stay
  for what cannot be drawn: a name, a title, someone's own words, a cause, a press's label, the one
  word of a state beside its mark.
- A row does not string facts together with separators. A fact with no mark or seat of its own on
  the row waits in its tooltip or in the view the row opens.
- The interface does not explain itself in sentences. A press says by its own name what it does;
  one line saying what follows stands beside it only where the name cannot carry it (d_19188bbf),
  and anything more is its tooltip. An empty place says what goes there and offers the press that
  fills it.
- Help sits on a press or in its tooltip, or the design needs none: no first-time hint, no mode and
  no record of what a person has done or seen (d_c20c1863).
- A tooltip says where its press leads or what it does, or its key; never the press's label again
  (`t3code/no-tooltip-repeat`). A press whose label says it all has none. Words cut or folded away
  where they stand are said whole by `TooltipWhole`, only while they are.
- Drawn means literal and compact: a count is one meter, never a mark per item, and no area is
  spent on structure one line can say.
- An optional next step is offered in one quiet line: visible, never pushed at people and never
  taking half a screen (d_36d94324).
- A problem gives its cause and the action that can fix it. Do not offer an action the source refused.
- An action's label says what it opens or changes. A different decision needs a separate press.
- A command's label, tooltip, menu wording and accessible name describe the same action on the
  same object. Icon-only controls retain that meaning. Completed feedback keeps the same target.
- Wording may differ across platforms when the meaning agrees.
- Use `@t3tools/shared/timeWords` for relative ages and elapsed durations. The surface supplies
  its clock and any action text around the time.
- Condensed text never quotes credentials.
- Only new arrivals animate. Opening or restoring content places it.
- A view opens or changes place when the person asks; background work does not choose it.
- Resolve a view's destination before painting it.
- Name a Mate's own state in third person; address the person directly for other facts.
- Use a member's full name when a first name is shared. Use an initial or email when members share a full name.
- Give a reset time only from source evidence. Promise automatic continuation only while enabled.
  A passed clock time does not prove work resumed.

## 2. Copy glossary

Use short declarative sentences and second person; "developer-first" is the self-description. No hype. These are user-facing words;
identifiers, comments and test titles keep their code names. `t3code/no-legacy-vocabulary` (R4) checks user-facing copy
against `packages/shared/src/legacyVocabulary.ts` and quotes the replacement for each match.

One word for each thing:

- **HQ** — the shared headquarters app, with one tenant per organization. Organizations do not create an HQ project.
  hq.zerops.io (billing, top-ups, tokens) is HQ too. Copy never says "Zerops" as a place: the
  products are Platform (app.zerops.io), Box, Mate and HQ.
- **project** — what the menu lists. Source words: environment (a server connection), application, an HQ application.
  A Zerops project beside an application is called by its name. A Zerops-level part of a project is Dev (a Mate's
  project), a Stage, Production, or a Zerops project running no Mate that is neither Stage nor Production, called by
  its name.
- **Mate** — a colleague, always by name; the organization-wide one is the Chief. "A Mate is a coding agent with a
  workspace of its own and one conversation you come back to." Never "the agent" for a Mate.
- **coding agent** — Claude, Codex and the others, only where a Mate is signed in. Source: provider, agent. Say
  "Sign {Mate} in with Claude or ChatGPT", or "Sign this Mate in"; never "Sign in an agent". Every agent sign-in
  uses the one sign-in modal (d_72287aaa).
- **helpers** — a Mate's own sub-agents; on a crew they are crewmates.
- **persona** — how a Mate works and talks in every chat: a name and instructions its coding agents follow.
  It starts from a template, **from Zerops** or **{organization}'s**, or is written by hand. Persona is the chat's
  own control beside the model picker, never in its menu (d_89187f1d).
- **Dev** — the personal phase: each Mate's own project with its Drafts, its changes' previews and its main's previews.
  Phases read Dev → Stage → Production.
- **Draft** — its author's working revision, running at its own address, which anyone with access may open; only its
  author writes in its conversation and accepts it. A successful Accept ends the Draft for that revision.
- **Preview** — a change's own: it runs the change's latest accepted version and stands at In review; newer work stops
  it until the next Accept. A change's **Open** is its Draft before Accept and its preview after, never both.
- **main's preview** — a part's stage half (`appstage`), which runs only main and stands at Merged. One whose newest
  deploy failed **didn't build**, said on each Draft and accepted change of its Mate short of its merge, with
  **Ask {Mate} to fix it** for whoever's Mate it is. Every surface reads one verdict, `mainPreviewFailure` in
  client-runtime's `zerops/mainPreview.ts`.
- **Stage**, **Production** — the project's shared environments; "environment" is only their collective word.
- **sign in**, **signed in**, **sign out** — never log in, logged in or log out.
- **change** — a Draft becomes a change for review when its first version passes Accept. Name a change by its title.
  A change that reached main is **merged**. Its merge says **Adds this change to main**. Squash and commit counts
  belong in the Commits fold. A Board task whose change merged says **Merged** until a production runs it, then
  **Live**; never "On main".
- **Accept**, **Stop**, **Merge**, **Rebuild Preview**, **Ask to merge**, **Drop it** — the change presses.
- **In progress**, **In review**, **Merged**, **Live** — the four ladder stops, in that order; **Backlog** is a
  lane, not a stop (d_5f85dd16). HQ's Work states keep their concept names. Their one owner is `STOP_WORDS` in
  client-runtime's `zerops/phaseWords.ts`.
- **#N** — a change's number, from its first Draft through Live wherever one change is named (`showsWorkNumber`);
  Production names its release's version and lists the #N it carries ([primer](primer.md#task-and-change-vocabulary)).
- **Needs you** — the one name of what blocks the person: asks, and a release they pressed that failed. An offer
  (a ready release, a merge another merger may do) is never in it: a release that is only possible is a press on
  Merged and a quiet tag in the menu, never counted as waiting, and a failed release asks whoever pressed it
  (d_bd08dfe7).
- **Accept** is the one yes, for a plan, a piece and a Draft; **Ask {maker} to change it** the one not-yet;
  **Open its site** the one look. **Open the Draft's site** shows the Draft's address in the side panel's
  browser. **Drop** lives in the work's ··· menu.
- A need is said by its act, in the attention ink: Accept, Merge, Answer, Fix, Enter value, Open a Draft, Release
  again, Create crew, Use crew. A failure is its glyph and its reason, never the need word.
- A step is named by its act, in the past once done: Plan, Planned; Build, Built; Open a Draft, Draft opened.
- **Side panel** — the app bar's last press opens pages for a conversation's work. The Mate's
  settings page owns its version, computer, agents and workspace.
- **pill** — the app bar's navigation. The pill reads Mate · Board · Project · Release from every entry
  (navigation N1-N6, accepted 2026-12-07 18:46 CET).
- **PR #n** — only for the GitHub pull request a change is mirrored to, linked to it ("PR #2 on GitHub"); Mate's
  own object stays a **change**.
- **release** — "Putting {version} live", "{service} gets {version}". No commit hash names a release.
  In the Git browser a commit's 7-character id may stand beside its subject, as a link, never alone.
- **didn't go out**, **didn't go live** — a release that did not go through, said with HQ's own words for why
  (the platform's build message, HQ's refusal, its rollout's note, a service it left out) on every surface that
  says it; **Deploy status unknown** only where HQ itself could not tell how the deploy ended. Every surface reads
  one verdict, `releaseFailure` in client-runtime's `zerops/releaseFacts.ts`.
- **key was refused**, **HQ doesn't accept the key**, **HQ couldn't check the key** — HQ's word on a Mate's key,
  told to the people in the Mate over its conversation with what its owner can do and, for a refusal, when the
  Mate asks HQ again (a refusal is redialled only on a change of its env store or a restart, never on a timer),
  until the key works again.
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
- **Put it on your domain** — the first own domain, everywhere it is offered; **Manage addresses** once
  there is one.
- **page** — what the side panel opens; never surface.
- **Mate computer** — a Mate's zcp service, led by the Mate logo; its hostname `zcp` and Zerops Control Plane
  stand only as a quiet addition or in its tooltip (d_899b1717).

Source words and the product words that replace them:

- pull request, PR → **change**
- Working on, Checked, Not started (as stops) → **In progress**, **In review**, **Backlog**
- Waits for you, Waiting for you, Up next (as a list's name) → **Needs you**
- Approve, Add it, Try, Ready to try → **Accept**, **Ready to accept**
- Send it back, Change it (a press) → **Ask {maker} to change it**
- Review (as a need) → the act it waits for: **Accept**, **Merge**
- Pages (the panel's press) → **Side panel**
- rebase → **merge main into it**
- provider → **coding agent**
- pairing → **Sign in with Zerops**
- Connections → **Devices**
- worktree, Local checkout, lane → **its own copy of {Mate}'s code**
- T3 Connect, Tailscale, T3 Code → **omit**
- Open in editor → **Cloud IDE**
- zcp, Zerops Control Plane (a Mate's service, as its name) → **Mate computer**
- project-level variables → **Shared vault**, "accessible to every app"; an app's own → **{app} vault**, "only {app} can read";
  the apps' own vaults together, under the shared one → **Each app's own**; the variables of a Mate's own computer →
  **{Mate}'s vault**, "only {Mate} can read", a name never said of Shared or of an app's vault
- environment variables, Plain / Sensitive → **vault values**; sensitive: **hidden**
- control plane (product name) → **Zerops Mate**
- stage half of a dev/stage pair, appstage → **main's preview**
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
- squash-merge → **Adds this change to main**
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

- One scale, from `packages/shared/src/brand.ts` and projected into the web theme: twelve type steps
  and no others (`text-caption`, `text-body`, `text-emphasis`, `text-title`, `text-display`; `text-2xs`
  to `text-5xs` for dense metadata and icon badges; `text-line` and `text-prose`, the conversation's
  quiet voice and prose; `text-typed`, a phone's field at 16 px), spacing on a 4 px
  grid with 2 px half-steps (a value moving onto it moves up: room over squeezing), four nested radii (`rounded-mark` for a key, a checkbox or a swatch, inside `rounded-control`
  inside `rounded-card` inside `rounded-sheet`; `rounded-full` only for a pill or a circle), three
  durations (`--duration-quick`, `--duration-base`, `--duration-slow`) with `ease-out-strong` for
  what arrives and `ease-in-out-strong` for a paired enter and leave.
- An action is a `Button`: `primary` for the one next step, `secondary` beside it, `ghost` for
  quiet tools, `sidebar` for the menu's own presses on its ground, `destructive` only for what deletes, stops or acts on Production, `link` inside
  text. Buttons are rectangles, except `shape="round"`: the round icon press (the composer's send)
  and the pill press (a quiet choice under a name, like Shuffle). A word that acts inside a sentence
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
- A phase is drawn in its one ink: In progress, In review, Merged and Live each keep one colour on every surface
  (`stopInk`, `StopGlyph` and `Stops` in `components/ui/stops.tsx`): the stop glyph, a line's lit stop and the #N
  beside them alike; no surface keeps a colour of its own for a phase. Only the failed ink stands over it; work
  that waits on the reader keeps its phase ink and shape, and one mark says that it waits: `WaitsOnYou`, a small
  amber dot on the glyph's top-end edge (`StopGlyph`'s `waits`), drawn from HQ's ask of the reader alone, never a
  loose dot beside the row or an amber count.
- What is wrong is said in one red ink, `status-failed-text`: a value's error, a refusal, a failed
  count, a failed step's mark. `destructive` and its foreground are a press's that deletes, stops or
  acts on Production, never the words of something wrong.
- Who or what a thing is stands before its name: a person is a `PersonAvatar` (`nobody` for the
  seat no person holds, `PersonAvatarStack` for who has access), a Mate its `MateFace`, anything
  else a `LogoTile` (a logo, an organization's letter, a kind of thing's icon), each at the size of
  the row it leads. An icon in a kit slot (a `Row`'s lead, a `Button`, a `Badge`, a menu item) takes
  the slot's size, and in a row's lead the muted ink unless its ink means something; it names no
  size of its own.
- A box is the kit's: a `Card` form (`flat` on a page, `inset` set into another surface, `well`
  for the working area set into a tray or a page, `wash` for the one thing that stands out by what
  it is, `slot` for a place not yet filled, `sheet` alone among its kind), its `tone` the state of
  what it holds; a message in a conversation is a `MessageBubble` in its speaker's form; a picture
  or a page shown is in a `PictureFrame`; machine text another renderer draws stands in a
  `CodeFrame`; presses standing over what they act on sit on a `Toolbar`; a label beside its value
  is a `Fact` in `Facts`. A row's lit or picked ground is drawn by its state (`data-*`), never by a
  class branch.
- A message is written in a `ComposerFrame`: the composer's ground, edge and lift, `sheet` at a
  page's foot, `card` inside a panel, `locked` where nothing can be written now. The conversation's
  composer is drawn in the same look by its shell, which joins it to its drawers and strip.

- A page stands in `Page`: its width by what it holds (`column`, `page`, `wide`, `full`), the
  frame's gutter and top, its blocks 48 px apart. `PageHeader` heads it, its trail above the title;
  a section's heading is `SectionHeader`, in the foreground on a page's ground and quiet
  (`size="panel"`) over a group inside a card, a panel or the menu; a panel's or a pane's top strip
  is `PanelBar`. Project tabs keep 32 px between sections.
- A section links to another page with `SectionLink` and shows a numeric count only when it is
  nonzero. On a phone, `actionWraps` keeps the action at the end of the title row and puts the
  description below it.
- A label is a `Badge` pill in one of five tones (`neutral`, `info`, `success`, `warning`,
  `danger`), so it never reads as a press; `danger` also names Production. A status before its
  words is its `dot` form; a number is its `count` form, beside a title or on a control's corner.
  A state mark with no words of its own (a line's mark, something new on an icon's corner) is a
  `Dot` in the same tones.

- A quantity is drawn by the kit: one amount against its limit is a `Meter`, a whole split into
  parts a `ShareBar`, and a chart's legend, hover readout, time axis and plot ground are its chart
  pieces (`components/ui/chart.tsx`). A series takes its colour from a token: `--color-series-1` to
  `-8` in that order, a coding agent's `--color-agent-*`, spend's `--color-spend-*`; the words
  beside it stay in the ink of words.

## 4. Asks

An ask is one thing a Mate needs from a person: approve a prepared change, provide a value only
they have, connect a sign-in, reveal what the agent cannot see, or choose. A composite ask is
numbered steps of these. Every ask is the same card, in two densities, both compact.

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
- **Words**: the second press is always "Not now", never Decline or Dismiss. A hidden value is
  "hidden" and "Keep hidden", never "secret". A title never says what the Mate needs or wants.
- **Placement**: the card stands in the conversation where it was asked and is answered there.
  Above the composer stands only the indicator, which counts every card waiting on the reader
  and leads to it; the composer's top holds only the ask the Mate's turn stopped on (an approval,
  a question).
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

- **R1** — `client-runtime/src/zerops/**` is UI-free and platform-free
  - _Enforced by:_ `t3code/zerops-runtime-zones` (import prefixes, layer direction, account constructor ownership) +
    `t3code/no-platform-globals` (resolved globals)
- **R2** — Protected roots render only
  - _Enforced by:_ `t3code/protected-roots-render-only` (module-graph walk over the protected roots + explicit `WS_METHODS`
    read/allowed-command sets)
- **R3** — Tokens only
  - _Enforced by:_ `t3code/no-theme-escape-hatches` (semantic sinks) + `scripts/check-css-tokens.ts`
    (parser over declarations)
- **R4** — No legacy vocabulary in user-facing copy
  - _Enforced by:_ `t3code/no-legacy-vocabulary` (closed sink list, word boundaries)
- **R5** — One status resolver, one phrase producer
  - _Enforced by:_ `packages/shared/src/threadStatus.ts` + the vector test + `t3code/owner-map`
    (only the resolver reads a thread's status inputs)
  - _Test(s):_ `packages/shared/src/shared.unit.test.ts` (the one-resolver sentence: every vector
    through the resolver and its awareness phase)
- **R6** — No continuous repaint
  - _Enforced by:_ `scripts/check-css-motion.ts` (`animation`/`animation-iteration-count` with
    `infinite` ⇒ stepped helper or exception) + `t3code/no-infinite-motion` (`withRepeat(-1)`
    resolved to its import; `Spinner` by binding in the protected roots)
- **R7** — The theme is complete and legible
  - _Enforced by:_ a `packages/shared` test over `ZEROPS_THEME` × `THEME_COLOR_ROLES`
  - _Test(s):_ `packages/shared/src/shared.unit.test.ts` (the theme sentence: exact key equality both
    appearances; alpha 1; the named contrast pairs)
- **R8** — Generated copies are current
  - _Enforced by:_ `scripts/generate-theme-tokens.ts --check` in CI's `Check Guards` job
- **R9** — UI kit exports are used, not restyled
  - _Enforced by:_ `t3code/no-restyle` — `@shadcn/lint`'s no-restyle run as a fork guard through
    `oxlint-plugin-t3code/shadcnGuard.ts` (a `CollapsibleTrigger` is exempt); its ledger is reconciled by
    `scripts/check-guard-exceptions.ts` at every landing and in CI's `Check Guards` job
- **R10** — Class names are known and static
  - _Enforced by:_ `t3code/no-unknown-classes` + `t3code/require-static-classes` — `@shadcn/lint`
    against `apps/web/src/index.css` and its imports; both ledgers are reconciled the same way
- **R11** — Scale values, not arbitrary ones
  - _Enforced by:_ `t3code/no-arbitrary-values` (Tailwind arbitrary values where the theme has a
    token: `text-2xs`/`text-3xs`, `ease-drawer`, the gutters); its ledger is reconciled the same
    way; hand-written CSS sizes, corners and transition lengths between the scale's steps are held
    to a budget that only shrinks (`scripts/check-css-tokens.ts`)

- **R12** — Presses, links and fields are the kit's
  - _Enforced by:_ `t3code/no-raw-controls` (a `<button>`, `<a>`, `<input>`, `<textarea>` or `<select>`
    in the web client outside `components/ui`, the kit and the design harness, also one handed to a
    `render` prop that carries its own `className`); its ledger only shrinks

- **R13** — A surface draws with the kit and utilities, not a stylesheet
  - _Enforced by:_ `scripts/check-css-tokens.ts` (`WEB_STYLESHEETS`: the foundation, tokens, base,
    document, rendered markdown, fonts, the boot frame's geometry, the Mate face's drawing and the
    few rules no utility can say; a list that only shrinks); a surface's keyframes go in
    `apps/web/src/styles/motion-*.css`, which holds `@keyframes` only

- **R14** — Words in a `Text` variant's look are `Text`
  - _Enforced by:_ `t3code/prefer-text` (a plain element whose class string is exactly one variant's
    step, ink and weight, beside only what `Text` takes in `className`); its ledger only shrinks

- **R15** — An icon in a kit slot takes the slot's size
  - _Enforced by:_ `t3code/no-sized-slot-icon` (a lucide icon with a `size-*` class as a `Row`'s
    `lead` or directly inside a `Button`, `InlineButton`, `Badge` or menu item); its ledger only
    shrinks

- **R16** — A pressable item lights on `bg-item-hover` (a disclosure stays lit while open) and
  the one its list shows stands on `bg-item-picked`; a chosen value says itself in its own mark
  (`RadioRow`, `RadioCard`, a check box), never in a ground
  - _Enforced by:_ `t3code/prefer-item-grounds` (a theme ground or a step of the ink behind a
    `hover` variant, in a class string with no resting ground of its own); its ledger only shrinks

- **R17** — A failure is said in one form: an action's refusal is `Failure size="line"` (what
  failed, why, its one action, the source's words under Details), a value's error is `Text
  variant="error"`, a place that failed is `Failure`; a notice across a panel's edge is `Alert
  surface="band"`
  - _Enforced by:_ `t3code/prefer-failure` (a plain element whose class string is a failure's ink
    with a type step or an alert/status role, beside only its place); its ledger only shrinks

- **R18** — Machine text is the kit's: a block is `CodeBlock`, arriving lines `LogView`, one value to
  copy `CopyLine`, a change's size `DiffStat`
  - _Enforced by:_ `t3code/prefer-code-block` (a `<pre>` in the web client outside `components/ui`,
    the kit and the design harness); its ledger only shrinks

- **R19** — What floats is the kit's: a popup tied to a press or a point is `Popover`, `Tooltip` or
  `Menu` (a point is a virtual `anchor`), a layer over a surface is `Overlay`, a press over
  scrolling content is `FloatingAction`
  - _Enforced by:_ `t3code/no-hand-popup` (a plain element that is `fixed` or `absolute`, stacked
    with `z-*`, on a popup's ground: `bg-popover`, `popup-surface` or `shadow-popup`); its ledger
    only shrinks

- **R20** — A box is a kit piece: a `Card` form, a `ComposerFrame`, a `PictureFrame`, a
  `CodeFrame`, a `Toolbar`, a `MessageBubble`
  - _Enforced by:_ `t3code/no-hand-drawn-box` (a plain element whose class string holds, at rest, a
    box's radius and a ground); its ledger holds only drawings of their own, and only shrinks

- **R21** — A dot is a `Dot`, a count is a `Badge` count
  - _Enforced by:_ `t3code/prefer-marks` (a plain element that always draws `rounded-full` with a
    fill and a dot's size, 4 to 10 px, or with even figures in a dense step and a height); its
    ledger only shrinks

- **R22** — Dividers are a `List`'s or a `Separator`
  - _Enforced by:_ `t3code/no-hand-drawn-rules` (on a plain element in the web client: `divide-y`
    without `divide-x`, an item ruling itself by its place (`border-t first:border-t-0`, a
    `not-first:before:h-px` hairline), an unpositioned one-pixel element in the border's or the
    rule's ink, an empty element that only draws a rule); its ledger only shrinks

- **R23** — A quantity drawn as a shape is the kit's
  - _Enforced by:_ `t3code/prefer-meter` (a plain element whose inline style sizes a fill from data,
    a width in percent or a scale or slide along x, on a ground; or paints a small round swatch from
    data: `Meter`, `ShareBar`, `SeriesSwatch`); its ledger only shrinks

- **R24** — A page's title is its `PageHeader`'s
  - _Enforced by:_ `t3code/page-title-is-page-header` (an `<h1>` outside the kit, written or passed
    as a `render`); its ledger holds the heroes and bars that are not a page's head, and only shrinks

- **R25** — Every kit module has its section and its playground
  - _Enforced by:_ `t3code/kit-module-shown` (a module of `apps/web/src/components/ui` that no file of
    `apps/web/src/kit/sections` imports, or none of `apps/web/src/kit/playground`); its ledger only shrinks

- **R26** — Every surface has a flow
  - _Enforced by:_ `t3code/surface-in-flow` (a component module outside the kit that no flow reaches through
    value imports, or one a route imports that no flow imports itself) and `scripts/check-guard-exceptions.ts`
    refuses a diff that changes a listed surface and keeps its entry; its ledger only shrinks

- **R27** — A flow names a component and its fixtures, and decides nothing
  - _Enforced by:_ `t3code/flow-renders-only` (in `apps/web/src/design` outside the mount and the page: a module
    that is not a flow, its states or its fixtures; in those, a value import of a product function, hook or
    atom, a mount of its own, a read of the address or of a `window` global); its ledger holds the pages written
    before the rule, and only shrinks. A flow names its decision's closed set (`shows`) by a type import
    from the decision's own module, never through a re-export the product keeps for the kit

- **R28** — A key state has one name
  - _Enforced by:_ the typechecker (`defineFlow` in `apps/web/src/design/mount.tsx`: a state without a fixture, a
    fixture without a state, a kind of the surface's closed set that no state shows)

## 6. Exceptions

A guard exception names one finding, its owner, reason and expiry. Review a changed finding again;
remove a dead or expired exception. A permanent exception needs a reason why the finding is correct.
The machine ledgers own the entries and fingerprints; do not copy their counts into documentation.

- Keep each exception on one line in its rule's JSON array. Use an empty array when the last
  exception goes.
- The landing installs the exception merge driver and its attributes for every worktree in the
  clone. Before the board's first rebase onto a target that predates the ledger conversion, run
  `node scripts/merge-exception-ledgers.ts --configure` from the reviewed conversion checkout.
  After the conversion lands, the same command from main prepares a new clone for rebases.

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
  more than one state offers a state switch, from the harness page and never from the flow (d_fb5e2ee9):
  a flow page's rail beside the frame, a legacy harness's chip in the window's corner; nothing of the
  harness covers the frame. A person clicks between the states without editing the address, and each pick
  keeps the address in step. A capture adds `&bare=1` to leave the switch out. A press that records
  nothing, such as opening a confirmation or a menu, is looked at by opening that address and pressing it.
  What a press records is evidence. A place a person returns to belongs in the route's search.
- **What a thing is decides how it opens**, one way per kind, at every width:
  - A list or one thing's page (values, addresses, tools, persona texts, task sources, a Mate, a
    repository) is a sub-page in the page's column under its kept head, with its own address and a
    trail back from the second level; a phone draws it full width with `‹ <parent>`. Where a press
    in a head that draws no trail opens it (the Board's Task sources), that press is a toggle in
    its place, a segment on its track that stands in the ink while pressed (a faint ground does
    not read as on): pressed over the sub-page, a second press or Esc gives the page back, and the
    sub-page's next level goes up with `← <sub-page>`.
  - One setting with a small closed set of values (how drafts start, who merges) unfolds in place
    under its row (⌄) and saves on choice.
  - A quick choice while working (model, effort, access, ⋯, context) is a popover at its control,
    a bottom menu on touch, and never navigates.
  - A place the app bar names (the project, the Mate) is a card under the pointer: its head goes to
    the place's page and its rows to what the place holds (Release, the Board, its work). The
    part's press goes to the same page; where nothing hovers, a tap opens the card. While a
    release is on its way, the project's press opens that release's sheet and no card; after one
    failed, its press opens that sheet and its card still opens under the pointer.
  - An act that cannot be undone, or a short creation with one confirmation, is a modal dialog.
  - Configuration opened from a conversation (a tool's sign-in, a vault ask, personas, `/mcp`) is a
    sheet over the chat, holding the same component its sub-page draws.

  A list never opens as a sheet or modal from a page's column, a popover never leads to a page (the
  app bar's cards do), and one choice never takes a modal.

- **Every key state renders in the built bundle.** The landing gate opens every key state's address.
- **Review draws the pinned offer.** The review flow covers change and release in the surface that
  sends the request. The caller keeps its receipt until the owning read catches up and retries an
  uncertain request with its original identity.
- **Fixtures are the only fake:** literal evidence as its source sends it, or the literal inputs of the
  component drawn. They live in `apps/web/src/design`, or in a package's own fixtures when its unit reads them
  too; never beside product code.
- **Check the look at its key state's address** in the light appearance before landing and repeat it
  in the dark appearance only when the change touches a colour, a token or a theme-sensitive style.

## 8. Surfaces

- **The base is the earlier surface.** Each surface keeps its earlier look and behaviour as its
  base; the changes on it are bug fixes, the Mate bar, work in the side panel, hiding repeated
  addresses and states, and a card's guidance by its phase (d_993e958d).
- **One work flow.** One person and a team work in one model of the flow; the steps a team needs
  appear by its settings, never as a separate mode (d_8df63467). Whose work it is (mine, ours)
  frames the flow's design and never becomes words on screen; one Mate serves one person and a
  team alike, and a change to the flow starts from its model and the canvases of its flows before
  any build (d_1ee11c36).
- **Every event of the flow is drawn once per surface.** Each event from Draft to Production has
  one defined display on every key surface: the menu, the chat, the pills, the dropdowns, review,
  the detail and the Board (d_2d52cda9).
- **Every version has its address.** Each version of a change a person can open has its own URL;
  with several Drafts open, each says what it builds on (d_4713c8a1).
- **Every address has one home.** The project's Overview lists every open address once, by phase,
  seen from the Mates: under each Mate its open Drafts (number, title, where each stands, its
  address), its changes' previews and its main's previews, then each Stage and the Production with its state in
  words and its own addresses, or the one action that adds a missing one. Places manages addresses
  (domains, records, ports); its version row opens its version as every address opens
  (`AddressLink`'s two presses); a change opens its Draft's site, and its
  Live step the Production. Every address is one element (`AddressLink`): its host in link ink
  opens it beside the conversation in the Mate browser, its one quiet ↗ in a new window.
- **The Board** keeps its waiting box, draws no beads and no Mates lane, and its strip puts the
  title first (d_99f652f3).
- **The menu.** A row says a Mate's state in words only, never with a lit icon; a Mate's own press
  opens that Mate's settings, for one Mate and in a group (d_02c24b58). A row keeps its marks (a
  Mate's settings, its project's page) as drawn for a group and for one Mate, on its title line
  (d_7e73bd10).
- **Places** draws no grey inset block: a Mate's services read as plain rows, with few labels and
  headers and no figure repeated (d_f54a8f5e).
