/**
 * The words of the `computer` command.
 *
 * @module computer/command
 */
export type ComputerCommand =
  | { readonly _tag: "help" }
  | { readonly _tag: "status"; readonly json: boolean }
  | { readonly _tag: "copy" }
  | { readonly _tag: "get"; readonly from: string; readonly to: string | undefined }
  | { readonly _tag: "list"; readonly path: string; readonly after: string }
  | { readonly _tag: "run"; readonly line: string; readonly label: string | undefined }
  | { readonly _tag: "runs" }
  | { readonly _tag: "wait"; readonly id: string }
  | { readonly _tag: "stop"; readonly id: string }
  | { readonly _tag: "open"; readonly app: string }
  | { readonly _tag: "device"; readonly words: ReadonlyArray<string> }
  | { readonly _tag: "screenshot"; readonly out: string | undefined }
  | { readonly _tag: "forget" }
  | { readonly _tag: "setup"; readonly system: "mac" | "windows" | "linux" }
  | { readonly _tag: "attach"; readonly hello: string }
  | { readonly _tag: "usage"; readonly message: string };

const usage = (message: string): ComputerCommand => ({ _tag: "usage", message });

/** A command, and the computer it is for where the caller named one. */
export interface ComputerCall {
  readonly on: string | undefined;
  readonly command: ComputerCommand;
}

/**
 * `--on` stands right after the first word, before anything of the command's own: a run's line and an
 * app command's flags are the computer's. `run` takes `--as` there too, which names it for the person.
 */
export const parseComputerCall = (args: ReadonlyArray<string>): ComputerCall => {
  const [word, ...rest] = args;
  let on: string | undefined;
  let label: string | undefined;
  const options = new Set(word === "run" ? ["--on", "--as"] : ["--on"]);
  while (options.has(rest[0] ?? "")) {
    const [option, value] = rest.splice(0, 2);
    if (value === undefined) {
      return {
        on,
        command: usage(
          `${option} takes ${option === "--on" ? "a computer's name" : "a few words"}.`,
        ),
      };
    }
    if (option === "--on") on = value;
    else label = value;
  }
  return { on, command: parseCommand(word, rest, label) };
};

const parseCommand = (
  word: string | undefined,
  rest: ReadonlyArray<string>,
  label: string | undefined,
): ComputerCommand => {
  const [first, second] = rest;
  switch (word) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      return { _tag: "help" };
    case "status":
      return { _tag: "status", json: rest.includes("--json") };
    case "run":
      // One shell line, as ssh would take it.
      return rest.join(" ").trim() === ""
        ? usage('computer run needs a command: computer run --as "Building the app" npm run build')
        : { _tag: "run", line: rest.join(" ").trim(), label };
    case "copy":
    case "runs":
    case "forget":
      return rest.length === 0 ? { _tag: word } : usage(`computer ${word} takes no arguments.`);
    case "get":
      return first === undefined || rest.length > 2
        ? usage("computer get takes a path there, and where to put it here.")
        : { _tag: "get", from: first, to: second };
    case "list":
      return rest.length > 2
        ? usage("computer list takes one folder there, and the name to read on after.")
        : { _tag: "list", path: first ?? "", after: second ?? "" };
    case "wait":
    case "stop":
      return first === undefined || rest.length > 1
        ? usage(`computer ${word} takes a run's id (computer runs).`)
        : { _tag: word, id: first };
    case "open":
      return first === undefined || rest.length > 1
        ? usage("computer open takes one app: a .app in the copy, a bundle id or a name.")
        : { _tag: "open", app: first };
    case "device":
      // Without a step the Mac itself says which there are.
      return { _tag: "device", words: rest.length === 0 ? ["help"] : rest };
    case "screenshot":
      return rest.length > 1
        ? usage("computer screenshot takes at most one output path.")
        : { _tag: "screenshot", out: first };
    case "setup":
      return first === "mac" || first === "windows" || first === "linux"
        ? { _tag: "setup", system: first }
        : usage("computer setup takes mac, windows or linux.");
    case "attach":
      return { _tag: "attach", hello: first ?? "" };
    default:
      return usage(`Unknown command: computer ${word}. Run computer help.`);
  }
};

