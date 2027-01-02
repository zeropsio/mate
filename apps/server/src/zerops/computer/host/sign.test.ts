// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";

import { commandIsOurs, commandWords } from "./service.ts";
import { drawn, entriesAt, here, signPart, takeSign, writePart } from "./sign.ts";

const facts = {
  who: "Juno (project shop)",
  system: "windows",
  level: "programs",
  apps: false,
  stopped: undefined,
  loan: { kind: "always" },
  doing: [],
  now: Date.now(),
} as const;
const run = { label: "npm test", startedAt: new Date().setHours(9, 5, 0, 0) };

// witness: apps/server/src/zerops/computer/host/sign.ts | doing.length > 0 → false
it("YS-SIGNWORDS: The sign says what the Mate may do here, what it runs, and that a stopped one still ends something; breaks: the person walks away from a computer that says nothing runs while it does", () => {
  expect(signPart(facts)).toMatchObject({
    title: "Juno (project shop) can use this PC's programs, files and accounts",
    line: "Nothing running.",
    presses: [{ label: "Stop Juno here", pressed: { act: "stop" } }],
  });
  expect(signPart({ ...facts, level: "files" }).title).toBe(
    "Juno (project shop) can only exchange files with this PC",
  );
  const doing = [{ label: "Using Numbers", startedAt: run.startedAt }, run];
  const gave = { from: "Safari on iPhone", at: run.startedAt };
  expect(signPart({ ...facts, doing, gave })).toMatchObject({
    line: "2 things running.",
    lines: [
      "Now: Using Numbers, since 09:05",
      "Now: npm test, since 09:05",
      "Last work from Safari on iPhone, 09:05",
      "Always, until you stop it",
    ],
    presses: [{ pressed: { act: "end-runs" } }, { pressed: { act: "stop" } }],
  });
  expect(signPart({ ...facts, away: "Not connected." }).line).toBe("Not connected.");
  const stopped = { ...facts, stopped: 5 };
  expect(signPart({ ...stopped, doing: [run] }).line).toContain("still ending");
  expect(signPart(stopped)).toMatchObject({
    line: "Nothing new starts here. What it changed or sent stays. What it left in the background may still run.",
    presses: [{ pressed: { act: "go-on", stopped: 5 } }],
  });
});

// witness: apps/server/src/zerops/computer/host/sign.ts | over === undefined ? {} : { lends: true as const } → {}
it("YS-SIGNLOAN: The sign says until when the Mate may use the computer, that it is no longer lent with one press to lend it again, and where it is stopped too, both with one press for both; breaks: the person lets it go on and nothing starts", () => {
  const today = new Date().setHours(16, 40, 0, 0);
  const now = today + 3_600_000;
  const until = today + 21 * 3_600_000 + 40 * 60_000;
  const lent = { ...facts, now, loan: { kind: "work", until } };
  expect(signPart(lent).lines).toEqual([
    "Nothing running.",
    "For this work, until tomorrow 14:20 at the latest",
  ]);
  // An older connector that has the sign for them all draws this alone.
  expect(signPart(lent).line).toBe(
    "Nothing running. For this work, until tomorrow 14:20 at the latest.",
  );
  const over = { ...lent, loan: { kind: "work", until, over: today } };
  expect(signPart({ ...over, doing: [run] })).toMatchObject({
    title: "This PC is no longer lent to Juno (project shop) since 16:40",
    presses: [
      { label: "Lend it again", pressed: { act: "lend" } },
      { pressed: { act: "end-runs" } },
      { pressed: { act: "stop" } },
    ],
  });
  expect(signPart({ ...over, stopped: 5 })).toMatchObject({
    lines: [expect.any(String), "Also no longer lent since 16:40."],
    presses: [{ pressed: { act: "go-on", stopped: 5, lends: true } }],
  });
  expect(signPart({ ...facts, loan: { kind: "always", before: true } }).presses).toMatchObject([
    { pressed: { act: "heard" } },
    { pressed: { act: "stop" } },
  ]);
});

const folderOf = (projects: Readonly<Record<string, string>>) => {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-sign-"));
  for (const [project, program] of Object.entries(projects)) {
    const root = NodePath.join(folder, project);
    NodeFS.mkdirSync(root);
    NodeFS.writeFileSync(NodePath.join(root, "program.mjs"), program);
    NodeFS.writeFileSync(NodePath.join(root, "settings.json"), "{}");
    NodeFS.writeFileSync(NodePath.join(root, "run.pid"), `${process.ppid} ${Date.now()}`);
    writePart(root, signPart({ ...facts, who: "Juno", stopped: 5 }));
  }
  return folder;
};

