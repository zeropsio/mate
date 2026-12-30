# The server's doors

Who may call the Mate server, and where that is declared. Read this before adding an RPC or an HTTP
route, or changing who may call one. The doors themselves (`mateReach`) are defined in the
glossary of `docs/internals/zerops/primer.md`; the roles they read are HQ's contract
(`zeropsio/mate-hq:spec/sign-in.md`, "Read only").

## Callers

A Zerops connection is opened by an HQ ticket, which carries an `entry` (operates or watches) and
the person's Zerops `role` on the Mate's project. A Mate's web is its owner's way into its server:
the role opens the project, never the server (`mateReach`, "reach" in the primer). The callers every
check is held against:

| Caller                  | Ticket                              | Doors                           |
| ----------------------- | ----------------------------------- | ------------------------------- |
| Owner                   | operates, acts in the Mate          | read, work, administer, operate |
| Admin, Developer        | watches, ADMIN or BASIC_USER        | read, work, administer          |
| Read only               | watches, READ_ONLY                  | read                            |
| Owner after a hand-over | operates, HQ names another who acts | read, work, administer          |
| No ticket               | none                                | none                            |

Before a ticket is asked about at HQ it is checked against HQ's signature
(`zeropsio/mate-hq:spec/mate-link.md`, Ticket signature): a Mate holding HQ's ticket key
(`GET /api/mate/ticket-keys`, read at the start and at each link welcome, kept on disk) refuses
unasked a signed ticket it cannot verify for its own project, and an unsigned one once HQ says it
issues none; a key it does not hold reads HQ's keys once between two link welcomes, and a ticket's
expiry is HQ's to judge, never the Mate's clock (AU-TICKET-KID, AU-TICKET-CLOCK); at most 64 asks wait on HQ, and an open connection's
extension waits one at a time (`zerops/ticketSignature.ts`, AU-TICKET-SIGNED, AU-EXTEND-ONE).

A connection lives as long as its ticket's grant, and only HQ's silence keeps it longer
(`zerops/ZeropsConnections.ts`): at most to the end of the person's HQ session, which HQ names in its
answer to the ticket. The Mate hears that silence by its own asks, one for all its connections, never
from what a page sends or omits: two in a row with no answer of HQ's, where any failure under HQ's own
`code` is an answer (AU-SILENCE-TABLE, AU-SILENCE-HEARD). Once HQ answers, a connection that stayed
has two minutes, once, to bring a fresh ticket (AU-SILENCE-RETURN); a refused ticket or a new admission
of the Mate's key forfeits the stay (AU-SILENCE-REFUSED, AU-SILENCE-HANDOVER). Nobody opens a
connection while HQ is silent.

The silence is what this Mate hears. A cut of its own network looks the same, and so does a removal
HQ had not told it of when the silence began. Whoever has the Mate's terminal is root in its container
and could make such a cut; a watcher cannot.

## RPCs

Each RPC's callers are declared once, in `RPC_ACCESS` in `apps/server/src/auth/RpcAuthorization.ts`:
its door, and the scope a session outside Zerops needs. The table is typed over the whole RPC group,
so an RPC without an entry does not compile, and a name outside it runs for no one. One middleware
admits every call from that entry; no handler decides who may call it. An entry whose scope is not a
Zerops client scope admits no Zerops caller.

The walk (`AU-WALK` in `apps/server/src/auth/rpcAuthorization.unit.test.ts`) calls every RPC with
each caller above through the real connection registry and middleware, and expects exactly the
callers whose doors reach the declared door. A new RPC needs only its entry; the walk covers it.
The walk checks the door, not what an admitted call returns: a call that filters by role (a path, a
thread, a secret) keeps its own case.

### Whose folders a call reads

A caller who does not operate the Mate reads its files, searches, Git status and refs only in the
project: the Mate's workspace (with the crew's copies and the services' folders in it) and its
worktrees, real paths compared, so a link counts as where it leads. `ReviewService.workspaceBound`
draws that border, `callerFolders` asks it at each call, and whoever operates the Mate is not
narrowed (`WS-READBOUND`, `WS-STATUSBOUND`). A status outside it ends when its caller stops
operating the Mate (`WS-STATUSDEMOTED`). A disk that does not say where a path leads fails the read
as a disk error, never as outside the project. An asset link follows the same border; outside it, it
opens what the conversation itself shows, that file alone (`AS-COLLEAGUE`). The review is bound for
everybody. A new call that takes a path from its caller asks `callerFolders`.

