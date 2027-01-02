# How a conversation reads

The conversation is the Mate's one place for a person's work: what they asked, what the Mate did,
what it left and what waits on them. This page is the behaviour contract a change to the chat's
derivations keeps. Each rule below states what a person sees, why, and the test sentence that
holds it (`CS`, a case title in `apps/web/src/components/chat`, `PJ` one in
`packages/client-runtime/src/data/projections`; `node scripts/check-sentences.ts list <unit>`
prints them). Where an older rule and a newer
one disagree, the newer one holds, so the newest come first. A change alters a row here only
where a test sentence names that row, and updates the row in the same commit.

## Where the rows come from

- An engine conversation's rows come from its engine records: the runs, their items and their
  requests. Cards are grouped by the records' card derivation (`engineRunCards`), never by
  timing guesses.
- A Mate's conversation, a crewmate's and a task's read by one grammar; they differ only in what
  is attached to them (crew runs, Board tasks, changes).

## Rules, newest first

- Where a conversation stands is the engine's one answer, the same in the menu, the open conversation
  and the Mate's own row: one kind, one label, one run, and Stop only where the engine offers it. It
  is read whole from the record that names the newer turn; HQ's word of the same conversation never
  overrides it, and HQ adds only the Mate's other conversations. A Mate too old to give it keeps the
  older reading. _Why:_ after a Stop the menu went on offering one, for a run already over.
  A message refused over whose login the agent runs on leaves the row at rest: only its card says it.
  _Held by:_ PJ-STANDS, PJ-STANDS-REFUSED, PJ-STANDS-NEWER, PJ-STANDS-HQ, W14.3.
- What a person drew on a picture goes with it: an upload belongs to the file it was made of, so a
  picture edited in another tab uploads again; one edited after Send, or back in the composer after
  a refusal, stays there; one left before its copy was made gets it from the next composer.
  _Why:_ The agent got the picture without the marks, or the marks were cleared with what was sent.
  _Held by:_ CDS-OTHERTAB-PICTURE, CS-EDITED-WHILE-UPLOADING, RP-WORDS-TAKENUP, CS-LEFTPREPARING.
- A slash command reaches the agent alone: the brief for an agent that takes over and a note of lost
  work wait for the message after it (`hearsWhere`). _Why:_ words before it make it ordinary words,
  so Compact context after a switch started work. _Held by:_ ED-COMMAND-BRIEF, ED-COMMAND-NOTE.
- Messages said in one turn keep each picture and file by its own words: joined, or said again before
  a new one, they are numbered on through the turn (`joinedMessages`). A label in the words a brief
  quotes names no picture of the message after it. _Why:_ every message counts its pictures from one.
  _Held by:_ SH-JOIN-MESSAGES, ED-JOINED-PICTURES, ED-PRESS-PICTURES, RS-BRIEF-PICTURES.
- A question whose answer the agent did not take before its session ended is asked again on its card,
  and the turn waits for it. _Why:_ The card read as answered while the agent went on without it.
  _Held by:_ ED-ANSWERCUT-ASKS
- A plan an agent writes with its own plan tool is its message: it stands in the conversation whole
  and once, where it was proposed, before the words the agent closes with and whatever step follows
  it. The person answers in the conversation; there is no approve button, and the next message runs
  outside the agent's plan mode, so "do it" is done. It is written for the person in the
  conversation: another Mate that asked, or a comment on a change, is answered with the agent's last
  message alone, and the agent is told so. A subagent's plan goes to the agent that started it.
  _Why:_ The agent ended with "the plan is in the plan tool for your review" and no plan stood
  anywhere (12-29).
  _Held by:_ PU-PLAN, PU-CLAUDEPLAN, PA-CODEXPLAN, ES-PLAN, CS-PLAN, RS-MESSAGE-PLAN
- A usage limit's row stays whole whatever else is asked of the person: a Board proposal, a value to
  give, code to keep, a question, a helper's request. It says when the limit resets and offers
  Continue, and Continue on another agent where one is signed in; a message the limit holds says
  when it goes. Neither press answers, closes or waits for what is asked. The Mate's row in the menu
  says what is asked first.
  _Why:_ With a Board question open, the row said only that the Mate had hit the limit and its
  message only Queued, so the person had to answer something unrelated to go on (12-24).
  _Held by:_ PJ-LIMITASK, PJ-ASK-OVER-LIMIT, ED-CONTINUE-UNDER-ASK
- Messages waiting at a usage limit go by themselves, each once and in order, when another account
  is signed in and has answered; a crewmate's held turn does too. The same account goes on at its
  reset, or when the person presses Continue. A limit met before anyone had read which account it
  was is tried once more on the first answer that names one. A message sent with another agent
  picked goes to that agent now, after what waits. Whoever sent a message stays its sender: their
  right to the agent is judged as it goes. Claude and Codex name the account that is signed in, and
  a login that changes has its account read at once, never answered from what the former one said. A
  Codex session keeps the account it started with, so one still open from the account that met the
  limit closes first. A login that names no account (OpenCode, Antigravity, Grok, Claude on
  Bedrock, Codex on an API key or a cloud sign-in) waits for the reset or the press.
  _Why:_ After a restart the kept answer named no account, so a limit met then held its messages
  until the reset, though the person had signed in with an account that works (12-24).
  _Held by:_ ED56, ED113, ED-LIMIT-UNNAMED, ED-LIMIT-PICKED, ED-LIMIT-PICKED-BEFORE, ED-LIMIT-OLD-SESSION, ED-KEPT-LOGIN,
  US-CODEX-ACCOUNT, US-NEWLOGIN, BOOT-USAGECREW, PU-LOGIN-KEPT, CD-USEDUPLIFTED
