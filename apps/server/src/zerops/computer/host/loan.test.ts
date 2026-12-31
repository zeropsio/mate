// @effect-diagnostics nodeBuiltinImport:off globalDate:off
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, expect, it, vi } from "@effect/vitest";

import { OVER_WORDS, STOPPED_WORDS } from "../wire.ts";
import { questionFor, readConnecting } from "./connect.ts";
import { type Allowed, allowedIn, NOTHING, save } from "./allowed.ts";
import { LOAN_MOST_MS, LOAN_QUIET_MS, makeLoan } from "./loan.ts";
import { programRuns, writePid } from "./service.ts";
import { press, takePressed } from "./sign.ts";
import { writeSettings } from "./settings.ts";
import { makeNextStart, makeStop, stoppedIn } from "./stop.ts";

const HOUR = 3_600_000;
const START = Date.UTC(2027, 0, 5, 12);
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) NodeFS.rmSync(folder, { recursive: true, force: true });
});

/** A computer whose hours pass as told; `starts` is its program after a restart. */
const computer = () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-loan-"));
  folders.push(root);
  writeSettings(root, {
    project: "P1",
    host: "zcp",
    id: "0123456789abcdef",
    claim: false,
    workspace: root,
    path: "/bin",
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
    lends: (kind: "work" | "always") =>
      save(root, { ...NOTHING, loan: { kind, by: "eva", at: time.wall } } satisfies Allowed),
    starts: () =>
      makeLoan(root, {
        said: () => allowedIn(root).loan,
        nextStart: makeNextStart(root),
        works: () => time.works,
        wall: () => time.wall,
        steady: () => time.steady,
      }),
  };
};

// witness: apps/server/src/zerops/computer/host/sign.ts | Math.min(Math.floor(mtimeMs), Date.now()) → Date.now()
it("YC-PRESSWHEN: The sign records when the person pressed, at most now; breaks: a late read gives the loan more time", () => {
  const { root } = computer();
  const file = NodePath.join(root, "pressed.json");
  press(root, { act: "lend" });
  NodeFS.utimesSync(file, 1000, 1000);
  expect(takePressed(root)).toEqual({ act: "lend", at: 1_000_000 });
  press(root, { act: "lend" });
  NodeFS.utimesSync(file, 4_000_000_000, 4_000_000_000);
  const taken = takePressed(root);
  expect(taken?.at).toBeLessThanOrEqual(Date.now());
});

// witness: apps/server/src/zerops/computer/host/sign.ts | // Held by another program for a moment: → NodeFS.rmSync(file, { force: true }); //
// witness: apps/server/src/zerops/computer/host/sign.ts | if (pressed.act === "heard" && NodeFS.existsSync(pressedFile(root))) return; →
it("YC-PRESSHELD: A Stop waits until the program read it: one that can't be read for a moment stays for the next look, and looking at the state here takes none away; breaks: a second terminal shows the state and the Stop from the first is lost", () => {
  const { root } = computer();
  const file = NodePath.join(root, "pressed.json");
  press(root, { act: "stop" });
  NodeFS.chmodSync(file, 0o000);
  expect(takePressed(root)).toBeUndefined();
  NodeFS.chmodSync(file, 0o600);
  press(root, { act: "heard" });
  expect(takePressed(root)).toMatchObject({ act: "stop" });
  expect(takePressed(root)).toBeUndefined();
  press(root, { act: "heard" });
  expect(takePressed(root)).toMatchObject({ act: "heard" });
});

// witness: apps/server/src/zerops/computer/host/loan.ts | if (now >= ends) { → if (!works() && now >= ends) {
it("YC-LOANNIGHT: A loan for this work ends two hours after the last work, also while the computer sleeps with a run on it; breaks: after a night with the lid closed the Mate still has the computer", () => {
  const mac = computer();
  mac.lends("work");
  const loan = mac.starts();
  mac.passes(3 * HOUR);
  expect(loan.open()).toBe(true);
  loan.works();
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
  loan.works();
  mac.passes(1);
  expect(loan.open()).toBe(false);
  expect(loan.now()).toMatchObject({ until: START + LOAN_MOST_MS, over: START + LOAN_MOST_MS });
});

