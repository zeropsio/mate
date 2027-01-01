# Client data layer

Remote facts have one path: **source adapter → reducer → account store → projection → surface**.
The shared implementation belongs in `packages/client-runtime/src/data`.
Provider evidence enters through the [provider runtime SPI](spi.md).

## Ownership

Each fact has one authoritative source and one writer in the client. Facts are keyed by domain
identity, within the verified account's lifetime. Remote values and verdicts stay in account memory;
browser storage holds local preferences, drafts and sign-in state under their own contracts.
The exceptions are the last visit's names, faces and offered models (`mateIdentityMemory`,
`personMemory`, `modelMemory`), and each design's last view as one picture of its pages, with the view
it shows and no page text (`designMemory`, the last ten designs and 30 MB at most): a page draws them
until their source answers, and nothing is sent or edited on them. The design's is forgotten at
sign-out and when its Mate says it is gone or refused.
The browser keeps one P-256 pair with a non-extractable private key per origin in IndexedDB across accounts and sign-outs.
If storage fails, only this window keeps the pair.
A family may declare a display label safe to retain after deletion or denial.
A remembered value grants no access. Each write is authorized by its owner when it runs.

- Chat and Board read the selected Work from `?work=`. The application in `?workApp=` scopes a
  selection carried from another application. Board keeps the return conversation in `?chat=`.
  Mine belongs to the application so its conversations share the filter. Whose work a list shows is never one switch
  for the account: the menu keeps its own scope (`mateScope`), and each work list filters by its own
  situation, per application or view. An open look belongs to the current Work
  page and names its target in memory.
- The menu tree and rail share the browser-local project fold preference in `menuFolds`.
  The store loads it when the verified account opens and writes it under that account's key.
- Declare browser-stored preferences through `storedStore` or `storedValue` so their schemas run
  at the storage boundary on every read. A layout can default an unreadable field or omit an
  unreadable entry. A write of saved user text keeps untouched entries in their stored form,
  including entries the current build cannot read. Subscribe to a `storedValue` preference through
  its `useValue` hook. Its hook name tells the React Compiler to call it on every render.
- Keep account preferences under the verified account's key. Preferences read before sign-in can
  keep their browser-wide text format and use the same decoding boundary.

Keep value, authority, source order, coverage, freshness and access separate. A working transport
does not prove that a scope is current or authorized. Missing, partial, stale and refused evidence
are different states. Absence and deletion need affirmative owner evidence; silence, omitted data,
transport failure and elapsed time prove neither.

## Observation

Adapters normalize source evidence; the reducer alone admits and orders it. Commit a baseline
atomically, then admit newer input buffered while it was read. Fence obsolete attempts and closed
account lifetimes. Scope a damaged or refused read to the evidence it affects. A scope is current
by its own baseline on an open connection; another scope still reading, or failing, on that connection
holds nothing back: each of the organization's lists is registered and tried again alone, and a read
by id waits for none of them, since Zerops' search is late by nature. Keep known values
through transient failures; withhold protected values when access is unverified and purge them on
an authoritative denial.
A list HQ sends for a screen is read one entry at a time (`zerops/hq/lists.ts`): an entry this build
cannot read is left out, logged with its name, and said where a person would miss it. A list that a
release, a deletion or a revoke is decided from is read whole or not at all.
Whole-value replacement requires complete evidence for that identity; partial input preserves
unproven values. Replaceable observations keep distinct identities by owner and purpose. Releasing a view releases its demand; ending the owning account closes
its observations before disposing their state.

