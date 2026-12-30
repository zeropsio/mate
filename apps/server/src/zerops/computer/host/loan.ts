// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off
/**
 * For how long the Mate may use this computer. `always` holds until the person ends it; `work` ends two
 * hours after the Mate's last work here, a day after the yes at the latest, and the computer's sleep
 * counts. Only the person at this computer lends (`loan.json`); from elsewhere a loan only gets shorter.
 * What the program itself notes of it stands beside (`loan-used.json`). Its end takes away the right to
 * begin something, never the connection or what runs. What cannot be read is over.
 *
 * @module computer/host/loan
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerLoan } from "@t3tools/contracts";

import { readSettings, writeSettings } from "./settings.ts";

export const LOAN_QUIET_MS = 2 * 3_600_000;
export const LOAN_MOST_MS = 24 * 3_600_000;
/** A loan nothing is noted of yet is new for this long; later its note is lost. */
const NEW_MS = 30 * 60_000;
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

const fileOf = (root: string) => NodePath.join(root, "loan.json");
const nextFile = (root: string) => NodePath.join(root, "loan-next.json");
const usedFile = (root: string) => NodePath.join(root, "loan-used.json");

const wordsIn = (file: string): string | undefined => {
  try {
    return NodeFS.readFileSync(file, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "";
  }
};
const loanOf = (words: string | undefined): Loan | undefined => {
  try {
    const { kind, by, at } = JSON.parse(words ?? "") as Partial<Loan>;
    const known = kind === "work" || kind === "always";
    return known && typeof by === "string" && typeof at === "number" ? { kind, by, at } : undefined;
  } catch {
    return undefined;
  }
};
const usedOf = (root: string, of: number): Used | undefined => {
  try {
    const used = JSON.parse(wordsIn(usedFile(root)) ?? "") as Used;
    return used.of === of && typeof used.seen === "number" ? used : undefined;
  } catch {
    return undefined;
  }
};
/** Whether this computer's person is asked for how long; one from before them is lent always. */
const asked = (root: string): boolean => {
  try {
    return readSettings(root).loans === true;
  } catch {
    return true;
  }
};

const put = (file: string, value: unknown) => {
  NodeFS.writeFileSync(`${file}.new`, JSON.stringify(value), { mode: 0o600 });
  NodeFS.renameSync(`${file}.new`, file);
};
const askFromNowOn = (root: string) => {
  const settings = readSettings(root);
  if (settings.loans !== true) writeSettings(root, { ...settings, loans: true });
};

/** Lends it from now on, whole or not at all: where the disk refuses it, what held before holds. */
export const lend = (root: string, loan: Loan): void => {
  NodeFS.writeFileSync(`${fileOf(root)}.new`, JSON.stringify(loan), { mode: 0o600 });
  askFromNowOn(root);
  // One an earlier line left would replace it at the next start.
  dropLeft(root);
  NodeFS.renameSync(`${fileOf(root)}.new`, fileOf(root));
};

/** Leaves a loan for the program's next start, which takes it together with what else was chosen. */
export const leaveLoan = (root: string, loan: Loan): void => put(nextFile(root), loan);
export const loanWaits = (root: string): boolean => NodeFS.existsSync(nextFile(root));
export const dropLeft = (root: string): void => NodeFS.rmSync(nextFile(root), { force: true });
/** One it leaves waiting lends nothing meanwhile (`waits`): what held before may be more than was said since. */
export const takeLoan = (root: string): void => {
  if (!loanWaits(root)) return;
  try {
    // What was said there replaces the loan before it, also where it cannot be read.
    askFromNowOn(root);
    NodeFS.renameSync(nextFile(root), fileOf(root));
  } catch (error) {
    console.error(error);
  }
};

export interface LoanOptions {
  /** Something of the Mate's goes on here now. */
  readonly works?: () => boolean;
  readonly wall?: () => number;
  /** Never set back, and no matter whether it counts the computer's sleep. */
  readonly steady?: () => number;
  /** Someone else's look at it: only the program itself notes. */
  readonly notes?: boolean;
  /** One said later still waits, so the one on the disk lends nothing. */
  readonly waits?: boolean;
}

const UNREAD: Loan = { kind: "work", by: "", at: 0 };
const BEFORE: Loan = { kind: "always", by: "", at: 0 };

export const makeLoan = (
  root: string,
  {
    works = () => false,
    wall = Date.now,
    steady = () => performance.now(),
    notes = true,
    waits = false,
  }: LoanOptions = {},
) => {
  let read: string | undefined | null = null;
  let loan = UNREAD;
  let last: number | undefined;
  /** When it ended; 0 where nobody knows. */
  let over: number | undefined;
  let back = 0;
  let notedAt = 0;
  /** A shortening the disk refuses holds in memory until it takes it. */
  let unkept = false;
  let seen = { wall: wall(), steady: steady() };

  /** The time since the yes never goes back: a clock set back moves the end with it. */
  const clock = (): number => {
    const now = { wall: wall(), steady: steady() };
    const expected = seen.wall + (now.steady - seen.steady);
    if (now.wall < expected - SLACK_MS) back += expected - now.wall;
    seen = now;
    return now.wall + back;
  };
  const note = (now: number) => {
    notedAt = now;
    if (!notes) return;
    try {
      put(usedFile(root), { of: loan.at, last, seen: now, back, over } satisfies Used);
    } catch (error) {
      console.error(error);
    }
  };
  const take = (words: string | undefined) => {
    read = words;
    unkept = false;
    last = over = undefined;
    back = 0;
    const found = loanOf(words);
    if (found === undefined) {
      loan = words === undefined && !asked(root) ? BEFORE : UNREAD;
      if (loan === UNREAD) over = 0;
      return;
    }
    loan = found;
    if (loan.kind === "always") return;
    const now = wall();
    const used = usedOf(root, loan.at);
    if (used !== undefined) {
      ({ last, over } = used);
      back = Math.max(used.back, used.seen - now, 0);
    } else if (loan.at > now + SLACK_MS) over = 0;
    // Its note is lost, and with it when the Mate worked last.
    else if (now - loan.at > NEW_MS) last = loan.at;
    else note(now);
  };
  const work = (now: number) => {
    const first = last === undefined;
    last = now;
    // At once: a restart that knows of no work would leave it the whole day.
    if (first) note(now);
  };
  const look = (): number => {
    const words = wordsIn(fileOf(root));
    if (words !== read) take(words);
    const now = clock();
    if (loan.kind === "always" || over !== undefined) return now;
    const most = loan.at + LOAN_MOST_MS;
    const ends = last === undefined ? most : Math.min(last + LOAN_QUIET_MS, most);
    // Before what goes on now is counted: a computer that slept through the end wakes up after it.
    if (now >= ends) {
      over = ends;
      note(now);
    } else if (works()) work(now);
    if (over === undefined && now - notedAt >= NOTE_EVERY_MS) note(now);
    return now;
  };
  const keep = () => {
    try {
      lend(root, loan);
      read = wordsIn(fileOf(root));
      unkept = false;
      note(wall());
    } catch (error) {
      console.error(error);
      unkept = true;
    }
  };

  if (waits) {
    // Until the person lends it anew, which is another one on the disk.
    read = wordsIn(fileOf(root));
    over = 0;
  }
  look();
  return {
    /** Whether the Mate may begin something here now. */
    open: (): boolean => {
      look();
      return over === undefined;
    },
    /** The Mate just did something here. */
    worked: () => {
      const now = look();
      if (over === undefined && loan.kind === "work") work(now);
    },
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
    /** From always to this work, and never longer; says whether the next start knows it too. */
    shorten: (): boolean => {
      look();
      try {
        dropLeft(root);
      } catch (error) {
        console.error(error);
      }
      if (loan.kind === "work") return !unkept;
      loan = { kind: "work", by: loan.by, at: wall() };
      last = over = undefined;
      back = 0;
      keep();
      return !unkept;
    },
    settle: () => {
      if (unkept) keep();
    },
    unkept: () => unkept,
  };
};
export type LoanHere = ReturnType<typeof makeLoan>;

/** What a line pasted here finds. */
export const loanIn = (root: string): ZeropsComputerLoan =>
  makeLoan(root, { notes: false, waits: loanWaits(root) }).now();
/** The yes as it stands on the disk, to see whether another one came meanwhile. */
export const loanWords = (root: string): string | undefined => wordsIn(fileOf(root));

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
