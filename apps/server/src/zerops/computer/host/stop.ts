// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off
/**
 * The one answer to whether the Mate may do anything on this computer now: neither the person's Stop nor
 * the end of the loan (`loan.ts`) holds. Both cut what lives by the link; only Stop ends what runs. Stop holds in
 * memory first, so nothing new starts even where the disk takes no word of it, and is kept in a file
 * of its own at once: the line pasted again writes the settings and never this, so it holds over a
 * restart, an update and a repair. Only the person's "go on" for that very Stop ends it: a page that
 * has not heard of a newer one cannot.
 *
 * @module computer/host/stop
 */
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodePath from "node:path";

import { OVER_WORDS, STOPPED_WORDS } from "../wire.ts";
import type { LoanHere } from "./loan.ts";

const STOPPED_AGAIN =
  "It was stopped again since this page last heard from it. Press once more to let it go on.";
const NOT_KEPT = "The computer couldn't save that, so it stays stopped. Its disk may be full.";

const fileOf = (root: string) => NodePath.join(root, "stopped");

const wordsIn = (root: string): string | undefined => {
  try {
    return NodeFS.readFileSync(fileOf(root), "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "";
  }
};
/** The Stop that holds, by its name. A file cut short is one too. */
export const stoppedIn = (root: string): number | undefined => {
  const words = wordsIn(root);
  return words === undefined ? undefined : Number(words.split(" ")[0]) || 1;
};
const HERE = " here";
/** Whether that Stop only stands for a change the disk did not take. */
export const unsavedIn = (root: string): boolean => wordsIn(root)?.endsWith(UNSAVED) === true;

/** What a Mate asked for, on its way. */
interface Lent {
  readonly close: (code: number) => void;
  /** Asked at each piece whether it may still leave this computer. */
  write?: (...piece: never[]) => boolean;
  /** The same for each piece that comes in. */
  push?: (...piece: never[]) => boolean;
  readonly on: (event: "close", gone: () => void) => unknown;
}

/** Not the person's Stop: what this program could not save. */
const UNSAVED = " unsaved";
/**
 * Has the next start begin stopped, for as long as the disk lacks something that start would have to know:
 * another file, so it often still goes where the first did not. It never touches the person's own Stop,
 * and the next start takes it for one: only a person lets the Mate go on after it.
 */
export const makeNextStart = (root: string) => {
  const lacks = new Set<string>();
  /** What it wrote itself: one an earlier start left stays the person's to end. */
  let wrote: string | undefined;
  const hold = () => {
    if (lacks.size === 0 || stoppedIn(root) !== undefined) return;
    wrote = `${Date.now()}${UNSAVED}`;
    try {
      NodeFS.writeFileSync(fileOf(root), wrote);
    } catch (error) {
      console.error(error);
    }
  };
  return {
    /** Tried again each time it is said. */
    lacks: (what: string, now: boolean) => {
      if (now) {
        lacks.add(what);
        return hold();
      }
      if (!lacks.delete(what) || lacks.size > 0) return;
      try {
        if (wrote !== undefined && wordsIn(root) === wrote)
          NodeFS.rmSync(fileOf(root), { force: true });
      } catch (error) {
        // It stays stopped then, which is no more than the person allowed.
        console.error(error);
      }
    },
    hold,
  };
};
export type NextStart = ReturnType<typeof makeNextStart>;

export const makeStop = (
  root: string,
  loan?: Pick<LoanHere, "open">,
  nextStart?: Pick<NextStart, "hold">,
) => {
  let held = stoppedIn(root);
  /** Pressed at this computer itself. */
  let here = wordsIn(root)?.endsWith(HERE) === true;
  let newest = held ?? 0;
  /** What was asked before a Stop never acts after it, also once the Mate was let go on. */
  let presses = 0;
  const lent = new Set<Lent>();
  /** What only the end of the loan cuts: whoever reads a run's output hears from it that Stop ended it. */
  const read = new Set<Lent>();
  const isLent = () => loan?.open() ?? true;
  let wasLent = isLent();
  // Cut, not ended: whoever reads one must not take what came for all there was.
  const cut = (which: ReadonlySet<Lent>) => {
    for (const one of which) one.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
  };
  return {
    /** The Stop that holds; nothing while the Mate may work. */
    held: () => held,
    here: () => held !== undefined && here,
    /** Taken as a request comes in, asked again right where it would act. */
    admit: (): (() => boolean) => {
      const at = held === undefined && isLent() ? presses : undefined;
      return () => held === undefined && at === presses && isLent();
    },
    /** What holds now, in words for the Mate; the person's Stop first. */
    why: (): string | undefined =>
      held === undefined ? (isLent() ? undefined : OVER_WORDS) : STOPPED_WORDS,
    /** This answer goes on only while the Mate may work: files on their way, a picture not made yet. */
    lend: (one: Lent, overStop = false) => {
      const kept = overStop ? read : lent;
      kept.add(one);
      for (const way of ["write", "push"] as const) {
        const goes = one[way]?.bind(one);
        if (goes === undefined) continue;
        one[way] = (...piece) => {
          if (isLent()) return goes(...piece);
          one.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
          return false;
        };
      }
      one.on("close", () => kept.delete(one));
    },
    /** Something of the Mate's is on its way here. */
    lends: () => lent.size > 0,
    /** Cuts what the end of the loan ends, once; says whether the Mate may work again since the last look. */
    look: (): boolean => {
      const before = wasLent;
      wasLent = isLent();
      if (before && !wasLent) for (const which of [lent, read]) cut(which);
      return wasLent && !before;
    },
    /** Stops, and says whether the next start knows it too. */
    press: (pressedHere = false): boolean => {
      presses += 1;
      here = pressedHere;
      // A clock set back still gives each Stop a name of its own.
      newest = held = Math.max(Date.now(), newest + 1);
      cut(lent);
      try {
        NodeFS.writeFileSync(fileOf(root), `${held}${here ? HERE : ""}`);
        return true;
      } catch {
        // A full disk still makes the file, which is enough.
        return wordsIn(root)?.endsWith(UNSAVED) === false;
      }
    },
    /** Lets it go on after the Stop named; why not, where it does not. */
    goOn: (named: number): string | undefined => {
      if (held === undefined) return undefined;
      if (named !== held) return STOPPED_AGAIN;
      try {
        NodeFS.rmSync(fileOf(root), { force: true });
      } catch {
        return NOT_KEPT;
      }
      held = undefined;
      nextStart?.hold();
      return undefined;
    },
  };
};
export type Stop = ReturnType<typeof makeStop>;