Share account-wide observations. A view reads the data it really shows: when what it shows
changes (a list after a roll back, an old change's title), it reads that then, so it never stands
empty or wrong. Hold detail only while a consumer or an accepted operation
needs it; share demand and release it at the last holder, at the end of the turn it let go in: a
view rebuilt by an answer holds again in that turn, and what it held is not read again. One
question has one read: a project's own listing is not asked while a demanded listing of several
projects covers it, a connection opening waits for a list's first read instead of cutting it
off, and what the route read ahead is the first read of the listing that takes it over; that listing is
read once more when its registrations stand, for what changed in between. A registration asks for no
rows where another read is the baseline. A view's demand opens when the view is
shown and never while it is only rendered: React may hold a render or throw it away. Forgetting returns released detail to
unknown; it never claims deletion. The last release forgets detail unless its family declares it
kept for reuse (a return, a remount, a sampled freshness); the account's end forgets the rest.
Of HQ's facts, leaving an organization keeps only its navigation, in memory, for the one last left
and 15 minutes; a return draws it once HQ is asked again, and HQ's answer, or that bound, takes what
the person may no longer read.
What a release keeps still reads as read: a holder that let a read go on what it said never finds
it unread and takes it back, which would read it again on every answer.
Losing a link is not a release. A read asked afresh is answered only by a read begun after the
ask; what the scope held before, live or not, is not its answer. A producer of a pushed value (a Mate's overview through HQ)
sends it only when what it says changed; the time it last looked is no change. Use the source's realtime
contract where available. A request stays within the source's per-request bounds, declared once
beside its wire schema; a longer list goes as several requests. The change notices read together are answered by one
ask, so the source shares that ask's reads among them. A sampled source declares its demand and freshness policy centrally;
components never add independent fetch, polling or recovery loops. A value its family reads once
is read again on our own write, the person's again, or a pushed row that says it changed, never on
a cadence in case it did.

For a service restart or address switch, the account follows the process that Zerops names by id until it ends
(`OperationKind.followsProcess`, `DetailListing.follow`).

- HQ release comparisons are keyed by organization, application, repository and commit range.
  The account keeps their answers and failures across views. Only the person's again reopens a
  failed comparison.
- HQ Settings views share one read host per adapter kind in the account's active organization.
  The account closes those hosts when it changes organization or ends.

Projections are pure functions over keyed facts, source coverage, access and operations. Surfaces
read projections, express demand and submit intents. They do not own a second remote cache, infer
person facts from credentials or substitute clock order for source order. Retry policy belongs to
the shared stream supervisor. Automatic recovery is visible and bounded in rate while demanded: a connection that opens,
answers and drops again within a minute keeps its failure streak, so it backs off to the cap and
its surfaces say it is unavailable instead of reconnecting every second.
Every wait has a deadline or names its next action. A first answer awaited on a connection
that holds may be bounded by that connection's liveness instead: a source still working there is
slow, not down, said as slow and never asked again meanwhile. A definitive refusal stops automatic recovery
and waits for changed input, changed access or an explicit retry. HQ's not found for a change is such
a refusal, and a new demand for the change or its application's newer list counts as changed input,
because a page can ask for a change before the Mate hands it over. A change its application lists
is shown, never said to be gone. When Zerops confirms a service or
process is gone, the account keeps that deletion for the rest of the session. A later listing or
detail demand for the same ID cannot start another read.

- [browserSignals.ts](../../../apps/web/src/zerops/browserSignals.ts) owns the tab's lifecycle
  signals across account lifetimes and Mate connections. Visible waits and deferred reads hear
  every visibility transition, including brief tab switches.
  The HQ and Zerops data wires act on visible wakes from sleep, resume or restored connectivity,
  and on back-forward cache restores. HQ ends its segment as transient and resumes each scope with
  positions from its scope position; a scope without positions is asked again whole. Zerops uses its
  heartbeat to check the receiver. The stream supervisor owns reopening.

The viewer's link to an organization's HQ is one value, derived once (`hqLink`): live, restarting since
(the stream ended as planned and the next did not open), or unreachable since. The menu's header says
it, and only past its budget: longer than an HQ deploy where HQ ended the stream as planned, 5 s where it
was lost, since what stands meanwhile may be old. A route waiting on HQ quotes the same line.
The account line says Zerops isn't answering only when a read by id a screen holds failed twice while
HQ's link is live (`zeropsSilent`); a failing search is never said there.
No other surface reads HQ's stream status to decide what it draws of what HQ said; only HQ's refusal,
its own answer, is said at once. HQ being away is never evidence about a Mate: a row keeps what HQ last
said, and changes only on an affirmative observation (a live HQ's verdict, the Mate's own socket).
Controls that need HQ stay as they are; a write while HQ is away is answered at once that it is away,
never queued. A wait for fresh HQ evidence (an accepted write's settlement, a birth's end) waits for a
live HQ.

HQ owns a Mate's act and link, even when it has no overview. A null act lets the link and
computer decide while an open operation can still hold its presses. A failed update belongs
beside that answer. During HQ silence a fresh Zerops reading can establish a stop.
The browser's own probe supplies reachability
of the Mate's public address from that browser, since it takes a separate path. Zerops pushes a
status late, so while HQ says the link is live only a deletion says the Mate is down
(`containerMachine`).

- The Mate's Crew snapshot owns the run, its pieces, its attention and its clock. The Crew digest
  relayed by HQ carries enough evidence for the menu's crewmate faces and attention summary.
  The conversation card, header and dock and the Crew tab read phase, progress, waits and
  limits from client-runtime's detailed Crew standing. The menu and Needs you read the
  overview standing from the digest. The Mate orders each crew's waits and HQ decides who sees them.
  Older tabs accept eight rows per list, so the digest carries up to 40 waits separately.
  Only when the Mate omits `waits` does `digestNeeds` read the older lists. Crew setup,
  the Crew tab and the conversation's Crew ask share copy progress and failure words from Crew
  standing.

- The signed-in web host holds the Mate named by the address before rendering its page. The
  account reads that Mate's project directly. It reads the service HQ names when placement has
  arrived, or the project's own services when it is still pending. The Mate's public origin
  resolves while the organization catalogue loads for the listing views.

Every birth (a New project, an added Mate, a Chief) submits one birth intent to HQ. The HQ client
adds the person's Zerops access token and its expiry at send. An HQ operation runs on that token
after the request ends, and Zerops revokes it when any page of the session renews the session, up to
30 minutes before its expiry; so the press hands an operation a token with at least an hour left,
renewing the session first when it has less, as after Zerops' `notAuthorized` (a refused renewal ends the session, an
unreachable one fails the press, and nothing reaches HQ). A Mate's hand-over and a take-over replace
of a token in use are HQ operations too; the take-over list and HQ's door finish within the request
and carry the current token as is. Every birth is HQ's `operation`: its progress, its failure and who may
continue it, which every surface reads through navigation from any device; after the intent the
client only reads it, and a birth without one reads as unknown and cannot be continued. A token
Zerops revokes anyway (a sign-out, a rotation elsewhere, a lapse) stops the operation with
`token_expired`, and it waits for the person it names (`continueBy`), its maker: their Continue hands
a fresh token the same way, and no surface continues a birth otherwise.

A Mate's operation that stopped (a birth, move, restart, rename, stop, start, hand-over or deletion
waiting on its maker) carries HQ's offered presses wherever the web says it stopped: the Mate page's
alert, its card on the Mates tab and its row in the menu each draw the End and Continue that
`mateOperationPresses` takes from the Mate's menu (`mateMenuOffers`), so a stopped line never stands
without what HQ offers for it, and no surface decides them on its own. A hand-over that ended failed
with HQ's `again` offer carries Hand over again beside its line on the Mate page and its card, the
menu's hand-over verb renamed so: it opens the hand-over dialog, where the person is chosen again, and
posts a fresh start. The menu row keeps it in its menu, its line end holding End and Continue alone. A Mate deletion HQ refuses with
`operation_in_flight` (a running operation, or a waiting one the deletion may not supersede: another
person's, a deletion's, an effect's) is worded from that operation's kind and whether it stopped
(`mateDeletionInFlightWords`), never as already being deleted unless a deletion runs.

- No list of the organization's services is asked. A Mate whose link stands runs, and nothing is
  asked of Zerops for it. While its link is down its own container is read from Zerops by the id HQ
  knows it by, under the person's own right (`ownReadNeeded`, held by `data/mateComputers.ts`). Its
  project's own listing is read where HQ knows no such container, where that container is gone, and
  for an opened project while HQ does not place it, is away or holds no standing link of its Mate
  (`ownListingNeeded`). A project
  HQ does not place has no word of a computer before it is opened (`projectContainers`).
- The menu, Mate page and Projects page join the same arrival evidence through `mateComingInputOf`.
  HQ's complete navigation establishes whether it holds an open birth. For a Mate outside a birth,
  Zerops owns the first build. Its history must answer before an empty process list can support Remove.
- Zerops pushes project membership changes on the open receiver. An inventory reload refreshes
  the project membership on that receiver. During a birth, a project missing from the
  roster remains unconfirmed until the birth or the project's own read supplies a verdict.
- The update offer is the release loader's: it publishes the newest version its policy allows
  (`zeropsio/zcp:docs/mate-contract.md`, The release loader), the Mate's descriptor carries it,
  and `mateUpdate` draws Update from it. Every window follows the loader's newest open Update.
  The tab that sent a request follows its receipt by id across restarts. It compares the committed
  versions with those running at the press because the loader can commit an unchanged version.
  The descriptor's tooling read owns the version-floor answer. An older descriptor, a failed read
  or an unreadable update leaves Restart available to an operator.
  Older servers' reported update status still feeds update displays and operation settlement.
- The Mate connection gate establishes RPC availability for observations. An unknown RPC is an
  ordinary failure.

An access change (grants, an application's level, a role, a removal, an invitation, its resend, a
read-access grant) is an HQ operation too, one per person: the web starts it with the same carried
token and draws its progress, its failure and who may continue it only from HQ's `access:` navigation
keys, never from a copy of its own.

- Project Settings reads HQ's Access offers for the organization and each place. The project
  read carries the person's current Zerops token for that request alone.
  Git Stage access comes from HQ's read of the attached repositories.
  A move of the viewer's access refreshes the held reads through the account's existing access
  event. Changes to a person's membership or project grant refresh the affected project offers.
  See `zeropsio/mate-hq:spec/protocol.md` under S13a and S17a.
- HQ lists open read requests and the answers to the viewer's own requests together.
  Only open requests carry offers. For a hidden place, an open request takes precedence over the latest answer.
  A view reads the list when it opens. While a view holds it, a return or a visible wake refreshes it.
  So does a change to the viewer's access, and every delivery of the organization's waits: HQ sends them to
  everyone there when an ask is made or answered, and an asker's say the same as before.
  An ask, a close or a completed grant also refreshes it. A transient failure preserves the last known list.
  See `zeropsio/mate-hq:spec/protocol.md` under Read access requests.

The menu draws one tree made of HQ's records only (`menuTree`): HQ's applications are its groups,
their environments, placed projects, Mates and open births their members and, as their presses, the
stages and productions HQ holds a setup press of and lists no project of yet; the Mates it
lists in no application (`ungroupedMates`) are the ungrouped ones, but the reader's own Chief it
marks there, which the menu's header alone draws, also where an application places it. Add
environment, Put live and New Mate read their group from it as the menu and the projects page do. Each member is joined by
project id to the person's Zerops roster, which adds facts and never removes a member. A birth and
the Mate born of it are one member under one key, the birth's id, from its first frame on. A roster
project HQ names nowhere is a Platform project. Every order is HQ's own
times; nothing of the tab's own state (a press, its clock) adds, keys or orders a row. The menu and the
overview paint at HQ's first answer, never waiting on the roster or a timer; with HQ unreachable on
a cold load the menu shows no project rows and says so.

- A Mate's row opens its conversation. The Mate's conversation strip and the menu's jump box
  open individual conversations.

- The Mate's display name and its application's prefix come from the same HQ placement. The
  Zerops roster owns the Platform project's name and fills a Mate's display name where HQ holds none.

- The application address projection (`packages/client-runtime/src/data/projections/place/appAddresses.ts`,
  read through `placeAddressLines`) owns matching Mates' routes to open HQ Drafts, and lists each
  change's preview and each main's preview at the address the Mate's runs report (HQ's `runs`) names.
  Sites and the full-page preview read that list through `useApplicationAddresses`, which also
  supplies the conversation's browser panel. Drafts and crew copies enter the list only when they
  serve an open HQ Draft. The Mate bar and Sites show only the current places, an open Draft, a
  change's preview, main's preview, Stage and Production, never an older Draft or history
  . Groups follow ladder order,
  with the reader's Mates first in each place. The pill
  reads work reports from HQ navigation, which carries the lines visible to each reader.
  Unattached inventory belongs to the pill's Not a draft yet list. A crew action can open its
  serving copy directly. Review selects the addresses for the work or accepted version it shows.
