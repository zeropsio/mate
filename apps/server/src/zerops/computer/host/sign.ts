// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalTimers:off
/**
 * The sign on this computer that a Mate can use it, with Stop: in the Mac's menu bar, beside the
 * clock on Windows, and as the command `mate-connector` on Linux, where desktops share no such place.
 * There is one for all projects. Each project's program writes what its line says (`sign.json`) and does
 * what the person pressed (`pressed.json`); whichever of them has the lock shows the sign, which itself
 * only draws the words it is given and says what was pressed.
 *
 * @module computer/host/sign
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import type {
  ZeropsComputerDoor,
  ZeropsComputerLevel,
  ZeropsComputerLoan,
  ZeropsComputerSystem,
} from "@t3tools/contracts";

import { doorWhy } from "@t3tools/shared/computerDoorWords";

import { parsed, wordsOf } from "./before.ts";
import { whenOf } from "./loan.ts";
import { toolsIn } from "./macTools.ts";
import { connectedIn, markIn, programRuns, runningPid } from "./service.ts";
import { addressOf } from "./update.ts";
import { macPicture } from "./signIcon.ts";
import { WINDOWS_SIGN } from "./signWindows.ts";

/**
 * What a person can press there. `go-on` names the Stop it ends, as the page's does, and `lends` where the
 * loan was over beside it. `heard`: they read that a computer from before loans stays lent always.
 */
export type PressedHere =
  | { readonly act: "stop" }
  | { readonly act: "end-runs" }
  | { readonly act: "go-on"; readonly stopped: number; readonly lends?: true }
  | {
      readonly act: "let-in";
      readonly random: string;
      readonly lends?: true;
      /** It was them, from another computer of theirs, which is asked about no more. */
      readonly device?: true;
    }
  | { readonly act: "lend" }
  | { readonly act: "see-entries"; readonly page: string }
  | { readonly act: "heard" };

/** One Mate's part of the sign, in words ready to show. */
export interface SignPart {
  readonly who: string;
  readonly title: string;
  readonly line: string;
  /** All it says under its title, for what draws more than the one `line`; none from a program from before loans. */
  readonly lines?: ReadonlyArray<string>;
  /** It waits for the person's yes, so the sign itself looks different. */
  readonly closed?: true;
  readonly presses: ReadonlyArray<{ readonly label: string; readonly pressed: PressedHere }>;
}

export interface SignFacts {
  readonly who: string;
  readonly system: ZeropsComputerSystem;
  readonly level: ZeropsComputerLevel;
  readonly apps: boolean;
  readonly stopped: number | undefined;
  readonly door?: ZeropsComputerDoor;
  readonly loan: ZeropsComputerLoan;
  /** What goes on here, by its label and when it began, an app it uses among it. */
  readonly doing: ReadonlyArray<{ readonly label: string; readonly startedAt: number }>;
  /** The web page of who came into the Mate's server. */
  readonly entries?: string;
  /** The browser of theirs that gave the Mate work last. */
  readonly gave?: { readonly from: string; readonly at: number } | undefined;
  /** The computer could not save that it was lent again. */
  readonly unlent?: boolean;
  readonly now: number;
  /** Why its Mate does not reach it now, where the person can do something about it. */
  readonly away?: string | undefined;
}

const HERE = { mac: "this Mac", windows: "this PC", linux: "this computer" } as const;
/** What a Stop leaves going, as the page says it. */
const STAYS = {
  mac: " Apps it opened stay open.",
  windows: " What it left in the background may still run.",
  linux: "",
} as const;
const CHECKS_WORDS = "Checking who came into its server.";
const LONGEST = 60;
const short = (words: string): string => {
  const one = words.replace(/\s+/g, " ").trim();
  return one.length > LONGEST ? `${one.slice(0, LONGEST - 1)}…` : one;
};
const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
/** More than these would push the presses away. */
const MOST_DOING = 3;
const doingLines = (doing: SignFacts["doing"], now: number): ReadonlyArray<string> => [
  ...doing
    .slice(0, MOST_DOING)
    .map(({ label, startedAt }) => `Now: ${short(label)}, since ${whenOf(startedAt, now)}`),
  ...(doing.length > MOST_DOING ? [`and ${doing.length - MOST_DOING} more`] : []),
];
/** How long it may, in the words of the page. */
export const lentWords = (
  loan: ZeropsComputerLoan,
  system: ZeropsComputerSystem,
  now: number,
): ReadonlyArray<string> =>
  loan.before
    ? [
        `Always, as before: nobody asked you for how long yet.`,
        `To lend ${HERE[system]} for one piece of work, copy a new line in Mate.`,
      ]
    : loan.kind === "always"
      ? ["Always, until you stop it"]
      : [`For this work, until ${whenOf(loan.until ?? now, now)} at the latest`];

