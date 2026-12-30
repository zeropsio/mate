// @effect-diagnostics nodeBuiltinImport:off globalDate:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, expect, it } from "@effect/vitest";

import { type Allowed, allowedIn, loanIn, makeAllowed, NOTHING, save } from "./allowed.ts";
import { makeLoan } from "./loan.ts";
import { writePid } from "./service.ts";
import { readSettings, writeSettings } from "./settings.ts";
import { makeNextStart, makeStop, stoppedIn } from "./stop.ts";

const folders: string[] = [];
const newFolder = () => {
  const folder = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-may-")));
  folders.push(folder);
  return folder;
};
afterEach(() => {
  for (const folder of folders.splice(0)) {
    NodeFS.chmodSync(folder, 0o700);
    NodeFS.rmSync(folder, { recursive: true, force: true });
  }
});

const settings = {
  project: "P1",
  host: "zcp.zerops",
  id: "0123456789abcdef",
  claim: false,
  workspace: "/work",
  path: "/bin",
};
const yes = { by: "eva", at: 1 };
const always = { kind: "always", by: "eva", at: 5 } as const;
const work = () => ({ kind: "work", by: "eva", at: Date.now() }) as const;
const all: Allowed = { level: "programs", apps: true, yes, loan: always };
const files: Allowed = { level: "files", apps: false, loan: always };
/** Connected before anyone was asked for how long, with what its connector kept then. */
const before = (kept: Readonly<Record<string, string>> = {}, more: object = {}) => {
  const root = newFolder();
  writeSettings(root, { ...settings, ...more });
  for (const [name, words] of Object.entries(kept)) {
    NodeFS.writeFileSync(NodePath.join(root, name), words);
  }
  return root;
};
/** Its person said this here by Return. */
const said = (what: Allowed) => {
  const root = before();
  save(root, what);
  return root;
};
/** The disk refuses this one file: a folder stands where it is written. */
const refuses = (root: string, name: string) => {
  const blocked = NodePath.join(root, name);
  NodeFS.mkdirSync(NodePath.join(blocked, "in"), { recursive: true });
  return () => NodeFS.rmSync(blocked, { recursive: true });
};
const may = ({ level, apps }: Allowed) => [level, apps];

