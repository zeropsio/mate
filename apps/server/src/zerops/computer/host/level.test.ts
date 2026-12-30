// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, expect, it } from "@effect/vitest";

import { headLine, readFiles } from "../wire.ts";
import { confine } from "./confine.ts";
import { filesOf, listOf, plan, reached, receive } from "./files.ts";
import { chosenBy, questionFor, readConnecting } from "./connect.ts";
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
  ] as const;
  for (const [choice, now, chosen, asked] of cases) {
    const got = chosenBy(choice, now);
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
    lent: "Always, until you stop it.",
    ends: true,
  } as const;
  expect(questionFor({ ...asked, first: "This changed here meanwhile." })).toBe(
    `\nThis changed here meanwhile.

${who} will be able to use this Mac's programs, files and accounts as eva, also while you're away.
It will also see and use apps: macOS asks you for that itself.
For how long, as now: Always, until you stop it.
What it runs here now ends.
Press Return to allow it, or Ctrl+C to leave everything as it is.`,
  );
  const files = questionFor({
    ...asked,
    system: "windows",
    may: { level: "files", apps: false },
    connects: true,
    lends: { kind: "always", at: 5 },
    ends: false,
  });
  expect(files).toBe(
    `\n${who} will only exchange files with this PC, in /Users/eva/ZeropsMate/P1. It can't run anything here.
For how long: always, until you stop it on this PC or in Mate.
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