export const signPart = ({
  who,
  system,
  level,
  apps,
  stopped,
  door,
  loan,
  doing,
  entries,
  gave,
  unlent = false,
  now,
  away,
}: SignFacts): SignPart => {
  // The project tells two Mates of one name apart; once is enough.
  const name = who.replace(/ \(project .*\)$/u, "");
  const over = loan.over;
  const since = over ? ` since ${whenOf(over, now)}` : "";
  const failed = unlent
    ? [
        `${sentence(HERE[system])} couldn't save that, so it is still not lent. Its disk may be full.`,
      ]
    : [];
  const endRuns =
    doing.length === 0
      ? []
      : [{ label: "Stop what runs now", pressed: { act: "end-runs" } as const }];
  const stop = { label: `Stop ${name} here`, pressed: { act: "stop" } } as const;
  const lends = over === undefined ? {} : { lends: true as const };
  const letIn =
    door?.inForce && door.asked
      ? ({ act: "let-in", random: door.asked.random, ...lends } as const)
      : undefined;
  if (door?.inForce && door.state !== "open") {
    const checks = door.state === "judging" || door.state === "asking";
    const lines =
      door.state === "cannot"
        ? [door.words ?? CHECKS_WORDS]
        : checks
          ? [CHECKS_WORDS]
          : [
              doorWhy(door.reasons, { mate: name, now, clock: "24-hour" }),
              `${sentence(name)} works without ${HERE[system]} until you let it in.`,
            ];
    return {
      who,
      title: `${sentence(name)} can't use ${HERE[system]}${checks ? " for a moment" : ""}`,
      line: lines[0]!,
      lines: [
        ...lines,
        ...(stopped === undefined ? [] : ["You stopped it too."]),
        ...(over === undefined ? [] : [`Also no longer lent${since}.`]),
        ...doingLines(doing, now),
        ...failed,
      ],
      ...(checks ? {} : { closed: true as const }),
      presses: [
        ...(letIn ? [{ label: `Let ${name} in`, pressed: letIn }] : []),
        ...(letIn && door.asked?.device
          ? [
              {
                label: "It was me: don't ask about that computer again",
                pressed: { act: "let-in", random: letIn.random, device: true } as const,
              },
            ]
          : []),
        ...(checks || entries === undefined
          ? []
          : [
              { label: "See who came in", pressed: { act: "see-entries", page: entries } as const },
            ]),
        ...endRuns,
        ...(stopped === undefined ? [stop] : []),
      ],
    };
  }
  if (stopped !== undefined) {
    const line =
      doing.length > 0
        ? "What it started here is still ending."
        : `Nothing new starts here. What it changed or sent stays.${STAYS[system]}`;
    return {
      who,
      title: `${sentence(who)}: stopped at ${whenOf(stopped, now)}`,
      line,
      lines: [line, ...(over === undefined ? [] : [`Also no longer lent${since}.`]), ...failed],
      presses: [
        {
          label: `Let ${name} go on`,
          pressed: letIn ?? { act: "go-on", stopped, ...lends },
        },
      ],
    };
  }
  if (over !== undefined) {
    const line = "Nothing new starts here until you lend it again. It stays connected.";
    return {
      who,
      title: `${sentence(HERE[system])} is no longer lent to ${who}${since}`,
      line,
      lines: [...doingLines(doing, now), line, ...failed],
      presses: [{ label: "Lend it again", pressed: { act: "lend" } }, ...endRuns, stop],
    };
  }
  const title = {
    before: `${who} can run programs on ${HERE[system]}, from its own folder`,
    files: `${who} can only exchange files with ${HERE[system]}`,
    programs: `${who} can use ${HERE[system]}'s programs, files and accounts`,
  }[level];
  return {
    who,
    title: sentence(level === "programs" && apps ? `${title}, and its apps` : title),
    // All that an older connector shows of it, where that one has the sign.
    line: [
      doing.length === 0
        ? (away ?? "Nothing running.")
        : doing.length === 1
          ? `Now: ${short(doing[0]!.label)}.`
          : `${doing.length} things running.`,
      ...(loan.kind === "work" ? [`${lentWords(loan, system, now)[0]}.`] : []),
    ].join(" "),
    lines: [
      ...(doing.length === 0 ? [away ?? "Nothing running."] : doingLines(doing, now)),
      ...(gave ? [`Last work from ${short(gave.from)}, ${whenOf(gave.at, now)}`] : []),
      ...lentWords(loan, system, now),
    ],
    presses: [
      ...(loan.before ? [{ label: "Keep it always", pressed: { act: "heard" } as const }] : []),
      ...endRuns,
      stop,
    ],
  };
};

