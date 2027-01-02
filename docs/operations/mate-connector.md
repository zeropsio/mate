# Zerops Mate Connector

The app a Mac shows for the program that connects a person's computer to a Mate
([`connector/`](../../apps/server/src/zerops/computer/connector/)). It is built by hand on a Mac and committed,
because a Mate's container cannot build it.

- **It is signed with a certificate of our own**, always the same one, so macOS keeps what a person allowed when the app
  is updated. `connector/build.sh` writes `connector.tgz` and needs that key: `MATE_CONNECTOR_KEY` names the folder
  with it, outside the repository and never in CI. Without the key nothing is built. Build it when the app itself has
  to change; what the program does changes in `host/`.
- **A Mac takes only an app we signed** (`host/macApp.ts`), from the Mate it is connected to. What a person allowed is
  taken back only where macOS would not know the new app for the one before it: an app from before the certificate, or
  another certificate. The page then says why the Mac asks once more, until it is allowed.
- **Stop Sharing in the Mac's menu bar is a no to all of it**: it turns seeing and using apps off and ends what goes on
  in them, until the person turns it on again, which asks them on the Mac. The no holds first, and only then is anything
  written or told. The yes is part of `allowed.json` (`host/allowed.ts`). If
  the disk refuses the no, the page says so and the program tries again every minute. Apps that do not start on
  an allowed Mac (`app-hands` did not start) are such a no too: a Mac never turns them on unasked after
  the page said off.
- **A Mac has one app and one service**, however many projects it is connected to. macOS starts the app, the app
  starts the keeper (`host/keeper.ts`, in `~/.zerops-mate/computer/keeper`), and that keeps a program running for each
  project. Every project brings its own copy of both as it updates, and the newest stays: `build.sh` stamps the app
  with its time, `KEEPER_VERSION` in `host/service.ts` numbers the keeper. A newer keeper waits for the next sign-in;
  a newer app restarts with it whatever every Mate runs on that Mac, so it waits until none runs anything there.
- **Build the tools** (`connector/build-tools.sh` writes `tools.tgz`) when one of them
  changes. They are signed with the same key. They lie beside the app and run under its permission, so a new build asks
  nobody. One of them, `Zerops Mate` (`own.c`), does the
  opposite: it starts what the Mate runs (`computer run`) without that permission, so only `computer device` sees
  the screen and other apps. macOS shows that name when it asks for the person's Documents, Desktop or Downloads.
- **Node.js with the permission takes no debugger.** Whatever starts one passes `NO_DEBUGGER` (`host/confine.ts`), and on
  a Mac the sandbox lets a command signal only what it started itself.
- **The connector carries its own way to its Mate** (`host/way.ts`): a small program (`apps/computer-tunnel`,
  WireGuard with a network of its own inside the process) that ssh starts as its `ProxyCommand`. The computer's network,
  its other VPN and the other projects never meet it, it asks for no administrator's password, and nothing has to be
  installed beside it. It ends with its ssh; the connector's own waiting and trying again is what brings it back.
- **Its key is that connection's own.** The computer makes it, the private half never leaves it and stands in a file only
  its person reads, never in an argument or a log. There is one for each project on a computer, made once and gone only
  with the connector itself, so ending the connection takes away that key and no other.
- **The person lets a computer in, no Mate can** (`ZeropsComputerEntry.ts`). The line carries a word of the page's, shown
  15 minutes and good for 30. The computer asks with it and shows a code made of its key (`computerKeyWord`); the page
  shows who asks, with the same code, and the press adds the key to the project from the person's own session, which
  Zerops takes only after they confirmed it is them. The words lie in the Mate's memory: after its restart the page has
  a new line. An address stays the same for as long as the key is listed.
- **What the person decided about a key is one file** (`computers/keys/`, `computer/entry.ts`): let in, by whom, or taken
  back. The Mate writes it before Zerops gets the key, and only Zerops' list says whether the key is there; a computer is
  in when both say so. Not mine, Remove, Forget and a hand-over all end the key there, and the Mate takes it off Zerops
  for as long as the file says so. Such a key asks again only with a line pasted after that, and it comes in only by the
  person's new yes. **A Mate in a new container has lost these files**, as it has its computers: they are
  turned away until their line is pasted again, and a key taken back moments before, while Zerops did not answer, stays
  in the project's VPN until somebody removes it in Zerops.
- Beside `computers/`, `computer-addresses.json` lists the private addresses unique to computers that the person let in
  and Zerops lists. The container's watcher in `zeropsio/mate-loader` holds a connection
  from those addresses back for 30 seconds. The link that came up proves it the person's own; for one that never came up
  the Mate's server reads Zerops' list anew and proves it where the address still belongs to a key let in. What nobody
  proves is told as an entry.
  If the file is absent, every connection counts. A key removed in Zerops by hand, not here, leaves it with the Mate's
  next read of the list, within the hour.
