/**
 * What a Mate says to operate an app on a Mac: steps in the words of `computer device`, joined by
 * `then`. The program on the Mac reads them and prints this help itself, so the two always fit; the
 * whole command is read before its first step runs, and one it cannot read runs none.
 *
 * @module computer/steps
 */

/** What a step is done to: an element a snapshot named, the words on it, or a place in the last picture. */
export type Target =
  | { readonly ref: number }
  | { readonly label: string }
  | { readonly x: number; readonly y: number };

export interface Key {
  /** As it was said, for the answer. */
  readonly name: string;
  /** The key's own code where it writes no character; else the character, found on the Mac's layout. */
  readonly code?: number;
  readonly text?: string;
  /** Where that character is on an American keyboard, for a layout that has it nowhere. */
  readonly us?: number;
  /** The CGEventFlags of what is held with it. */
  readonly flags: number;
  readonly seconds?: number;
}

export type Step =
  | { readonly do: "apps" }
  | { readonly do: "open"; readonly app: string; readonly url?: string }
  | { readonly do: "snapshot"; readonly only: boolean }
  | { readonly do: "screenshot" }
  | { readonly do: "windows" }
  | { readonly do: "window"; readonly text: string }
  | { readonly do: "read"; readonly target?: Target }
  | { readonly do: "wait"; readonly seconds?: number; readonly text?: string }
  | {
      readonly do: "press";
      readonly target: Target;
      readonly clicks: number;
      readonly right: boolean;
    }
  | { readonly do: "type"; readonly text: string }
  | { readonly do: "fill"; readonly target: Target; readonly text: string }
  | { readonly do: "key"; readonly keys: ReadonlyArray<Key> }
  | { readonly do: "scroll"; readonly target?: Target; readonly by?: number }
  | { readonly do: "close" };

/** A step with the words it was said in. */
export interface Said {
  readonly step: Step;
  readonly words: string;
}

/**
 * What clicks, types or moves something in an app, or puts another page in the browser they may be
 * in: the rest only looks and never waits for the person.
 */
const HANDS: ReadonlySet<Step["do"]> = new Set([
  "window",
  "press",
  "type",
  "fill",
  "key",
  "scroll",
]);
export const isHands = (step: Step): boolean =>
  HANDS.has(step.do) || (step.do === "open" && step.url !== undefined);

/** A step as an answer names it: never with the text it types. */
export const stepName = ({ step, words }: Said): string => {
  if (step.do === "type") return "type";
  if (step.do === "fill") return `fill${"ref" in step.target ? ` @e${step.target.ref}` : ""}`;
  return words.length > 60 ? `${words.slice(0, 60)}…` : words;
};

const SHIFT = 0x20000;
const CONTROL = 0x40000;
const OPTION = 0x80000;
const COMMAND = 0x100000;
const HELD: Readonly<Record<string, number>> = {
  cmd: COMMAND,
  command: COMMAND,
  meta: COMMAND,
  shift: SHIFT,
  ctrl: CONTROL,
  control: CONTROL,
  alt: OPTION,
  option: OPTION,
  opt: OPTION,
};
/** Held alone, as a game may want: the key itself, with the flag it sets. */
const ALONE: Readonly<Record<number, number>> = {
  [COMMAND]: 55,
  [SHIFT]: 56,
  [OPTION]: 58,
  [CONTROL]: 59,
};
const NAMED: Readonly<Record<string, number>> = {
  enter: 36,
  return: 36,
  tab: 48,
  space: 49,
  backspace: 51,
  delete: 51,
  esc: 53,
  escape: 53,
  forwarddelete: 117,
  home: 115,
  end: 119,
  pageup: 116,
  pagedown: 121,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  arrowleft: 123,
  arrowright: 124,
  arrowdown: 125,
  arrowup: 126,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
};
/** The characters of the American keyboard by their codes. */
const US = "asdfhgzxcv\u0000bqweryt123465=97-80]ou[ip\u0000lj'k;\\,/nm.\u0000\u0000`";

/** What ends the person's session, locks it or reaches the menus of the Mac itself. */
const barred = ({ code, text, flags }: Key): boolean => {
  const command = (flags & COMMAND) !== 0;
  const control = (flags & CONTROL) !== 0;
  if (command && text === "q" && (flags & (CONTROL | SHIFT)) !== 0) return true;
  if (command && (flags & OPTION) !== 0 && code === NAMED["esc"]) return true;
  return control && (code === NAMED["f2"] || code === NAMED["f8"]);
};