/** Who came into the server of the Mate in `project`: a page of its settings on the web. */
export const entriesAt = (project: string, from: string | undefined): string =>
  `${addressOf(from) ?? addressOf(undefined) ?? ""}/mate/${encodeURIComponent(project)}?see=entries`;

const partFile = (root: string) => NodePath.join(root, "sign.json");
const pressedFile = (root: string) => NodePath.join(root, "pressed.json");
/** Whole or not at all: another process reads it meanwhile. */
const put = (file: string, value: unknown) => {
  const next = `${file}.${process.pid}`;
  NodeFS.writeFileSync(next, JSON.stringify(value), { mode: 0o600 });
  NodeFS.renameSync(next, file);
};
const read = <A>(file: string): A | undefined => parsed(wordsOf(file)) as A | undefined;

export const writePart = (root: string, part: SignPart): void => put(partFile(root), part);
export const press = (root: string, pressed: PressedHere): void => {
  // That they were told is no press: it takes no place of one the program has not read yet.
  if (pressed.act === "heard" && NodeFS.existsSync(pressedFile(root))) return;
  put(pressedFile(root), pressed);
};

const isPressed = (value: unknown): value is PressedHere => {
  const { act, stopped, random } = (value ?? {}) as {
    act?: unknown;
    stopped?: unknown;
    random?: unknown;
  };
  return (
    ["stop", "end-runs", "lend", "see-entries", "heard"].includes(String(act)) ||
    (act === "let-in" && typeof random === "string") ||
    (act === "go-on" && typeof stopped === "number")
  );
};
/** What was pressed since the last look, once. */
export const takePressed = (root: string): (PressedHere & { readonly at: number }) | undefined => {
  const file = pressedFile(root);
  if (!NodeFS.existsSync(file)) return undefined;
  let words: string;
  let mtimeMs: number;
  try {
    ({ mtimeMs } = NodeFS.statSync(file));
    words = NodeFS.readFileSync(file, "utf8");
  } catch {
    // Held by another program for a moment: it waits for the next look, a Stop too.
    return undefined;
  }
  NodeFS.rmSync(file, { force: true });
  const pressed = parsed(words);
  return isPressed(pressed)
    ? { ...pressed, at: Math.min(Math.floor(mtimeMs), Date.now()) }
    : undefined;
};

/** The Mates whose program runs on this computer now, by their folders. */
export const partsIn = (
  folder: string,
  own?: string,
): ReadonlyArray<SignPart & { readonly root: string }> =>
  connectedIn(folder).flatMap((project) => {
    const root = NodePath.join(folder, project);
    const part = root === own || programRuns(root) ? read<SignPart>(partFile(root)) : undefined;
    return part === undefined ? [] : [{ ...part, root }];
  });

