// @effect-diagnostics nodeBuiltinImport:off globalDate:off
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, expect, it, vi } from "@effect/vitest";

import { OVER_WORDS, STOPPED_WORDS } from "../wire.ts";
import { readConnecting } from "./connect.ts";
import { lend, LOAN_MOST_MS, LOAN_QUIET_MS, makeLoan } from "./loan.ts";
import { programRuns, writePid } from "./service.ts";
import { writeSettings } from "./settings.ts";
import { makeStop } from "./stop.ts";

const HOUR = 3_600_000;
const START = Date.UTC(2027, 0, 5, 12);
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) NodeFS.rmSync(folder, { recursive: true, force: true });
});

/** A computer whose hours pass as told; `starts` is its program after a restart. */
const computer = (loans = true) => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-loan-"));
  folders.push(root);
  writeSettings(root, {
    project: "P1",
    host: "zcp",
    id: "0123456789abcdef",
    claim: false,
    workspace: root,
    path: "/bin",
    ...(loans ? { loans: true } : {}),
  });
  const time = { wall: START, steady: 0, works: false };
  return {
    root,
    time,
    /** Awake; a `set` clock moves beside it. */
    passes: (ms: number, set = 0) => {
      time.wall += ms + set;
      time.steady += ms;
    },
    lends: (kind: "work" | "always") => lend(root, { kind, by: "eva", at: time.wall }),
    starts: () =>
      makeLoan(root, {
        works: () => time.works,
        wall: () => time.wall,
        steady: () => time.steady,
      }),
  };
};