- A message a person sent is answered, or the conversation says that it may not have arrived and
  offers Try again. It counts as read once the Mate shows anything of it: words, a thought, a step,
  an ask. Cut by a restart before that (a sign-in to another account and an update restart the Mate
  too), it goes again by itself, first in line, with its words, files and mode, and its sender's
  right to the agent is judged anew. One whose turn met a usage limit before that goes again the
  same way when the limit lifts, before what was sent since. One sent during work that its session's
  end left unread waits as **Queued** and gets a turn of its own; the turn it was sent into draws it
  no more, and that turn's work goes on after it, or in its turn where a crash broke the work off.
  It goes before a message sent after it that has not reached the agent yet, also one that waits
  only for the new session.
  A turn the person stopped sends nothing again, nor does a session that dies after their Stop: the
  message is theirs to take back. After three
  restarts in a row it goes no more: its run broke off, and Try again says its words and files with
  the press. A session whose process died is not tried again by itself, for the same reason.
  _Why:_ A message queued at a usage limit went out as the login was changed, the restart took it
  from the agent's memory, and it read as sent and was never answered (12-24).
  _Held by:_ ED-UNHEARD-LOGIN, ED-UNHEARD-LIMIT, ED-UNHEARD-WROTE, ED-UNHEARD-ORDER,
  ED-UNHEARD-RESUME-CUT, ED-UNHEARD-ADMITTED, ED-UNHEARD-THIRD, ED-PRESS-CARRIES,
  ED-UNREAD-SESSION, ED-UNREAD-TAKEN-LATE, ED-UNREAD-WORK-GOES-ON, ED-UNREAD-LIMIT-WORK,
  ED-UNREAD-CRASH, ED-UNREAD-STOPPED, ED-UNREAD-STOP-LOST, ED-UNREAD-CORRECTED, PJ-SENT-AGAIN
- What a message needs before its agent hears it is made ready as the person writes. Where the work
  stands is read then, and read again while they write: the message takes a read of the last half
  minute, which says when it was made, and any other message reads its own. _Why:_ zcp's read takes
  half a second to two seconds, and every message waited for it. _Held by:_ RH-AHEAD, RH-AHEADSTALE
- After a pause or a restart the Mate's agent starts as the person begins to write, not once they
  send, so its answer begins as soon as in a conversation just left. Nothing shows the start. A
  start no message came to ends after five minutes; writing on keeps it. It resumes the
  conversation as it stands: a new conversation, a crewmate's, an archived one and one held by a
  usage limit start nothing. _Why:_ The agent's process takes one to three seconds to start, and
  most of that is its own loading. _Held by:_ ED-WRITING, ED-WRITINGIDLE, ED-WRITINGNOT
- Finished work says that it is done and where it is: on main at its address, or in a Draft by its
  card. A turn whose setup stood a repository's main up as it is has no Draft, so its answer says it
  in words and stands on main's tile under the word **Main**, the one **Open app** draws. The tile
  stays under that answer when a later Draft's card draws main beside its copy; a stage that still
  shows zcp's own "not built yet" page is no result and has none. No card says it a second time, and
  a later answer that only checked main adds no second tile.
  _Why:_ Karel 12-22: after a repository was brought in from GitHub nothing said where the code is,
  on main or in a Draft. _Held by:_ ZV-STOOD, ZV-TURNMAIN, PJ-TURNMAIN, MN-ONMAIN
- The setup of a new app that zcp answered before its containers stand is one card. It runs until a
  later answer brings the setup's end, and then says done or failed on the line where it began.
  _Why:_ Karel 12-24: the agent writes the app while Zerops makes the containers, so the end comes
  with another call. _Held by:_ ZM-SETUPEND
- When the turn that waits for such a setup ends or is stopped with its end untold, the card reads
  what Zerops says of the services being made: running, failed with the reason, and unconfirmed
  once they are made or cannot be read. An end a later turn brings still settles it.
  _Why:_ a card must not run for good when nobody is left to end it. _Held by:_ ZM-SETUPUNBROUGHT
- On returning after more than 70 minutes to a Claude conversation at three quarters of its
  compaction point or more, the Context pie carries a dot until you open it. Opening clears the
  pie's dot for that conversation and context snapshot in this session. Context still opens with the
  hint and Summarise, with a reason when Summarise is unavailable; the hint names the cost (the next
  message reads every token again at full price) and the loss (a summary may drop details), and the
  same dot (tone and size) stands beside "Summarise before going on?" for as long as the hint
  stands, so the person sees what the pie's dot meant. The trigger is the pie and the share alone
  ("44%"), without the word Context; its name is the aria-label, and the popover keeps the heading
  "Context used". Context names where compaction happens ("Mate compacts from" three quarters of the
  point, "Claude compacts at" the point) and "Change when it compacts" opens the provider's settings. _Why:_ Reading a suggestion once is enough to clear its mark. You can
  decide to summarise later. _Held by:_ CS-CONTEXT-SEEN