- **A computer connected over the computer's VPN stays on it** until its person presses Switch in the page. It takes the new way only once that reached the Mate, so a failed one leaves the connection and what the
  Mate may do as they were.
- **A pasted line waits first and asks last** (`connect` in `host/main.ts`). A computer that is not connected is let in
  in the page; then the terminal says what the Mate may do there and what ends, and only Return writes anything: the
  whole choice in place of any left before, the way and the program, at once and without asking anybody, so the last
  Return holds. Turned away meanwhile (Remove, Forget), the connector learns it from its Mate and removes itself, and
  the terminal says so. One that is away and has to be let in again starts clean, whether its person took it
  away or the Mate is in a new container: the Mate says so to the line, which takes the old connection and all it allowed
  off the computer before its question. The page says for as long as the computer is not here
  that the last step is Return there. **On a connected computer a line only changes what the Mate may do, and for how long**: it
  waits for nobody and leaves the way alone. Such a computer moves only by Switch.
- **The way is one file** (`way/way.json`) with one writer (`take` in `host/way.ts`): what Zerops says to this key, and
  the Mate's address outside the project, which the computer asks when the project no longer lets it in. That is how one
  forgotten while it was off learns it and removes itself.
- **The connector is published as one version**: the program and its tunnel for each kind of computer
  (`scripts/release-connector.ts`). Every green commit of main whose connector is another than the live one makes the next
  pre-release `connector-vX.Y.Z` in CI, and get.zerops.io serves it as `mate-connector`
  (`packages/shared/src/connectorReleases.ts`). The web release waits until get.zerops.io serves the connector for that commit
  so the page offers only lines the connector understands. No built file is committed. The program names the digests
  of its own tunnels, so what fits together stays together, and `latest.json` names the program's.
- **WireGuard and its network are ours to keep safe**, since they are inside our program. The daily dependency audit runs
  `scripts/check-connector-advisories.ts`: govulncheck over the tunnel for macOS, Linux and Windows, so only what it
  really calls counts, and a find opens an issue. Raise the named version in `apps/computer-tunnel/go.mod`, or
  `GO_VERSION` in `scripts/lib/computer-tunnel.ts`; landing that publishes it, and each computer takes it within an
  hour, once nothing runs, is open or is being copied there.
- **Only the connector goes through that way.** It reaches one address, the Mate's; the person's own programs reach
  none of the project's services by it. That stays the Zerops VPN's work.
- **The person chooses what the Mate may do, and their computer keeps the choice** (`host/allowed.ts`): exchange files,
  use programs, files and accounts, and on a Mac see and use apps. The choice lies beside the settings, outside the
  Mate's folder, and the program reads it before each run, open and press. A garbled or missing yes is a no.
- **More is allowed only with Return in that computer's own terminal** (`host/connect.ts`), and the yes is kept with who and
  when. Less, a shorter loan, and Stop come from anywhere: the page, the sign, the terminal. There a line that
  connects always ends with the question, and one on a connected computer asks when it gives more or ends something.
  Lowering ends what runs first.
- **A computer is lent for this work or always** (`host/loan.ts`). The line carries what the person chose; one without
  it asks in the terminal. _This work_ ends two hours after the Mate's last work there, a day after the yes at the
  latest, sleep included. The computer counts it and notes the last work in `loan-used.json`, one for each project;
  where the clock was moved, the sooner end holds. An unreadable choice counts as over. The first work of a loan does
  not begin where it can't be noted.
- **What was said is the state: one file, `allowed.json`**, with the level, apps, the yes and the loan, replaced whole by
  one rename. **One writes it at a time.** The running program reads it at its start and from then on alone writes it,
  from what it holds in memory: less from the page or the sign holds there at once. Where the disk refuses it, the program puts
  an empty `allowed.lacks` beside the file and empties the file. Either one is enough, and a full disk or a program that
  holds the file open leaves at least one: the next start says files only and lends nothing. Lending again then lends
  the files; more needs a yes in the terminal, and the page says so. The next save that succeeds takes the mark away. It
  writes its Stop as well, so it starts again stopped.
- **A line in the terminal writes only once the program has ended** (`host/line.ts`). Its question shows the whole state
  Return sets: what the Mate may do, apps, and for how long. After Return it holds `line.pid`, ends the program and reads
  once more: where something else holds now than it showed, or the last change could not be saved, it says so and asks
  again. A program that does not end leaves everything as it was, and the terminal says so. One that starts while a line
  writes ends at once, and what keeps it running tries again. So a line that sets anything ends what runs, as its question
  says; lending again at the sign or by `mate-connector lend` ends nothing.