// witness: apps/server/src/zerops/computer/host/loan.ts | if (now >= ends) { → if (!works() && now >= ends) {
it("YC-LOANNIGHT: A loan for this work ends two hours after the last work, also while the computer sleeps with a run on it; breaks: after a night with the lid closed the Mate still has the computer", () => {
  const mac = computer();
  mac.lends("work");
  const loan = mac.starts();
  mac.passes(3 * HOUR);
  expect(loan.open()).toBe(true);
  loan.worked();
  mac.time.works = true;
  mac.passes(LOAN_QUIET_MS - 1);
  expect(loan.open()).toBe(true);
  // Asleep: nothing looked meanwhile, and the run is there still.
  mac.time.wall += 8 * HOUR;
  expect(loan.open()).toBe(false);
  expect(loan.now().over).toBe(START + 3 * HOUR + LOAN_QUIET_MS - 1 + LOAN_QUIET_MS);
  expect(mac.starts().open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | Math.min(last + LOAN_QUIET_MS, most) → last + LOAN_QUIET_MS
it("YC-LOANDAY: Work that never pauses holds a loan for a day and no longer, and without any work the day alone counts; breaks: a Mate that keeps itself busy keeps the computer", () => {
  const mac = computer();
  mac.lends("work");
  const loan = mac.starts();
  mac.passes(LOAN_MOST_MS - 1);
  expect(loan.open()).toBe(true);
  loan.worked();
  mac.passes(1);
  expect(loan.open()).toBe(false);
  expect(loan.now()).toMatchObject({ until: START + LOAN_MOST_MS, over: START + LOAN_MOST_MS });
});

// witness: apps/server/src/zerops/computer/host/loan.ts | if (!first || note(now)) return; → return;
it("YC-LOANFIRST: The first work of a loan is known to a program that starts again right after it; breaks: an update seconds after the first command leaves the computer lent for the whole day", () => {
  const mac = computer();
  mac.lends("work");
  mac.starts().worked();
  mac.passes(1_000);
  const loan = mac.starts();
  mac.passes(LOAN_QUIET_MS);
  expect(loan.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | empty(usedFile(root)); → void 0;
it("YC-LOANNOTED: First work the disk takes no note of leaves no older note either, and without a note two hours count from the yes; breaks: a full disk and a restart make a whole day of two hours", () => {
  const mac = computer();
  mac.lends("work");
  const loan = mac.starts();
  // The disk takes nothing new.
  NodeFS.mkdirSync(NodePath.join(mac.root, "loan-used.json.new"));
  loan.worked();
  const again = mac.starts();
  mac.passes(LOAN_QUIET_MS - 1);
  expect(again.open()).toBe(true);
  mac.passes(1);
  expect(again.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | if (now.wall < expected - SLACK_MS) → if (false)
it.each(["running", "restarted"])(
  "YC-LOANCLOCK: A clock set back gives no more time, the program %s; breaks: whoever sets the clock keeps the loan",
  (how) => {
    const mac = computer();
    mac.lends("work");
    let loan = mac.starts();
    loan.worked();
    mac.passes(HOUR);
    expect(loan.open()).toBe(true);
    if (how === "running") {
      mac.passes(0, -5 * HOUR);
      expect(loan.open()).toBe(true);
    } else {
      mac.time.wall -= 5 * HOUR;
      loan = mac.starts();
    }
    mac.passes(HOUR);
    expect(loan.open()).toBe(false);
  },
);

// witness: apps/server/src/zerops/computer/host/loan.ts | if (loan === UNREAD) over = 0; → void 0;
it("YC-LOANUNREAD: A loan that cannot be read, is gone or lost what was noted of it is over; breaks: a damaged file lends the computer for good", () => {
  const mac = computer();
  const file = NodePath.join(mac.root, "loan.json");
  expect(mac.starts().open()).toBe(false);
  mac.lends("always");
  const loan = mac.starts();
  expect(loan.open()).toBe(true);
  NodeFS.writeFileSync(file, '{"kind":"alw');
  expect([loan.open(), loan.now().over]).toEqual([false, 0]);
  mac.lends("work");
  expect(loan.open()).toBe(true);
  NodeFS.rmSync(NodePath.join(mac.root, "loan-used.json"));
  mac.passes(LOAN_QUIET_MS);
  expect(mac.starts().open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | words === undefined && !asked(root) ? BEFORE → words === undefined && false ? BEFORE
it("YC-LOANBEFORE: A computer from before loans stays lent always and says so until its person chose; breaks: an update takes the computer from its Mate", () => {
  const mac = computer(false);
  const loan = mac.starts();
  mac.passes(90 * 24 * HOUR);
  expect(loan.open()).toBe(true);
  expect(loan.now()).toEqual({ kind: "always", before: true });
  mac.lends("work");
  expect(loan.now()).toMatchObject({ kind: "work", by: "eva" });
  NodeFS.rmSync(NodePath.join(mac.root, "loan.json"));
  expect(loan.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | if (loan.kind === "work") return !unkept; → void 0;
it("YC-LOANSHORTER: From elsewhere a loan only gets shorter, a loan for this work never starts anew, and one the disk takes no word of ends with the next start; breaks: the Mate asks for more time and has it", () => {
  const mac = computer();
  mac.lends("always");
  const blocked = NodePath.join(mac.root, "loan.json.new");
  NodeFS.mkdirSync(blocked);
  const loan = mac.starts();
  expect(loan.shorten()).toBe(false);
  // Shorter here from now on, and nothing to a start that comes before the disk took it.
  expect(loan.now()).toMatchObject({ kind: "work", until: START + LOAN_MOST_MS });
  expect([loan.open(), mac.starts().open()]).toEqual([true, false]);
  NodeFS.rmdirSync(blocked);
  loan.settle();
  expect(loan.shorten()).toBe(true);
  expect(loan.now()).toMatchObject({ kind: "work", until: START + LOAN_MOST_MS });
  mac.passes(HOUR);
  loan.shorten();
  expect(loan.now().until).toBe(START + LOAN_MOST_MS);
  mac.passes(LOAN_MOST_MS);
  expect(loan.open()).toBe(false);
  loan.shorten();
  expect([loan.open(), mac.starts().open()]).toEqual([false, false]);
});

// witness: apps/server/src/zerops/computer/host/stop.ts | if (before && !wasLent) for → if (false) for
it("YC-LOANCUTS: The end of a loan cuts what lives by the link once, says so to the Mate and is no Stop; breaks: the Mate watches a window or takes a file after its time", () => {
  const mac = computer();
  mac.lends("work");
  const stop = makeStop(mac.root, mac.starts());
  const cut: string[] = [];
  const answer = (name: string) =>
    Object.assign(new NodeEvents.EventEmitter(), {
      close: (code: number) => cut.push(`${name} ${code}`),
    });
  stop.lend(answer("file"));
  stop.lend(answer("output"), true);
  const early = stop.admit();
  expect([early(), stop.look(), cut]).toEqual([true, false, []]);
  mac.passes(LOAN_MOST_MS);
  const asked = stop.admit();
  stop.look();
  stop.look();
  expect(cut).toEqual(["file 2", "output 2"]);
  expect([early(), stop.why(), stop.held()]).toEqual([false, OVER_WORDS, undefined]);
  mac.lends("work");
  expect(stop.look()).toBe(true);
  // What was asked for while it was over never acts after it.
  expect([asked(), stop.admit()()]).toEqual([false, true]);
  stop.press(true);
  expect([stop.why(), makeStop(mac.root).here()]).toEqual([STOPPED_WORDS, true]);
});

// witness: apps/server/src/zerops/computer/host/connect.ts | if (howLong !== undefined && lends === undefined) return undefined; → void 0;
it("YC-LOANLINE: The line says for how long wherever it stands, one that says another time is not whole, and one that says none is asked; breaks: no choice is made and the computer is lent all the same", () => {
  const at = "https://mate.example/0123456789abcdefghij";
  const read = (...words: string[]) => readConnecting(["P1", "zcp", ...words]);
  expect(read("programs", "Juno", "for=this-work", at)).toMatchObject({
    choice: "programs",
    who: "Juno",
    lends: "work",
    asks: { word: "0123456789abcdefghij" },
  });
  expect(read("for=always")).toMatchObject({ choice: undefined, who: undefined, lends: "always" });
  expect(read("programs", "Juno", at)?.lends).toBeUndefined();
  expect(read("programs", "Juno", "for=ever", at)).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/service.ts | if (pid === process.pid && since <= startedAt()) mark(); → void pid;
it("YC-LOANCLOCKRUNS: A program that runs is still found after the clock moved on past the last start; breaks: the person asks who works here and hears that nobody does", () => {
  const { root } = computer();
  const file = NodePath.join(root, "run.pid");
  /** As another process of this computer finds it. */
  const found = () => {
    const [, since] = NodeFS.readFileSync(file, "utf8").split(" ");
    const seen = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-loan-"));
    folders.push(seen);
    NodeFS.writeFileSync(NodePath.join(seen, "run.pid"), `${process.ppid} ${since}`);
    return programRuns(seen);
  };
  vi.useFakeTimers();
  try {
    writePid(root, "run");
    expect(found()).toBe(true);
    vi.setSystemTime(Date.now() + NodeOS.uptime() * 1000 + 25 * HOUR);
    expect(found()).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(found()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