// witness: apps/server/src/zerops/computer/host/sign.ts | if (waiting.length > 1) { → if (waiting.length > 99) {
it("YS-GOONONE: In a terminal only the Mate that is named goes on; breaks: a person lets one go on and every other one they stopped works again", async () => {
  const folder = folderOf({ P1: "", P2: "" });
  const pressed = (project: string) =>
    NodeFS.existsSync(NodePath.join(folder, project, "pressed.json"));
  expect([await here(folder, ["go-on"]), pressed("P1"), pressed("P2")]).toEqual([64, false, false]);
  expect([await here(folder, ["go-on", "Juno"]), pressed("P1")]).toEqual([64, false]);
  const going = here(folder, ["go-on", "p2"]);
  expect([pressed("P1"), pressed("P2")]).toEqual([false, true]);
  writePart(NodePath.join(folder, "P2"), signPart({ ...facts, who: "Juno" }));
  expect(await going).toBe(0);
});

// witness: apps/server/src/zerops/computer/host/sign.ts | now.presses.some((one) => JSON.stringify(one.pressed) === JSON.stringify(pressed)); → JSON.stringify(now.lines) === JSON.stringify(part.lines);
it("YS-STOPSAID: Stop in a terminal answers with what stands once it is stopped, also when the Mate began other work meanwhile; breaks: the person who pressed Stop reads that the Mate can still use the computer", async () => {
  const folder = folderOf({ P1: "" });
  const root = NodePath.join(folder, "P1");
  const working = { ...facts, who: "Juno" };
  writePart(root, signPart(working));
  const stopping = here(folder, ["stop"]);
  writePart(root, signPart({ ...working, doing: [run] }));
  let answered = false;
  void stopping.then(() => (answered = true));
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(answered).toBe(false);
  writePart(root, signPart({ ...working, stopped: 5 }));
  expect(await stopping).toBe(0);
});

// witness: apps/server/src/zerops/computer/host/service.ts | || continue` → || true`
it("YS-COMMANDKNOWS: The command on a Linux computer asks a program that knows it; breaks: one connector not updated yet comes first and nobody can be stopped there", () => {
  const folder = folderOf({
    A: 'if ("mate-connector go-on") process.exit(64);',
    B: 'console.log(["mate-connector lend", ...process.argv.slice(2)].join("|"));',
    C: 'console.log(["mate-connector let-in", ...process.argv.slice(2)].join("|"));',
  });
  const file = NodePath.join(folder, "mate-connector");
  NodeFS.writeFileSync(file, commandWords(process.execPath, folder));
  const asks = () => NodeChildProcess.spawnSync("/bin/sh", [file, "stop"], { encoding: "utf8" });
  expect(asks().stdout).toBe(`mate-connector let-in|here|${folder}|stop\n`);
  NodeFS.rmSync(NodePath.join(folder, "C"), { recursive: true });
  expect(asks().stdout).toBe(`mate-connector lend|here|${folder}|stop\n`);
  // Where none knows the newest of it, one that knows less still stops.
  NodeFS.rmSync(NodePath.join(folder, "B"), { recursive: true });
  expect(asks().status).toBe(64);
});