- Production's active place version identifies the release on Live, including while its successor
  builds. HQ's recorded membership supplies that release's changes independently of how much
  merged work the Board has read.
- The Stage Deploys summary uses HQ's recorded changes. Opening History asks HQ for the commits
  at the repository listing's recorded `main` head.
- A change's way through Production's releases has one derivation, `changeReleaseHistory`, which
  its card, its sheet and its rule in the conversation read: the releases that landed
  (`releasesLanded`: the one Production runs and the approved ones before it that did not fail)
  walked oldest first by their recorded membership, each time one took it live and a roll back
  took it out. HQ's Work verdict decides whether it is live now and which release brought it
  (`stands.since`), so a newer release never renames it.
- The next release has one owner, `nextReleaseLinksOf` in the work door: everything merged and not
  live against Live (`nextReleaseStanding`, from HQ's Work `live` and `release.carries`), and the one
  link set that opens it, the Stage that follows main where the application has one, else each
  Mate's main's previews. A Mate's app bar card, its Sites and its page, the project page's rows and
  the release sheet read it; a merged change's card counts the others it goes out with from the same
  Work answer (`nextReleaseOthers`).
- The client phase vocabulary belongs to `packages/client-runtime/src/zerops/phaseWords.ts`.
  The Board row and Work detail use its delivery line from HQ's work verdict and release selection.
  The Board's release count follows the selection's carried keys.
  Standing lines, address titles and phase tracks read it.
- `packages/client-runtime/src/data/projections/place/applicationPlaces.ts` is the one rule for every
  place's addresses (live, pending, off) and every surface reads it. Each address also says whether
  its service serves. `isOpen` (`packages/client-runtime/src/data/projections/place/addressAnswers.ts`)
  is the one rule: an address is open when it is routed live and serves. It is applied once, where
  an address is listed, as the address's `open`; Places, the place door's `open` addresses
  (`placePage`), the Overview's Production address, the Browser, the pill, the panel and the Draft
  pane open, offer and count addresses by that field. A place stands at its first open address
  (`firstAddress`). A custom route is live when its domain face is live; an active
  certificate still needs a passing DNS check. The address
  sheet and the places read the domain face from
  `packages/client-runtime/src/data/projections/place/placeDomains.ts`.
- The address projection matches a page to the longest public path prefix on its hostname.
  A domain can route different paths to different services.
  The selected width belongs to the link's `w` search parameter.
  A conversation site link can carry its full URL, which the preview uses when the matching
  address is offered. Work links carry the change number. The page reads the same
  HQ change and copy facts as the Work detail, so it follows the work from its draft to its accepted
  version, Stage and Live. The panel and full-page preview read the same copy and start verdict. A start in the
  panel carries its operation identity into full-page navigation. A conversation opener carries the
  Mate and conversation IDs for the return link. The address projection carries each route's service
  type from the project's service listing. A Mate-origin document stays opaque inside the sandbox.

- The web router's destination location owns which Mate is open, including while its guard
  runs. The menu, root and conversation routes use the same resolved route identity.

A route's wait for its conversation is such a wait. Its opening (the Mate's wordless "opening the
conversation") ends by a deadline in the conversation, in a cause the route already says, or in the
opening's end: why (its Mate not answering, the conversation not found yet, or gone) with Try again where
it may still come and the way back to the projects. `packages/client-runtime/src/zerops/environments/gate.ts`
owns the end (`OpeningEnd`, `openingEndPhrase`) and when the route gate's deadline runs; the thread route
(`apps/web/src/threadRoutes.ts`) ends its own wait for a thread nothing names through the same end.
The route gate waits only for a conversation the page does not hold: one it holds shows at once, its
Mate's verdict as a banner and the composer disabled until the Mate is ready.

Changed access is heard in one place, `packages/client-runtime/src/data/accountRuntime/accessChanges.ts`:
the person's membership and their effective role on each project, as the client's own Zerops socket
keeps them in the store. HQ filters each read by the projects the person's token reaches and reads
only when asked, so a move between two readings has HQ read again by one `subscribe` the navigation,
each organization-wide scope and each held scope of the moved projects, each asked whole from
position 0, so HQ answers with a baseline that restores what a denial withheld (a scope asked again is a
fresh read; HQ pushes what moves after a position, and `retry` asks a scope with positions again only to
reconsider a refusal), and the Mate adapter ask a Mate it
refused again. One change of the person's access is one `subscribe`: a reading is taken only when
none of its reads is under way (their membership, the project roster read whole, a listed project's
absence verified), so whichever order they land in, one change is one reading; HQ reads Zerops after
the change committed, so the roles the client's catch-up reads give later are not news. Their
membership is read on their own `client-user` frame and under the next registration after every end
of a Zerops attempt, the adapter's own end on a refusal of access included (Zerops replays nothing
pushed while no socket was registered), never on a cadence. A refusal that ends the attempt leaves
that read under way, so no reading is taken from the old membership. A Zerops frame that moves
nothing of the person's asks nothing. A removal from the organization is heard as the person's own
membership leaving (a `client-user` list `delete`), which reads their membership alone; it answers
none. The person's organizations, read from that same membership, no longer hold it, so the web
moves to their next organization (or to none) and closes that organization's HQ stream itself
(1005); HQ ends nothing. What a browser remembers is the organization's id, never the membership's:
somebody invited back has a new membership in the same organization, and it opens again.