- A press is never dead. A change's Accept, Merge, Ask and Try again, on its card, its folded row,
  its sheet and Needs you act on the one answer that draws them. While the change's record is
  still being read or lags behind Work, a press shows on its way at once. When the record arrives,
  the press goes if still offered. Otherwise it says why.
  A release needs a slide on the plan the person sees, since it can create paid services.
  While the plan is being read, the slide stays held and remembers no press. If the request,
  plan hash or missing vault values change, the handle returns to the start.
  While HQ compares the change with a main that just moved it offers no Accept or Merge: a press
  made then waits for that and goes, or says it is still being compared.
  Held for any other reason (HQ away, no account connection yet, not offered, the release's gate),
  it is drawn held and says nothing until pressed; pressed, it says why, for as long as the hold
  lasts, or until HQ offers the act again. Only a press already on its way stands disabled, and a second release is never sent while
  one is. The record read again as the change moves holds nothing: the press is pinned to the
  revision it was made on, and HQ refuses one the change moved under. Every press has one visible
  outcome: on its way, done, refused with HQ's reason, unconfirmed, or why it did not go. A press
  never opens the sheet instead, and a request HQ accepted is never said as failed. _Why:_ Presses
  did nothing, or only opened the sheet, while the record was still read; Accept pressed twice right
  after a hand-over did nothing at all. An accepted request read "HQ could not complete the request."
  Each time the record was read again, "Reconnecting to HQ…" flashed under the steps, pushing them down. _Held by:_ WSA-PRESSREADY, WSA-PRESSONITSWAY, WSA-PRESSASKAGAIN,
  WSA-PRESSSETTLING, WSA-PRESSAWAITSRECORD, WSA-PRESSAWAITED, WSA-PRESSJUDGED, WSA-PRESSHELDSAYS,
  WSA-PRESSHELDSTANDS, WSA-PRESSSAID, PJ-CHANGENEWER, CDS-RELEASE-WAITS, CDS-RELEASE-SLIDE, CDS-RELEASE-ONCE
- Whether a release is on its way, on the change card, the Board, the project page and the release
  sheet, is HQ's word alone: its release offer's and Work's `inFlight` and its production rollout.
  The web keeps no copy of it from its own request's receipt, nor infers it from what production's
  services are read to run, so a release HQ ended never reads Releasing, and what waits is offered
  to release again. A release's sheet lists HQ's record of that release, its version and its
  changes, nothing joined from current Work. A release card HQ has not answered for yet offers
  nothing and says nothing: never a waiting Review release, and a release HQ calls live is live on
  the card before production's jobs date its end, and it says a release goes live only while HQ's
  rollout carries it. Between a Release press and HQ's word, the press's own outcome says it is on
  its way, until HQ publishes it or refuses. _Why:_ A finished release read Releasing for half an
  hour and its card offered a greyed Review release: an accepted receipt held the release in the web
  until an app update cleared it, and a replayed receipt put it back; a fresh project page said
  v0.1.1 goes live minutes after HQ said it went live; Release v0.1.0's sheet listed the changes
  waiting now, #8 and #6, as what went out; an ended release card flashed Reading what waits for
  production with a greyed Review release on a cold load. _Held by:_ PJ51, PJ-HQ-LIVE, ZV-PRESS-GAP,
  RV-RECORDED, MN-ENDED-UNREAD, MN-LIVE-UNENDED, MN-ROLLOUT-WORD
- A settled card whose lines are not loaded yet stands after the card before it, in its runs' order,
  never by its clock. _Why:_ A wake that only ran commands lost its card on a reload. _Held by:_
  CS-UNLOADED-CARD
- A sent message's card stands under it from the send. Until its engine takes the run up, the card's
  row says the engine's first step, as the admitted run says next, so its words only go forward;
  also before the conversation's record has come. _Why:_ The message rose, then the card came a
  second later and moved the conversation a second time. _Held by:_ CS-FIRST-STEP
- The composer stays Sending until the run is at work, never Send in between. The session moves with
  the Mate's side alone. _Why:_ Send, Sending, Send, Stop flickered within 0.3 s, and the
  conversation read as not working for that gap. _Held by:_ client-runtime tests
- A run woken by its own background command says what woke it, inside the woken card only: the work
  the engine recorded as ending before the agent took the turn up (`trigger.wokenBy`), never what
  ended near it by the clock. A run recorded before the engine kept it says nothing of what woke it.
  _Why:_ The woken card opened on the Mate reading a job's output as if nobody had started it; a
  wake quoted a task done hours before and a dozen messages back. _Held by:_ CS-WOKEN-CARD,
  CS-WOKE-QUOTE, ED-WOKEN-BY, PU-WOKEN-BY
- Every crew card has the conversation's one anatomy. _Why:_ One element keeps its look and place
  for its whole life. _Held by:_ crew card tests
- A run's worked line says nothing of its workflow calls: they are the Mate's bookkeeping, and a
  run's summary names none of their actions. _Why:_ "the workflow checked" named plumbing, not an
  act of the Mate's. _Held by:_ CS37
- Whether a conversation's run is at work has one answer: its turn runs, or what it started runs on
  after it, and no Stop is in force. It is never at work while it waits on the person, is queued,
  paused, failed or over. What holds a Draft's Accept reads more rows than that: the next rule.
  _Why:_ Three places said it three ways. _Held by:_ PJ307, CS33, CS36
- A Draft's card holds while its Mate is at work on it: no Accept, nobody's turn. Its Mate is at
  work on it only while the server says its conversation's runs at work are about it
  (`ConversationRowState.about`, on a working, queued, waiting or paused row: the run on, one
  waiting on the person included, each whose subagents still work or whose finished background work the
  agent's own turn is due on (a command the Mate itself left running as its turn ended holds nothing
  while it runs: the turn's end is the agent's word that it is done), and each a wake other than a usage wake due now goes on from; about what their
  delivered aimed messages and notices name, the Draft the wake that queued it names (a merged
  Draft's wake), what the run each joins or continues was about (not when the agent's own turn joins
  only the latest run that ran), for a message Claude took into the turn a steer into another
  run opened, filed under that run, what that run was about, and each Draft a call of their own took
  the copy of, one it held already included, or handed over; HQ names the Draft of a copy's branch,
  and while it is silent a copy names none), or a crew's run works on it: its card
  says its Mate is changing it, with no ask press. While a usage limit pauses the conversation,
  whatever its row's state, the row's `pause` says what the runs waiting it out are about: each its
  usage wake will resume (`usageWakeResumes`: never in an archived conversation or a crewmate's
  chat, nor once a person message sent since runs instead) and each message queued meanwhile. Such a
  Draft holds the same way, its card saying it waits until its Mate resumes, and when while that
  time is ahead. A copy of the Draft a conversation holds says nothing: a Mate keeps the copies of
  several Drafts while it works on one, so its agent takes a Draft's copy again before it goes on
  with it. None holds once HQ no longer lists it open. A run's Draft is
  named with its application: a run about one application's Draft never holds another's that a Mate
  moved between them holds under the same number; a crew's run names its Draft by number alone, read
  in the application being read. Nothing else names a Draft, and a turn's head never names a Draft
  for its copy alone. A turn's head names, while it works or waits on the person, what its own runs
  are about of that; once over, what its runs were about and each Draft it or its subagents pushed to,
  handed over or were refused on; a Draft merged meanwhile stays on it. A press that goes on with a
  run that broke off joins it, or is refused when a run already went on with it or newer work came
  after. _Why:_ A Draft stood Ready to accept while its Mate was already retrying it; a free message
  about something else named an open Draft on its head and held that Draft's Accept; a Draft nobody
  worked on waited for its Mate whenever the Mate worked, for the copy it kept; a command Finn left running in
  the background held Draft #1's Accept and read as Finn working after he said it was ready; a rework that outlived its
  Mate's move to another application held that application's Draft of the same number. _Held by:_
  PJ307, PJ-ATWORKROW, PJ-ATWORKOPEN, PJ-ATWORKQUEUED, PJ-ATWORKPAUSED,
  PJ-ATWORKWAITING, WSA-WAITSRESUME, WSA-RESUMEPAST, WSA-WAITSASK, WSA-PAUSEDASK,
  RS-ROWPAUSED, RS-PAUSEDNEWER, RS-PAUSEQUEUED, RS-PAUSEBUILD, RS-PAUSEBOOT, RS-PAUSEUNDERASK,
  RS-ROWWAITING, RS-ABOUT, ED-ABOUTAPP, ES-ABOUT-BARE, RS-ABOUTATWORK, RS-ABOUTDUE, RS-ABOUTWAKE,
  RS-ROWQUEUED, ED-FILEDINTO, RS-RESULTLATE, ED-RUNABOUT, ED-ABOUTJOINS, ED-OWNFILED,
  ED-ABOUTREFUSED, ED-CONTINUES, ED-CONTINUESONCE, ES-RUN-ABOUT, ES-ABOUT-REFUSED, PJ-CARDDRAFTS,
  CS-HEADATWORK, CS-HEADWAITING, CS-HEADMERGED, MN-HEADKNOWN, WSA-KNOWNONLY, WSA-APPDRAFT,
  MN-HEADAPP, ED-WAKEABOUT, RH-MERGEDABOUT, ED-CALLNAMED, LB-DRAFTCOPY, LB-DRAFTCALL
