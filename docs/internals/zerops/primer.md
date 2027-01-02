# Mate and HQ — domain terms

- A **Mate** is a coding environment in a Zerops project: its code, coding agents and durable work.
- A **person's computer** is a Mac, a Windows PC or a Linux machine of a person's that one Mate
  exchanges files with or works on, as its person chose there ("Your computers"). The program that connects it is the **Zerops Mate
  Connector**. A **Mate computer** is the Mate's own container.
- A **Zerops project** groups services on the platform. It is distinct from an application.
- A **Platform project** is a Zerops project of the organization that HQ names nowhere (no Mate,
  environment or birth of it); the menu lists it apart from the applications, never as a Mate.
- **HQ** is the shared authority for applications, repositories, changes and deployments, one
  service for every organization (mate-hq).
- **Zerops HQ** is Zerops's own sign-in service, shared by every Zerops app (hq.zerops.io); it is
  not HQ. A build that signs in through it shares its session and never holds the refresh token.
  A load Zerops HQ gives no answer to says so and asks again until it answers, never the sign-in:
  only its answer that nobody is signed in is a sign-out (`hqBridgeAsks.ts`, `account/session.ts`).
- An **application** groups related repositories and environments in HQ.
- An **environment** is a place an application's code runs. A Mate is for development, **stage**
  follows merged work, and **production** runs a release.
- A change's **affected parts** are the parts it changes (those its Mate states at handover; with
  none, every part of each repository it touches) and every part whose values (its setups' run and
  build environment, its vault values) point at an affected part, repeated until none joins, in any
  repository. An affected part the change does not change is a **caller**; it runs `main`'s code.
  The Draft's dev copies and the change's previews serve the same affected parts.
- A change's **preview** runs its latest accepted version in services of the change's own in its
  Mate's project, one for each affected part. It reaches every other part at that part's **main's
  preview**, the part's stage, which runs only `main`. Only Accept builds the preview, and its
  build is the change's check; taking an Accept's build ends the change's dev copies. A failed build
  keeps the Accept: the Mate's repair builds again with no person's press, and its pass is the version
  Merge lands. A clash with `main` is such a failure: HQ tells the Mate at once, and its merge of
  `main` is the repair. **Ask <Mate> to change it** (HQ's send back), offered beside Merge wherever it
  is a pull request, withdraws the Accept: the change is a Draft again, the composer aims at it, and
  the preview keeps running until the Mate's next handover, which waits for a new Accept. Newer work after a passing build runs in a new dev copy and stops the preview until the
  next Accept. When `main` moves under it without a clash, the preview stays as built and Merge stays open on it,
  unless _After Accept_ is **Check after every merge** (product.md, Preview): then it builds again on today's
  `main` by itself and Merge waits for it. Merge or Drop deletes it.
- A change's **entry parts** are its affected parts that serve HTTP and that no other affected
  part's values point at: the parts a person opens it through. They differ from the application's
  front door, below, which HQ puts first in a change's Open whenever the change's runs include it,
  so a two-way pair (a storefront and its api naming each other) opens at the front door. A change's **Open** is the
  one place that runs its code now, at that first part: its Draft's dev copies before Accept and
  after newer work, its preview after a passing Accept, standing whenever the change runs there,
  with no address while none of its parts has one (building, or nothing serving HTTP); none once it
  is merged or closed, or while nothing of it runs. The change's card lists every affected part with an address there as
  its links, each marked as changed by the change or come along unchanged (a caller). Main's
  previews show only at the Mate's level.
- **Dev** is the place made of the Mates' own Zerops projects; each runs its Mate's Drafts, its
  changes' previews and its main's previews. Work moves Dev → Stage → Production.
- A **dev pool** is the Zerops Swarm service a part's development runs in, beside the part's stage.
  A **dev service** is the older shape, one always-on container all branches share; existing ones
  keep working.
- A **lease** is one container of a dev pool held for one branch of the part's repository, with that
  branch checked out; `main` is never leased.
- A **pooled part** is a part of an application whose development runs in a dev pool: its pool and
  its stage, paired by name. Its first build is zcp's (`zeropsio/zcp:docs/spec-mate.md` §2.8b). A
  part a Draft adds comes with that Draft, its setups and tier entries on the Draft's branch: its
  pool while it is a Draft, its preview at Accept, its main's preview at Merge, and production with
  the next release.
- A **repository** is one codebase's durable history.
- A **design** is a folder `design/<name>` of a working copy, drawn by a person and their Mates on
  the side panel's canvas; its files are its only record, and git merges it like code. A **screen**
  is one HTML file of it: its `<title>` names it, its viewport says its size. A **component** is one
  of its parts (`parts/<name>.html`), used on a screen as `<x-name>`.
- A **design file** (`Docs.mate`) is one design on its own, outside any project: its folder in one
  file, with what it used of its library. Any project of any account makes a design from it.
- A project's **code standing** is how its code stands in HQ: in use, asked, kept (nothing placed,
  with code or only setup held), or being deleted.
- A **recipe** describes how an application is built and run in its environments.
- An application's **front door** is the part people open, named by its hostname in `front-door.yaml` on
  its recipe's `main` (`zeropsio/mate-hq:docs/architecture/vocabulary.md`).
- A **release** names a fixed selection of application code and configuration for production.
  A **rollback** is a release selecting earlier work.
- A **login** is a coding agent's account access; its **signer** is the person who signed in with it.
  Its sign-in terminal belongs to the login on the Mate, independently of the Mate's conversations.