Whether HQ ended a person's access has one verdict, `accessEnded` in
`packages/client-runtime/src/zerops/hq/accessEnded.ts`: the session ended, the scope is denied,
or neither. The HQ client and every adapter read it, never HQ's codes. On a session ended the HQ
client forgets it and renews it through the door once per call, one renewal per held session;
a denied scope purges that scope's facts; neither keeps them. HQ names a browser by its key. The account remembers the id, key, standing and time of that answer.
Only a session for that id and the same key can restore the standing.
Within HQ’s 60 days, another id for the same key means sign-out.
HQ also says when another browser last signed this one out. The page keeps that value with the standing, and another value
later, at the door or in the list, signs the page out: its Zerops sign-in alone would let it straight back in.
For a new browser or a session that ends early, the client checks the id before showing the key.
Only before day 59 and below HQ’s limit of 100 known browsers does absence prove sign-out. A Mate's socket closed `4401` asks HQ for a new ticket at once, and only HQ's answer
says what follows: a Mate's close code never signs anyone out.

- The shown organization’s `other-waits` scope carries `waits-in:` counts (`hqOtherWaits`),
  `muted-in:` choices (`hqMutedOrganizations`) the person’s `new-browser:` records
  (`hqNewBrowsers`) and their `open-browser:` ones (`hqOpenBrowsers`): each browser with Mate open now, by HQ’s
  live connections, and since when. A browser a script drives says `driven=1` as it connects and is not among them. The app shell holds that scope even with one organization and before the menu fills. No page says anything of them by itself. HQ’s account list (`hqBrowsers`), read on Settings › Browsers or while a press has
  no answer, supplies the proved browser and the keys for confirmation. A live withdrawal closes an open question, and the
  list can settle a lost confirmation or a lost sign-out that left its row. A row that disappeared settles nothing before
  HQ’s `204`, because it can go before its sessions end.

