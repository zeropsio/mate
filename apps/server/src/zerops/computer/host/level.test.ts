// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, expect, it } from "@effect/vitest";

import { headLine, readFiles } from "../wire.ts";
import { confine } from "./confine.ts";
import { filesOf, listOf, plan, reached, receive } from "./files.ts";
import { makeAllowed } from "./allowed.ts";
import { chosenBy, questionFor, readConnecting } from "./connect.ts";
import {
  choiceWaits,
  chosenLost,
  dropYes,
  keepYes,
  leaveChosen,
  levelIn,
  loanIn,
  makeLevel,
  ranIn,
  saidYes,
  takeChosen,
} from "./level.ts";
import { lend, makeLoan } from "./loan.ts";
import { writeSettings } from "./settings.ts";
import { addressOf, digestOf, nextProgram, releasesOf } from "./update.ts";

const folders: string[] = [];
const newFolder = () => {
  const folder = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "level-")));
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
const asks = (root: string) => writeSettings(root, { ...settings, levels: true });
const yes = { by: "eva", at: 1 };

// witness: apps/server/src/zerops/computer/host/level.ts | return words !== undefined || asked(root) ? "files" : "before"; → return asked(root) ? "files" : "programs";
it("YC-LEVELREAD: Without a whole yes on its disk a computer that asks lets the Mate exchange files only; breaks: a damaged file, or one computer connected long ago, gives a Mate the person's programs", () => {
  const root = newFolder();
  writeSettings(root, settings);
  expect(levelIn(root)).toBe("before");
  asks(root);
  expect(levelIn(root)).toBe("files");
  keepYes(root, yes);
  expect(levelIn(root)).toBe("programs");
  for (const damaged of ["", "{", "{}", '{"by":"eva"}', "true"]) {
    NodeFS.writeFileSync(NodePath.join(root, "programs-allowed"), damaged);
    expect(levelIn(root)).toBe("files");
  }
  writeSettings(root, settings);
  expect(levelIn(root)).toBe("files");
});

// witness: apps/server/src/zerops/computer/host/level.ts | now: (): ZeropsComputerLevel => (holds() ? "files" : levelIn(root)), → now: (): ZeropsComputerLevel => levelIn(root),
it("YC-LEVELLESS: Less holds at once, also while the disk refuses it, and only a new yes ends it; breaks: the person takes the programs back on a full disk and the Mate goes on running them", () => {
  const root = newFolder();
  asks(root);
  keepYes(root, yes);
  const level = makeLevel(root);
  NodeFS.chmodSync(root, 0o500);
  level.lower();
  expect([level.now(), level.unkept(), level.yes()]).toEqual(["files", true, undefined]);
  NodeFS.chmodSync(root, 0o700);
  level.settle();
  expect([levelIn(root), level.unkept()]).toEqual(["files", false]);
  keepYes(root, { ...yes, at: 2 });
  expect([level.now(), level.yes()]).toEqual(["programs", { by: "eva", at: 2 }]);
});

// witness: apps/server/src/zerops/computer/host/level.ts | if (taken === undefined) return; → return;
it("YC-LEVELBEFORE: A computer from before that is set to files only stays so over a restart; breaks: it runs programs again after the next start", () => {
  const root = newFolder();
  writeSettings(root, settings);
  makeLevel(root).lower();
  expect(makeLevel(root).now()).toBe("files");
  dropYes(root);
  expect(levelIn(root)).toBe("files");
});

/** A start of the program, as it reads what the person said. */
const start = (root: string) => {
  const allowed = makeAllowed(root);
  const level = makeLevel(root);
  const { asksMac, lost } = takeChosen(root, level, allowed);
  return { level, allowed, asksMac, loan: makeLoan(root, { lost }) };
};
/** Lent always, with programs and apps, by an earlier Return. */
const lentAll = () => {
  const root = newFolder();
  asks(root);
  keepYes(root, { by: "eva", at: 0 });
  makeAllowed(root).set(true);
  lend(root, { kind: "always", by: "eva", at: 1 });
  return root;
};
const always = { kind: "always", by: "eva", at: Date.UTC(2027, 0, 5) } as const;