export const COMPUTER_HELP = `computer - work on the person's own computers: a Mac, a Windows PC or a Linux machine.

  computer status            Which are connected, which system each is, and what is allowed.
  computer copy              Copy the current directory there (honours .gitignore). What was built
                             or made there stays.
  computer run <command>     Run a shell command in that copy (PowerShell on Windows). It goes on if
                             the connection drops, and this waits for it. --as "<a few words>"
                             before the command names it for the person, who sees it and can stop it.
  computer get <path> [to]   Bring a file or a folder back from there.
  computer list [folder]     What the Mate's folder there holds: also what the person put in for you.
                             Give computer get the path as it stands there, in quotes: a bare name
                             is looked for in the copy first.
  computer runs              What runs there now. computer wait <id> reads on, computer stop <id> ends it.
                             What a run leaves going behind it stays in that list until it ends or is
                             stopped, and an update of the connector waits for it; on Windows it is
                             not listed. Keep a server as a run of its own.

  With more than one connected, each command says which it is for, right after its first word:
  computer run --on "Studio PC" --as "Building for Windows" <command>
  Where two have one name, --on takes the start of the id that computer status shows.

  The person chose what you may do there, and computer status says it. Where they let you only
  exchange files, copy, get and list work and the rest is refused with 77: do not try again and do
  not work around it. If the work needs more, tell them what for; they allow it at that computer.
  Where they lent you the computer's power, what you run is held in a closed space: the Mate's folder,
  the processor and the graphics card, and the internet. The person's files, apps, windows, clipboard,
  sign-ins, local ports and home network are not in it, and no command gets to them: say so when asked
  for one, and do not try another way. The computer's own programs are not in it either. There:
  - mate-get compiler (git, cc, make, python3; 2.6 GB), mate-get browser (chrome, without a window),
    mate-get blender. node and npm are there. Other programs: download them into "$MATE_TOOLS" and
    put a link or a script in "$MATE_TOOLS/bin", which is on the PATH; brew and sudo do not work.
  - An app the person has: they copy it into the Mate's folder in Finder, which takes no more disk,
    then mate-get app <path of the .app>.
  - A server listens on 127.0.0.1 and one of the ports in $MATE_PORTS ($PORT is the first); others are refused.
  - The internet goes through the proxy in http_proxy; a program that does not read it has none.
  - Render in Blender with blender --background; look at a page with chrome --screenshot=<file> <address>.
  - computer open, device and screenshot are not there. Bring results back with computer get.

  Where they let you use its programs, what you run runs as them, with their files and accounts. Work
  in the Mate's folder, leave their other files as they are, and ask before anything that sends, buys,
  publishes or deletes in their name. That folder is no lock on their other files: never promise that
  they are out of reach. On a computer connected before they could choose, a path outside the folder
  may be refused. Renders, builds and a headless browser need no more permission. There:
  - Chrome: --headless=new --no-sandbox --mute-audio --use-mock-keychain --password-store=basic
    (Playwright passes all but --mute-audio by itself). On Windows name whole paths to it. A page that locks the mouse moves the
    person's own pointer: replace requestPointerLock in the page first.
  - Swift: swift build --disable-sandbox.

  A Mac asks its person the first time a command needs their Documents, Desktop or Downloads, and the
  command waits for them: say that you wait. Refused there, ask them; it is theirs to change in System Settings.

  On a Mac, once the person allowed it in Your computers:
  computer open <app>        Open an app behind the person's windows and show it live in their side
                             panel: a .app in the copy (build/Counter.app), a bundle id or a name.
  computer device <steps>    See and operate an app, several steps in one command, joined by then:
                             computer device open "Google Chrome" https://example.com then snapshot -i
                             computer device fill @e5 "Hello" then key enter then screenshot
                             It stops at the first step that fails and says which and why.
                             computer device help lists the steps: press, type, fill, key (also
                             shortcuts, and keys held for a game), scroll, read, wait, windows.
                             Looking works any time, also while the person works. Clicking, typing
                             and opening a page in their browser waits while they use the Mac
                             (exit 75), until they say you may go on: ask them right away, and take
                             that word with your tool use_their_computer_now.
  computer screenshot [to]   A picture of the open app's window; silent, any time.
  An opened app is the person's own, with their files and accounts. Before each piece of work in an
  app, tell the person which app and what for, and ask them.

  The person can stop you on a computer. What ran there ends with 130 and is not finished, whatever
  it printed (on Windows, what a run left in the background may go on); everything else is refused with 77 until they let you go on in Your computers. Do not
  try again, and do not work around it: ask them.

  computer forget            End the connection and remove it from there; the files stay.`;