## Where a fact lives

1. A **fact** is one answer to one question about one object (a project, a Mate, a place, a
   repository, a work, the reader) for one reader.
2. Its **owner** is the one function that answers it from the object's key and reads its own
   inputs; a formula that a caller feeds with inputs the caller picked is not an owner.
3. The owner lives where its inputs are: when every input is an HQ record, in **HQ's answer**, with
   no further condition; when the inputs exist only in the Mate, in the **Mate server**; and when
   the fact joins HQ, Zerops, the Mate server or what this tab holds, in the object's **one web
   projection directory** in the data layer, whose index is the only thing a surface may import.
4. A **surface** reads a published answer by key and decides layout only (which blocks, their order
   on the page, folding, tone, size); a selection, a count, the words for a state or a statement
   joined from two answers is a new answer at the owner.
5. Two values are two facts only when their door's doc lines name the different question each
   answers; otherwise the second is deleted, not aligned.
6. Mate lists and the overview read HQ's metadata only; git is fetched only to browse code, merge or
   release, because a git read on every open is what makes opening a Mate slow.
7. An owner that starts answering takes the old derivations and the raw reads out of every
   surface's reach in the same whole (expand, move, cut); a wire member leaves when its last reader
   has moved; the whole is not done until the cut has landed.

The object table in `oxlint-plugin-t3code/ownerMap.ts` names each object's directory under
`packages/client-runtime/src/data/projections/`, the families only that directory reads, and the
names any surface may use: the read (`useProjection`), the session and the verbs. A door's
`index.ts` exports only projections and interfaces, each with one doc line naming its facts, its
question and the demand it reads from. A projection whose answer reads a detail nothing else holds
declares that detail (`Projection.demand`), named from what it reads now (a version it awaits by
id), and `useProjection` holds it while its caller is drawn with the key, following it as it
changes, so no surface demands what a door answer reads. Every other export of a wire module,
of the account store or of a module whose imports reach either is a raw name, except an owner
row's `answer` names. `scripts/check-owner-map.ts` counts each raw name's uses in UI files (a file
with JSX, a web file outside `zerops/` and `state/`; never a file an owner row
lists) at HEAD and at the merge base; a count may only fall, and a raw name the base does not
hold is refused.

- The project's Mate activity projection reconciles the followed conversation, HQ overview,
  and published attention. Web faces and activity labels use its readings. Tab code supplies
  the subscription state, visits, and live-step presentation. Review and interruption warnings
  use the same live conversation activity to identify running chats.

Imports run one way: `components/` → `apps/web/src/zerops` → `packages/client-runtime` →
`packages/shared`, never back. `t3code/no-upward-components-import` holds the web half with no
exceptions. Inside the client runtime `data` imports `zerops` and never the reverse:
`t3code/no-upward-data-import` holds it with no exceptions.

- The account's Mate activity projection takes its working verdict from the Mate's latest
  attention. Conversation shells, engine rows and HQ's overview supply the conversation's
  words, with their own ordering. Their revisions do not establish the order of attention.
  Questions and work can come from any conversation. Only the main conversation supplies the Mate's
  pause and failed run. Incomplete attention cannot prove that the Mate is free.
- The Mate overview supplies its sign-in verdict and current login signers. HQ's person facts
  supply the reader's entry and name the owner the Mate waits for. The direct agent-auth feed
  supplies progress on an active sign-in. The client runtime projects the Mate's sign-in standing
  and which agents are personally signed in for the Mates list, menu and Mate page.
