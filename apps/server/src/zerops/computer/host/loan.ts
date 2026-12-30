// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off
/**
 * For how long the Mate may use this computer. `always` holds until the person ends it; `work` ends two
 * hours after the Mate's last work here, a day after the yes at the latest, and the computer's sleep
 * counts. Who lends and what holds is `allowed.ts`; this counts it. What is noted of it stands beside
 * (`loan-used.json`), by the program alone: where that is lost, two hours count from the yes. Its end takes
 * away the right to begin something, never the connection or what runs.
 *
 * @module computer/host/loan
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerLoan } from "@t3tools/contracts";

import { unsay, wordsOf } from "./before.ts";
import type { NextStart } from "./stop.ts";

export const LOAN_QUIET_MS = 2 * 3_600_000;
export const LOAN_MOST_MS = 24 * 3_600_000;
const NOTE_EVERY_MS = 60_000;
/** Two clocks read one after the other differ by less than this. */
const SLACK_MS = 2_000;

export type LoanKind = "work" | "always";
/** The person's yes: for how long, by their name on this computer, and when. */
export interface Loan {
  readonly kind: LoanKind;
  readonly by: string;
  readonly at: number;
}
interface Used {
  /** The loan it belongs to, by its time. */
  readonly of: number;
  readonly last?: number | undefined;
  readonly seen: number;
  /** How far the clock was set back since the yes. */
  readonly back: number;
  readonly over?: number | undefined;
}

const usedFile = (root: string) => NodePath.join(root, "loan-used.json");

export const loanOf = (said: unknown): Loan | undefined => {
  const { kind, by, at } = (said ?? {}) as Partial<Loan>;
  const known = kind === "work" || kind === "always";
  return known && typeof by === "string" && typeof at === "number" ? { kind, by, at } : undefined;
};
const usedIn = (root: string): Used | "unreadable" | undefined => {
  const words = wordsOf(usedFile(root));
  if (words === undefined) return undefined;
  try {
    const used = JSON.parse(words) as Used;
    return Number.isFinite(used.of) &&
      Number.isFinite(used.seen) &&
      Number.isFinite(used.back) &&
      (used.last === undefined || Number.isFinite(used.last)) &&
      (used.over === undefined || Number.isFinite(used.over))
      ? used
      : "unreadable";
  } catch {
    return "unreadable";
  }
};
/** A loan younger than this that nothing was noted of has only just begun. */
const NEW_MS = 30 * 60_000;
const put = (file: string, words: string) => {
  // Through to the disk: a power cut right after leaves no empty file, which would end the loan early.
  NodeFS.writeFileSync(`${file}.new`, words, { mode: 0o600, flush: true });
  NodeFS.renameSync(`${file}.new`, file);
};

export interface LoanOptions {
  /** What the person said last; nothing where that cannot be read, `before` where nobody was asked. */
  readonly said: () => Loan | "before" | undefined;
  /** Something of the Mate's goes on here now. */
  readonly works?: () => boolean;
  readonly wall?: () => number;
  /** Never set back, and no matter whether it counts the computer's sleep. */
  readonly steady?: () => number;
  /** Someone else's look at it: only the program itself notes. */
  readonly notes?: boolean;
  /** Hears whether work here is noted nowhere, so that a restart would count from too late. */
  readonly nextStart?: Pick<NextStart, "lacks">;
}

const UNREAD: Loan = { kind: "work", by: "", at: 0 };
const BEFORE: Loan = { kind: "always", by: "", at: 0 };

