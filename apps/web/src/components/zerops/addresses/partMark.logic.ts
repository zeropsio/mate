import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangePartMark,
} from "@t3tools/client-runtime/zerops/changeSites";

import type { WakePress } from "../mateBrowser/mateBrowser.logic";

/**
 * How a part's tile marks how it stands: a shape as well as a colour, so asleep and failed need
 * no key. A dot serves, a moon sleeps (opening wakes it), a breathing dot starts up, a cross did
 * not build; a stopped part (a press starts it) and one nothing reports rest on the quiet dot.
 */
export interface PartMarkLook {
  readonly shape: "dot" | "moon" | "cross";
  readonly tone: "success" | "info" | "danger" | "neutral";
  /** It breathes while the part starts up or builds. */
  readonly breathes: boolean;
}

export const PART_MARK: Readonly<Record<ChangePartMark, PartMarkLook>> = {
  running: { shape: "dot", tone: "success", breathes: false },
  asleep: { shape: "moon", tone: "neutral", breathes: false },
  stopped: { shape: "dot", tone: "neutral", breathes: false },
  busy: { shape: "dot", tone: "info", breathes: true },
  failed: { shape: "cross", tone: "danger", breathes: false },
  unknown: { shape: "dot", tone: "neutral", breathes: false },
};

/**
 * What a part's tile says after its name: how it stands, in words, open or not, so an open tile is
 * no bare name; a part brought along unchanged (`quiet`), only that, its mark saying how it stands.
 * It says nothing where its state is not known (`unknown`, which carries no words), and while it
 * has nothing to open where its surface says what it waits for already (`said`: its build's line),
 * unless it did not build: only its tile says that.
 */
export function partTileWords(
  part: Pick<ChangePart, "words" | "address" | "mark">,
  said: boolean,
  quiet = false,
): string | undefined {
  if (quiet) return UNCHANGED_WORD;
  if (part.address === undefined && said && part.mark !== "failed") return undefined;
  return part.words;
}

/** A part a change brings along as on main, beside those it changed. */
export const UNCHANGED_WORD = "unchanged";

export const COPY_START_WORDS = {
  start: "Start",
  starting: "Starting",
  notStarted: "Didn't start",
} as const;

/** What a stopped part's tile shows of a person's start (`ChangePart.start`). */
export interface CopyStartView {
  readonly mark: ChangePartMark;
  readonly words: string;
  /** Its press, while one may be pressed: none while a start it sent has its time. */
  readonly action?: string;
  /** HQ's refusal in its words, for its tooltip. */
  readonly reason?: string;
}

/**
 * A stopped part's tile by the person's start of it, sent as the change's wake: stopped with Start;
 * starting while the sent one has its time (the runs report then says it runs, and the tile is a
 * running part's); that it did not start, with Start again, once HQ refused it or it is still
 * stopped past the wait.
 */
export function copyStartView(press: WakePress): CopyStartView {
  if (press.kind === "none")
    return { mark: "stopped", words: CHANGE_SITES_WORDS.stopped, action: COPY_START_WORDS.start };
  if (press.kind === "refused")
    return {
      mark: "stopped",
      words: COPY_START_WORDS.notStarted,
      action: COPY_START_WORDS.start,
      reason: press.reason,
    };
  return press.late
    ? { mark: "stopped", words: COPY_START_WORDS.notStarted, action: COPY_START_WORDS.start }
    : { mark: "busy", words: COPY_START_WORDS.starting };
}