- The client runtime owns the wording for an agent or login's sign-in standing. Coding agents
  and the model picker read it, and the server and composer use it to say why a credential
  prevents a turn.
- Mate Settings and the chat panel use the same agent rows. The live feed supplies credential
  state and attempts. A writer keeps the last live rows with disabled controls when the feed
  becomes stale. A reader without a Mate connection sees HQ's recorded signers. Sign-in verbs
  open the shared dialog, which handles the browser step and any verification code.
- The Board’s waiting box and doors, the Overview cards and filter, and the menu and rail take
  their waiting counts from `needsYou`. Each shows the organization,
  application or Mate slice it can open. Details supply titles and destinations for those keys.
  Older named reads supply their title while Work is unavailable. A failed production release asks the requester named on the release
  standing. Its Board link goes to the Production line. Production and Stage read their place's line (`placeLine`) and Work verdicts above the Board's person filter. Production's release
  press and the menu's release mark read the available offer independently of the asks.
- The place door's `placeLine` projection is each application's one answer for its places: each
  Stage's and Production's chip, how it serves, its failed services, when it took what it runs,
  and the stages' one chip. The menu, Places, Overview and the place page read it through
  `placeLineAtom`. `placeWords` gives each place its word, line, optional second line, tone and motion.
  While a Stage deploys, the values it lacks stay on the second line. Permission decides who may
  renew a deploy key. HQ’s selection tells whether a Stage is behind its branch.
- The project door's `projectSites` projection is a menu row's one places tag. It names the most
  urgent of the places' lines, HQ's merge deploys on the Stages and HQ's setup, and holds back
  Production moving while Put live runs. The row reads it through `shownProjectSitesAtom`.
  What the tab watched land speaks only while the tag is calm.
- The client runtime owns the shared Places wording in `placeStandingLine`. `stageLine` owns Stage wording
  and `productionStanding` owns Production wording from the release outcome, requester and
  Production chip. Application flow reads the requester on the matching HQ rollout.
  Release receipts share the same words across web and the Mate's context.
  `operationFailureWords` owns structured operation failure wording.
- The Stage standing projection reads the main-following places from `applicationLadder`.
  For a deploy, the answer and Navigation carry the same optional `says`, `turn` and ordered `may`.
  Follow the job by ID. Its state and verified version decide its lifecycle. Draw HQ's line and tone.
  Each `may` entry names an `act` and can carry `basis`, `not` and `line`.
  Skip unreadable entries, unknown acts and entries with `not`. Keep the order of the remaining acts.
  Limit remedies to the current job's offers and the reader's rights and available actions.
  An incomplete verdict grants no action. Only an absent verdict uses the finding and local remedies.
  Navigation's deploy and Git push jobs supply the build or CI result. A release only reads
  Git Stage CI when its repositories and commits match the Stage's pushes. The application Work
  candidate supplies the carried count and any attributed Stage recovery. Navigation names a Stage
  setup by its operation's tier and publishes its place once the environment is placed.
  A Work row's Production and Stage positions come from HQ's `stands`. For Stage, Work's
  `busy` and `failed` report activity. A matching job can fill in progress or a failure reason.
- A place sheet over the page it was asked from (`PlaceSheetHost`) owns adding a Stage or Production. Production's one door is its row on the project's card and page, both reading one offer (`productionOffer`) from navigation alone: HQ's Put live verdict (`putLive`, its words and code), which refuses where production's setup files hold no production and allows beside a production outside Mate, which Put live replaces. The menu's mark for a first release reads the same verdict. A Stage's _Set up yourself…_ opens the project's own form there. The account's
  in-flight form submission and HQ's open environment operation hold Add for that application
  across Projects, the sidebar and the project page. Setup cards read progress from HQ navigation.
- HQ application Work supplies the making, checked and Live memberships, the queued keys and the
  release candidate. Live is the keys of the release Production runs, and that release's tag and
  time. HQ's task read names each task's current Work key and can link to a dropped Draft in its
  history. The client’s `appWork` projection joins those records with names, Mate observations and Zerops’
  release permission. Navigation's current Work arrives independently of the application Work
  baseline. A pending baseline is distinct from an unavailable read. Work rows use the Mate display
  name from its placement. Checked attribution uses HQ’s accepter and next merger IDs and resolves
  them through the roster. Carried rows supply HQ's Work move time to the release review when
  present. A Live bar takes its time from the release named by the Work row.
  The projection retains the last complete Work answer and roster during rereads. It holds rows only for
  the keys those lists name. Each admitted Work row decodes independently. Unreadable
  details preserve the row's place in HQ’s membership. The projection compares row entries as well
  as phase membership so a change to an ask, activity or offered press reaches subscribers without
  a key moving between phases.
- Work rows use the conversation id reported by the Mate's work inventory. The conversation head
  and the Work row marker match that id within the same Mate. If more than one row claims the
  conversation, the client leaves it unassociated until the owning read identifies one work.