export const makeLoan = (
  root: string,
  {
    said,
    works = () => false,
    wall = Date.now,
    steady = () => performance.now(),
    notes = true,
    nextStart,
  }: LoanOptions,
) => {
  let read: string | undefined;
  let loan = UNREAD;
  let last: number | undefined;
  /** When it ended; 0 where nobody knows. */
  let over: number | undefined;
  let back = 0;
  let notedAt = 0;
  /** Its first work began, and the disk took no note of it. */
  let unnoted = false;
  let refused = false;
  let seen = { wall: wall(), steady: steady() };

  /** The time since the yes never goes back: a clock set back moves the end with it. */
  const clock = (): number => {
    const now = { wall: wall(), steady: steady() };
    const expected = seen.wall + (now.steady - seen.steady);
    if (now.wall < expected - SLACK_MS) back += expected - now.wall;
    seen = now;
    return now.wall + back;
  };
  const note = (now: number): boolean => {
    notedAt = now;
    if (!notes) return true;
    try {
      const used: Used = { of: loan.at, last, seen: now, back, over };
      put(usedFile(root), JSON.stringify(used));
      unnoted = false;
    } catch (error) {
      console.error(error);
      return false;
    }
    nextStart?.lacks("work", false);
    return true;
  };
  /** `first`: this program found it at its start. */
  const take = (found: Loan | "before" | undefined, first: boolean) => {
    last = over = undefined;
    back = 0;
    unnoted = false;
    if (notes) nextStart?.lacks("work", false);
    if (found === undefined) {
      loan = UNREAD;
      over = 0;
      return;
    }
    loan = found === "before" ? BEFORE : found;
    if (loan.kind === "always") return;
    const now = wall();
    const used = usedIn(root);
    const anew =
      !first ||
      (used === undefined && now - loan.at < NEW_MS) ||
      (used !== undefined && used !== "unreadable" && used.of < loan.at);
    if (used !== "unreadable" && used?.of === loan.at) {
      ({ last, over } = used);
      back = Math.max(used.back, used.seen - now, 0);
    } else if (loan.at > now + SLACK_MS) over = 0;
    // Its note is lost, and with it when the Mate worked last.
    else if (!anew) last = loan.at;
  };
  const look = (): number => {
    const found = said();
    const words = JSON.stringify(found) ?? "";
    if (words !== read) {
      const first = read === undefined;
      read = words;
      take(found, first);
    }
    const now = clock();
    if (loan.kind === "always" || over !== undefined) return now;
    const most = loan.at + LOAN_MOST_MS;
    const ends = last === undefined ? most : Math.min(last + LOAN_QUIET_MS, most);
    // Before what goes on now is counted: a computer that slept through the end wakes up after it.
    if (now >= ends) {
      over = ends;
      note(now);
    } else if (works()) {
      const first = last === undefined;
      last = now;
      // It goes on already, so what cannot be noted is for the next start to know.
      if ((first || unnoted) && !note(now)) {
        unnoted = true;
        unsay(usedFile(root));
        nextStart?.lacks("work", true);
      }
    }
    if (over === undefined && now - notedAt >= NOTE_EVERY_MS) note(now);
    return now;
  };
  look();
  return {
    /** Whether the Mate may begin something here now. */
    open: (): boolean => {
      look();
      return over === undefined;
    },
    /**
     * The Mate is about to do something here. Says no where it is the first of this loan and the disk takes
     * no note of it: a restart would then lend the whole day for two hours, so it does not begin.
     */
    works: (): boolean => {
      const now = look();
      refused = false;
      if (over !== undefined) return false;
      if (loan.kind === "always") return true;
      const first = last === undefined;
      last = now;
      if (!first || note(now)) return true;
      last = undefined;
      refused = true;
      return false;
    },
    /** Whether what the Mate was refused last was that first work. */
    unnoted: () => refused,
    /** As the page and the sign say it: none of it changes while it holds. */
    now: (): ZeropsComputerLoan => {
      look();
      if (loan === BEFORE) return { kind: "always", before: true };
      return {
        kind: loan.kind,
        ...(loan.at === 0 ? {} : { by: loan.by, at: loan.at }),
        ...(loan.kind === "work" && loan.at > 0 ? { until: loan.at + LOAN_MOST_MS - back } : {}),
        ...(over === undefined ? {} : { over: Math.max(0, over - back) }),
      };
    },
  };
};
export type LoanHere = ReturnType<typeof makeLoan>;

const clockOf = (at: number): string => {
  const time = new Date(at);
  return [time.getHours(), time.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
};
/** "14:20" today, "tomorrow 14:20", "yesterday 14:20", else with its date. */
export const whenOf = (at: number, now: number): string => {
  const day = (of: number) => new Date(of).setHours(12, 0, 0, 0);
  const days = Math.round((day(at) - day(now)) / 86_400_000);
  if (days === 0) return clockOf(at);
  if (days === 1) return `tomorrow ${clockOf(at)}`;
  if (days === -1) return `yesterday ${clockOf(at)}`;
  const date = new Date(at);
  return `${date.getDate()} ${date.toLocaleString("en-US", { month: "long" })} ${clockOf(at)}`;
};
