# Conversation engine terms and rules

The engine owns a Mate's conversation record and work. Product-wide meanings of Mate, crew and
login live in the [primer](primer.md); runtime vocabulary lives in the [glossary](../glossary.md).

## Terms

- A **conversation** is an agent's durable record, including messages waiting to run.
- A **session** is that agent's context inside one provider. A conversation can span sessions.
- A **brief** is what an agent taking a started conversation over is told of its record before
  its first message there. It carries conversation text and tool names. The previous agent's
  session and tool arguments stay with the previous agent's record.
- A **run** is one unit of work, with a trigger, a principal and an evidence-backed outcome.
  A continuation can join an earlier run. Unresponsiveness is a mark, not an outcome.
- An **item** is a typed entry in the conversation record.
- A **request** is an approval, question or other answer owed by a person. An approval keeps the
  answers its agent offers: `acceptForSession` ends with the session, a wider grant is
  `acceptAlways`, and the engine takes no grant that was not offered. An approval without them is
  drawn as one whose standing grant has no known end. _Held by:_ PA4, PU-ASKSCOPE, ED-GRANTOFFERED,
  PJ-ASKSCOPE
- An **effect** is recorded work outside the pure engine: a send, interruption, session change,
  admission or crew step.
- A **wake** is scheduled work with an owner and an admission guard.
- An **owner** writes one stream of the log: a conversation, or one of a Mate's crews
  (`crew/<crewId>`). Every kind has the same machinery: one writer, the receipt, the outbox, wakes,
  boot recovery. A crew reaches a conversation only by command and reads it only through its gapless
  log.

## Rules

One writer orders each conversation's inputs. Independent conversations must not wait on one
another's provider. Commit receipts, events, projections and queued effects together. Record an
outside action before executing it; reconcile uncertain work by its identity rather than blindly
repeating it. A receipt lives as long as its sender can tell its command again: the boot deletes
the receipts of commands that only a sender living in the previous process could tell.

- A command id belongs to one owner. Repeating the same act as the same principal returns its receipt.
  A different request gets `other-words` and leaves the receipt intact. Receipts without keys answer by id.
  The id identifies the act; the key counts only what a repeat keeps, so a page that uploads its
  pictures again or lost a terminal selection over a reload still repeats itself. What the Mate
  delivers on its own has no key: its id alone identifies it.
  Send and Steer share one message key across routes. After upload and before claim, hash the UTF-8
  compact JSON array `[words, attachments, about ?? null]` with SHA-256 and use lowercase hex.
  `words` is the text as its person wrote it (`keptWords`): without attached blocks and their mentions,
  each run of blanks one space. Each attachment contributes `[type, name, mimeType, sizeBytes]`, in order.
  Sort object keys recursively. Settings and notes can change independently.
- If the Mate advertises `crewPressIds`, a direct crew press that names itself (`pressId`) is taken
  once: the same one sent again hears the first answer, a changed one is refused, and finish and
  discard wait for their outcome anew. A press that writes the crews' home, a read, a file job's
  press and HQ's Give are never kept by name, so nobody sends those again.
- If the Mate advertises `settle`, a sender can close an uncertain id with `engine.settle`.
  Include the saved `messageKey` when available. The first receipt decides between `done`, `refused`
  and `never_arrived`. The last closes the id even across restart. A late send hears `never-arrived`.
  A read of `engine.receipt` never closes an id. Older pages close it by withdrawing the id itself.

- When a Mate advertises `sendInto`, one Send keeps its command id across a turn ending.
  The actor applies settings once. With `into: auto` it steers into a suitable running or waiting
  turn and otherwise queues the message. With `into: queue` it requests a separate turn.
  Only the person's reply can enter a turn asleep on a dismissed question even with Queue.
  Plans, continuations and taken briefs need their own turn. Without `into`, the caller still
  chooses between Send and Steer. Admission checks the writer on the agent that runs the session.

Every run names its principal. Any run in a crewmate's conversation is the crew's to carry on: the
engine arms no continuation, usage resume or lost-work turn for it. A crew's report to any other
conversation is carried on there like any run: the crew tells it once and carries no run on there.
A Mate's crews take turns, and a crew's turn ends only once the run its report queued has ended,
since that run ships what the crew landed and may move the dev services the next crew works on.
A message is heard once its agent shows anything of it; a driver that took it has not read it.
Cut before that, by a restart, its run goes again as itself: the same words, files, mode and place,
its sender admitted anew; by a usage limit, the run that resumes it says its words, before what
waits. A session's end leaves a message sent into a turn unread the same way, and
it waits as a run of its own. Moved there by the engine or the agent, it is no newer message: it
replaces no work. A run cut at work is continued by another that joins it. A run admitted but not
yet sent as a restart came is admitted anew too.
A restart sends or continues a run's work again at most twice in a row; a third cut in a row ends
it, since the work may be what brings the server down. Server sequences order the record; client
clocks are for display.
Only evidence ends work. A timer may schedule observation or mark unresponsiveness, but cannot
settle an outcome. Store the context given to the agent without storing vault secrets.