// witness: apps/server/src/zerops/computer/host/level.ts | const closed = !replaces || tried(() => close(root)); → const closed = true;
// witness: apps/server/src/zerops/computer/host/level.ts | gives === (yes !== undefined) && → true &&
// witness: apps/server/src/zerops/computer/host/level.ts | if (left?.level !== undefined && !left.apps && allowed.now()) allowed.set(false); →
it.each(["programs-allowed.new", "loan.json.new"])(
  "YC-ONERETURN: Where one part of a Return can't be saved (%s), what it takes away is gone and nothing is lent, at that start and at every later one; breaks: the terminal says that nothing is lent and the Mate has the programs for ever",
  (file) => {
    const root = lentAll();
    NodeFS.mkdirSync(NodePath.join(root, file));
    leaveChosen(root, { level: "programs", apps: false, yes, loan: always });
    expect(loanIn(root).over).toBe(0);
    const now = start(root);
    expect([now.loan.open(), now.allowed.now(), loanIn(root).over]).toEqual([false, false, 0]);
    NodeFS.rmdirSync(NodePath.join(root, file));
    now.level.settle();
    const later = start(root);
    expect([later.loan.open(), later.allowed.now()]).toEqual([false, false]);
    // Lent anew, it holds.
    leaveChosen(root, { loan: always });
    expect(start(root).loan.open()).toBe(true);
    // For how long alone was said.
    NodeFS.mkdirSync(NodePath.join(root, "loan.json.new"));
    leaveChosen(root, { loan: { ...always, kind: "work" } });
    expect([start(root).loan.open(), start(root).loan.open()]).toEqual([false, false]);
    NodeFS.rmdirSync(NodePath.join(root, "loan.json.new"));
    leaveChosen(root, { loan: always });
    expect(start(root).loan.now()).toMatchObject(always);
    expect(start(root).loan.open()).toBe(true);
  },
);

// witness: apps/server/src/zerops/computer/host/level.ts | !level.unkept() && → true &&
it("YC-ONERETURNLESS: Programs the disk does not give up stay taken, with nothing lent, until it does; breaks: the next start gives the Mate back what its person took away", () => {
  const root = lentAll();
  leaveChosen(root, { level: "files", apps: false, loan: always });
  NodeFS.chmodSync(root, 0o500);
  const now = start(root);
  const held = [now.level.now(), now.loan.open()];
  NodeFS.chmodSync(root, 0o700);
  expect(held).toEqual(["files", false]);
  const later = start(root);
  expect([later.level.now(), later.allowed.now(), later.loan.open()]).toEqual([
    "files",
    false,
    false,
  ]);
  // One file alone is held, as Windows holds one that is open: the choice stays for the next start.
  leaveChosen(root, { level: "files", apps: false, loan: always });
  const { lost } = takeChosen(root, { ...makeLevel(root), unkept: () => true }, makeAllowed(root));
  expect([lost, loanIn(root).over, choiceWaits(root)]).toEqual([true, 0, true]);
});

