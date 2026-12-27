/**
 * What the Your computers tab decides from plain values: which system it offers first, an app's
 * name, which computer it shows, and what a system promises before a computer of it is connected.
 */
import type {
  ComputerPress,
  ComputerSystem,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";

/** While true, the page offers no way to connect; `public/computer.sh` and `computer.ps1` then end first. */
export const CONNECTING_PAUSED: boolean = true;

/** What the page and both files say while connecting is paused. */
export const CONNECTING_PAUSED_WORDS =
  "Connecting a computer is paused for now. Your Mate will offer it again.";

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

/** What a press in the tab came to: whether the Mate took it, and why the computer kept it back. */
export interface ComputerActed {
  readonly took: boolean;
  /** The computer's own sentence. */
  readonly refused?: string;
  /** What was typed is not to be sent again: its window is gone, or it may have gone in. */
  readonly drop?: true;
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
 * `drop` them; a click goes only once the words before it are in, so they never land elsewhere.
 * `tell` hears each refusal, and nothing once a press went in.
 */
export function makeWindowInput(app: string, tell: (refusal: WindowRefusal | undefined) => void) {
  type Act = (act: ComputerPress) => Promise<ComputerActed>;
  type Click = Extract<ComputerPress, { kind: "click" }>;
  let typed: ReadonlyArray<Typed> = [];
  let kept: ReadonlyArray<Typed> = [];
  let last: Promise<void> = Promise.resolve();
  const send = async (act: Act, words: ReadonlyArray<Typed>, click?: Click) => {
    kept = words.reduce(withTyped, kept);
    for (let first = kept[0]; first !== undefined; first = kept[0]) {
      const { bounds } = first;
      const text = first.text.slice(0, TEXT_MAX);
      const rest = first.text.slice(TEXT_MAX);
      const { took, refused, drop } = await act({ kind: "text", text, on: { app, bounds } });
      if (drop === true) kept = kept.slice(1);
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
    const run = () => send(act, words, click);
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
const atWork = (one: ComputerView): boolean =>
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

/**
 * Whether a system holds the Mate to its own folder, said before a computer of it is connected:
 * a Mac does, Windows cannot, Linux does where it has the tool for it. A connected computer says
 * so itself (`confined`).
 */
export function systemHoldsFolder(system: ComputerSystem): "always" | "where-it-can" | "never" {
  if (system === "windows") return "never";
  return system === "linux" ? "where-it-can" : "always";
}