// witness: apps/server/src/zerops/computer/host/allowed.ts | if (said === undefined || olderSince(root, said.at)) return NOTHING; → if (said === undefined) return { ...NOTHING, level: "programs" };
it("YC-MAYREAD: What cannot be read is files only and not lent, also where the file or what it says is gone; breaks: a damaged file gives a Mate the person's programs, or lends the computer for good", () => {
  const root = said(all);
  expect(allowedIn(root)).toEqual({ ...all, asksMac: undefined });
  const file = NodePath.join(root, "allowed.json");
  const whole = JSON.parse(NodeFS.readFileSync(file, "utf8"));
  const { yes: _, ...noYes } = whole;
  const { at, ...noTime } = whole;
  expect(at).toBeGreaterThan(0);
  for (const damaged of [
    "",
    "{",
    "true",
    JSON.stringify(noYes),
    JSON.stringify(noTime),
    JSON.stringify({ ...whole, level: "all" }),
  ]) {
    NodeFS.writeFileSync(file, damaged);
    expect(allowedIn(root)).toEqual(NOTHING);
    expect(loanIn(root).over).toBe(0);
  }
  NodeFS.writeFileSync(file, JSON.stringify({ ...whole, level: "files" }));
  expect(may(allowedIn(root))).toEqual(["files", false]);
  NodeFS.writeFileSync(file, JSON.stringify({ ...whole, loan: { kind: "ever" } }));
  expect(loanIn(root).over).toBe(0);
  NodeFS.rmSync(file);
  expect(allowedIn(root)).toEqual(NOTHING);
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | NodeFS.renameSync(`${file}.new`, file); → NodeFS.renameSync(`${file}.new`, file); endBefore(root); throw new Error("");
it.each(["allowed.json.new", "allowed.json"])(
  "YC-ONERETURN: A Return is saved whole, or all is as it was, now and at every later start (%s refused); breaks: the terminal says that nothing changed and the Mate has the programs, or has the computer for ever",
  (refused) => {
    const roots = [before(), said(files), said({ ...files, loan: work() })];
    if (refused === "allowed.json") roots.splice(1);
    for (const root of roots) {
      const was = allowedIn(root);
      const lent = loanIn(root);
      const frees = refuses(root, refused);
      // With a folder in its place it is not what it was; the rename alone is refused here.
      if (refused !== "allowed.json") {
        expect(() => save(root, { ...all, loan: { ...work(), at: 7 } })).toThrow();
        expect([allowedIn(root), loanIn(root)]).toEqual([was, lent]);
      } else {
        expect(() => save(root, { ...all, loan: work() })).toThrow();
      }
      frees();
      expect([allowedIn(root), loanIn(root)]).toEqual([was, lent]);
      expect([makeAllowed(root).now(), loanIn(root)]).toEqual([was, lent]);
      save(root, all);
      expect(may(makeAllowed(root).now())).toEqual(["programs", true]);
    }
  },
);

// witness: apps/server/src/zerops/computer/host/allowed.ts | unsay(fileOf(root)); →
// witness: apps/server/src/zerops/computer/host/allowed.ts | unsay(lacksFile(root)); →
it.each(["alone", "stopped before", "stopped after", "a full disk", "held", "no new file"])(
  "YC-LOANHOLD: Less that could not be saved leaves nothing lent at the next start, whatever else was pressed (%s); breaks: the person takes the programs back, and Go on from the page gives them to the Mate again",
  (how) => {
    for (const root of [said(all), before({}, { apps: true })]) {
      const file = NodePath.join(root, "allowed.json");
      const known = NodeFS.existsSync(file);
      if (how === "no new file" && !known) continue;
      const next = makeNextStart(root);
      const allowed = makeAllowed(root, next);
      const stop = makeStop(root, undefined, next);
      const frees = refuses(root, "allowed.json.new");
      if (how === "stopped before") stop.press();
      // Another program has it open: it is read, and neither replaced nor emptied.
      if (how === "held" && known) NodeFS.chmodSync(file, 0o400);
      if (how === "no new file") NodeFS.chmodSync(root, 0o500);
      expect(allowed.shorten(Date.now())).toBe(false);
      if (how === "stopped after") stop.press();
      // It takes the file and none of its words.
      if (how === "a full disk") NodeFS.writeFileSync(NodePath.join(root, "stopped"), "");
      const later = makeNextStart(root);
      const started = makeAllowed(root, later);
      started.begin();
      const held = makeStop(root, undefined, later);
      if (how !== "no new file") {
        expect(held.held()).toBeDefined();
        expect(held.goOn(held.held()!)).toBeUndefined();
      }
      expect([started.now(), started.lost()]).toEqual([NOTHING, true]);
      NodeFS.chmodSync(root, 0o700);
      frees();
      expect([allowedIn(root), makeAllowed(root).now()]).toEqual([NOTHING, NOTHING]);
      // Lent again here, it is files only: programs take Return in the terminal.
      expect(started.more({ loan: work() })).toBe(true);
      expect(may(allowedIn(root))).toEqual(["files", false]);
    }
  },
);

// witness: apps/server/src/zerops/computer/host/allowed.ts | state = { ...state, ...change }; → void change;
// witness: apps/server/src/zerops/computer/host/allowed.ts | nextStart.lacks("less", true);\n    return false; → return false;
it("YC-MAYLESS: Less holds at once where the disk refuses it, and a start before the disk took it begins stopped; breaks: the person takes the programs back on a full disk and the Mate has them again after a restart", () => {
  for (const change of [
    { level: "files", apps: false, yes: undefined },
    { apps: false },
    NOTHING,
  ]) {
    const root = said(all);
    const allowed = makeAllowed(root);
    const frees = refuses(root, "allowed.json.new");
    expect(allowed.less(change as Partial<Allowed>)).toBe(false);
    const less = allowed.now();
    expect(less).toMatchObject(change);
    expect(allowed.unkept()).toEqual({ level: less.level === "files", apps: true });
    expect(makeStop(root).held()).toBeDefined();
    frees();
    expect(allowed.settle()).toBe(true);
    expect([allowedIn(root), allowed.unkept(), stoppedIn(root)]).toEqual([
      less,
      undefined,
      undefined,
    ]);
  }
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | state = { ...state, ...change }; → state = { ...allowedIn(root), ...change };
// witness: apps/server/src/zerops/computer/host/allowed.ts | let state = allowedIn(root); → let state: Allowed = { ...allowedIn(root), level: "programs" };
it("YC-MAYMEMORY: Less is reckoned from what the program holds, not from a file that cannot be read just then, and where its start could read none it is files only; breaks: the person shortens a loan and the Mate loses its programs, or a damaged file gives them back", () => {
  const root = said(all);
  const allowed = makeAllowed(root);
  const file = NodePath.join(root, "allowed.json");
  const blocked = NodePath.join(root, "allowed.json.new");
  NodeFS.rmSync(file);
  NodeFS.mkdirSync(NodePath.join(file, "in"), { recursive: true });
  expect(allowed.shorten(9)).toBe(false);
  expect(allowed.now()).toMatchObject({ level: "programs", apps: true, loan: { at: 9 } });
  NodeFS.rmSync(file, { recursive: true });
  expect([allowed.settle(), NodeFS.existsSync(blocked)]).toEqual([true, false]);
  expect(allowedIn(root)).toMatchObject({ level: "programs", apps: true, loan: { at: 9 } });
  NodeFS.writeFileSync(file, "{");
  const unread = makeAllowed(root);
  expect([unread.now(), unread.less({ apps: false }), unread.now()]).toEqual([
    NOTHING,
    true,
    NOTHING,
  ]);
  expect(allowedIn(root)).toMatchObject({ level: "files", apps: false });
});

// witness: apps/server/src/zerops/computer/host/stop.ts | if (wrote !== undefined && wordsIn(root) === wrote) → if (true)
// witness: apps/server/src/zerops/computer/host/stop.ts | nextStart?.hold(); →
it("YC-UNSAVEDSTOP: The stop for the next start goes only with what it stood for: never the person's own, nor one an earlier start left, and it is back once they let the Mate go on; breaks: a disk that frees up lets a Mate go on that its person stopped", () => {
  const root = newFolder();
  const nextStart = makeNextStart(root);
  nextStart.lacks("less", true);
  const stop = makeStop(root, undefined, nextStart);
  // The person's own, in its place.
  expect(stop.press()).toBe(true);
  nextStart.lacks("less", false);
  expect(stoppedIn(root)).toBe(stop.held());
  nextStart.lacks("less", true);
  expect(stop.goOn(stop.held()!)).toBeUndefined();
  expect([stop.held(), stoppedIn(root) !== undefined]).toEqual([undefined, true]);
  nextStart.lacks("work", true);
  nextStart.lacks("less", false);
  expect(stoppedIn(root)).toBeDefined();
  // The next start: nobody but the person ends it.
  const later = makeNextStart(root);
  later.lacks("less", true);
  later.lacks("less", false);
  expect(makeStop(root).held()).toBeDefined();
  nextStart.lacks("work", false);
  expect(stoppedIn(root)).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | else if (waitsFromBefore(root)) keep(state); → else keep(state);
it("YC-MAYBEFORE: A computer from before goes on as it was, lent always, until its person chooses once; breaks: an update takes a computer from its Mate, or gives it more", () => {
  const words = JSON.stringify(yes);
  const cases: ReadonlyArray<readonly [string, ReturnType<typeof may>]> = [
    [before(), ["before", false]],
    [before({}, { apps: true }), ["before", true]],
    [before({ "apps-allowed": "" }), ["before", true]],
    [before({}, { levels: true }), ["files", false]],
    [before({ "apps-allowed": "" }, { levels: true }), ["files", false]],
    [before({ "programs-allowed": words }), ["programs", false]],
    [before({ "programs-allowed": words, "apps-allowed": "" }), ["programs", true]],
    [before({ "programs-allowed": "" }), ["files", false]],
    [before({ "programs-allowed": '{"by":"eva"}' }), ["files", false]],
  ];
  for (const [root, was] of cases) {
    const allowed = makeAllowed(root);
    allowed.begin();
    expect(may(allowed.now())).toEqual(was);
    expect(loanIn(root)).toEqual({ kind: "always", before: true });
    expect(NodeFS.existsSync(NodePath.join(root, "allowed.json"))).toBe(false);
    // One choice of its person's: from then on this alone holds.
    expect(allowed.less({ loan: always })).toBe(true);
    expect([may(allowedIn(root)), loanIn(root).before]).toEqual([was, undefined]);
    NodeFS.rmSync(NodePath.join(root, "allowed.json"));
    expect(allowedIn(root)).toEqual(NOTHING);
  }
});

// witness: apps/server/src/zerops/computer/host/before.ts | if (chosen?.level !== "programs") return LEAST; →
it("YC-CHOICETAKEN: What a line from before left for the next start is taken by the first one, whole, and one that cannot be read is the least; breaks: a file cut by a full disk leaves the Mate what the person was just taking away", () => {
  const was = { "programs-allowed": JSON.stringify(yes), "apps-allowed": "" };
  const newer = { by: "eva", at: 2 };
  const cases = [
    [JSON.stringify({ level: "files", apps: false }), "files", false],
    [JSON.stringify({ level: "programs", apps: false, yes: newer }), "programs", false],
    [JSON.stringify({ level: "programs", apps: true, yes: newer }), "programs", true],
    ['{"level":"pro', "files", false],
  ] as const;
  for (const kept of [{}, was]) {
    for (const [waits, level, apps] of cases) {
      const root = before({ ...kept, "chosen.json": waits }, { levels: true });
      const start = makeAllowed(root);
      start.begin();
      const now = start.now();
      expect(may(now)).toEqual([level, apps]);
      expect(now.yes).toEqual(level === "programs" ? newer : undefined);
      // macOS is asked only for what is new.
      expect(now.asksMac === true).toBe(apps && kept !== was);
      expect(NodeFS.existsSync(NodePath.join(root, "chosen.json"))).toBe(false);
      expect(may(makeAllowed(root).now())).toEqual([level, apps]);
    }
  }
});

/** What a connector from before `allowed.json` finds here: what it reads, as it reads it. */
const olderFinds = (root: string) => {
  const there = (name: string) => NodeFS.existsSync(NodePath.join(root, name));
  const { levels, apps } = readSettings(root);
  if (there("programs-allowed") || there("chosen.json")) return "programs";
  if (levels !== true) return "as before";
  return there("apps-allowed") || apps === true ? "apps" : "files";
};

// witness: apps/server/src/zerops/computer/host/allowed.ts |   endBefore(root);\n}; → };
// witness: apps/server/src/zerops/computer/host/allowed.ts | if (words !== undefined) endBefore(root); → if (words !== undefined) void 0;
it("YC-OLDERAFTER: An older connector that starts after the first choice finds files only, whatever was chosen, for it knows no end; a file the disk keeps leaves the new one in charge and goes at a later start; breaks: a Mate not updated yet has a computer always that its person lent for two hours", () => {
  const kept = {
    "programs-allowed": JSON.stringify(yes),
    "apps-allowed": "",
    "chosen.json": JSON.stringify({ level: "programs", apps: true, yes }),
  };
  for (const next of [all, files, { ...all, loan: work() }, { ...all, loan: "before" } as const]) {
    const root = before(kept, { apps: true });
    save(root, next);
    expect(olderFinds(root)).toBe("files");
    expect(may(allowedIn(root))).toEqual(may(next));
  }
  const root = before(kept);
  const file = NodePath.join(root, "programs-allowed");
  NodeFS.rmSync(file);
  const frees = refuses(root, "programs-allowed");
  save(root, files);
  expect(may(makeAllowed(root).now())).toEqual(["files", false]);
  frees();
  NodeFS.writeFileSync(file, JSON.stringify(yes));
  const start = makeAllowed(root);
  start.begin();
  expect(may(start.now())).toEqual(["files", false]);
  expect(olderFinds(root)).toBe("files");
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | return !start.goesByIt && start.since > at; → return false;
// witness: apps/server/src/zerops/computer/host/allowed.ts | if (older) less(NOTHING); → void NOTHING;
// witness: apps/server/src/zerops/computer/host/service.ts | older() ? "" : → false ? "" :
it("YC-OLDERBETWEEN: Where an older connector ran here since the last choice, the new one begins with files only and lent to nobody; breaks: what the person took away while the older one ran is back after the update", () => {
  const root = said(all);
  const pid = NodePath.join(root, "run.pid");
  // It ran before the choice: the choice is newer.
  NodeFS.writeFileSync(pid, `${process.ppid} 5`);
  expect(may(allowedIn(root))).toEqual(["programs", true]);
  NodeFS.writeFileSync(pid, `${process.ppid} ${Date.now() + 1_000}`);
  expect(allowedIn(root)).toEqual(NOTHING);
  const start = makeAllowed(root);
  const tellStart = writePid(root, "run", start.older);
  // One that ends right here leaves it for the next.
  expect([start.now(), allowedIn(root)]).toEqual([NOTHING, NOTHING]);
  tellStart();
  expect(NodeFS.readFileSync(pid, "utf8")).not.toContain("allowed");
  start.begin();
  tellStart();
  expect(NodeFS.readFileSync(pid, "utf8")).toContain("allowed");
  expect(allowedIn(root)).toEqual(NOTHING);
  expect(makeLoan(root, { said: () => allowedIn(root).loan }).open()).toBe(false);
  save(root, all);
  expect(may(allowedIn(root))).toEqual(["programs", true]);
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | loan?.kind === "always" ? loan.by : undefined → loan?.by
it("YC-LOANSHORTER: From elsewhere a loan only gets shorter, one for this work never starts anew, and one the disk takes no word of holds at once; breaks: the Mate asks for more time and has it", () => {
  for (const loan of [always, "before"] as const) {
    const root = said({ ...all, loan });
    const allowed = makeAllowed(root);
    const now = Date.now();
    const frees = refuses(root, "allowed.json.new");
    expect(allowed.shorten(now)).toBe(false);
    expect(allowed.shorten(now + 9)).toBe(false);
    expect(allowed.now().loan).toMatchObject({ kind: "work", at: now });
    expect(allowed.unkept()).toEqual({ level: false, apps: false });
    expect(stoppedIn(root)).toBeDefined();
    frees();
    allowed.settle();
    expect(allowed.shorten(now + 9)).toBe(true);
    expect(allowedIn(root).loan).toMatchObject({ kind: "work", at: now });
    expect(may(allowedIn(root))).toEqual(["programs", true]);
  }
});