- A refused call is no alarm while its run works; it turns red only once the run ended and nothing
  undid it. A release offered mid-run stands only once that run stops working. _Why:_ A refusal the
  Mate was already acting on read as an alarm. _Held by:_ CS33, CS36
- A run's background jobs stand once, on the command that sent them; after a turn the tray stands
  only for subagents. _Why:_ Each job was said three times. _Held by:_ CS34, CS35
- A run's thoughts stand under their name, Working notes. _Why:_ Thoughts read as the answer. _Held
  by:_ run card tests
- One change card per application and number, from request to Live, at the turn that last left its
  Draft, never earlier than its task's brief. It folds once its person sends a later prompt. _Why:_ A card stood above
  the words explaining it, or under work three days old. _Held by:_ CS8, CS13, CS28-CS32
- Subagents: one tray, from one turn-bounded roster before and after the answer. A subagent record opens
  at its call's group, a subagent's subagent stands under its parent, and a subagent's record is live
  while it runs, settled once it ended or failed, and stopped once cancelled. _Why:_ The tray, the
  record and the Subagents page each said who waits on what their own way. _Held by:_ CS16-CS18,
  CS22-CS24, CS-HELPER-RECORD
- Loading earlier turns keeps the row being read in place: the first row in sight of the turns read,
  never a line of time or a row kept from earlier turns. Rows read in are placed, never opened as
  arrivals. _Why:_ The reader was thrown 1,100 px, and rows drew over each other. _Held by:_ CS15
- A line of time, a day's or a pause's, stands only before a row it dates. The conversation is dated
  once at its top, and a turn on a later day opens with that day's line. _Why:_ A conversation ended
  in a date line with nothing under it. _Held by:_ CS14, CS-DAY-LINE
- A finished crew run says itself once: its report standing right under its own card is that card's
  one line. A crew's run given a Board task is its own card where it reports. _Why:_ A run said
  Finished and its pieces twice in a row. _Held by:_ CS9, CS11
- A crew run for no Board task stands after the item its conversation drew last when it was started,
  which the Mate names as it takes the start, never placed by a clock; one an older Mate started,
  naming no item, stands at the conversation's end. A builder's own piece stands under the first
  turn its crew's card opened, a handed piece at its card's chapter foot, by the card's task, never
  by a clock. _Why:_ A run the crew's clock dated behind the Mate's stood above the words before its
  start; a piece stood under the next piece's turn. _Held by:_ CS-CREW-RUN-ITEM, CS-PIECE-BY-CARD,
  CD-RUN-ITEM, RS-LAST-DRAWN
- A live crew run's card stands no higher than the conversation's Load earlier line, right under it
  when the item it started at is above the loaded turns; an ended run's card keeps its item's place.
  _Why:_ A live run that started before the loaded turns stood above the line, its Stop out of reach
  (c309d16c36). _Held by:_ CS-LIVEFLOOR