// witness: apps/server/src/zerops/computer/host/loan.ts | if (!first || note(now)) return true; → return true;
it("YC-LOANFIRST: The first work of a loan is known to a program that starts again right after it; breaks: an update seconds after the first command leaves the computer lent for the whole day", () => {
  const mac = computer();
  mac.lends("work");
  mac.starts().works();
  mac.passes(1_000);
  const loan = mac.starts();
  mac.passes(LOAN_QUIET_MS);
  expect(loan.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | used === undefined && now - loan.at < NEW_MS → now - loan.at < NEW_MS
it.each(["garbled", "folder", "incomplete"])(
  "YC-LOANBROKEN: If a new loan's note is unreadable (%s), the two hours count from the yes; breaks: a restart lends the whole day",
  (how) => {
    const mac = computer();
    mac.lends("work");
    mac.starts().works();
    const file = NodePath.join(mac.root, "loan-used.json");
    if (how === "folder") {
      NodeFS.rmSync(file);
      NodeFS.mkdirSync(file);
    } else {
      NodeFS.writeFileSync(
        file,
        how === "garbled" ? "{" : JSON.stringify({ of: START, seen: START }),
      );
    }
    mac.passes(60_000);
    const loan = mac.starts();
    mac.passes(LOAN_QUIET_MS - 60_000);
    expect(loan.now().over).toBe(START + LOAN_QUIET_MS);
  },
);

// witness: apps/server/src/zerops/computer/host/loan.ts | if (!first || note(now)) return true; → note(now); return true;
// witness: apps/server/src/zerops/computer/host/loan.ts | nextStart?.lacks("work", true); →
// witness: apps/server/src/zerops/computer/host/loan.ts | unsay(usedFile(root)); →
it("YC-LOANNOTED: The first work of a loan does not begin where the computer can't note it, and what goes on already has the next start begin stopped; breaks: a full disk and a restart make a whole day of two hours", () => {
  const mac = computer();
  mac.lends("work");
  const loan = mac.starts();
  const blocked = NodePath.join(mac.root, "loan-used.json.new");
  NodeFS.mkdirSync(blocked);
  mac.passes(HOUR);
  expect([loan.works(), loan.unnoted(), loan.open()]).toEqual([false, true, true]);
  NodeFS.rmdirSync(blocked);
  expect([loan.works(), loan.unnoted()]).toEqual([true, false]);
  // Noted once, it goes on where a later note is refused: the first one counts from no later.
  NodeFS.mkdirSync(blocked);
  expect(loan.works()).toBe(true);
  NodeFS.rmdirSync(blocked);
  // Lent again while a run of the last loan goes on.
  mac.lends("work");
  NodeFS.mkdirSync(blocked);
  mac.time.works = true;
  expect(loan.open()).toBe(true);
  expect(stoppedIn(mac.root)).toBeDefined();
  NodeFS.rmdirSync(blocked);
  mac.passes(1_000);
  expect(loan.open()).toBe(true);
  expect(stoppedIn(mac.root)).toBeUndefined();
  // Never noted and let go on after a restart, it counts from the yes.
  mac.lends("work");
  NodeFS.mkdirSync(blocked);
  expect(loan.open()).toBe(true);
  mac.time.works = false;
  const later = mac.starts();
  mac.passes(LOAN_QUIET_MS);
  expect(later.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | && used.of < loan.at → && used.of === loan.at
// witness: apps/server/src/zerops/computer/host/loan.ts | used === undefined && now - loan.at < NEW_MS → false
// witness: apps/server/src/zerops/computer/host/loan.ts | const NEW_MS = 30 * 60_000; → const NEW_MS = 10 * 60_000;
it("YC-LOANANEW: A loan nobody worked in yet is lent for its day, also where the program first starts well after the yes, and the note of the loan before counts for nothing; breaks: a computer lent anew is over two hours later though its Mate never came", () => {
  const mac = computer();
  mac.lends("work");
  mac.starts().works();
  mac.passes(HOUR);
  mac.lends("work");
  mac.passes(HOUR);
  const loan = mac.starts();
  mac.passes(LOAN_QUIET_MS);
  expect(loan.open()).toBe(true);
  const other = computer();
  other.lends("work");
  // The question may stand for twenty minutes, and its time counts.
  other.passes(25 * 60_000);
  const first = other.starts();
  other.passes(LOAN_QUIET_MS);
  expect(first.open()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/loan.ts | if (now.wall < expected - SLACK_MS) → if (false)
it.each(["running", "restarted"])(
  "YC-LOANCLOCK: A clock set back gives no more time, the program %s; breaks: whoever sets the clock keeps the loan",
  (how) => {
    const mac = computer();
    mac.lends("work");
    let loan = mac.starts();
    loan.works();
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

// witness: apps/server/src/zerops/computer/host/loan.ts | else if (!anew) last = loan.at; →
it("YC-LOANUNREAD: A loan that cannot be read is over, and one whose note is lost counts two hours from the yes; breaks: a damaged file gives the Mate more time", () => {
  const mac = computer();
  mac.lends("always");
  const loan = mac.starts();
  expect(loan.open()).toBe(true);
  NodeFS.writeFileSync(NodePath.join(mac.root, "allowed.json"), '{"loan":{"kind":"alw');
  expect([loan.open(), loan.now().over]).toEqual([false, 0]);
  mac.lends("work");
  expect(loan.open()).toBe(true);
  NodeFS.rmSync(NodePath.join(mac.root, "loan-used.json"));
  mac.passes(LOAN_QUIET_MS);
  expect(mac.starts().open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/stop.ts | if (isLent()) return goes(...piece); → if (way === "push" || isLent()) return goes(...piece);
// witness: apps/server/src/zerops/computer/host/stop.ts | if (isLent()) return goes(...piece); → if (way === "write" || isLent()) return goes(...piece);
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
  const sent: string[] = [];
  const pieces = Object.assign(answer("pieces"), {
    write: (piece: string) => sent.push(piece) > 0,
  });
  stop.lend(pieces, true);
  const came: string[] = [];
  const incoming = Object.assign(answer("incoming"), {
    push: (piece: string) => came.push(piece) > 0,
  });
  stop.lend(incoming);
  expect([pieces.write("before"), incoming.push("before")]).toEqual([true, true]);
  expect([early(), stop.look(), cut]).toEqual([true, false, []]);
  mac.passes(LOAN_MOST_MS);
  // It ended a moment ago and nobody looked yet.
  expect([pieces.write("after"), sent, cut.splice(0)]).toEqual([false, ["before"], ["pieces 2"]]);
  expect([incoming.push("after"), came, cut.splice(0)]).toEqual([
    false,
    ["before"],
    ["incoming 2"],
  ]);
  pieces.emit("close");
  incoming.emit("close");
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

// witness: apps/server/src/zerops/computer/host/connect.ts | if (lent === undefined) return undefined; → void 0;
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

// witness: apps/server/src/zerops/computer/host/connect.ts | || (door === "open" && howLong !== "always")) → )
it("YC-ENTRYLINE: The line says whether the computer closes when somebody comes into the Mate's server and who already did, told before Return; breaks: a computer is kept open that nobody chose to, or its person never hears who was there before", () => {
  const read = (word: string) => readConnecting(["P1", "zcp", "programs", word]);
  const at = new Date(2026, 5, 10, 15).getTime();
  const night = Math.floor(new Date(2026, 5, 9, 3, 12).getTime() / 1000);
  const came = read(`for=always,open,came:${night}.ssh:${night - 86400}.other.team:more`);
  expect(came).toMatchObject({ lends: "always", keepOpen: true, came: { more: true } });
  expect(read("for=this-work,asks")).toMatchObject({ lends: "work", keepOpen: false });
  expect(read("for=always")?.keepOpen).toBeUndefined();
  for (const word of [
    "for=this-work,open",
    "for=always,came:1795896720.ssh",
    "for=always,open,came:soon.ssh",
    "for=always,asks,came:1795896720.\u001b[2J",
  ])
    expect(read(word)).toBeUndefined();
  const told = questionFor({
    who: "Juno (project juno-shop)",
    system: "mac",
    account: "eva",
    workspace: "/Users/eva/ZeropsMate/P1",
    may: { level: "programs", apps: false },
    connects: true,
    lends: { kind: "always", at },
    lent: "",
    door: { keepOpen: true, came: came?.came, at },
    ends: false,
  });
  expect(told).toContain(`For how long: always, until you stop it on this Mac or in Mate.
It stays open, even when somebody else comes into Juno's server or changes it. It still closes and asks you when a new browser starts to give Juno work.
Somebody already came into Juno's server, and may have changed it:
  yesterday 03:12, over SSH
  8 June 03:12, from Mate's team
  and before that: Mate lists them all.
Press Return`);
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