const SAID_WAIT_MS = 5_000;

/**
 * The command on this computer: says what each Mate may do here and has running, and stops one or
 * lets it go on. `who` is needed only where there are several.
 */
export const here = async (folder: string, words: ReadonlyArray<string>): Promise<number> => {
  const [act = "", ...rest] = words;
  const who = rest.join(" ").toLowerCase();
  const all = partsIn(folder);
  const id = (part: (typeof all)[number]) => NodePath.basename(part.root);
  /** What names this one alone in a terminal: its project where two are called the same or a shell reads the name. */
  const named = (part: (typeof all)[number]) =>
    /[^\p{L}\p{N} ()._-]/u.test(part.who) ||
    all.some((one) => one !== part && one.who.toLowerCase() === part.who.toLowerCase())
      ? id(part)
      : `'${part.who}'`;
  if (!["", "stop", "go-on", "let-in", "lend"].includes(act)) {
    console.error("mate-connector                shows what your Mate may do here and has running");
    console.error("mate-connector stop [Mate]    stops it here");
    console.error("mate-connector let-in [Mate]  lets it in again");
    console.error("mate-connector go-on [Mate]   lets it go on");
    console.error("mate-connector lend [Mate]    lends it this computer again");
    return 64;
  }
  const meant = all.filter(
    (part) => who === "" || part.who.toLowerCase() === who || id(part).toLowerCase() === who,
  );
  if (meant.length === 0) {
    console.error(
      all.length === 0
        ? "No Mate's connector runs on this computer now."
        : `There is no such Mate here. There is: ${all.map((part) => part.who).join(", ")}.`,
    );
    return 1;
  }
  // Stop takes from all; what gives back is said for one.
  const gives = act === "let-in" || act === "go-on" || act === "lend";
  const means = ({ pressed }: SignPart["presses"][number]) =>
    pressed.act === act ||
    (act === "go-on" && pressed.act === "let-in") ||
    (act === "lend" && "lends" in pressed && pressed.lends === true);
  const waiting = gives ? meant.filter(({ presses }) => presses.some(means)) : [];
  if (waiting.length > 1) {
    console.error(
      act === "lend"
        ? "There is more than one to lend it to again. Say which one:"
        : "More than one is stopped here. Say which one goes on:",
    );
    for (const part of waiting) console.error(`  mate-connector ${act} ${named(part)}`);
    return 64;
  }
  let left = 0;
  for (const part of waiting.length === 1 ? waiting : meant) {
    const pressed = part.presses.find(means)?.pressed;
    if (pressed !== undefined) press(part.root, pressed);
    let now: SignPart = part;
    for (
      const since = Date.now();
      pressed !== undefined &&
      now.presses.some((one) => JSON.stringify(one.pressed) === JSON.stringify(pressed));
    ) {
      if (Date.now() - since > SAID_WAIT_MS) {
        left = 1;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      now = read<SignPart>(partFile(part.root)) ?? part;
    }
    console.log([now.title, ...(now.lines ?? [now.line])].join("\n  "));
    const to = all.length > 1 ? ` ${named(part)}` : "";
    for (const { pressed } of now.presses) {
      if (pressed.act === "let-in" && !pressed.device)
        console.log(`  To let it in: mate-connector let-in${to}`);
      if (pressed.act === "see-entries") console.log(`  Who came in: ${pressed.page}`);
      if (pressed.act === "go-on") console.log(`  To let it go on: mate-connector go-on${to}`);
      if (pressed.act === "lend") console.log(`  To lend it again: mate-connector lend${to}`);
      // They read it now, and are told no second time.
      if (pressed.act === "heard" && act === "") press(part.root, pressed);
    }
  }
  if (left > 0) console.error("The connector did not answer, so this may not have changed.");
  return left;
};

/** Takes the sign for this program, unless another one that lives has it. */
export const takeSign = (folder: string): boolean => {
  const file = NodePath.join(folder, "sign.lock");
  const mine = `${file}.${process.pid}`;
  NodeFS.writeFileSync(mine, `${process.pid} ${Date.now()}`);
  try {
    const stood = NodeFS.existsSync(file);
    const holder = markIn(file).pid;
    // Its number may be another program's by now: only a Mate's own program here holds it.
    const lives = connectedIn(folder).some(
      (project) => runningPid(NodePath.join(folder, project, "run.pid")) === holder,
    );
    // Where none stood, one there now is another's, taken this moment.
    if (stood && !lives) NodeFS.rmSync(file, { force: true });
    // Fails where another took it: a link never writes over what stands there.
    NodeFS.linkSync(mine, file);
    return true;
  } catch {
    return false;
  } finally {
    NodeFS.rmSync(mine, { force: true });
  }
};

/** A menu is as wide as its longest line: a longer sentence goes over more of them. */
const MENU_LINE = 56;
const wrapped = (line: string): ReadonlyArray<string> =>
  line.match(new RegExp(`\\S.{0,${MENU_LINE - 1}}(?=\\s|$)|\\S+`, "gu")) ?? [line];

/** For the drawing: each line says back what it does, so words that changed meanwhile mix nothing up. */
export const drawn = ({
  title,
  line,
  lines,
  closed,
  presses,
  root,
}: ReturnType<typeof partsIn>[number]) => ({
  title,
  line,
  ...(lines === undefined ? {} : { lines: lines.flatMap(wrapped) }),
  ...(closed ? { closed } : {}),
  presses: presses.map(({ label, pressed }) => ({
    label,
    says: JSON.stringify({ project: NodePath.basename(root), pressed }),
  })),
});

const LOOK_EVERY_MS = 1_000;
/** A sign that cannot show itself, as where nobody is signed in, is tried again after this. */
const AGAIN_MS = 60_000;

const drawer = (system: ZeropsComputerSystem, root: string) =>
  system === "mac"
    ? { file: NodePath.join(toolsIn(root), "sign"), args: [] }
    : {
        file: "powershell.exe",
        args: [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          NodePath.join(root, "sign.ps1"),
        ],
      };

/** Keeps the sign up while this program has it. `opens` is where Mate is on the web. */
export const keepSign = (input: {
  readonly system: ZeropsComputerSystem;
  readonly root: string;
  readonly opens: string;
}): void => {
  const { system, root, opens } = input;
  if (system === "linux") return;
  const folder = NodePath.dirname(root);
  let mine = false;
  let shown = "";
  let startAt = 0;
  let sign: NodeChildProcess.ChildProcessByStdio<NodeStream.Writable, NodeStream.Readable, null>;
  let lives = false;
  const start = () => {
    if (system === "windows") NodeFS.writeFileSync(NodePath.join(root, "sign.ps1"), WINDOWS_SIGN);
    const { file, args } = drawer(system, root);
    startAt = Date.now() + AGAIN_MS;
    shown = "";
    sign = NodeChildProcess.spawn(file, args, {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    lives = true;
    sign.on("error", () => (lives = false));
    sign.on("close", () => (lives = false));
    sign.stdin.on("error", () => {});
    let rest = "";
    sign.stdout.on("data", (bytes: Buffer) => {
      const lines = (rest + bytes.toString("utf8")).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) pressedAt(line.trim());
    });
  };
  const pressedAt = (said: string) => {
    try {
      const { project, pressed } = JSON.parse(said) as { project: string; pressed: PressedHere };
      if (connectedIn(folder).includes(project)) press(NodePath.join(folder, project), pressed);
    } catch (error) {
      console.error(error);
    }
  };
  setInterval(() => {
    try {
      mine ||= takeSign(folder);
      if (!mine) return;
      if (!lives && Date.now() >= startAt) start();
      const mates = partsIn(folder, root).map(drawn);
      const picture = macPicture(mates.some((one) => one.closed));
      const now = JSON.stringify({ mates, opens, ...(system === "mac" ? { picture } : {}) });
      if (!lives || now === shown) return;
      shown = now;
      sign.stdin.write(`${now}\n`);
    } catch (error) {
      console.error(error);
    }
  }, LOOK_EVERY_MS).unref();
};