export class Unread extends Error {}

/** One key, as `cmd+shift+t`, `enter` or `w` says it. */
export const readKey = (word: string): Key => {
  const parts = word === "+" ? ["+"] : word.replace(/\+\+$/u, "+plus").split("+");
  const last = parts.pop() ?? "";
  let flags = 0;
  for (const part of parts) {
    const held = HELD[part.toLowerCase()];
    if (held === undefined)
      throw new Unread(
        `There is no key "${word}": hold cmd, ctrl, alt or shift, as in cmd+shift+t.`,
      );
    flags |= held;
  }
  const low = last.toLowerCase();
  const alone = HELD[low];
  const character = low === "plus" ? "+" : last;
  const key: Key =
    alone !== undefined
      ? { name: word, code: ALONE[alone]!, flags: flags | alone }
      : NAMED[low] !== undefined
        ? { name: word, code: NAMED[low], flags }
        : { name: word, text: flags === 0 ? character : character.toLowerCase(), flags };
  if (key.code === undefined && [...character].length !== 1) {
    throw new Unread(
      `There is no key "${word}". A key is one character, or enter, tab, space, backspace, esc, up, down, left, right, home, end, pageup, pagedown, f1 to f12. Words go with type.`,
    );
  }
  if (barred(key)) {
    throw new Unread(
      `${word} would lock the person's Mac, log them out or force an app to quit, so it is never pressed.`,
    );
  }
  const us = key.text === undefined ? -1 : US.indexOf(key.text.toLowerCase());
  return us < 0 ? key : { ...key, us };
};

const REF = /^@e?(\d+)$/u;
const NUMBER = /^-?\d+(?:\.\d+)?$/u;
const SECONDS = /^(\d+(?:\.\d+)?)\s*(s|ms)?$/u;
const secondsIn = (word: string | undefined, most: number): number | undefined => {
  const [, amount, unit] = SECONDS.exec(word ?? "") ?? [];
  return amount === undefined
    ? undefined
    : Math.min(most, Number(amount) / (unit === "ms" ? 1000 : 1));
};