- The engine answers who acts next, what can continue now or later, and which Drafts the work concerns.
  The row and header carry this answer in `stands`. A question can wait while a helper works.
  A restart counts as progress only while the continuation remains eligible. A shell alone holds no Draft.
  Each offer names its target. The reader checks the viewer's authority and the command checks the record again.
- The fold, window, header and completed cursor describe one committed sequence. If a read fails,
  keep the last observation. Only a successful empty read establishes that no work has begun.
  A disconnected reader shows when it heard the answer and withholds live actions.
- The overview carries `mainConversation` with its row, even when newer conversations fill the list.
  A null primary means none. A conversation's state, subject, live step and pause stand in its row alone.
  A changed section replaces its previous value. An absent section leaves the previous value in place.
- For a vault or secret request, the engine records how the value was supplied in `RequestAnswered.ended`.
  The card reads `answer.ended` and uses the summary only when the outcome is absent.
  A decline can mean an explicit refusal, a value left empty or a value that the recipe supplies.
  A failed restart adds only the service hostname to the matching answer. Reopening clears the answer.
- The conversation row owns the current state from `rowStateOf`. The HQ overview, attention, and
  V1 shell read that state from one engine snapshot. The shell translates it to V1 fields while
  preserving historical fields such as the latest turn's error.
- HQ decides whether an automated assignment may begin. An ineligible Mate declines before its first claim.
  The Mate records the assignment number before asking HQ. After a lost answer it repeats the claim
  because HQ may have accepted it. If HQ confirms and the Mate is ineligible, it reports failure.
  The Mate waits for confirmation before changing its agent, commit author, working copies or session.
  An unanswered claim leaves the delivery due. The command ID identifies the assignment across restarts.
  The run's task principal supplies the number for reports and follow-ups even if a later ledger write fails.
  An older run or effect keeps its original evidence because the same task can be assigned again.
- A follow-up that waits for another task's run waits outside the link's lane for tasks. A stop
  first ends the brief of its own assignment, wherever it waits, then takes its turn. The Mate
  keeps what became of each numbered follow-up before it acknowledges it: `worked` once the task
  ended after hearing it, `refused` when turned away for good. Reports repeat both by the message's
  id, so HQ can settle it after either side restarts. The word to deliver a task's work is due
  until the engine records it.
- The engine reserves one brief per Board take when it commits the Send. A release withdraws the
  waiting brief. Only a new take from HQ can open another hold. When HQ repeats a held brief,
  the engine checks the original run and the person's retries for a recorded start. An agent's
  own turn can join the same run without receiving the brief.
- If the Mate cannot accept a brief yet, the HQ link retries after 5 seconds, then 30 seconds,
  then every minute. Other task frames can pass during each wait. A stop or disconnect ends
  the retries. A delayed delivery needs confirmation from HQ that this Mate still holds the task.
- The engine tracks each take by task id in `ConversationState.takes`. The row's `takenTasks`
  lists the takes. The brief opens a take in `takeTable.ts`. When a run reaches the agent,
  its task enters its chapter. Each turn names that task until another task reaches the agent
  or HQ stops the task or puts it back.
- Try again also starts a taken brief that never began. After a refusal, Try again keeps the task of the run it joins. When the retry reaches the agent,
  the engine tells HQ that work started and names the task to the agent. If the person put it back,
  the retry names no task and binds no task to a new lease. The brief's sequence distinguishes
  a new take of the same task from a retry that was already waiting. A stop or a put back also
  stops the retry that works on the brief.
- For 24 hours after an expired login blocks a numbered Board brief, signing in again can
  start it once (`StartBriefAgain`). The brief starts again as itself, in a run of the engine's that
  joins the refused one (`SIGNED_IN_WAKE`): it opens no message in the person's name, and the
  conversation shows a quiet line that the Mate went on after the sign-in. The Mate checks the original taker's current access and asks HQ whether
  that person still holds the same unbegun take here. A newer message, an agent change or
  a manual retry cancels the automatic retry. These conditions are judged until the brief is first
  sent; a restart or a lost session after that sends it again like any other. Its command ID names the refused run and take
  so a restart or another sign-in cannot repeat the work.
