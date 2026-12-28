// @effect-diagnostics nodeBuiltinImport:off globalDate:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";

import { commandWords } from "./service.ts";
import { here, signPart, takeSign, writePart } from "./sign.ts";

const facts = {
  who: "Juno (project shop)",
  system: "windows",
  level: "programs",
  apps: false,
  stopped: undefined,
  runs: [],
  app: undefined,
} as const;

// witness: apps/server/src/zerops/computer/host/sign.ts | runs.length > 0 → false
it("YS-SIGNWORDS: The sign says what the Mate may do here, what it runs, and that a stopped one still ends something; breaks: the person walks away from a computer that says nothing runs while it does", () => {
  expect(signPart(facts)).toMatchObject({
    title: "Juno (project shop) can use this PC's programs, files and accounts",
    line: "Nothing running.",
    presses: [{ label: "Stop Juno here", pressed: { act: "stop" } }],
  });
  expect(signPart({ ...facts, level: "files" }).title).toBe(
    "Juno (project shop) can only exchange files with this PC",
  );
  expect(signPart({ ...facts, runs: ["npm test"], app: "Numbers" })).toMatchObject({
    line: "2 things running",
    presses: [{ pressed: { act: "end-runs" } }, { pressed: { act: "stop" } }],
  });
  expect(signPart({ ...facts, away: "Not connected." }).line).toBe("Not connected.");
  const stopped = { ...facts, stopped: 5 };
  expect(signPart({ ...stopped, runs: ["npm test"] }).line).toContain("still ending");
  expect(signPart(stopped)).toMatchObject({
    line: "Nothing new starts here. What it changed or sent stays. What it left in the background may still run.",
    presses: [{ pressed: { act: "go-on", stopped: 5 } }],
  });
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

// witness: apps/server/src/zerops/computer/host/sign.ts | act === "go-on" && waiting.length > 1 → act === ""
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

// witness: apps/server/src/zerops/computer/host/service.ts | || continue` → || true`
it("YS-COMMANDKNOWS: The command on a Linux computer asks a program that knows it; breaks: one connector not updated yet comes first and nobody can be stopped there", () => {
  const folder = folderOf({
    A: "process.exit(64);",
    B: 'console.log(["mate-connector go-on", ...process.argv.slice(2)].join("|"));',
  });
  const file = NodePath.join(folder, "mate-connector");
  NodeFS.writeFileSync(file, commandWords(process.execPath, folder));
  const said = NodeChildProcess.spawnSync("/bin/sh", [file, "stop"], { encoding: "utf8" });
  expect(said.stdout).toBe(`mate-connector go-on|here|${folder}|stop\n`);
});

// witness: apps/server/src/zerops/computer/host/sign.ts | holder !== undefined && → true &&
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
