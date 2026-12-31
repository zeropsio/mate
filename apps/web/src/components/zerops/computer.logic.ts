/**
 * What the Your computers tab decides from plain values: which system it offers first, an app's
 * name, which computer it shows, what its person allows and the line that carries it, and what is
 * sent of the person's typing and clicks.
 */
import type {
  ComputerLines,
  ComputerPress,
  ComputerSystem,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";
import { type ZeropsComputerDoorAsked, ZeropsComputerDoorReason } from "@t3tools/contracts";
import { idWhereNamedAlike } from "@t3tools/shared/computerNames";
import { clockWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/**
 * The system the line starts on: the one the person's browser runs on (`navigator.platform`),
 * a Mac where it says neither Windows nor Linux.
 */
export function browserSystem(platform: string): ComputerSystem {
  if (/^win/iu.test(platform)) return "windows";
  if (/linux|x11|cros/iu.test(platform)) return "linux";
  return "mac";
}

/** A bundle id, reversed like a domain: at least three parts, no spaces ("com.apple.Safari"). */
const BUNDLE_ID = /^[\w-]+(?:\.[\w-]+){2,}$/u;

/**
 * An app as a person names it: its path and its `.app` or `.exe` left out, a bundle id's last
 * part with its first letter capitalised.
 */
export function appPlainName(app: string): string {
  const file = app.split(/[\\/]/u).findLast((part) => part !== "") ?? app;
  const name = file.replace(/\.(?:app|exe)$/iu, "");
  if (!BUNDLE_ID.test(name)) return name;
  const last = name.slice(name.lastIndexOf(".") + 1);
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/** A computer's name, with the start of its id where another here has the same name. */
export function computerName(one: ComputerView, all: ReadonlyArray<ComputerView>): string {
  const named = ({ id, computer }: ComputerView) => ({ id, name: computer.name });
  const id = idWhereNamedAlike(named(one), all.map(named));
  return id === undefined ? one.computer.name : `${one.computer.name} (${id})`;
}

/** What a person lets a Mate do on a computer; each holds the ones before it. */
export type ComputerLevel = "files" | "programs" | "apps";

/** The levels a system has: only a Mac lets a Mate see and use apps. */
export const levelsOn = (system: ComputerSystem): ReadonlyArray<ComputerLevel> =>
  system === "mac" ? ["files", "programs", "apps"] : ["files", "programs"];

/** How a computer stands in the page: by its level, or outside them. */
export type ComputerMay = ComputerLevel | "before" | "unknown";

/**
 * What the Mate may do on a computer, as that computer says itself. `before`: connected before anyone
 * was asked. `unknown`: its program says something this page is too old for, so the page claims nothing.
 */
export function computerLevelOf({ level = "before", apps }: ComputerView["computer"]): ComputerMay {
  if (level === "programs") return apps === "none" || apps === "off" ? "programs" : "apps";
  return level === "files" || level === "before" ? level : "unknown";
}

/** How a computer's door stands on the page, by the browser the person holds. */
export type DoorStands =
  | { readonly is: "open" | "checking" }
  /** It can't find out whether anybody came, in its own words. */
  | { readonly is: "cannot"; readonly words: string | undefined }
  | {
      readonly is: "closed";
      /** What a press here says yes to; none where only the computer itself takes it. */
      readonly asked: ZeropsComputerDoorAsked | undefined;
      /** Why, and since which Stop: read from `asked` wherever there is one, so what is read is signed. */
      readonly reasons: ReadonlyArray<ZeropsComputerDoorReason>;
      readonly stopped: number | undefined;
      /** What the yes gives the Mate; nothing without `asked`. */
      readonly gives: DoorGives | undefined;
      /** It takes a yes from a browser, but not from this one. */
      readonly stranger: boolean;
    };

export interface DoorGives {
  readonly level: "files" | "programs" | "apps" | "before";
  readonly keepOpen: boolean;
  readonly howLong: HowLong;
  readonly until: number | undefined;
  /** What it was lent for is over: it is lent anew only there. */
  readonly over: boolean;
}

const readReason = Schema.decodeUnknownOption(ZeropsComputerDoorReason);
const readBareReason = Schema.decodeUnknownOption(
  Schema.Struct({ number: Schema.Number, kind: Schema.String, at: Schema.String }),
);
const readRights = Schema.decodeUnknownOption(
  Schema.Struct({
    level: Schema.Literals(["files", "programs", "before"]),
    apps: Schema.Boolean,
    keepOpen: Schema.Boolean,
  }),
);
const readEnd = Schema.decodeUnknownOption(
  Schema.Struct({
    kind: Schema.Literals(["work", "always"]),
    until: Schema.optional(Schema.Number),
    over: Schema.optional(Schema.Number),
  }),
);

/** All of what a yes would say, for a person to read; nothing where this page can't read all of it. */
export function readAsked(
  asked: ZeropsComputerDoorAsked,
):
  | { readonly reasons: ReadonlyArray<ZeropsComputerDoorReason>; readonly gives: DoorGives }
  | undefined {
  const reasons = asked.reasons.flatMap((reason) => {
    const read = readReason(reason);
    if (Option.isSome(read)) return [read.value];
    // One this page is too old for is told as "something changed", which a known kind would hide.
    const bare = readBareReason(reason);
    return Option.isSome(bare) ? [{ ...bare.value, kind: "unreadable" }] : [];
  });
  const rights = Option.getOrUndefined(readRights(asked.rights));
  const end = Option.getOrUndefined(readEnd(asked.end));
  if (reasons.length !== asked.reasons.length || rights === undefined || end === undefined)
    return undefined;
  return {
    reasons,
    gives: {
      level: rights.level === "programs" && rights.apps ? "apps" : rights.level,
      keepOpen: rights.keepOpen,
      howLong: end.kind,
      until: end.until,
      over: end.over !== undefined,
    },
  };
}

const GIVES: Readonly<Record<DoorGives["level"], string>> = {
  files: "exchange files there",
  programs: "use your programs, files and accounts there",
  apps: "use your programs, files, accounts and apps there",
  before: "use it as before",
};

/** What the yes gives and until when: "Once you let it, Ellis can use your programs, files and accounts there …". */
export function givesWords(
  { level, keepOpen, howLong, until, over }: DoorGives,
  mateName: string,
  now: number,
  clock: HourClock,
): string {
  if (over) return "";
  const end =
    howLong === "always"
      ? "until you stop it"
      : until === undefined
        ? "for this work"
        : `for this work, until ${whenWords(until, now, clock)} at the latest`;
  return `Once you let it, ${mateName} can ${GIVES[level]} ${end}.${keepOpen ? " It stays open when somebody comes in." : ""}`;
}

/** What the update of a connector too old to close waits for. */
export function updateNeededWords(
  { runs, updateWaits }: Pick<ComputerView, "runs" | "updateWaits">,
  called: string,
): string {
  if (updateWaits !== true) return `It updates by itself: ${called} looks for updates every hour.`;
  const [run] = runs;
  return runs.length === 1 && run !== undefined
    ? `It updates by itself as soon as “${run.label}” ends.`
    : "It updates by itself as soon as your Mates have nothing running there.";
}

/** `key` is this browser's own: nothing while it is still read. */
export function doorStandsOf(
  {
    door,
    stopped,
    stoppedHere,
  }: Pick<ComputerView["computer"], "door" | "stopped" | "stoppedHere">,
  key: string | null | undefined,
): DoorStands {
  // A Stop is lifted by the same signed yes, though nothing closed the door itself.
  if (
    door === undefined ||
    !door.inForce ||
    (door.state === "open" && stopped === undefined && (door.asked?.stopped ?? null) === null)
  )
    return { is: "open" };
  if (door.state === "judging" || door.state === "asking") return { is: "checking" };
  if (door.state === "cannot") return { is: "cannot", words: door.words };
  const known = key === undefined || (key !== null && door.knows.includes(key));
  const read = door.asked === undefined || stoppedHere === true ? undefined : readAsked(door.asked);
  const asked = known && read !== undefined ? door.asked : undefined;
  return {
    is: "closed",
    asked,
    reasons: asked === undefined ? door.reasons : read!.reasons,
    stopped: asked === undefined ? stopped : (asked.stopped ?? undefined),
    gives: asked === undefined ? undefined : read!.gives,
    stranger: !known && read !== undefined,
  };
}

/** For how long a person lends a computer: until the Mate's work there is over, or always. */
export type HowLong = "work" | "always";
const HOW_LONG_WORD: Record<HowLong, string> = { work: "for=this-work", always: "for=always" };

/** Where a person's computers close when somebody comes into the Mate's server: who came before now. */
export interface ComputerCloses {
  /** The newest, newest first. */
  readonly came: ReadonlyArray<{
    readonly at: number;
    readonly way: string;
    /** Somebody from Mate's team. */
    readonly team: boolean;
  }>;
  readonly more: boolean;
  /** The person's other browsers, which can give the Mate work without a question. */
  readonly browsers: ReadonlyArray<string>;
}

/** The most the line names: whoever reads it in a terminal is about to press Return. */
const CAME = 3;
const COMES_IN = new Set(["mate_entered", "operator_entry", "diagnostic_session"]);

/** Nothing while the door is not in force there, or not known to be. */
export function closesOf(
  page:
    | {
        readonly entries: ReadonlyArray<{
          readonly at: string;
          readonly action: string;
          readonly way?: string | null | undefined;
        }>;
        readonly next: unknown;
        readonly doorInForce?: boolean | undefined;
      }
    | undefined,
  browsers: ReadonlyArray<string>,
): ComputerCloses | undefined {
  if (page?.doorInForce !== true) return undefined;
  const came = page.entries.filter(({ action }) => COMES_IN.has(action));
  return {
    came: came.slice(0, CAME).map(({ at, way, action }) => ({
      at: Date.parse(at),
      way: way != null && /^[a-z]{1,12}$/u.test(way) ? way : "other",
      team: action !== "mate_entered",
    })),
    more: came.length > CAME || page.next !== null,
    browsers,
  };
}

/** For how long, whether it stays open for whoever comes in, and who came in until now. */
const howLongWord = (howLong: HowLong, keepOpen: boolean, closes: ComputerCloses | undefined) =>
  [
    HOW_LONG_WORD[howLong],
    ...(closes === undefined ? [] : [keepOpen && howLong === "always" ? "open" : "asks"]),
    ...(closes === undefined || closes.came.length === 0
      ? []
      : [
          [
            "came",
            ...closes.came.map(
              ({ at, way, team }) =>
                `${String(Math.floor(at / 1000))}.${way}${team ? ".team" : ""}`,
            ),
            ...(closes.more ? ["more"] : []),
          ].join(":"),
        ]),
  ].join(",");

/** What a person allows, as the line says it to the computer. */
export interface Allowing {
  readonly level?: ComputerLevel | undefined;
  readonly howLong?: HowLong | undefined;
  /** With `always`: also when somebody comes into the Mate's server or changes it. */
  readonly keepOpen?: boolean | undefined;
}

/** When a loan ends or ended: "14:20" today, "tomorrow 14:20", "yesterday 14:20", else with its date. */
export function whenWords(at: number, now: number, clock: HourClock): string {
  const day = 86_400_000;
  const time = clockWords(at, "time", clock);
  if (sameDay(at, now)) return time;
  if (sameDay(at - day, now)) return `tomorrow ${time}`;
  if (sameDay(at + day, now)) return `yesterday ${time}`;
  return clockWords(at, "dayTime", clock);
}

/** Where the connecting line comes from and whose Mate it is for. */
export interface LineFrom {
  /** Where this page itself was loaded from: the program on the computer comes from there too. */
  readonly origin: string;
  /** The project the page stands on, as HQ names it. */
  readonly projectId: string | undefined;
  readonly mateName: string;
  readonly projectName?: string | undefined;
  /** The Mate's own address, where a computer asks to be let in. */
  readonly mateAddress?: string | undefined;
  readonly closes?: ComputerCloses | undefined;
}

/** A Mate's own line, of which only the project and the host are taken. */
const MATES_LINE =
  /^curl -fsSL https:\/\/[a-z0-9.-]+\/computer\.sh \| sh -s -- ([\w-]+)(?: ([a-z0-9][a-z0-9-]*))?$/u;
const MATE_ADDRESS = /^https?:\/\/[\w.:/-]+$/u;
const WORD = /^[\w-]{16,64}$/u;
const ORIGIN = /^(?:https:\/\/[a-z0-9.-]+|http:\/\/localhost)(?::\d+)?(?:\/[\w-]+)*$/u;
/** The name the computer's question says; it stands in quotes in either shell. */
const WHO = /^[\p{L}\p{N}][\p{L}\p{N} ().,_-]{0,79}$/u;

/**
 * The line to paste, put together here, so what a person allows is what this page showed them and never
 * a Mate's own words. `allowing` is what the computer will ask them about; what it leaves out stays as
 * it is there. `word` is what a computer the Mate doesn't know yet asks with, at the Mate's address. No line
 * where the Mate names another project than the page's, or anything a shell could read.
 */
export function connectLines(
  mates: ComputerLines,
  { origin, projectId, mateName, projectName, mateAddress = "", closes }: LineFrom,
  { level, howLong, keepOpen = false }: Allowing = {},
  word?: string,
): ComputerLines | undefined {
  const [, project, host = "zcp"] = MATES_LINE.exec(mates.mac) ?? [];
  if (project === undefined || project !== projectId || !ORIGIN.test(origin)) return undefined;
  if (word !== undefined && !(WORD.test(word) && MATE_ADDRESS.test(mateAddress))) return undefined;
  const whole = projectName === undefined ? mateName : `${mateName} (project ${projectName})`;
  const named = [whole, mateName].find((who) => WHO.test(who));
  // What is not said before the word and for how long is said empty.
  const given = [level ?? "''", named === undefined || level === undefined ? "''" : `'${named}'`];
  if (word === undefined && howLong === undefined) while (given.at(-1) === "''") given.pop();
  if (word !== undefined) given.push(`'${mateAddress.replace(/\/+$/u, "")}/${word}'`);
  // Last: a setup script from before it leaves it out, and the computer then asks for how long.
  if (howLong !== undefined) given.push(howLongWord(howLong, keepOpen, closes));
  const allows = given.map((one) => ` ${one}`).join("");
  const elsewhere = origin !== DEFAULT_HOSTED_APP_URL;
  const unix = `curl -fsSL ${origin}/computer.sh | ${elsewhere ? `MATE_FROM=${origin} ` : ""}sh -s -- ${project} ${host}${allows}`;
  return {
    mac: unix,
    linux: unix,
    // Windows Defender blocks a line that turns the download into a script block, so this one uses `iex`.
    windows: `${elsewhere ? `$env:MATE_FROM='${origin}'; ` : ""}$MateLine = ${[project, host, ...given].map((one) => `'${one.replaceAll("'", "")}'`).join(", ")}; irm ${origin}/computer.ps1 | iex`,
  };
}

/** The word in a line and who came in change by themselves; the line a person copied is the same one. */
export const sameLine = (one: string, other: string): boolean => {
  const [a, b] = [one, other].map((line) =>
    line.replace(/ 'https?:\/\/[^ ']+\/[\w-]+'/u, "").replace(/,came:[\w.:]*/u, ""),
  );
  return a === b;
};

/** What a press in the tab came to: whether the Mate took it, and why the computer kept it back. */
export interface ComputerActed {
  readonly took: boolean;
  /** The computer's own sentence. */
  readonly refused?: string;
  /** What was typed is not to be sent again: its window is gone, or it may have gone in. */
  readonly drop?: true;
  /** It is about a Stop that holds all the same. */
  readonly stopHolds?: true;
}

/** What the Mate takes in one piece of text (`ZeropsComputerAct`). */
const TEXT_MAX = 2000;

/** How an app's window stands with what the person did in it last, once it was kept back. */
export interface WindowRefusal {
  readonly words: string;
  /** Something typed waits here to be sent again. */
  readonly typed: boolean;
}

type Bounds = NonNullable<ComputerView["frame"]>["bounds"];

/** Words typed while the window stood at one place, which they go to and to no other. */
interface Typed {
  readonly text: string;
  readonly bounds: Bounds;
}

const withTyped = (before: ReadonlyArray<Typed>, more: Typed): ReadonlyArray<Typed> => {
  const last = before.at(-1);
  return last !== undefined && JSON.stringify(last.bounds) === JSON.stringify(more.bounds)
    ? [...before.slice(0, -1), { ...last, text: last.text + more.text }]
    : [...before, more];
};

/**
 * What the person types and clicks in an app's window, sent in the order they made it, each with
 * where the window stood in the picture they made it on. Words that did not go in stay here, with
 * what is typed after them behind them, and go again with the next press, unless the computer says to
 * `drop` them; a click goes only once the words before it are in, so they never land elsewhere. What
 * was made while dropped words were still on their way does not go by itself: it was meant for a
 * window that had them.
 * `tell` hears each refusal, and nothing once a press went in.
 */
export function makeWindowInput(app: string, tell: (refusal: WindowRefusal | undefined) => void) {
  type Act = (act: ComputerPress) => Promise<ComputerActed>;
  type Click = Extract<ComputerPress, { kind: "click" }>;
  let typed: ReadonlyArray<Typed> = [];
  let kept: ReadonlyArray<Typed> = [];
  let last: Promise<void> = Promise.resolve();
  let dropped = { times: 0, words: "" };
  const send = async (act: Act, words: ReadonlyArray<Typed>, click?: Click) => {
    kept = words.reduce(withTyped, kept);
    for (let first = kept[0]; first !== undefined; first = kept[0]) {
      const { bounds } = first;
      const text = first.text.slice(0, TEXT_MAX);
      const rest = first.text.slice(TEXT_MAX);
      const { took, refused, drop } = await act({ kind: "text", text, on: { app, bounds } });
      if (drop === true) {
        kept = kept.slice(1);
        dropped = { times: dropped.times + 1, words: refused ?? dropped.words };
      }
      if (refused !== undefined) return tell({ words: refused, typed: kept.length > 0 });
      // A press the Mate did not take says so itself; what the row says of the words stands.
      if (!took) return;
      kept = [...(rest === "" ? [] : [{ text: rest, bounds }]), ...kept.slice(1)];
    }
    if (click === undefined) return tell(undefined);
    const { took, refused } = await act(click);
    if (refused !== undefined) return tell({ words: refused, typed: false });
    if (took) tell(undefined);
  };
  const next = (act: Act, click?: Click) => {
    // Taken now: what is typed after this press goes after it.
    const words = typed;
    typed = [];
    const madeAt = dropped.times;
    const run = async () => {
      if (dropped.times === madeAt) return send(act, words, click);
      kept = words.reduce(withTyped, kept);
      tell({ words: dropped.words, typed: kept.length > 0 });
    };
    last = last.then(run, run);
    return last;
  };
  return {
    type: (text: string, bounds: Bounds) => {
      typed = withTyped(typed, { text, bounds });
    },
    flush: (act: Act) => next(act),
    click: (act: Act, x: number, y: number, bounds: Bounds) =>
      next(act, { kind: "click", x, y, on: { app, bounds } }),
  };
}

/** The Mate has work on it now: something running there, or an app open. */
export const atWork = (one: ComputerView): boolean =>
  one.presence === "here" && (one.runs.length > 0 || one.app !== undefined);

/**
 * The computer whose work the page shows under its list: the one the person picked while it is
 * still listed; else the first at work, then the first that answers, then the first.
 */
export function shownComputer(
  computers: ReadonlyArray<ComputerView>,
  picked: string | undefined,
): ComputerView | undefined {
  return (
    computers.find((one) => one.id === picked) ??
    computers.find(atWork) ??
    computers.find((one) => one.presence === "here") ??
    computers[0]
  );
}