- HQ does not always tell the Mate that a task ended. Each time HQ opens the link, the Mate asks
  it about every take whose brief never reached the agent and lets go of those that ended
  (`letGoEnded`). A retry at work is left to end first.
- A person item says where it came from in one tagged `from` (`ItemFrom`): typed, aimed (a page, a
  Board press, a Draft it is about), a task's brief, a word said on a task, or another Mate's message.
  The engine reads its source only there; the web's send still says it in its own keys, which the
  wire maps to `from` (`sendFrom`). The store's migration 17 moved every stored event and item to
  `from` (a snapshot refolds once, as at every shape change), and `ItemBody` and the clients'
  `Item` read a Mate older than `from` through the same mapping (`personBodyWithFrom`) until no
  Mate is.

The inventory sent to HQ takes its live writers from the engine's runs and the crew's copy and task observations.

- The conversation owns its bound leases and records which task acquired each one. The
  `where` preface for each eligible run sends zcp every bound alias. A continuation carries the
  task into its next run. HQ links a task to its Draft using the task that zcp sends in the open.
- The status file owns the set of holdings and each copy's state. A late tool result can add
  checkout details but supplies state only when the file omits it. If zcp cannot reach the copy,
  the Mate keeps the last state of that holding. A new holding inherits nothing from its alias.
- After reading every binding, the Mate can bind a reused copy to the conversation that asked
  if no active conversation holds it. Archived conversations cannot take replacement copies.
  They give up a reused copy unless a task could prevent the new conversation from taking it.
- Archiving asks zcp to release each holding by alias and acquisition time. Before each attempt,
  the engine checks that the conversation is still archived and holds that copy. Ten unanswered
  attempts can take about 34 minutes, including three minutes per attempt and the waits between them.
  A late acquisition or a withdrawal during a second archive requests only that holding's release.
- A refusal or failure keeps the lease bound. Closing a session retries only releases that zcp
  refused because sessions were using the copy. Settings, Archive reads the last answer
  (`ThreadLease.kept`) on each visit while the copy remains bound. Bringing the conversation
  back clears the answer.

The provider bridge translates runtime evidence into engine terms. Missing provider evidence
stays unknown. New wire members require forward-compatible readers and an explicit protocol
compatibility boundary.

- The Mate owns the sign-in answer it sends in the HQ overview. A working personal login, a
  verified project token or a ready stand-in yields `identity.signIn: "not-needed"`. If every
  seat has answered no, the Mate sends `"needed"`. If a read is pending and no seat has answered
  yes, it omits the answer so HQ can keep the last observation for History. The Mate sends
  `identity.runsWithoutSignIn` when it knows whether a stand-in or project token can run turns.
- The resource health sample supplies the verdict sent to HQ. Strain seen in a reading yields
  `strained`. A partial sample with no observed strain yields `unknown`, and four quiet readings
  yield `ok`. Unread files and failed watches are named in `unavailable`.

A crew run owns the pieces made while it runs. A run that ends unfinished drops those still
proposed or queued, so the next run starts with only its own plan; a queued one the person had agreed
to still counts as the run's, not started, since nobody took it off the plan. A started one stays its
builder's open work for the person: a built one waits for their Accept, one stopped mid-way goes on
once they start a run again. One that waits on the person's answer, or stopped, waits for that same
start only while it brings no new goal: with one, the piece leaves the plan, its work kept aside, so
a crew never asks again what the person stopped. The lead's plan never has a piece wait on an earlier run's piece that
is not in the code.

- For a numbered Board take, the crew owes HQ its latest progress until HQ acknowledges or definitively refuses it.
  After ten unsuccessful attempts, a wake retries every five minutes, even after crew removal or restart.
  Newer progress keeps the original deadline and any unconfirmed start. Without a take number, delivery ends after ten attempts
  because a later update could reach another take.

The crew says once what a run is made of and how each piece stands: its frame's `work` lists the
run's pieces, how many count and how many are done, with the proposed ones counted apart (a run started again also has the pieces the stopped one left open), and each
piece carries its `standing`. The Mate's words, the crew's card, the Crew tab, the sheet, the menu
and Needs you draw these, and none counts the pieces again.

