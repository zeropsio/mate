// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off -- real programs run and are ended.
// It starts programs that ignore being asked to end, so it is the suite's (computer.unit.test.ts holds the rest).
import { expect, it } from "@effect/vitest";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeStream from "node:stream";

import { anyRuns, makeRuns } from "./host/runs.ts";
import { END, ERR, makePieceReader, parseEnd } from "./wire.ts";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (is: () => boolean) => {
  for (let tries = 0; tries < 200 && !is(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

// witness: apps/server/src/zerops/computer/host/runs.ts | const meant = [...runs.values()].filter(going); → const meant = [...runs.values()].filter((run) => run.last === undefined);
it("YC-STOPALL: Stop ends every run and what one left going behind it, and none of them counts as done; breaks: a render that answers Stop with success is taken for whole, or a server started in the background goes on", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-stop-"));
  const runs = makeRuns({
    system: "linux",
    dir,
    env: { PATH: "/usr/bin:/bin" },
    held: (command) => command,
    changed: () => {},
  });
  const pidIn = (name: string) => {
    const file = NodePath.join(dir, `${name}.pid`);
    return NodeFS.existsSync(file) ? Number(NodeFS.readFileSync(file, "utf8")) : 0;
  };
  const start = (line: string) => runs.start({ line, cwd: dir });
  const polite = start("trap 'exit 0' TERM; echo $$ > polite.pid; while :; do sleep 0.1; done");
  const server = start("sleep 60 >/dev/null 2>&1 & echo $! > server.pid");
  await runs.follow(server, 0, new NodeStream.PassThrough());
  await until(() => pidIn("polite") > 0);
  // Its run ended, and what it left still counts: no update may end it, and the person can.
  expect(runs.running().map(({ id }) => id)).toEqual([polite, server]);
  expect(await runs.stopEach("Stopped by the person.")).toBe(0);
  expect(runs.running()).toEqual([]);
  expect([alive(pidIn("polite")), alive(pidIn("server"))]).toEqual([false, false]);
  const said = new NodeStream.PassThrough();
  await runs.follow(polite, 0, said);
  const pieces = makePieceReader().push(said.read() as Buffer);
  expect(parseEnd(pieces.find(({ kind }) => kind === END)!.bytes)).toEqual({
    code: 130,
    stopped: true,
  });
  expect(pieces.findLast(({ kind }) => kind === ERR)?.bytes.toString()).toContain("by the person");
  NodeFS.rmSync(dir, { recursive: true, force: true });
});

// witness: apps/server/src/zerops/computer/host/runs.ts | (run.group !== undefined && signal(run.group, 0)); → (run.group !== undefined && signal(run.group, "SIGKILL"));
it("YC-STOPASKS: What a run started is asked to end and has its time for it, also when the run itself ends at once; breaks: a video encoder stopped there leaves a file nobody can open", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-asks-"));
  const runs = makeRuns({
    system: "linux",
    dir,
    env: { PATH: "/usr/bin:/bin" },
    held: (command) => command,
    changed: () => {},
  });
  const there = (name: string) => NodeFS.existsSync(NodePath.join(dir, name));
  NodeFS.writeFileSync(
    NodePath.join(dir, "encode.sh"),
    "trap 'sleep 0.5; echo closed > video.mp4; exit 0' TERM; echo > on.txt; while :; do sleep 0.1; done",
  );
  runs.start({ line: "bash encode.sh > log.txt 2>&1; true", cwd: dir });
  await until(() => there("on.txt"));
  expect(await runs.stopEach("Stopped by the person.")).toBe(0);
  expect(there("video.mp4")).toBe(true);
  NodeFS.rmSync(dir, { recursive: true, force: true });
});

const read = async (runs: ReturnType<typeof makeRuns>, id: string) => {
  const said = new NodeStream.PassThrough();
  await runs.follow(id, 0, said);
  const pieces = makePieceReader().push(Buffer.concat(await said.end().toArray()));
  const end = pieces.find(({ kind }) => kind === END);
  return {
    end: end && parseEnd(end.bytes),
    words: pieces
      .filter(({ kind }) => kind === ERR)
      .map(({ bytes }) => bytes.toString())
      .join(""),
  };
};

// witness: apps/server/src/zerops/computer/host/runs.ts | if (sameGroup(note.group, → if (!sameGroup(note.group,
it("YC-LEFTGOING: A server a run left on is work for everybody who asks, its run's result is there at once, and it is found again after a crash; breaks: the line pasted again or a newer app ends it, or the page shows it after Stop ended it", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-left-"));
  const published: number[] = [];
  const make = () => {
    const runs = makeRuns({
      system: "linux",
      dir,
      env: { PATH: "/usr/bin:/bin" },
      held: (command) => command,
      changed: () => published.push(runs.running().length),
    });
    return runs;
  };
  const crashed = make();
  const line = "sleep 60 >/dev/null 2>&1 & echo $! > server.pid; exit 3";
  const id = crashed.start({ line, cwd: dir, label: "Server" });
  // Also for one whose link dropped and who asks again.
  for (const _again of [1, 2]) expect((await read(crashed, id)).end).toEqual({ code: 3 });
  expect(anyRuns(dir)).toBe(true);
  const server = Number(NodeFS.readFileSync(NodePath.join(dir, "server.pid"), "utf8"));
  const next = make();
  expect(next.running().map(({ label }) => label)).toEqual(["Server"]);
  const lost = await read(next, id);
  expect(lost.end).toEqual({ code: 1 });
  expect(lost.words).toContain("its result is not known");
  published.length = 0;
  expect(await next.stopEach("Stopped by the person.")).toBe(0);
  expect(published).toEqual([0]);
  expect(alive(server)).toBe(false);
  expect(anyRuns(dir)).toBe(false);
  expect(crashed.running()).toEqual([]);
  NodeFS.rmSync(dir, { recursive: true, force: true });
});

// witness: apps/server/src/zerops/computer/host/runs.ts | return Date.now() - lived * 1_000 <= seenAt + 1_000; → return lived >= 0;
it("YC-NUMBERAGAIN: A program that has the number of a run's group from before is not that run; breaks: Stop ends a program of the person's own", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-again-"));
  const other = NodeChildProcess.spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
  const file = NodePath.join(dir, "0a0a0a0a");
  NodeFS.writeFileSync(file, "");
  const note = { group: other.pid, label: "Server", startedAt: 0 };
  NodeFS.writeFileSync(`${file}.group`, JSON.stringify(note));
  const hourAgo = Date.now() / 1000 - 3600;
  NodeFS.utimesSync(`${file}.group`, hourAgo, hourAgo);
  const runs = makeRuns({
    system: "linux",
    dir,
    env: {},
    held: (command) => command,
    changed: () => {},
  });
  expect(runs.running()).toEqual([]);
  expect(await runs.stopEach("Stopped by the person.")).toBe(0);
  expect(alive(other.pid!)).toBe(true);
  expect(NodeFS.readdirSync(dir)).toEqual([]);
  process.kill(-other.pid!, "SIGKILL");
  NodeFS.rmSync(dir, { recursive: true, force: true });
});