- **What came before `allowed.json`.** A computer from before goes by its older files until anything is chosen there;
  the first `allowed.json` ends them. An older connector started after that finds none of them and exchanges files
  only; once it ran, the newer one starts with nothing lent, for a person could only take away there.
- **The end of a loan takes away only the right to begin**, at the same door as Stop. What runs finishes and its result
  waits there; the connection, its key and its place in the list stay. Lending again is done at that computer: its sign,
  `mate-connector lend`, or a line from the page. The Mate can only make a loan shorter (`lend-less`).
- **A computer connected before the choice of how long is lent always**, and its page and sign say so.
- **Files only is a border**: nothing of the Mate's runs there, so nothing has to be held in. The program takes and gives
  plain files of one folder and refuses everything else with 409, which the Mate's `computer` turns into exit 77.
- **Programs, files and accounts is no sandbox**, and the page, the question and the Mate's instructions say so. What the
  Mate runs starts in `~/ZeropsMate/<project>` as the person, on every system. What a run left behind may go on after a
  lowering, and a computer where a Mate ran programs before is told so.
- **Seeing and using apps stands on macOS's own two permissions** for our signed app, given in System Settings.
- **A computer connected before the choice stays as it was** (level `before`, held in its folder by bubblewrap or
  the Mac's sandbox where that works) until its person pastes a line with a choice.
- **The program comes from get.zerops.io, never from the Mate.** The setup scripts fetch it, and it fetches its next version itself, hourly and when a Mate offers another;
  bytes a Mate hands over are thrown away. An update waits until nothing runs, is open or is being copied. If
  get.zerops.io does not answer, the connector goes on with what it has; only a first setup says so. A connector from
  before the choice takes one program from its Mate, which then fetches the published one. One that still looks at
  `/computer/program.mjs` on the web finds a published one there (`scripts/connector-old-address.ts`).
- **The sign** (`host/sign.ts`, its picture `host/signIcon.ts`) stands in the Mac's menu bar and beside the clock on Windows, one for all projects: what each Mate
  may do and until when, what runs, Stop, "Let … go on" and lending again. Windows may keep it under the arrow. Linux has no such place, so
  `mate-connector` in a terminal says and does the same.
- **An opened app is the person's own**, with their files and accounts. A run without a window goes on beside
  their work.
- **Looking waits for nobody; clicking, typing and opening a page waits for the person.** While they use the Mac the Mate's hands wait,
  until the person's own word lets them go on: a yes in a message of theirs, which the Mate's server
  finds there itself and which lets that conversation alone, or the button on the page, which lets every one. The hands
  ask this themselves, right before each key and click, and nothing else decides it: the Mate's server and
  `host/goAhead.ts` only carry the word and its end to them. An end counts, and leaves the page, once they said they go by it.
  Every touch that is not one of their own events is the person's. A word holds until the turn it was written into ends, a press until the Mate has left the apps there alone for ten minutes. It
  is seen on the page, and ends there, when they say so, with Stop, and with Stop Sharing. The computer keeps it for 90 seconds at a time.
- **The Mate's hands in an app are a program of our own** (`connector/app-hands.swift`): keys go to that app alone, behind
  the person's windows, and a text is read back before it counts as typed. A shortcut and a click at a point need the
  app in front for a moment; it gives the front back.
- **Only the Mate's owner writes to it and has its terminal**, but whoever enters its server through Zerops reaches the
  computer from there. Read only on the project keeps people out of the server, but not the organization's Owners and
  Admins, nor anybody with a VPN key made before: Zerops keeps such a key open until it is deleted. An entry with one closes the
  computer like any other; no role is read for it. The page says all three where a computer is connected.
- **A computer answers its Mate's own service**: what the agent, its crew and the owner's terminal in Mate run. At the
  computer's socket the Mate asks the system which unit the caller runs in (`computer/ownWork.ts`) and refuses any
  other, and one it cannot tell, with "not this Mate's own work" (403, exit 77). An operator's command through HQ runs
  in a unit of its own (`setApart.ts`) and does not run where it cannot (`not_set_apart`). It is a
  rule between honest programs, not a lock.
- **A connected computer is its person's.** The Mate's record of it names the owner who connected it. The pass that ends
  the personal sign-ins of an owner who left (`ZeropsOffboarding.ts`), or everyone's in a project that moved to another organization, forgets their computers too, on both sides; a
  computer that is away is let go when it comes back. A record that names nobody is not judged: that computer stays
  until the person ends its connection.
- **An end is said, never guessed.** Forgetting a computer leaves `computers/<id>.ended` beside the records, and only
  that has it remove itself. A Mate in a new container has no records and no such file: its computers wait, and the
  person pastes the line again. The record goes even when a full disk takes no such file: shut out comes first.
- **A pasted line holds until the Mate kept the computer.** The Mate's first question over the link (`attach.ts`) says so;
  a link cut before it asks for the same again (`host/link.ts`).
- **A copy never costs a person their work.** Files wait in `.zerops-copies` until all came. What was changed or made on
  the computer in their way is moved to `Changed here/<folder> <time>` in the Mate's folder, and the Mate is told. What
  stands in the way is taken out of it first and looked at there, and nothing is put over a file (`whole.ts`). A copy
  whose place changed after it was planned replaces nothing and asks for another. `computer get` leaves a file saved in
  the Mate meanwhile and puts the computer's beside it. A link the computer's system refuses to make (Windows makes one only
  for an administrator or a developer) is named to the Mate and tried again with the next copy. A file cut or rewritten while it is read fails the transfer; one that only grew comes as long as it was.
- **A folder of the Mate has a copy of its own** on each computer. The first to use a name has it; another folder of that name gets a
  short id after it (`copyName.ts`).
- **An app that runs is quit only when the Mate opened it itself**, from a build in its folder, and nobody took it over.
  It is asked to quit as by its own Quit: one that asks about unsaved work stays, and the Mate is told.
- **Stop holds until its person ends it.** The computer keeps it, in a file `stopped` of its own beside the settings
  (`host/stop.ts`), so a restart, an update and the line pasted again change nothing. Letting the Mate go on names the
  Stop the person saw, so an old page never ends a newer one. Work taken before a Stop is asked again right before it
  acts, and never resumes after it. A stopped run ends with 130. A run is over when nothing of its
  process group goes on, also what it left in the background: until then it is among what runs, an update and the line
  pasted again wait for it, the tab says so, and Stop ends it. Its result is there as soon as the run itself ended. A
  start after a crash finds it by its group and start time; its result is then lost, and whoever waits is told. What moved
  out of the group is not followed, on Windows nothing left behind is, and an opened app stays open. A copy stopped while it takes its place
  leaves a part of it there, and the list of what it brought says which. A connector from before Stop has its runs ended
  one by one, then updates, and only then is the Stop confirmed.
- **What the Mate runs keeps back while somebody is at the computer** (`host/beside.ts`): macOS's background class,
  taken off again five minutes after their last touch; a low priority on Windows and Linux.
- **What a finished run said stays** in the program's `runs` for its next start, for 30 days. If the disk takes no more of
  it, the run goes on, its reader is told that the rest is lost, and its end is known until the program starts again.
- **The person sees and presses one thing.** The tab shows a window only while it is open, on this desktop or another, and the Mate works
  with its app, and a press goes into that window or nowhere (`host/window.ts`, `host/apps.ts`). Each picture names
  its window (`connector/window-stream.swift`), so of two in the very same spot a press never goes into the other one.
- **On Windows** the Run key holds one value per project, `io.zerops.mate.computer.<project>`. It opens the
  `Zerops Mate Connector.lnk` in the project's folder, so the Startup list shows that name; a connection from before
  gets it when its program updates.
- **What the missing Apple certificate costs.** An app downloaded in a browser is refused by Gatekeeper; the line the
  person pastes in a terminal is not. Login Items calls the item one of an unidentified developer.

## The day the certificate comes

An Apple Developer ID tells people whose app it is, and Gatekeeper takes it. What a person allowed it does not keep
better than our own certificate does, and changing to it asks everybody once more: macOS knows the app by the
certificate. So change once, together with step 2.

1. In `connector/build.sh` sign with `Developer ID Application` and `--timestamp` in place of our certificate, notarize
   the app (`xcrun notarytool submit --wait`) and staple the answer (`xcrun stapler staple`). The key stays in the
   Mac's keychain, never in the repository. Sign the programs of `build-tools.sh` the same way.
2. In the same build put Node.js, the program and the tools inside the app, and have `launcher.c` check the app's seal and
   start only those. An update then replaces the whole app.
3. In `host/macApp.ts` put the new rule in place of `OUR_CERTIFICATE`. `placeApp` then finds by itself that the app
   before is another one to macOS, takes the old answers back once, and the page says why the Mac asks.
4. Prove it on a Mac with Gatekeeper on: a new connection, one signed with our own certificate that updates and is asked
   once, and a second build that is asked nothing.