A copy that holds work its writer's removal did not name is kept, and the frame lists it apart from
what the crew waits for, since no crew waits for it. A drop names the files and commits it lets go,
and the crew refuses one when the copy holds anything more, or when the writer is back in it. Git
counts the commits again as the copy goes, so one the row did not name keeps it, and so do commits
git can't count until a drop was told of that. A pool writer's removal asks about unlanded work on a
parked lease too: a lease has ended only where its host answers zcp's inventory and holds nothing.
A host the inventory doesn't name, as of a repository outside HQ, is asked about.

A recovery holds to the container it began in. A deploy puts a new one under the same service, so
each of its scripts checks the container's own mark where it writes, and one overtaken starts again.

A piece is judged by version. The crew numbers a piece's work each time its builder's work is
committed anew, and every way to judge it names one version: `crew_diff` and the sheet's Changes
say which they show, a reviewer's verdict, the lead's and the person's Accept say which they mean,
and the crew refuses one the piece is past, or an Accept that names none, which a page from before
versions sends: it says to reload the page. A new version has no accept: its reviewer is asked again
by the crew itself, and an Accept pressed on the one before never takes it in. Landed code the crew
merges into a piece is not its builder's work and keeps the version, so other landings send no
accepted piece round again. A builder with no check has versions all the same.

The crew frame says whether Accept can take the piece at its current version and why it waits.
The crew checks again on the press. Once only the shared Draft holds it, the crew remembers
who pressed Accept and lands that version for them when it can. An accepted piece that came back
from its landing, or waits for a reader again, is offered to accept anew. If another git step held the
index, the crew waits for a fresh press even when the run would land the piece automatically.

The crew wakes its lead, one turn at a time, for what is its to do. A finished piece, a question, a
stopped piece, word a crewmate sends it and all planned work landed each wake a free lead at once,
because each comes once, from somebody's work. A wake that can repeat with nothing done between
waits two minutes from the last one: a turn that was cut or gave no verdict, and a run that stands
with nothing planned or nothing moving. Thirty wakes in a row with no piece done and no word of a
person's end them.

- After a restart, the crew finds a landing by its `Crew-Assignment` trailer in the base branch's
  first-parent history. If the base is absent or gone, it checks HEAD and every local branch except
  the builders' copies. A copy follows its landing and may retain it after the person deletes the branch.

- The crew derives its phase from the run, its pending pushes and the next start. It keeps the ended run beside a later start.
  Only `none` and `up-next` leave the working turn closed. The frame sets `open` for `starting`, `running`, `paused`,
  `wrapping-up` and `paused-wrapping-up`. During the final pushes, the run reads `finishing` or, after a pause, `paused`.
  A refused push leaves the run open. Delivery of the report and the conversation that ships the work still delay the next crew.
- A run keeps its Board task only on proof: HQ's own brief to the crew, or the take the conversation it starts from
  holds then. The number on the press proves nothing. HQ's stop of one take leaves a run of another take at work.
- Up next also holds its Draft. Up next and setup hold a Board task as waiting. A started run works it.
  A stopped start keeps its Board claim while the crew owes its first word. A proposal stays claimed through a stopped run.
  A Mate update waits for operations and the engine to drain.
- A run's end asks for its idle pool copies back, and its report waits for those answers, at most two minutes from the end.
  The report goes once and names the work each kept copy holds; a return with no answer by then is said as unheard. The
  deadline is stored, so a restart neither extends it nor sends a second report, and the next crew waits throughout.
- Only the conversation that got the report can ask for a kept copy back again, with `crew_return_copy`, by the return
  that kept it. The crew then asks as it always does: a copy with work saved nowhere else stays. A removed builder's
  copy is the person's to drop.

The crew owns the record of what its lead landed. Its end receipt names one Draft per integration
host once each branch head contains the piece's landings on that host. A run in no Draft lands on
a dev service's checked-out main, which nothing may push; before it reports, the crew pushes that
head to a branch of its own and names that branch, so shipping never moves the dev service the
Mate's crews build on. Builders' pool trees each land on their own tree, so their landings meet
only on a branch of the origin: the run's Draft, or in no Draft that same branch of its own, which
each landing goes to at once and the other pool trees follow; the run ships from there and names it
once. That head stays on the dev service's main until the next run on main starts,
which first brings each dev service's checked-out main and each pool tree to the origin's main, judged against every
branch of the origin (a fetch zcp relays): commits a branch of the origin holds leave it, so no run builds on work shipped but not merged,
and one holding commits no branch holds refuses the start until they ship, never dropping them.
The move waits for that start, never the finish, since the Mate describes the shipped Draft on
the dev service as the run left it. The Mate's conversation uses those hosts, branches and heads to describe
the Drafts through zcp. HQ owns each Draft's standing and the author's Accept.