// witness: apps/server/src/zerops/computer/host/service.ts | "# Zerops Mate Connector, which lends"; → "# Zerops Mate Connector";
it("YS-COMMANDSTAYS: The command takes the place of one from before loans and is not taken for one by such a connector; breaks: a connector not updated yet puts its own there and nobody can lend the computer again", () => {
  const words = commandWords("node", "/there").split("\n");
  // The one line such a connector knows its own command by.
  const before = "# Zerops Mate Connector";
  expect(words[1]).not.toBe(before);
  expect(commandIsOurs(words.join("\n"))).toBe(true);
  expect(commandIsOurs(["#!/bin/sh", before, "exit 1"].join("\n"))).toBe(true);
  expect(commandIsOurs("#!/bin/sh\n# Another's\n")).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/sign.ts | if (stood && !lives) → if (stood)
it("YS-SIGNBACK: A program that starts again takes the sign its last one left, and never one that lives has; breaks: after an update the menu bar has no sign and no Stop until the Mac restarts", () => {
  const folder = folderOf({ P1: "", P2: "" });
  const lock = NodePath.join(folder, "sign.lock");
  // This program's own project, beside the number of its last start, which nobody has now.
  NodeFS.writeFileSync(NodePath.join(folder, "P1", "run.pid"), `${process.pid} ${Date.now()}`);
  const { pid: gone } = NodeChildProcess.spawnSync("/usr/bin/true");
  NodeFS.writeFileSync(lock, `${gone} ${Date.now()}`);
  expect(takeSign(folder)).toBe(true);
  NodeFS.writeFileSync(lock, `${process.ppid} ${Date.now()}`);
  expect(takeSign(folder)).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/sign.ts | lines: lines.flatMap(wrapped) → lines
it("YS-SIGNWRAP: A long sentence goes over more lines of the menu and stays whole in the terminal; breaks: the menu is wider than the screen", () => {
  const part = {
    ...signPart({ ...facts, stopped: 5 }),
    root: "/there/P1",
  };
  const lines = drawn(part).lines ?? [];
  expect(lines.length).toBeGreaterThan(1);
  expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(56);
  expect(lines.join(" ")).toBe(part.lines?.join(" "));
});

// witness: apps/server/src/zerops/computer/host/sign.ts | door.state !== "open" → door.state === "asking"
it("YS-DOOR: The sign names the entry and offers one press for it, a Stop and an ended loan.", () => {
  const asked = {
    random: "one",
    stopped: 5,
    rights: {},
    end: {},
    numbers: [2],
    reasons: [{ kind: "mate_entered", number: 2, at: new Date(run.startedAt).toISOString() }],
  };
  const door = { inForce: true, state: "closed", asked, reasons: asked.reasons, knows: [] };
  const page = entriesAt("P1", "https://web.test/x");
  expect(page).toBe("https://web.test/mate/P1?see=entries");
  const shown = {
    ...facts,
    entries: page,
    system: "mac",
    stopped: 5,
    loan: { kind: "work", over: 4 },
    door,
  } as const;
  const part = signPart(shown);
  expect(part.title).toBe("Juno can't use this Mac");
  expect(part.lines).toEqual([
    "Somebody connected to Juno's server at 09:05. We can't tell who, or what they changed.",
    "Juno works without this Mac until you let it in.",
    "You stopped it too.",
    expect.stringContaining("Also no longer lent since"),
  ]);
  expect(part.closed).toBe(true);
  expect(part.presses[1]).toEqual({
    label: "See who came in",
    pressed: { act: "see-entries", page },
  });
  const checks = signPart({ ...shown, door: { ...door, state: "asking" } });
  expect(checks.title).toBe("Juno can't use this Mac for a moment");
  expect(checks.closed).toBeUndefined();
  expect(part.presses[0]).toEqual({
    label: "Let Juno in",
    pressed: { act: "let-in", random: "one", lends: true },
  });
  expect(
    signPart({ ...shown, door: { ...door, state: "open", reasons: [] } }).presses[0]?.pressed.act,
  ).toBe("let-in");
  expect(signPart({ ...shown, door: { ...door, inForce: false } }).presses[0]?.pressed.act).toBe(
    "go-on",
  );
});

// witness: apps/server/src/zerops/computer/host/sign.ts | random: letIn.random, device: true → random: letIn.random
it("YS-DEVICE: That it was them from their other computer is a press of its own under the yes, only where it is offered; breaks: the plain yes makes whoever came in known for good, or the person is asked about their laptop every day", () => {
  const door = {
    inForce: true,
    state: "closed",
    asked: { random: "one", stopped: null, rights: {}, end: {}, numbers: [2], reasons: [] },
    reasons: [],
    knows: [],
  };
  const labels = (device?: string) =>
    signPart({
      ...facts,
      door: { ...door, asked: { ...door.asked, ...(device ? { device } : {}) } },
    }).presses.map(({ label, pressed }) => [label, "device" in pressed]);
  expect(labels()[0]).toEqual(["Let Juno in", false]);
  expect(labels().flat()).not.toContain(true);
  expect(labels("laptop").slice(0, 2)).toEqual([
    ["Let Juno in", false],
    ["It was me: don't ask about that computer again", true],
  ]);
  const over = { ...facts, loan: { ...facts.loan, over: facts.now } };
  const asked = { ...door.asked, device: "laptop" };
  // It says nothing of lending, so what was no longer lent stays so.
  expect(signPart({ ...over, door: { ...door, asked } }).presses[1]?.pressed).toEqual({
    act: "let-in",
    random: "one",
    device: true,
  });
});