- Composer status, Work detail, release review, the Board and conversation boxes read the Work
  projection or the same HQ verdict on a named read. A named change takes its Work title and
  standing from its own record (`namedWork`): the application's detail, else that change's
  metadata read, held while the surface naming it is shown. A rolled-back Production reads the
  changes its release carries when it is shown, and a card of an old change reads its title once;
  no surface stands empty or says "change #N" in their place. A release names its changes by the
  Work titles its history recorded. The composer scopes work by HQ's `mate`
  assignment, including work held by a person, and uses the Board task's put origin for its
  conversation queue. A null assignment keeps the Work row on the Board and its waits mark on the
  project name. The menu takes its waits mark and count from HQ's application asks in Navigation.
  It reads each Mate's selected Work and the ask for that key from the same answer. The Mate menu
  line and the composer's Work row both use `workStep`. The release row uses the current offer
  and its carried keys to show the reader's work with this Mate.
- The Board, overview, menu, composer and chat outcome use the Work words from `workStep`. The
  Board's open lanes are HQ's Work state.
- Boxed work is drawn once. A clash keeps HQ's lane and has its own cell without adding to the
  Pull requests count. Disconnected works in one repository share a row and reconnect step. Outside
  Production opens the main lane as a closed In main fold. Production groups follow HQ's release
  memberships, with an explicit group for work without a recorded release. The current release
  stays open and earlier releases with known membership start folded. A named change needs a Work
  verdict to appear on the Board.
- The Board's answer controls, its rows' asks, the Mate's app bar and a Stage's page read Needs
  you's items, never a Work row's own ask. A failed release is an application ask, and its recovery action stays on the Production line.
- The menu's and the overview's release offer, its change count, HQ's gate and its release in
  flight come from Navigation's `releaseOffer`, with the viewer's release permission. The
  application Work answer owns the offer on the open application's surfaces. A Git comparison
  supplies only commit evidence when the Navigation offer is absent.
- Only the open application's surfaces demand its `hqAppWork` and `hqAppDetail` scopes; the menu
  and the overview demand none. A projection reads an application's Work rows only while its
  scope is demanded, because a released scope's kept rows go stale. HQ's compact Navigation change carries no Work
  verdict; a change's Work is its detail record's (`hqAppDetail`, or its own metadata read), and a
  surface that draws it holds that record.
- What waits for the reader is HQ's word alone (`zeropsio/mate-hq:spec/live.md`, What waits): each
  application's rows (`hqAppWaits`), each Mate's (`waits` of its parts) and the organization's own
  (`hqOrgWaits`, whose rows only Owners and Admins get). The Needs you projection
  lists exactly those rows, so the number is the same in every tab. It takes a row's title, Mate and
  people from the ask, the change, the crew's report or the question beside it in Navigation, and
  decides nothing by them. A change a Mate proposes on a card is such a row: the Mate's attention
  tells HQ which cards of the last 14 days its record holds (`proposals`, never their words or
  values), HQ drops the decided ones, and the row's press shows the card, which alone decides it.
  The Mate leaves out an MCP server it already has. A row of a kind or a need this build does not know is left out.
  If HQ refuses navigation or has yet to list every application's waits, the count is unknown.
  The organization's own rows are optional. A lost connection keeps the last count, but opening
  a release from a notification needs a live answer. A card may hide its press sooner, while this tab
  hears the Mate's turn; the list and the number wait for HQ.
- Navigation serves a Mate’s inventory in `inventoryWork` after its first report. The client
  reads it independently of the keyed `work` selection. The selection supplies the Work line's
  key, title, proved live tag, busy activities and failures. The menu's Mate row marks its title
  with the selected Work's phase and number, never its line. Application Work asks come
  from HQ's `asks` record. Until that record arrives, its asks are unknown. An empty `asks` record and
  a `null` Work selection are answers.
- A release review belongs to its whole request: HQ’s candidate, the group head and each entry’s
  commit, the proposed tag and production inputs. The same request keeps its reviewed plan across
  openings; another request calls for a new review. The approval carries the candidate and the
  plan hash HQ returned for it.
- HQ's application Work row supplies standing, the reader's ask and Mine, and the conversations
  holding its copies in one snapshot. Work by key supplies the reader's ask and Mine for named
  reads. Only a named ask can mark a Work line as the reader's turn.
- The detail view and review sheet take press permissions and pins from HQ's named change.
  Drop ends a linked task when HQ includes `end-task` in the change's `may`. A version is on the
  Preview while HQ's `open` is the change's preview, which runs only its latest Accepted version.
  Per-work Stage reads HQ's Stage standing, activity and failure. Git Stage CI belongs to
  the Work's repository and merge commit. Named standing supplies Stop pins. Busy work shows
  one activity line, the same on every surface, from one owner. It uses the reported
  activity code and renders progress, its start and its reason when HQ supplies those fields.
  The first reported failure supplies the status ahead of an ask or activity in the menu,
  conversation, Board and Work bars. In an offered release, a carried Work with HQ's Stage
  fix ask gives the affected Mate's recovery priority for readers who can write to that Mate.
  The original Release press is available in the overflow menu.
  `phaseWords.ts` owns the compact Work wording, including named change summaries.
  The composer and its grouped Work step read the same lifecycle cell, with the Board's queued
  task origin and position. The banner reads the next press word from the same HQ pinned change standing as the detail. A row opens its
  detail, or the release step for works carried by one candidate. A confirmed press can leave
  a receipt when the cell moves the work out of the list. The recovery press in Work detail
  prepares a request in the affected Mate's writable conversation.
  The bar keeps HQ's pinned Accept choices in its menu during a failed check.
  The Mate bar groups each copy by its serving place. A change's preview stops while its newer
  Draft runs, so only one of them serves. The Mate bar loads the version it shows itself: on a static service its
  frame's address names that version, so a page the platform still caches from an older deploy
  never stands in for it; the platform's caching default is left as it is.