- A person is named by their **Zerops user id** (`ZeropsUserId`): what HQ sends, what a signer, an
  owner and a stand-up's requester are recorded as, and what every "is this the same person" question
  compares. A browser session's **session subject** (`SessionSubject`) is that id behind the
  `zerops-user:` prefix, or a non-Zerops session's own name; it is turned into a Zerops user id
  before it is compared with one, never compared as text.
- A Mate's **owner** is the person HQ records on it: its maker, then whoever signs its agent in, or
  the person a hand-over names; a registered Chief's is its registered person. Only HQ keeps it. The
  Mate and the web read it from HQ (the Mate as the `owner` link value), never from the Zerops
  `OWNER` override or a login's signer; the Mate only reports its sign-ins (`signed-in`).
  A hand-over is done once the former owner's sign-ins are gone from the Mate: it keeps the ones it
  could not sign out and tries again until they are (`ZeropsOffboarding`). A Mate whose project moved
  to another organization signs everyone out the same way, API keys too, at its first link there, and
  reports there only the turns it took since (`usage/UsageOutbox`).
- A person's **reach** in a Mate (`mateReach`) opens four **doors** from two answers of HQ's
  ticket: whether they operate its conversation, and their Zerops role on its project. **read** is
  the conversation and what Zerops shows Read only; **work** is the project's files, Git and data,
  for whoever has Full access to the project; **administer** deploys the Mate, for the same people;
  **operate** is the conversation's and the Mate's own verbs, its terminal and its files outside the
  project, for whom HQ lets operate while they act.
- A Mate's web is its owner's way into its server. Others with Full access to the project read its
  conversation and the project's files there; its terminal and the rest of the server are its
  owner's. Mate does not keep the project's people out of the server: they enter through Zerops,
  which is theirs. That Zerops opens something is no reason for Mate to open it too: every way in
  that Mate itself gives is decided by whose Mate it is. A Mate without an owner is operated by
  whoever may claim it, until somebody does.
- A **persona** is standing instructions for how a coding agent works and talks: a Mate's, in its
  chats outside a crew, or a crewmate's own, in that crewmate's conversation. It starts from a
  **persona template**, Zerops's own or one an organization keeps in HQ, or is written by hand. A
  Mate keeps one **written persona**, its own hand-written text, apart from the persona in use, so
  switching to another persona never loses it.
- An **automated Mate** takes tasks by itself, on the organization's key; nobody talks to it or owns it.
  A project's **Automation** is its automated Mates with what they depend on: the **sources** its
  tasks come from (the Board always one), the key and model they run on and what they may spend.
- A **crew** is a standing group of a Mate's coding agents; a Mate may have several, and they work one
  at a time: a task given to one while another works, a new crew's first task too, waits as its
  **Up next**. A **crewmate** is one
  of the Mate's coding agents, with a **seat** in each crew it sits in.
- A **writer** builds in its own **copy** of the code; a **reader** reviews without writing;
  a **lead** plans and reviews the crew's work without writing.
- A **kept copy** is the copy of a writer who is gone, or whose crew is gone, that still holds work
  its removal did not name. It stays until a person drops it.
- A **goal** is the crew's shared intent. A **job** is a crewmate's continuing purpose. A **piece**
  is a part of the crew's **plan** given to one crewmate. A run's **work** is what its landed
  pieces add up to, in one Draft.
- A **leftover** is a fault a verdict leaves for later on a piece: it holds nothing back, and the lead
  gets a run's leftovers together once everything planned is in, for one last piece.
- A crew's **pulse** is whether it runs, worked out by its Mate from the turns that really run, never
  from the plan: it moves, it waits for something named, or nothing in it can move, which its lead is
  told. A Mate reads as its own conversation and its crews together, a project as its Mates.
- A **stint** is one session of a crewmate's conversation.

## Task and change vocabulary

The task and change words (Task, Change, the Board lanes, Done, Stopped, Failed, Needs you) are
defined in `zeropsio/mate-hq:docs/architecture/vocabulary.md`; the web's display strings live in
[`phaseWords.ts`](../../../packages/client-runtime/src/zerops/phaseWords.ts). A change's ladder
has four stops, each named by where its work stands, **Draft · Pull request · main · Production**
(`STOP_WORDS`; the Board's lanes say **Drafts · Pull requests · main · Production**, `LANE_WORDS`),
and ends at **main** when the application has no Production; **Backlog** is a Board lane, never a
ladder stop. A place's work stands at one stop (`PLACE_STOP`): a Draft at Draft, a change's preview
at Pull request, main's preview and Stage at main, Production at Production.

- A change belongs to its application: its number (**#N**) is the application's, one sequence
  across all its repositories, so #N alone names it, never a repository beside it. It touches one or
  more repositories on one branch name, with its own head in each: one Accept checks them together,
  and one Merge lands them in order, a repository whose parts others call first. It keeps that
  number from its first Draft through Pull request, main and Production, wherever one change is named: a row, a sheet, a card, a menu mark, a browser header. Backlog and
  a task without a change have none. Production runs a release, not one change: it names the
  release by its version and lists the #N of the changes it carries. The one rule is
  `showsWorkNumber`, and the one format `WORK_CARD_WORDS.number`, in `phaseWords.ts`. The number
  holds as far as one change is named.
- The four stops are told apart by their place and their name, never by a colour: one owner, `StopGlyph` in the
  web's `components/ui/stops.tsx`, draws them on every surface, main as a branch and Production green once live. Work
  that waits on the reader keeps its stop's mark; the waits-on-you mark on it (`WaitsOnYou`), from HQ's ask of the
  reader, says that it waits.

The shared runtime terms — project, thread, turn and provider — live in the
[internal glossary](../glossary.md). User-facing words live in the [design guide](design-system.md).