### The terminal

The Mate's terminal is its operator's: all nine calls stand behind the operate door. Others with
Full access to the project enter the server through Zerops's own terminal and SSH, which the Mate
does not decide; whoever does can copy a sign-in kept there. A hand-over ends the former owner's view and what runs in the terminals they opened; a refused key
ends the view alone (`AU-HANDOVER`, `AU-TERMINAL-HANDOVER`). A terminal's stored output is the person's who opened it,
by their id in its file's name (`terminalPlace`), and an open reads only its caller's own: a new owner
begins empty (`TM-OWNER-EMPTY`, `TM-OWNER-STILLRUNS`). An output stored before it carried an id is
shown to nobody and stays on the disk (`TM-OWNER-BEFORE`). In the moment HQ tells the running server
of a new owner, everyone else's terminals end and the output stored under their ids is deleted
(`TerminalsOfOwner`, `TM-OWNER-GONE`); what fails to go stays, read by nobody. A start deletes nothing,
and no file, shell history or conversation ever goes with it. A Mate nobody owns yet is operated by
whoever may claim it, terminal included, until someone does: they share a terminal while it runs
(`TM-OWNER-CLAIM`).

### What the read door reads

The read door is Read only's: the conversation's record and what Zerops shows Read only, never a
byte of the container's files or Git objects. A reader selects only among what is published to its
audience: what decides is what the server resolves a field against, never the field's shape (a path
may name a recorded write; an opaque id may name something outside the audience). Its members are a
named list (`AU-READDOOR`), each with what it resolves against. Two take a place in the container:

- `subscribeVcsStatus` gives a workspace folder's Git **structure**: its branch, whether it is a
  repository, the paths of changed files and their line counts, never their content. This is
  decided (Karel via the lead, 12-21): structure is what the chat's branch strip shows a reader.
- `threads.writtenFile` names a path only to find the thread's own recorded write of it; nothing
  is read from disk.

The review (`review.getDiffPreview`, `review.getDiffFileContents`, scope `review:write`) is the
work door: it reads the working tree, refs and history (`AU-H1`).

A reader's files (`assets.createUrl`, `readerMayOpen`) are exactly what the conversation's record
shows: a picture or a film it stored (`mate-asset:`; a film plays from a signed address of its
kept copy, `AS-KEPT-FILM`, and only what a path would show is kept, `AS-KEPT-DOOR`), any picture or link in a person's message or the Mate's
note, a picture a row holds (a call's screenshot, a test's picture), by its absolute path or relative
to the folder the chat joins it to (a sole lease's checkout, else the workspace), every destination
read as the chat's Markdown reads it, a long answer by its whole text (`AS-READER`,
`AS-READER-ROUTES`, `RS-RECORD-TEXTS`). Never a file a call only read or wrote, a file a
worker previewed, the workspace by its folder, or another conversation's file. Its link opens the one
file, never the folder beside it, so a shown page loads nothing else (`AS-READER-PAGE`); an upload
not yet claimed by a conversation stays closed to it.

## HTTP routes

A Zerops connection's HTTP request carries the scopes its ticket's doors give
(`zeropsSessionScopes`, walked by `AU-WALK-HTTP`); the operate scope admits only while its person
acts. Each route is one of:

- **By scope:** the shell snapshot and asset objects (read), browser traces (operate while acting),
  the paired-clients list and its revocations (access scopes, so no Zerops caller).
- **By the session alone:** sign-out and the websocket ticket.
- **Public:** the environment descriptor, the session probe, the setup document, the MCP sign-in
  callback (bound to its state) and the static web.
- **Public, by HQ's proof:** `POST /hq-key`, the key HQ hands a new Mate before its variables carry
  it. HQ's ticket key signs the proof for that key, that project and 30 s; without it the answer is
  401 whatever the Mate holds (`zerops/hqKeyHttp.ts`, AU-KEY-HANDED, AU-KEY-KEYS).
- **Public, for a computer to be connected:** `POST /computer/ask`. It gives nothing but the way of a key the
  Mate's person already let in, and a new key only stands in the page for them to decide (`ZeropsComputerEntry.ts`).
- **By capability:** signed asset URLs and attachment uploads, valid for one object and a time.
- **Loopback only:** the Mate update's drain, readiness, cancel, exit, commit and abandon, refused
  with any forwarded header or Origin.

A new route takes one of these and says which in its review.