- Named standing also provides the next move and actor. The shared standing table names and
  orders the presses HQ authorizes. HQ's reconnect ask carries the reader's organization structure
  permission. `acceptedBy` belongs to the selected Accepted version and
  `stoppedBy` to the selected Preview build, including after a handover.

A conversation's code folder is its checkout when it holds exactly one lease. With zero or several
leases, it uses its worktree or workspace. Its Code tab lists every bound lease. The composer
reads starting versions and their handovers for each holding separately.
`conversationCodeFolder` in `packages/client-runtime/src/zerops/gitTab.ts` owns the path selection.
A reply's relative path is read from the code folder, while an absolute path names the file read
from the workspace root when inside the Mate's workspace or from the conversation's write record
when outside, so `contentContract.ts` tells the agent to write absolute paths.

## Writes and evidence

Record an operation and its identity before sending. Acceptance, reflection in observed facts and
completion are separate states. An accepted operation retains its observation demand after the
originating surface closes. A write whose answer names the value as it stands after it commits
that answer, ordered after every read begun before it, and reads nothing again. Operation predicates stay pure; adapters and executors own remote I/O.

- Activity requires the direct address write's own accepted answer. If Zerops names a process,
  Activity waits for that process to succeed. If the answer is pending without a process, Activity
  waits until the observed facts show the requested change. HQ checks the current routing when it
  receives the report. A matching address can settle the display even when somebody else made the change.

- A write that names HQ commit positions is applied once the account store admits a delivery at
  or past each position in its organisation and logical scope. The Work scope covers either
  encoding. The link applies HQ's deliveries in the order they arrive. Callers own the wait
  budget. Expiry leaves the write accepted with reflection unconfirmed.

- HQ owns each task source’s standing. Navigation carries the GitHub intake. The one-time settings
  reads refresh on entry and after a write. If HQ omits `stands`, only an explicit delivery failure
  or Slack signature refusal gives evidence. Silence leaves the source’s standing unknown.

- HQ binds a schedule to its proposal ID. A name can change or belong to several schedules.
  Only a complete list started after approval can prove deletion. An unbound schedule of
  the card's name leaves that question open. HQ supplies the last run and decides who may adopt the schedule.

- HQ owns the Board's task state. Its `boardRevision` in Navigation signals a committed task
  move and drives the Board re-read (`zeropsio/mate-hq:spec/protocol.md`, The Board's view).
  A Board held from a read at the revision Navigation holds now is not read again when a screen
  demands it again.
  A Take's receipt updates its task in the account store. HQ delivers the brief to its Mate.
  For a queued task, only HQ knows why it waits. Without a recognised `stands`, the client keeps
  the position and target alone.
  For a taken task, HQ's `stands` says why work has not begun. It takes precedence over
  `startedAt` because HQ can use the time of the take for an older Mate.
  A task in `review` or `closed` can still name its taker after it ends. The Board uses
  HQ's `stored` for its offers and `state` for display.

For locally mirrored verbs, each offer comes from one pure rule. HQ mirrors live in
`packages/shared/src/zeropsPermissions.ts`. Zerops mirrors live beside their domains in
`packages/client-runtime/src/zerops`. `viewerOffers` in `teamRoles.ts` names the client's role
offers, and `projectAccess.ts` owns member and grant decisions. The owner decides at the write.

What runs on an object now is read, never kept by the tab that started it: `restartsUnderway` says a
service's restart in the display states of `zerops/underway.ts` from Zerops' process, so every tab and
person sees one restart; the pressing tab's operation speaks only until its process is read, by its
handles and never a clock, and keeps a refusal's words. A further owner's record gets an adapter there.

A converted change press (`keptPress`) is saved in the browser under its request ID before it leaves.
Its lost answer is asked for with `settlePress`, ten seconds after the first send at the earliest, also
after a reload, and never sent as another press.
A press on a Board task (Take, Release, Done, Accept, Dismiss, Try again) is kept the same way, with
the mark of what the person saw: its words' `wordsMark`, or the `basis` of its take or failure. While
it waits, the same act shares it and another act is refused; a new press after its answer is a new ID.
The Board is read again once, after the answer, whoever learned it. A crew's start values are never
saved: a reloaded Take is only asked about.
A make on the Board or in its settings (a card's task, a plan, a schedule, a webhook, an edit, a
question's answer) is sent again under its own request id until HQ answers (`isReplayedWrite`), and HQ
returns its first answer. HQ says whether the press made the task (`made`): where the card made it
before, the web opens that task and keeps the draft, and compares no title or brief. A question's
answer and an edit carry the mark of what the person saw (`basis`, `wordsMark`), so HQ refuses one
meant for an earlier question or text.

Resolve any other lost answer by its original request identity or uniquely attributable owner
evidence. Never blindly repeat a write that may have been accepted. A write its owner answers again
under the same id (`replayByRequestId`: HQ's starts, change presses, releases, Run again) is sent
again by the coordinator itself for up to a minute; the person is told it isn't confirmed only after that. A disappearing process or an
observation deadline cannot manufacture success or failure. When the outcome cannot be recovered,
retain an unresolved receipt naming who acts next and what they can do.

New families, projections and operations use these same boundaries. Replacing an input preserves
every existing product test sentence and follows all affected clients. Keep source-specific wire
shapes, policies and surface behavior in code and tests; platform assumptions belong beside the
code that depends on them or in a short ledger with a verification command.