// witness: apps/server/src/zerops/computer/host/level.ts | lost: replaces && !lent }; → lost: false };
// witness: apps/server/src/zerops/computer/host/level.ts | if (!closed) level.waiting.refuse(true); →
it("YC-ONERETURNLOCKED: Where not even the loan before can be taken off, the program treats it as over from that moment, and so does a start after it; breaks: a locked file keeps the computer lent for ever", () => {
  const root = lentAll();
  leaveChosen(root, { level: "programs", apps: false, yes, loan: { ...always, kind: "work" } });
  const files = ["loan.json", "chosen.json"].map((name) => NodePath.join(root, name));
  for (const file of files) NodeFS.chmodSync(file, 0o400);
  NodeFS.chmodSync(root, 0o500);
  const now = start(root);
  const held = [now.loan.open(), start(root).loan.open(), loanIn(root).over];
  NodeFS.chmodSync(root, 0o700);
  expect(held).toEqual([false, false, 0]);
  now.level.settle();
  expect([now.level.unkept(), choiceWaits(root), now.loan.open()]).toEqual([false, false, false]);
  expect(start(root).loan.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/level.ts | if (left === undefined || !replacesLoan(root, left)) return; → return;
it("YC-PASSEDOVER: A loan a line left without a start is never lent after a later word about it, and what that line took away is; breaks: a line cut months ago lends the computer always at the next update", () => {
  const root = lentAll();
  leaveChosen(root, { level: "files", apps: false, loan: always });
  const level = makeLevel(root);
  level.passOver();
  expect([level.now(), loanIn(root).over]).toEqual(["files", 0]);
  lend(root, { kind: "work", by: "eva", at: performance.timeOrigin });
  const later = start(root);
  expect([later.level.now(), later.loan.now().kind, later.loan.open()]).toEqual([
    "files",
    "work",
    true,
  ]);
});

// witness: apps/server/src/zerops/computer/host/level.ts | (waitingWords(root) === "" || asksHowLong(root)) → true
it("YC-LOANFROMBEFORE: What a connector from before loans left is no loan and ends none; breaks: an update lends a computer anew, or takes it from its Mate", () => {
  const files = {
    "chosen.json": [
      JSON.stringify({ level: "programs", apps: true, yes }),
      JSON.stringify({ level: "files", apps: false }),
      '{"level":"pro',
    ],
    "programs-allowed": [JSON.stringify(yes), ""],
    "apps-allowed": [""],
    "programs-ran": [""],
    "pressed.json": [JSON.stringify({ act: "go-on", stopped: 1 })],
    stopped: ["1"],
  };
  for (const [name, all] of Object.entries(files)) {
    for (const words of all) {
      const root = newFolder();
      writeSettings(root, settings);
      NodeFS.writeFileSync(NodePath.join(root, name), words);
      expect(start(root).loan.now()).toEqual({ kind: "always", before: true });
      expect(NodeFS.existsSync(NodePath.join(root, "loan.json"))).toBe(false);
    }
  }
});

// witness: apps/server/src/zerops/computer/host/level.ts | if (any || readChosen(root)?.yes !== undefined) refused = waitingWords(root); → void any;
it("YC-NOAFTERYES: A yes that could not be kept is not tried again after any later no; breaks: the disk frees up and the Mate has the apps or the programs again, against the person's last word", () => {
  const more = { level: "programs", apps: true, yes } as const;
  const allows = (root: string) => {
    const { level, allowed } = start(root);
    return [level.now(), allowed.now()];
  };
  // The disk has no room for the yes: a folder stands where it is written.
  const full = newFolder();
  writeSettings(full, settings);
  const blocked = NodePath.join(full, "programs-allowed.new");
  NodeFS.mkdirSync(blocked);
  leaveChosen(full, more);
  expect(allows(full)).toEqual(["before", false]);
  expect(chosenLost(full, more)).toBe(true);
  NodeFS.rmdirSync(blocked);
  expect(allows(full)).toEqual(["before", false]);
  // The disk gives nothing up: the yes is not taken, and each no ends it once the disk does.
  for (const no of ["files", "apps"] as const) {
    const root = newFolder();
    asks(root);
    leaveChosen(root, more);
    NodeFS.chmodSync(root, 0o500);
    const { level, allowed } = start(root);
    expect([level.now(), allowed.now()]).toEqual(["files", false]);
    if (no === "files") level.lower();
    else allowed.set(false);
    const said = no === "files" ? level : allowed;
    expect(said.unkept()).toBe(true);
    NodeFS.chmodSync(root, 0o700);
    said.settle();
    expect(said.unkept()).toBe(false);
    expect(allows(root)).toEqual(["files", false]);
  }
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | waiting.refuse(); →
it("YC-NOAPPSAFTERYES: A no to apps ends a yes to them that no start has taken yet; breaks: the person switches apps off and the next start switches them on", () => {
  const root = newFolder();
  asks(root);
  const { allowed } = start(root);
  leaveChosen(root, { level: "programs", apps: true, yes });
  allowed.set(false);
  expect(start(root).allowed.now()).toBe(false);
});

const serve = async (answers: Readonly<Record<string, string>>) => {
  const server = NodeHttp.createServer((asked, answer) => {
    const body = answers[asked.url ?? ""];
    if (body === "away") return answer.writeHead(302, { location: "/other" }).end();
    // As the live address answers a name it does not have: with its page.
    return answer.end(body ?? "<!doctype html>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  return { from: `http://127.0.0.1:${port}`, close: () => server.close() };
};

// witness: apps/server/src/zerops/computer/host/update.ts | program !== undefined && digestOf(program) === latest.program ? program : undefined → program
it("YC-NEXTPROGRAM: The connector takes its next version only whole, and only from its own address; breaks: a page or half a file takes the connector's place and the computer is gone", async () => {
  const digest = digestOf(Buffer.from("next"));
  const live = "/computer/releases/latest/download/latest.json";
  const file = "/computer/releases/download/v1.0.10/program.mjs";
  const latest = JSON.stringify({ version: "1.0.10", program: digest });
  const cases = [
    [{ [live]: latest, [file]: "next" }, "next"],
    // Its downloads stand elsewhere, and what comes from there is held to the same digest.
    [{ [live]: latest, [file]: "away", "/other": "next" }, "next"],
    [{ [live]: latest, [file]: "away" }, undefined],
    [{ [live]: latest, [file]: "nex" }, undefined],
    [{ [live]: latest }, undefined],
    [{ [live]: JSON.stringify({ version: "../1", program: digest }) }, undefined],
    [{}, undefined],
  ] as const;
  for (const [answers, got] of cases) {
    const { from, close } = await serve(answers);
    expect((await nextProgram(from, "0"))?.toString()).toBe(got);
    expect(await nextProgram(from, digest)).toBeUndefined();
    close();
  }
  expect(addressOf(undefined)).toBe("https://mate.zerops.io");
  expect(addressOf("http://example.com")).toBeUndefined();
  expect(addressOf("nonsense")).toBeUndefined();
  expect(releasesOf("https://example.com")).toBe("https://get.zerops.io/mate-connector/releases");
});

// witness: apps/server/src/zerops/computer/host/update.ts | if (version !== undefined && olderVersion(latest.version, version)) return undefined; →
it("YC-NOTOLDER: A computer never goes back to an older connector; breaks: a cache with yesterday's answer takes a fix off every computer again", async () => {
  const { from, close } = await serve({
    "/computer/releases/latest/download/latest.json": JSON.stringify({
      version: "1.0.9",
      program: digestOf(Buffer.from("old")),
    }),
    "/computer/releases/download/v1.0.9/program.mjs": "old",
  });
  expect(await nextProgram(from, "0", "1.0.10")).toBeUndefined();
  expect((await nextProgram(from, "0", "1.0.8"))?.toString()).toBe("old");
  close();
});

const at = 1_700_000_000_000;
const head = (to: string, size: number, link?: string) => ({
  to,
  size,
  at,
  mode: 0o755,
  ...(link === undefined ? {} : { link }),
});
const sent = async function* (
  files: Readonly<Record<string, string>>,
  links: ReadonlyArray<string>,
) {
  const heads = Object.entries(files).map(([to, text]) => head(to, text.length));
  const linked = links.map((to) => head(to, 0, "/etc"));
  for (const one of linked) yield headLine(one);
  for (const one of heads) {
    yield headLine(one);
    yield Buffer.from(files[one.to] ?? "");
  }
  yield headLine({ last: true, all: [...linked, ...heads] });
};
const never = () => false;

// witness: apps/server/src/zerops/computer/host/files.ts | if (plain && head.link !== undefined) return nowhere; →
it("YC-FILESPLAIN: With only files allowed a copy leaves plain files that start nothing, and no link; breaks: a link of the Mate's stands in the person's folder", async () => {
  const folder = newFolder();
  const got = await receive(folder, "shop", sent({ "a/run.sh": "hi" }, ["out"]), never, "plain");
  expect(got.links).toBe(1);
  const file = NodePath.join(folder, "shop/a/run.sh");
  expect(NodeFS.readFileSync(file, "utf8")).toBe("hi");
  expect(NodeFS.existsSync(NodePath.join(folder, "shop/out"))).toBe(false);
  expect(NodeFS.statSync(file).mode & 0o111).toBe(0);
  expect(
    await plan(folder, "shop", [head("a/run.sh", 2), head("out", 0, "/etc")], "plain"),
  ).toEqual([]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | if (reach === "plain" && !(await straight(folder, path))) { → if (reach !== "plain") {
it("YC-FILESSTRAIGHT: With only files allowed nothing goes through a link the person has in the folder; breaks: their other files are read or changed", async () => {
  const folder = newFolder();
  const elsewhere = newFolder();
  NodeFS.writeFileSync(NodePath.join(elsewhere, "mine.txt"), "mine");
  NodeFS.mkdirSync(NodePath.join(folder, "shop"));
  NodeFS.symlinkSync(elsewhere, NodePath.join(folder, "shop/out"), "junction");
  const refused = await receive(
    folder,
    "shop",
    sent({ "out/mine.txt": "yours" }, []),
    never,
    "plain",
  ).then(() => "It was not refused.", String);
  expect(refused).toContain("behind a link");
  expect(NodeFS.readFileSync(NodePath.join(elsewhere, "mine.txt"), "utf8")).toBe("mine");
  expect(await reached(folder, "shop/out/mine.txt", "plain")).toBeUndefined();
  expect(await reached(folder, "shop/out", "plain")).toBeUndefined();
  const names: string[] = [];
  await readFiles(filesOf(NodePath.join(folder, "shop"), "plain"), async ({ to }) => {
    names.push(to);
    return { write: async () => {}, end: async () => {} };
  });
  expect(names).toEqual([]);
  expect((await listOf(folder, "shop", "plain"))?.found).toEqual([]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | file.mode & bitsOf(reach) & 0o111 & ~mine.mode → 0
it("YC-FILESTHENPROGRAMS: What came with only files allowed can start after the person allowed programs and it is copied again; breaks: a build script is refused there for ever", async () => {
  const folder = newFolder();
  const file = NodePath.join(folder, "shop/run.sh");
  const copy = () => sent({ "run.sh": "hi" }, []);
  await receive(folder, "shop", copy(), never, "plain");
  expect(await plan(folder, "shop", [head("run.sh", 2)], "plain")).toEqual([]);
  expect(await plan(folder, "shop", [head("run.sh", 2)], "full")).toEqual(["run.sh"]);
  // It is the Mate's own from before, not a change of the person's to keep aside.
  expect((await receive(folder, "shop", copy(), never, "full")).kept).toEqual([]);
  expect(NodeFS.statSync(file).mode & 0o111).toBe(0o111);
  expect(await plan(folder, "shop", [head("run.sh", 2)], "full")).toEqual([]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | return { folder: from, found, next: last.name }; → return { folder: from, found };
it("YC-LISTWHOLE: A folder's list says where each file is, and that there is more; breaks: the Mate gets its own copy's file for the person's, or never hears of the thousand and first", async () => {
  const folder = newFolder();
  for (let one = 0; one < 1_001; one += 1) {
    NodeFS.writeFileSync(NodePath.join(folder, `frame-${1_000 + one}.png`), "");
  }
  NodeFS.mkdirSync(NodePath.join(folder, "shop"));
  NodeFS.writeFileSync(NodePath.join(folder, "shop/frame-1000.png"), "the copy's");
  const first = await listOf(folder, "", "plain");
  expect([first?.found.length, first?.next]).toEqual([1_000, "frame-1999.png"]);
  const rest = await listOf(folder, "", "plain", first?.next);
  expect(rest?.found.map(({ name }) => name)).toEqual(["frame-2000.png", "shop"]);
  expect(rest?.next).toBeUndefined();
  const whole = NodePath.join(first?.folder ?? "", "frame-1000.png");
  expect(await reached(folder, whole, "plain")).toBe(NodePath.join(folder, "frame-1000.png"));
});

// witness: apps/server/src/zerops/computer/host/files.ts | const from = reach === "full" ? anywhere(folder, path) : inside(folder, path); → const from = anywhere(folder, path);
it("YC-FILESREACH: A file from elsewhere on the computer comes only with the person's programs and files allowed; breaks: a computer set to files only gives away the person's documents", async () => {
  const folder = newFolder();
  const file = NodePath.join(newFolder(), "mine.txt");
  NodeFS.writeFileSync(file, "mine");
  expect(await reached(folder, file, "plain")).toBeUndefined();
  expect(await reached(folder, file, "held")).toBeUndefined();
  expect(await reached(folder, file, "full")).toBe(file);
});

// witness: apps/server/src/zerops/computer/host/level.ts | chosen.level === "programs" ? { ...chosen, yes } : chosen; → ({ ...chosen, yes });
it("YC-CHOICETAKEN: What the person chose at the computer is there after the start that takes it, from whatever was allowed before, and apps never without programs; breaks: a Mate that may only exchange files still sees the screen, an old yes to apps comes back unasked, or a person who allowed only files is told that the disk is full", () => {
  const starts = (["before", "files", "programs"] as const).flatMap((was) =>
    [false, true].map((apps) => ({ was, apps })),
  );
  const chosen = [
    [{ level: "files", apps: false }, "files", false],
    [{ level: "programs", apps: false }, "programs", false],
    [{ level: "programs", apps: true }, "programs", true],
  ] as const;
  for (const { was, apps } of starts) {
    for (const [asked, level, sees] of chosen) {
      const root = newFolder();
      // Return is pressed for each of them.
      const choice = saidYes(asked, yes);
      if (was === "before") writeSettings(root, settings);
      else asks(root);
      if (was === "programs") keepYes(root, { by: "eva", at: 0 });
      if (apps) makeAllowed(root).set(true);
      leaveChosen(root, choice);
      const allowed = makeAllowed(root);
      const { asksMac } = takeChosen(root, makeLevel(root), allowed);
      expect([levelIn(root), allowed.now(), chosenLost(root, choice)]).toEqual([
        level,
        sees,
        false,
      ]);
      expect(asksMac).toBe(sees && !apps);
      // Once a Mate could run something here, that stays said.
      expect(ranIn(root)).toBe(was !== "files" || level !== "files");
    }
  }
  // A start with nothing chosen, where an old yes to apps outlived the programs.
  const root = newFolder();
  asks(root);
  makeAllowed(root).set(true);
  const allowed = makeAllowed(root);
  expect([takeChosen(root, makeLevel(root), allowed).asksMac, allowed.now()]).toEqual([
    false,
    false,
  ]);
});

// witness: apps/server/src/zerops/computer/host/level.ts | const LEAST = { level: "files", apps: false, unread: true } as const; → const LEAST = { level: "programs", apps: false, unread: true } as const;
it("YC-CHOICEGARBLED: A choice that cannot be read is taken for the least; breaks: a file cut by a full disk leaves the Mate what the person was just taking away", () => {
  const root = newFolder();
  asks(root);
  keepYes(root, yes);
  NodeFS.writeFileSync(NodePath.join(root, "chosen.json"), '{"level":"pro');
  takeChosen(root, makeLevel(root), makeAllowed(root));
  expect(levelIn(root)).toBe("files");
});

// witness: apps/server/src/zerops/computer/host/connect.ts | asks: level === "programs" && (now?.level !== "programs" || (apps && !now.apps)), → asks: level === "programs" && now === undefined,
it("YC-LINEASKS: The line asks for whatever is more than the person allowed, and one that names nothing changes nothing; breaks: a line pasted again gives a Mate more without Return, or takes away what the person allowed", () => {
  const at = (level: "before" | "files" | "programs", apps = false) => ({ level, apps });
  const cases = [
    [undefined, at("files"), undefined, false],
    [undefined, at("programs", true), undefined, false],
    [undefined, at("before"), undefined, false],
    ["files", undefined, at("files"), false],
    ["files", at("programs", true), at("files"), false],
    ["programs", undefined, at("programs"), true],
    ["programs", at("before"), at("programs"), true],
    ["programs", at("files"), at("programs"), true],
    ["programs", at("programs", true), at("programs"), false],
    ["files", at("files"), undefined, false],
    ["programs", at("programs"), undefined, false],
    ["apps", at("programs"), at("programs", true), true],
    ["apps", at("before", true), at("programs", true), true],
    ["apps", at("programs", true), undefined, false],
    // What an earlier line left waits for the next start: the same said again takes its place.
    ["files", at("files"), at("files"), false, true],
    ["programs", at("programs"), at("programs"), false, true],
    [undefined, at("files"), undefined, false, true],
  ] as const;
  for (const [choice, now, chosen, asked, waits = false] of cases) {
    const got = chosenBy(choice, now, waits);
    expect([got.chosen, got.asks]).toEqual([chosen, asked]);
  }
});

// witness: apps/server/src/zerops/computer/host/connect.ts | if (choice === undefined && said !== "") return undefined; →
it("YC-LINEREAD: Only a line as the page writes it is taken, and the question names the Mate in plain words; breaks: a word of the line reaches a path or a command, or the terminal says something else than what is asked", () => {
  const who = "Juno (project juno-shop)";
  expect(readConnecting(["P-1_a", "zcp", "apps", who])).toEqual({
    project: "P-1_a",
    host: "zcp.zerops",
    choice: "apps",
    who,
  });
  expect(readConnecting(["P1", "zcp"])?.choice).toBeUndefined();
  for (const words of [
    [],
    ["../P1", "zcp"],
    ["P1", "-oProxyCommand"],
    ["P1", "zcp.zerops"],
    ["P1", "zcp", "everything"],
  ]) {
    expect(readConnecting(words)).toBeUndefined();
  }
  expect(readConnecting(["P1", "zcp", "files", "\u001b[2Jhi"])?.who).toBeUndefined();
  const asked = {
    who,
    system: "mac",
    account: "eva",
    workspace: "/Users/eva/ZeropsMate/P1",
    may: { level: "programs", apps: true },
    connects: false,
    ends: true,
  } as const;
  expect(questionFor(asked)).toBe(
    `\n${who} will be able to use this Mac's programs, files and accounts as eva, also while you're away.
It will also see and use apps: macOS asks you for that itself.
What it runs here now ends.
Press Return to allow it, or Ctrl+C to leave everything as it is.`,
  );
  const files = questionFor({
    ...asked,
    system: "windows",
    may: { level: "files", apps: false },
    connects: true,
    ends: false,
  });
  expect(files).toBe(
    `\n${who} will only exchange files with this PC, in /Users/eva/ZeropsMate/P1. It can't run anything here.
Press Enter to connect this PC, or Ctrl+C to leave everything as it is.`,
  );
  expect(questionFor({ ...asked, may: { level: "before", apps: false } })).toContain("as before");
});

// witness: apps/server/src/zerops/computer/host/confine.ts | : ["--asks"]; → : [];
it("YC-MACASKS: On a Mac a Mate that may use the person's files runs as one macOS can ask them about, and a held one stays held; breaks: Documents, Desktop and Downloads are refused without the person ever being asked", () => {
  const place = {
    system: "mac",
    home: "/Users/eva",
    workspace: "/Users/eva/ZeropsMate/P1",
    temp: "/tmp/zerops-mate-1",
    reads: [],
    own: "/tools/Zerops Mate",
    hidden: [],
  } as const;
  const command = { file: "/bin/bash", args: ["-c", "ls"] };
  expect(confine(place, command, false)).toEqual({
    file: place.own,
    args: ["--asks", "/bin/bash", "-c", "ls"],
  });
  expect(confine(place, command, true).args[0]).toBe("/usr/bin/sandbox-exec");
});