/** Reads the words of one command into its steps, or throws `Unread` with why. */
export const readSteps = (words: ReadonlyArray<string>): ReadonlyArray<Said> => {
  const steps: Array<Said> = [];
  let at = 0;
  const ends = () => at >= words.length || words[at] === "then";
  /** The next word whatever it is, as a text may be "then". */
  const next = (needs: string): string => {
    const word = words[at];
    if (word === undefined) throw new Unread(needs);
    at += 1;
    return word;
  };
  const target = (needs: string): Target => {
    if (ends()) throw new Unread(needs);
    const word = next(needs);
    const ref = REF.exec(word)?.[1];
    if (ref !== undefined) return { ref: Number(ref) };
    if (NUMBER.test(word) && NUMBER.test(words[at] ?? ""))
      return { x: Number(word), y: Number(next(needs)) };
    const [, x, y] = /^(\d+),(\d+)$/u.exec(word) ?? [];
    return x === undefined ? { label: word } : { x: Number(x), y: Number(y) };
  };
  const one = (): Step => {
    const verb = next("");
    switch (verb) {
      case "apps":
      case "windows":
      case "screenshot":
      case "close":
        return { do: verb };
      case "open": {
        const app = ends() ? "" : next("");
        if (app === "")
          throw new Unread('open takes an app: open "Google Chrome", or its id from apps.');
        if (ends()) return { do: "open", app };
        const url = next("");
        if (!/^https?:\/\//iu.test(url))
          throw new Unread(
            `open takes one app and at most one web address: put a name of more words in quotes.`,
          );
        return { do: "open", app, url };
      }
      case "snapshot": {
        const only = words[at] === "-i";
        if (only) at += 1;
        return { do: "snapshot", only };
      }
      case "window":
        if (ends()) return { do: "windows" };
        return { do: "window", text: next("") };
      case "read":
      case "get":
        return ends() ? { do: "read" } : { do: "read", target: target("") };
      case "wait": {
        const needs = 'wait takes seconds or words to appear: wait 2, wait "Done".';
        if (ends()) throw new Unread(needs);
        const word = next(needs);
        const seconds = secondsIn(word, 60);
        if (seconds !== undefined) return { do: "wait", seconds };
        const most = ends() ? undefined : secondsIn(next(needs), 60);
        return { do: "wait", text: word, seconds: most ?? 10 };
      }
      case "press":
      case "click": {
        let clicks = 1;
        let right = false;
        const flags = () => {
          while (words[at] === "--double" || words[at] === "--right") {
            if (words[at] === "--double") clicks = 2;
            else right = true;
            at += 1;
          }
        };
        flags();
        const to = target('press takes @e3, the words on it ("Save"), or x y in the last picture.');
        flags();
        return { do: "press", target: to, clicks, right };
      }
      case "type":
        return {
          do: "type",
          text: next('type takes the text in one pair of quotes: type "Hello".'),
        };
      case "fill": {
        const needs = 'fill takes a field and the text in quotes: fill @e3 "Hello".';
        return { do: "fill", target: target(needs), text: next(needs) };
      }
      case "key":
      case "keys": {
        const keys: Array<Key> = [];
        while (!ends()) {
          const seconds = /^\d+(?:\.\d+)?m?s$/u.test(words[at]!)
            ? secondsIn(words[at], 15)
            : undefined;
          const held = keys.at(-1);
          const word = next("");
          if (seconds === undefined || held === undefined) keys.push(readKey(word));
          else keys[keys.length - 1] = { ...held, seconds };
        }
        if (keys.length === 0)
          throw new Unread("key takes keys: key enter, key cmd+l, key up up down, key w 2s.");
        return { do: "key", keys };
      }
      case "scroll": {
        const way = words[at];
        if (way !== undefined && REF.test(way)) {
          const to = target("");
          if (ends()) return { do: "scroll", target: to };
          return { do: "scroll", target: to, by: along() };
        }
        return { do: "scroll", by: along() };
      }
      default:
        throw new Unread(`There is no step "${verb}". computer device help lists them.`);
    }
  };
  /** How far a scroll goes, in heights of the window. */
  const along = (): number => {
    const way = ends() ? "down" : next("");
    if (way !== "up" && way !== "down")
      throw new Unread("scroll takes up or down, or @e3 to bring into view.");
    const by = ends() ? 1 : Number(next(""));
    if (!(by > 0 && by <= 50))
      throw new Unread("scroll takes how many windows' heights: scroll down 3.");
    return way === "up" ? -by : by;
  };
  while (at < words.length) {
    const from = at;
    const step = one();
    if (!ends()) {
      throw new Unread(
        `Nothing was done: "${words[at]}" after "${words.slice(from, at).join(" ")}" is not understood. Join steps with then, and put a text or a name of more words in one pair of quotes.`,
      );
    }
    steps.push({ step, words: words.slice(from, at).join(" ") });
    at += 1;
    if (at === words.length)
      throw new Unread("Nothing was done: a step is missing after the last then.");
  }
  return steps;
};

export const DEVICE_HELP = `computer device <step> [then <step>]... - see and operate apps on the person's Mac.

  Several steps go in one command and it stops at the first that fails, saying which:
    computer device open "Google Chrome" https://example.com then wait "Sign in" then snapshot -i
    computer device fill @e5 "Hello" then key enter then wait "Sent" then screenshot

  Looking, at any time, also while the person works:
    apps                      What runs there: each name with its id. Either works everywhere below.
    open <app>                Open an app behind the person's windows. The steps after it are about it.
    snapshot [-i]             What its window says, each thing with a name of its own (@e5) that it
                              keeps; -i leaves only what can be pressed or typed into.
    screenshot                A picture of the window, and the path it is saved at.
    read [@e5]                The whole text of one thing, or of what has the focus.
    windows                   The app's windows.
    wait <seconds> | "words"  Wait, or wait until the window says those words (10 s, or: wait "Done" 30).

  Clicking and typing, which waits while the person uses the Mac:
    open <browser> <address>  Open a page there: a new tab in the window they may be in.
    press <what>              @e5, the words on it ("Save"), or x y in the last picture. --double, --right.
    fill <field> "text"       Replace what stands in a field.
    type "text"               Type where the focus is.
    key <key>...              Keys as on a keyboard: enter, cmd+l, up up down; w 2s holds it that long.
    scroll [up|down] [n]      By so many heights of the window; scroll @e9 brings it into view.
    window <name or number>   Work in another window of the app.
    close                     You are done with the app; it stays open.

  type and fill read the field again and say what stands there. Where they fail, the text did not
  arrive as given: what stands there instead is said. Where it cannot be read, look at a picture.
  A tab in a text would be the Tab key, so type refuses one: give spaces, or use key tab.
  A game or a drawing has no names: press at x y in a picture, and give it keys with key and type.
  A shortcut and a click at x y bring the app to the front for that moment and give the front back.`;