- A message sent while a notice stands at the end arrives at the end, above the notice. _Why:_ The
  message was placed in one frame and the column jumped. _Held by:_ CS12
- A message the engine files under the card it waited behind settles in that card, above that run's
  answer, whether or not the answer's words had begun; it opens no card of its own. _Why:_ On an
  agent that starts writing its answer early the message stood between the two replies, elsewhere
  above both (3b2c243ea8). _Held by:_ CS-TAKENPLACE
- A queued message stands after the working card, once, with Queued and Take it back; the card
  holds no line of it. When its run starts, that run's card follows it: message, its card, next
  message, its card. Queued says what the message waits for, from the engine's record alone: the
  current work, how many messages stand ahead, the crew, a restore, the agent's start. An engine
  that gives no reason gets the plain Queued; a limit is said only where the engine says it holds
  the message. _Why:_ A message in an archived conversation read as behind work that did not run.
  Drawn between the message that started the run and the run's card, it read as out of time order, the work seeming to answer it (the owner, 2026-12-18). Hover or tap on
  Queued says who queued it: the person, or the Mate as another task. Take it back is its author's
  alone, and so is Send again on one not read. _Why:_ Every person who may write was offered it, and
  a colleague's press moved another person's words into the colleague's composer. _Held by:_
  CS-QUEUED-UNREAD, CS-QUEUED-FOLD, CS-DELIVERY-WHY, WR-OWNTAKEBACK, CS-LINE-STATES, CS-LINE-WAITS,
  CS-LINE-RECEIPT, PJ-LINE-WAITS
- The line of a run a person stopped names who pressed Stop, whoever reads it: "stopped by you", by
  their name, or by "a colleague" where no name is known. _Why:_ It read "stopped by you" to
  everybody who may write. _Held by:_ CS-ENDED-ONCE
- Messages queued in a row behind a turn go as one turn. _Why:_ The agent answered the first message
  without having seen the second. _Held by:_ engine tests
- Every ask stays its own row after its turn's answer, in the order asked, open or settled; its card
  says what became of it. _Why:_ Answering a Board, vault or origin ask made it jump and change its
  look. A settled "Where should this go?" says its question and its answer, never where its choices
  stand now. _Why:_ Answered hours before, it told that #42 had merged and read as asking still.
  _Held by:_ ask tests, AK-SETTLED-QUIET
- A conversation whose last turn was HQ's notice of a change and broke off says so only while the
  change needs the Mate: repaired without it, merged or closed, the notice is settled, the menu and
  the open conversation rest, and nothing offers Try again. It is read again as that turn ends and
  as HQ tells of a build, a merge, a change's end or a new link; a Draft's push alone tells nothing. _Why:_ A Mate read "Work stopped" over a clash that zcp had repaired. _Held by:_ RS-REPAIRED,
  TA-REPAIRED, WM-REPAIRED
- A Board task is one card in its conversation: its proposal's once taken there. A board ask draws
  as a card that puts the work on the Board, and its answer keeps the task it put. A task put as
  written keeps a trace card after the item it was put at, never placed by a clock; one an older
  Mate put, naming no item, stands at the conversation's end. _Why:_ The same task showed as two
  differently drawn elements. _Held by:_ CS46-CS50
- A turn is one card: the Mate's line, its answer, what it left. A run at work stands live with its
  working row; one ended after work is a settled card with the answer under it; one that only wrote
  is its worked line over the answer, with no card. _Why:_ Loose parts on the page's ground left
  nobody sure which was the answer. _Held by:_ CS-TURN-CARD
- A person's message stands where its agent took it: taken at once, where it was sent; delivered
  later, at its delivery. _Why:_ Messages stood above answers they never reached. _Held by:_ CS7,
  PJ167, PJ168
- A message sent into a working run (follow-ups set to Steer) is a bubble inside that run's card,
  at the moment it was sent, never a line above the card; the run goes on as one card. _Why:_ A
  message drawn above the card read as answered by work that began before it (z3 b80 R1, R2).
  _Held by:_ CS-QUEUED-LINE, CS7
- Under that bubble one meta line says where it stands, from the engine's record alone: "<Mate>
  reads it after this step" while its step runs, "Read <time>" once the agent's model took it,
  "Sent during work" when the turn ended untold. Only Claude reports taking a message (its command
  lifecycle on the message's own uuid); under every other agent the line says "Sent during work" at
  once, never that it will be read. Hover or tap gives the line's reason in a sentence naming the Mate (#1042).
  _Why:_ "Sent" read as done while the message waited 40 s behind a step; the times had no who.
  _Held by:_ CS-SENT-INTO, CS-DELIVERY-WHY, PJ-LINE-TAKEN, PJ-STEER-TAKEN, ED-STEER-TAKEN, PU-STEER-TAKEN
- A message whose steer did not reach the agent says "Not delivered: <reason>" in the driver's
  words, and one whose send broke off "May not have reached <Mate>"; neither ever reads as waiting
  or sent. Where the Mate holds its words and hands them back, its author may Send again: a new
  message with the same words and pictures, by the offer's way; the first stays with what is known of
  it. The Mate hands them back once, so a press uses the button up. Everywhere else there is none:
  words a composer has or a Try again said, an archived conversation, words the Mate does
  not hold. _Why:_ Words copied from the row left the button standing, and its next press sent them
  twice. A refused message drawn as "reads it after this step" promised a read that never came. The same holds once its turn has ended, for a message Claude itself refuses, and for one
  that opened a card of its own. One on its way as the turn is stopped is not sent again. _Held by:_
  RP-TAKE-SILENT, RP-TAKE-TOGETHER, RPB-AGAIN-OFFER, RPB-AGAIN-TAKEN, RPB-AGAIN-ARCHIVED,
  RPB-AGAIN-HELD, CS-NOT-DELIVERED, CS-RECEIPT-REFUSED, PJ-STEER-REFUSED, ED-STEER-REFUSED-WHY, ED-STEER-LATE,
  ED-STEER-DROPPED, ED-STEER-STOPPED
- A message that meets a turn the agent opened itself enters it once its admission settles. Refused
  or stopped first, its words come back to its sender's composer; refused, it also says "Not
  delivered: <reason>" where it stands, as the turn runs on and nothing else says why. Its turn over
  first, it goes as its sender's next message, at the place it was sent.
  _Why:_ The agent worked on it without knowing its branch, and its refusal was said to nobody.
  _Held by:_ ED-INTURN-READY, ED106, ED-INTURN-MOVES, ED-INTURN-STOPPED, ED-INTURN-STOPPED-REFUSED,
  ED-WORDS-REFUSED, ED-WORDS-INTURN, PJ-WORDSBACK-INTURN-REFUSED, ED-INTURN-ORDER
- A message that goes again by itself changes only the model or mode its person changed at the press,
  and only while the conversation still stands as it showed then. Once out, it ends its composer's
  aim. _Why:_ A late resend put Full access back over a Supervised chosen on another device, and
  "Ask to change it" reached the Mate but not HQ. _Held by:_ CS-LEFTSENDSETTINGS, CS-LEFTQUEUEDTURN,
  CS-AIMLANDS, CS-AIMLANDS-TAKEN
- A message saved over a reload keeps what it is about and the change HQ sends back once it is out: its
  Mate has it, and HQ is told then; it comes back, and it is about that Draft still. A mode picked in
  the composer is dropped once its conversation has it. _Why:_ The Mate got the words and the Draft
  stayed ready to accept; an old pick put Full access back. _Held by:_ CS-AIMRELOAD, CS-SENDBACK,
  CS-PICKTAKEN
- What a person is writing is there after a reload, another page and another conversation, in this
  browser and under their account: a Task in the composer with its title, taker and Urgent, the
  Board's New task, the Draft a message is about, a picture with its crop and the file it was cropped
  from. Sent or cancelled, it goes; what was changed after the press stays. What they said over a
  shared window before a call ended, and no order took, waits in that chat's box unsent. _Why:_ A
  phone that reclaimed the page turned a Task into a message and threw a New task away.
  _Held by:_ CDS-TASKKEPT, CDS-TASKTWOTABS, CDS-NEWTASKSTAYS, CDS-AIMKEPT, CDS-AIMOUT, CDS-AIMTWOTABS,
  CDS-ORIGINALKEPT, PJ-PUTLEFT, CDS-PUTCHANGED, VCH-KEPT, VCH-REMARKSKEPT, VCH-REMARKSCLOSED, VCH-REMARKSOWN
- A message that came back unsent, refused or ended by a Stop, is kept by its Mate and offered to its
  author alone on every device: "Your message came back: Ben stopped Ada", Put it in the box. Only
  the page that itself stopped or sent it fills its own box unasked, while that is empty. Take it
  back, Put it in the box and Send again go one way: the browser remembers the press, asks the Mate,
  and only its yes brings the words into the box, so no words ever leave a box again. A page that
  reloads, or finds the press of a closed one, asks again under the press's own id. The press is
  forgotten once the draft is stored whole with its pictures and files, or once its words were sent
  or thrown away. A Mate that is silent for ten seconds leaves the message and its buttons in place,
  says so, and its late yes brings the words without sending them. _Why:_ Three marks in the
  browser each told a part, and a reload between two of them lost the words or brought them twice.
  _Held by:_ RPB-OFFER, PJ-WORDSBACK-KEPT, RP-TAKE-AGAIN, RP-TAKE-RELOAD, RP-TAKE-LATE, RP-TAKE-REFUSED, RP-TAKE-TWO-WINDOWS, RP-TAKE-UNSTORED,
  RP-TAKE-PICTURE, RP-TAKE-TWO-DEVICES, RP-TAKE-SENT, RP-TAKE-SENT-ASLEEP, RP-TAKE-SILENT, RP-TAKE-TYPED, RP-TAKE-TOGETHER, RP-TAKE-NO-ROOM,
  CDS-OTHERTAB-RETURNED, ED-WORDS-REFUSED, EW-RETURNED
- A Mate that does not keep them: every other message it refuses comes back whole to the composer of
  the browser that sent it, once that composer is empty; several come back together, in their order.
  They aim a composer aimed at none at the Draft all of them named. _Why:_ Of two refused in one step
  the second was nowhere. _Held by:_ RPB-REFUSED-BATCH, RPB-REFUSED-AIM, RP-WORDS-RELOAD,
  RP-WORDS-MANY, PJ-WORDSBACK-WHOLE
- Try again on a refused message says it again in the press's turn, on the Draft it was aimed at: the
  message then stands in the conversation where it was sent and goes back to no composer, and its
  words leave the composer they went back to where the person did not change them, unless that try
  is refused too. _Why:_ It came back as a draft after the agent had answered it, and the
  Draft offered Accept meanwhile. _Held by:_ PJ-WORDSBACK-RETRIED, ED-RETRY-REFUSED-ABOUT,
  RPB-REFUSED-TAKENUP, RP-WORDS-TAKENUP
- A message aimed at a Draft tells its agent which one, after the person's words: sent, queued,
  steered or said again. The conversation shows the aim, not that line, as the person never typed it.
  _Why:_ The aim replaced "Draft #11: " written into the composer, and nothing carried the number:
  a question about #11 was answered about #12. _Held by:_ ED-HEARSAIM, ED-AIMSENT
- A message sent just before a reload is asked about at the Mate by its own id, and the ask closes
  that id. Taken: it is done with. Not taken: its words return to an empty composer, or wait in a
  bubble of their own beside a newer draft, until the person sends them. _Why:_ A guess from the
  loaded history joined taken words into a newer draft, and a late first send reached the agent
  twice. _Held by:_ CS-RELOAD-TAKEN, CS-RELOAD-APART, CS-RELOAD-ALONE, ST-ENDOFSENT, ES-IDCLOSED
- While that is asked, one line says so: the wait's own while the conversation is read, a notice at
  its end once its words stand; the composer says nothing of it. _Why:_ Two sentences told of one
  wait, one cut by the composer and one squeezed onto it. _Held by:_ CS-RELOAD-ONELINE
- Such a bubble goes under the same id from every tab that holds it, so the Mate takes it once, and
  the other tabs let go of it once the conversation has it. _Why:_ Two tabs open on one conversation
  each sent it under an id of its own. _Held by:_ CS-RELOAD-TWOTABS, ST-SENTAGAIN
- A message that goes again after a restart keeps the place where it was first sent: in the
  conversation, the queue and the menu's latest ask. _Why:_ It stood after a message written later.
  _Held by:_ ED-UNREAD-PLACE, ED-UNREAD-FIRST, PJ-SENT-AGAIN-PLACE, RS-ASK-AGAIN
- A message sent into a run the person then stopped before the agent took it is the engine's to
  judge, on a driver that reports pickup (Claude, `steerTaken`): Stop cancels the agent's queued
  messages, and the engine marks each one not taken `unread`. The web draws only that mark: alone
  under the stopped card, "Not read: you stopped <Mate>" to its author who pressed that
  Stop, "Not read: <Mate> was stopped" to everybody else, never joining a later run. Until the next
  run is queued it offers its author Take it back (its words
  back to the composer, `/board` first for a Board message coming back alone into an empty draft,
  so the mark never spreads to other words) and Send again (the same, then
  the composer's own send, so a refusal brings the words back as any send's does; it goes with
  what the Mate should know now, and its words say so); after that it stays as it was, with neither. Its words never
  reach a later agent's brief. An unmarked message (an older record, another agent) follows the
  next rule.
  _Why:_ It read "reads it at its next step" though the Stop had killed the agent with the message
  still queued, so no step ever read it; the web guessing from item order offered actions the
  engine then refused. _Held by:_ CS-STOPPED-UNREAD, PJ-STOPPED-UNREAD, ED-UNREAD-AT-STOP,
  ED-STEER-BOARD
- A message sent during work reads "Read" only from its agent's pickup time (`takenAt`). With
  neither that nor an unread mark it stays where it was sent, "Sent during work", saying it is not
  known whether the Mate read it. _Why:_ What the agent did after it, or a later turn beginning,
  was drawn as the agent having read it, which nothing recorded. _Held by:_ PJ-STEERED-NO-CLAIM,
  CS-RECEIPT-FACT
- If a turn ends by itself before Claude reports taking a steer, the message stays open through runs
  that never start a turn. When Claude reports pickup, the message shows the read time in the turn
  that takes it. If the next turn ends or the session idles out without a report, the message closes
  without a read time. Any other end of the session before that turn sends the message again (the
  first rule): an update waits for the turn to end, so it comes in just this moment. _Why:_ The
  run's end closed the message first, so one the agent read stayed "not reported" for good. A
  refused run closed it too, so a restart left it marked as sent with no turn to answer it.
  _Held by:_ ED-LATE-PICKUP, ED-STEER-CHANCE, ED-STEER-HISTORY, ED-UNREAD-TAKEN-LATE,
  PJ-STEERED-NO-CLAIM
- The agent's reply to a mid-turn message is its next public note after it: the steer note asks
  the agent to answer in words before its next tool call, and nothing enforces it. An agent that
  answers only in thinking shows no reply under the bubble; the run's answer still comes at its end
  (R4; the owner rejected a server check on how an agent answers, #964/#965). _Held by:_ ED-STEER-NOTE
- A message the agent judges a separate task, by queue_after_this, leaves the card: its bubble
  says "Moved to its own task" and its copy waits after the card as Queued, "queued by <Mate>",
  then runs as its own turn (R6). _Why:_ Another task answered inside the running one muddled both.
  _Held by:_ ED-REQUEUE, PJ-MOVED-BY-AGENT, CS-DELIVERY-WHY
- Stop means stop: a queue_after_this arriving after the person stopped the turn is refused, nothing
  runs after the turn, and the message stays in the stopped turn where the person sent it.
  _Why:_ A late move started the moved task after the person had stopped the Mate.
  _Held by:_ ED-REQUEUE-STOPPED
- A closed card keeps each message sent into its run as its open work drew it (the person's bubble,
  where it reached the Mate under it), the moved ones left out, and under each the Mate's words that
  answered it (R5). _Why:_ Folded, the person's own words vanished from the conversation, and a
  question asked while it worked folded away with its answer. _Held by:_ CS-JOINED-LINES,
  CS-JOINED-REPLY
- The engine's own compaction draws no card; its marker stands in the card it joins. _Why:_ An empty
  "worked 36s" stood under the finishing message. _Held by:_ CS-COMPACTION
- A run its person stopped and a run a restart cut end on the stopped face, unfinished. A run cut at
  a usage limit is unfinished on the plain face. A run that never started says so once. Stop on a
  shared card ends the run that works, never a queued message. _Why:_ A refused admission read as
  stopped after 1 s, twice and in red. _Held by:_ CS-STOPPED-FACE, CS-NEVER-STARTED, PJ74, PJ107
- A Stop holds over a usage limit: a run its person asked to stop ends stopped also when the limit
  ends it, and a Stop of work the limit holds ends its wait. Neither goes on at the reset, on
  Continue or in the run that tried it meanwhile. The same holds for a task put back on the Board,
  for work a restart cut, and while the conversation is archived: restored, it rests, and only what
  waits behind it goes. _Why:_ Work a person stopped started again by itself when the limit reset,
  or as its archived conversation was restored. _Held by:_ ED-STOP-MEETS-LIMIT, ED-STOP-HELD,
  ED-STOP-OLDWAKE, ED-RELEASEHELD, ED-STOPPEDSTAYS, ED-STOPPEDBEFORE
- What goes on or waits runs at most with the access its author chose. Another person's wider choice
  counts for what is sent after it; the author's own choice of the same lifts the bound. _Why:_ Work
  a limit cut resumed with the full access a colleague had set meanwhile. _Held by:_ ED-MODEOWN
- A prompt the agent set itself for later runs at most with the access of the turn that set it, by the
  same rule, also when its session is gone. _Why:_ It ran with the full access a colleague had
  chosen since. _Held by:_ ED-WAKEOWN
- A Stop that comes late (the turn just ended, a second press, an old screen) ends only what it
  would have ended in time: the turn its person saw and their own words waiting behind it. A run
  that waits is never the turn a menu row's Stop names. _Why:_ A Stop pressed as a turn ended
  stopped another Mate's message, or another person's, that started right after it. _Held by:_
  ED-STOP-LATE, ED-STOP-TABLE, PJ-ROW-STOP-TURN
- One Stop ends the wait within a minute. If the turn still runs after 45 seconds, the engine
  closes its session. A failed interrupt or a second press starts the close immediately. When the
  minute ends, the engine isolates the session even if the driver never answers. A restart honours
  the Stop before continuing other work. Words sent during Stop wait for their own turn.
  _Held by:_ ED-STOP-BOUND, ED-STOP-FENCE, ED-STOP-UNREACHED, ED-STOP-RESTART, ED-STOP-UNSENT
- An agent can name its thread before it saves the first prompt. If Stop ends that prompt before
  the agent speaks or asks a question or approval, the next session starts on a fresh thread.
  The next ordinary message carries the delivered words and picture references as quoted history.
  The agent must leave the stopped work alone. Only the sender can send uncertain words again.
  _Held by:_ ED-STOP-CONTEXT, RS-STOP-BRIEF
- A turn restarts cut and the Mate does not carry on by itself waits on its card with Continue. A
  Continue taken back, or stopped before the agent had it, leaves the work waiting there still.
  _Why:_ The card said the work went on, though nothing did. _Held by:_ CS-RESTART-WAITS,
  ED-BACK-CONTINUE, ES-BACK-CONTINUE, RS-BACK-LAST
- A message can be taken back until it is sent to the agent, also while its session opens; a Mate
  waiting for its update takes it back too. One joined with another on its way is refused, and says
  so. A message taken back is no work that came after a broken run: Try again stays, and what a
  usage limit or a restart cut still goes on by itself. _Held by:_ ED-BACK-GOESON, ED-BACK-OPENING,
  ED-BACK-RETRY, ED-WITHDRAW
- A turn asleep on a question its person dismissed is ended once it showed nothing for ten minutes
  and somebody else's message waits behind it. The person's own message goes into it at once.
  _Why:_ Another Mate's message waited for ever. _Held by:_ ED-ASLEEP-ENDS, ED-ASLEEP-ASKED,
  ED-ASLEEP-UNREACHED
- A run's clock and its worked line count from its admission. A finished run's name line says what
  its time went to ("worked", "wrote"). _Why:_ Two origins made the clock hold and the worked line
  leave the session opening out. _Held by:_ CS37
- An unanswered send waits as long as its socket holds; after a minute the message says the Mate has
  not confirmed it yet. Cut off, it stays in the conversation and goes again by itself with its own
  ids once the Mate is back; after three tries it stands there with Retry, the same ids kept. The
  tab closed meanwhile, its words are in the composer on the next open unless the Mate has them.
  _Why:_ A cut call returned the words to the composer and the next Send landed them twice.
  _Held by:_ RPB-NO-ANSWER, CS-UNANSWERED-IDS
- One the Mate had taken all along does not go again: it leaves the queue and the next message goes. A
  new conversation's first message goes again from any other chat too, and opens the conversation with
  the model and mode of its press. _Why:_ A second send of a finished turn changed nothing on the Mate
  and the next message waited for good; a first message said it sends itself and never did. _Held by:_
  CS-AGAIN-TAKEN, CS-LEFTFIRST
- A Send pressed while the conversation loads, the link is down or the Mate updates is held: the
  words stay in the composer, Send turns, and it goes once it can; Esc takes it back. _Why:_ The
  press was swallowed and the message never left. The Mate's project arrives apart from its messages,
  and the press waits for it too: pressed between the two it answered "Choose a project first." and
  never went. _Held by:_ CP-PRESS-WAITS, CS-PROJECT-READING
- Words sent from the jump box outlive their tab: closed before the Mate took them, the next open of
  Mate, or a tab open beside it, sends them within a minute of their press and later leaves them in
  that Mate's composer with a notice. Words already on their way are never sent again: the
  conversation is read, and they are kept only where it does not have them. _Why:_ They lived in
  the tab, and a tab closed at "Sending to" lost them; kept beside a message the Mate had taken,
  they stood ready to go twice. _Held by:_ CDS-HELDWORDS-TAB, CDS-HELDWORDS-HAS
- A send asked for from elsewhere (the jump box, a page's Ask) never writes over words typed in that
  composer, nor sends them: it joins them and waits for the person's Send, and a notice says so.
  _Why:_ The jump box's first message replaced a draft. _Held by:_ RP-WORDS-KEPT
