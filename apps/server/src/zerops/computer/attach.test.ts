// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off
import * as NodeStream from "node:stream";
import * as NodeReadline from "node:readline";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { ZeropsUserId } from "@t3tools/contracts";
import { expect, it, vi } from "@effect/vitest";

import { refusedWork, type Work } from "./ownWork.ts";
import {
  arrived,
  attach,
  computerPerson,
  HELD_BACK,
  leaveWithPerson,
  readComputerRecords,
  writeComputerRecord,
} from "./attach.ts";
import { ask, askJson, endComputer, openCurrentLink, openLink, type Session } from "./client.ts";
import { decidedOn, endKey, letKeyIn } from "./entry.ts";
import { describeComputer, type ComputerRecord, computerPaths } from "./record.ts";
import {
  type DoorClosing,
  ATTACH_ELSEWHERE,
  ATTACH_FORGOTTEN,
  type Hello,
  CANNOT_CHECK_WORDS,
  DOOR_WORDS,
  NOT_OWN_WORK_WORDS,
  UPDATE_WORDS,
} from "./wire.ts";

const MINE = Buffer.alloc(32, 1).toString("base64");
const THEIRS = Buffer.alloc(32, 2).toString("base64");
const computer: ComputerRecord["computer"] = {
  name: "Studio",
  system: "linux",
  version: "Ubuntu 24.04",
  confined: true,
  apps: "none",
  missing: [],
};
const EVA = ZeropsUserId.make("eva");
const JAN = ZeropsUserId.make("jan");
const RECORD: ComputerRecord = { id: "0123456789abcdef", computer, person: EVA, key: MINE };

/** One computer's link to `attach`, which says `waiting` or not of its key; how `attach` ended. */
const comes = async (
  paths: ReturnType<typeof computerPaths>,
  owner: string,
  more: {
    readonly hello?: Partial<Hello>;
    readonly said?: () => void;
    readonly who?: () => Promise<Work | undefined>;
    readonly here?: () => Promise<void>;
  } = {},
): Promise<number | "stays"> => {
  const host = NodeHttp2.createServer();
  host.on("stream", (stream, headers) => {
    if (headers[":path"] === "/door") {
      stream.respond({ ":status": 404 });
      stream.end('"unknown"');
      return;
    }
    more.said?.();
    stream.respond({ ":status": 200 });
    stream.end(JSON.stringify({ computer, entry: { key: MINE } }));
  });
  const listening = NodeNet.createServer((socket) => void host.emit("connection", socket));
  await new Promise<void>((resolve, reject) =>
    listening.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const { port } = listening.address() as NodeNet.AddressInfo;
  const link = NodeNet.connect(port, "127.0.0.1");
  link.on("error", () => {});
  const hello = { project: "P1", id: RECORD.id, claim: true, ...more.hello };
  const ended = attach(hello, paths, () => owner, link, link, more.who, paths.dir + "/watch");
  const came = await Promise.race([
    ended,
    new Promise<"stays">((resolve) => setTimeout(() => resolve("stays"), 1_000)),
  ]);
  try {
    await more.here?.();
  } finally {
    link.destroy();
    listening.close();
    await ended.catch(() => {});
  }
  return came;
};

// witness: apps/server/src/zerops/computer/attach.ts | before, isLetIn(yes) ? yes.person : claimedFor, entry); → before, claimedFor, entry);
it("YC-WHOSEYES: A computer with a key of its own is the person's who let that key in: once the Mate is somebody else's it does not come, nor one taken back or never let in; breaks: the Mate's next owner gets the last one's computer, with all it was allowed", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yes-"));
  const paths = computerPaths(dir);
  const yes = { name: "Studio", system: "linux", person: EVA, at: 0 } as const;
  const kept = () => readComputerRecords(paths).computers;
  try {
    // Nobody decided, as in a new container: it is not the Mate's, and is not told to remove itself.
    expect(await comes(paths, EVA)).toBe(ATTACH_ELSEWHERE);
    letKeyIn(paths, MINE, yes);
    expect(await comes(paths, EVA)).toBe("stays");
    expect(kept()).toMatchObject([{ id: RECORD.id, person: EVA, key: MINE }]);
    NodeFS.rmSync(paths.record(RECORD.id));
    // Eva pressed, and Jan had the Mate before the computer came.
    expect(await comes(paths, JAN)).toBe(ATTACH_FORGOTTEN);
    expect([kept(), decidedOn(paths, MINE)]).toEqual([[], "ended"]);
    // Taken back before it came, and while it comes.
    expect(await comes(paths, EVA)).toBe(ATTACH_FORGOTTEN);
    letKeyIn(paths, MINE, yes);
    const said = () => endKey(paths, MINE);
    expect(await comes(paths, EVA, { said })).toBe(ATTACH_FORGOTTEN);
    expect(kept()).toEqual([]);
    // Let in while it was away, and forgotten before it came.
    letKeyIn(paths, MINE, yes);
    endComputer(paths, RECORD.id);
    expect(await comes(paths, EVA)).toBe(ATTACH_FORGOTTEN);
    expect([kept(), decidedOn(paths, MINE)]).toEqual([[], "ended"]);
    // The person let it in once more since.
    letKeyIn(paths, MINE, { ...yes, at: Date.now() + 1_000 });
    expect(await comes(paths, EVA)).toBe("stays");
    // Another person's yes is not hers to end: her computer leaves, and his key stays let in.
    writeComputerRecord(paths, { ...RECORD, key: THEIRS, offers: MINE });
    letKeyIn(paths, MINE, { ...yes, person: JAN });
    await leaveWithPerson(paths, RECORD);
    await leaveWithPerson(paths, { id: MINE, person: EVA });
    expect(kept()).toEqual([]);
    expect(decidedOn(paths, MINE)).toMatchObject({ person: JAN });
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

// witness: apps/server/src/zerops/computer/attach.ts | !work || !isOwnWork(work.cgroup) → !work
it("YC-OWNWORK: A computer's socket answers what runs in the Mate's own service, before a loader and with one, and refuses an operator's command, a shell over ssh, a program with a name like the Mate's and whoever the system does not name; breaks: a command run to help in a Mate works on its owner's computer, or the Mate's agent cannot", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join("/tmp", "yo-"));
  const paths = computerPaths(dir);
  const slot = "/system.slice/system-mate\\x2dserver.slice/mate-server@a.service";
  let cgroup: string | undefined;
  let reached = 0;
  const who = () =>
    cgroup === "broken"
      ? Promise.reject(new Error())
      : Promise.resolve(cgroup === undefined ? undefined : { cgroup, server: true as const });
  const answered = async (from: string | undefined) => {
    cgroup = from;
    const session = (await openLink(paths.socket(RECORD.id))) as Session;
    const before = reached;
    try {
      const said = await askJson<{ computer: object }>(session, "GET", "/state").then(
        (state) => state.computer,
        (error: Error) => error.message,
      );
      return { said, reached: reached - before };
    } finally {
      session.close();
    }
  };
  const here = async () => {
    for (const own of [
      slot,
      `${slot}/turn`,
      "/system.slice/system-zerops.slice/zerops@mate.service",
    ]) {
      expect(await answered(`0::${own}\n`), own).toEqual({ said: computer, reached: 1 });
    }
    for (const other of [
      "0::/system.slice/mate-command-812.scope\n",
      "0::/system.slice/zerops-zembed.service\n",
      "0::/system.slice/system-zerops.slice/zerops@vscode.service\n",
      "0::/user.slice/mate-server@a.service\n",
      "0::/system.slice/mate-command-812.scope/mate-server@a.service\n",
      "0::/\n",
      "",
      undefined,
      "broken",
    ]) {
      expect(await answered(other), other).toEqual({ said: NOT_OWN_WORK_WORDS, reached: 0 });
    }
    // It is here: whoever asks is told why, never that it is away.
    await expect(openCurrentLink(paths.socket(RECORD.id))).rejects.toThrow(NOT_OWN_WORK_WORDS);
  };
  try {
    letKeyIn(paths, MINE, { name: "Studio", system: "linux", person: EVA, at: 0 });
    expect(await comes(paths, EVA, { who, here, said: () => (reached += 1) })).toBe("stays");
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

// witness: apps/server/src/zerops/computer/ownWork.ts | work.openedBy === person → work.openedBy !== person
it("YC-ASKED: Each stream checks the server, terminal opener or conversation against this computer's person", async () => {
  const dir = NodeFS.mkdtempSync("/tmp/asked-");
  const paths = computerPaths(dir);
  const cgroup = "0::/system.slice/zerops@mate.service";
  const thread = { cgroup, conversation: "chat", starts: [1100], now: 2000 };
  let work: Work = thread;
  const here = async () => {
    NodeFS.mkdirSync(`${dir}/userdata/turns-asked`, { recursive: true });
    const turn = (why: string, person: string | null) =>
      NodeFS.writeFileSync(
        `${dir}/userdata/turns-asked/chat.json`,
        JSON.stringify([{ run: "a", from: 1000, to: null, for: person, why }]),
      );
    const session = (await openLink(paths.socket(RECORD.id)))!;
    const ask = () => askJson(session, "GET", "/state");
    try {
      turn("person", EVA);
      await expect(ask()).resolves.toMatchObject({ computer });
      NodeFS.writeFileSync(
        `${dir}/userdata/turns-asked/chat.json`,
        JSON.stringify([
          { run: "a", from: 1000, to: 1500, for: EVA, why: "person" },
          { run: "b", from: 1500, to: null, for: JAN, why: "person" },
        ]),
      );
      await expect(ask()).rejects.toMatchObject({
        status: 403,
        message: expect.stringContaining("somebody else"),
      });
      for (const [why, reason] of [
        ["notice", "a comment"],
        ["schedule", "a schedule"],
        ["task", "an automated task"],
        ["person", "somebody else"],
      ] as const) {
        turn(why, why === "person" ? JAN : null);
        await expect(ask()).rejects.toMatchObject({
          status: 403,
          message: expect.stringContaining(reason),
        });
      }
      NodeFS.writeFileSync(
        `${dir}/userdata/turns-asked/chat.json`,
        JSON.stringify([
          { run: "a", from: 1000, to: null, for: null, why: "schedule" },
          { run: "b", from: 1500, to: null, for: EVA, why: "person" },
        ]),
      );
      await expect(ask()).rejects.toMatchObject({
        status: 403,
        message: `You cannot use Studio yet: a helper from work its person did not ask for still runs in this conversation, and what you do now cannot be told from what it does. Do not try again in this turn. Go on without it, and say it in one sentence of your answer, in their language: "I can use Studio once the helper still working here from other work ends. To end it now, press Stop after I finish this answer."`,
      });
      work = { cgroup, openedBy: EVA };
      expect(await ask().catch((error: Error) => error.message)).toMatchObject({ computer });
      work = { cgroup, openedBy: JAN };
      await expect(ask()).rejects.toMatchObject({ status: 403 });
      work = { cgroup, server: true };
      await expect(ask()).resolves.toMatchObject({ computer });
      work = { cgroup };
      await expect(ask()).rejects.toMatchObject({ status: 403 });
      work = thread;
      turn("person", EVA);
      writeComputerRecord(paths, { id: RECORD.id, computer });
      await expect(ask()).rejects.toMatchObject({
        status: 403,
        message: expect.stringContaining("whose computer Studio is"),
      });
      writeComputerRecord(paths, { ...RECORD, person: null });
      await expect(ask()).rejects.toMatchObject({ status: 403 });
    } finally {
      session.close();
    }
  };
  try {
    letKeyIn(paths, MINE, { name: "Studio", system: "linux", person: EVA, at: 0 });
    expect(await comes(paths, EVA, { here, who: async () => work })).toBe("stays");
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

// witness: apps/server/src/zerops/computer/attach.ts | return record.person ?? null; → return null;
it("YC-HANDOVER: The next owner's own turn cannot use an unnamed VPN computer until it is claimed again", () => {
  const hello = { project: "P1", id: RECORD.id, claim: false };
  const old = { id: RECORD.id, computer };
  const back = arrived(hello, computer, old, EVA);
  const person = computerPerson(back);
  expect(person).toBeNull();
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "handover-"));
  try {
    NodeFS.mkdirSync(`${dir}/userdata/turns-asked`, { recursive: true });
    NodeFS.writeFileSync(
      `${dir}/userdata/turns-asked/chat.json`,
      JSON.stringify([{ run: "a", from: 1000, to: null, for: JAN, why: "person" }]),
    );
    const work = {
      cgroup: "0::/system.slice/zerops@mate.service",
      conversation: "chat",
      starts: [1100],
      now: 2000,
    };
    const { stateDir } = computerPaths(dir);
    expect(refusedWork(stateDir, work, person)?.why).toBe("unnamed");
    const claimed = arrived({ ...hello, claim: true }, computer, back, JAN);
    expect(refusedWork(stateDir, work, computerPerson(claimed))).toBeUndefined();
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

// witness: apps/server/src/zerops/computer/wire.ts | state === "judging" || state === "asking" → state === "judging"
it("YC-DOORWORDS: Status tells the agent whether to wait for a closed computer or go on without it; breaks: it reads words written for the person and tries again and again", () => {
  const said = (state: "judging" | "asking" | "cannot" | "closed" | "open") =>
    describeComputer({
      ...computer,
      here: true,
      door: { state, inForce: true, knows: [], reasons: [], words: "Ellis can't use this Mac." },
    });
  expect(said("judging")).toContain("Try once more in a minute");
  expect(said("asking")).toContain("Try once more in a minute");
  expect(said("cannot")).toContain("can't find out who came");
  expect(said("closed")).toContain("has asked its person");
  expect(said("open")).not.toContain("person to let you in");
});

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const active = { inForce: true, waits: true, cuts: false, closedFor: [] };
const line = (value: unknown) => JSON.stringify(value) + "\n";
const through = async (
  mode: "old" | "active" | "counting" | "slow" | "shut" | "unwatched" | "blind" | "older",
  test: (link: {
    session: Session;
    paths: ReturnType<typeof computerPaths>;
    seen: string[];
    /** Each `/door?guard` the Mate's end opened, and whether it still holds. */
    guards: boolean[];
    proofs: string[];
    closings: DoorClosing[];
    away: () => void;
    close: () => void;
    resume: () => void;
    received: () => number;
    picture: () => void;
  }) => Promise<void>,
  before?: (paths: ReturnType<typeof computerPaths>) => void,
) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "link-"));
  const paths = computerPaths(dir);
  NodeFS.mkdirSync(paths.dir, { recursive: true });
  before?.(paths);
  const guards: boolean[] = [];
  const watch = dir + "/door";
  const proofs: string[] = [];
  const seen: string[] = [];
  const closings: DoorClosing[] = [];
  let peer: NodeNet.Socket | undefined;
  let number = 1;
  const watcher = NodeNet.createServer((socket) => {
    peer = socket;
    socket.on("error", () => {});
    socket.write(line({ hello: { container: "c", number } }));
    const input = NodeReadline.createInterface({ input: socket });
    input.on("line", (text) => {
      const { read, mine } = JSON.parse(text);
      if (mine) proofs.push(mine);
      if (!read) return;
      if (mode === "active" && number === 1) {
        socket.write(line({ closing: { number: ++number, kind: "visit", visit: 1, at: 1 } }));
        socket.write(line({ closing: { number: ++number, kind: "variables", at: 2 } }));
      }
      socket.write(line(mode === "blind" ? { read, unknown: "look failed" } : { read, number }));
    });
  });
  if (!["counting", "old", "shut", "unwatched"].includes(mode))
    await new Promise<void>((resolve, reject) =>
      watcher.once("error", reject).listen(watch, resolve),
    );
  let received = 0;
  let held: NodeHttp2.ServerHttp2Stream | undefined;
  let window: NodeHttp2.ServerHttp2Stream | undefined;
  const here = {
    ...active,
    waits: mode !== "counting",
    inForce: mode !== "counting",
    ...(mode === "shut" ? { cuts: true, closedFor: [3] } : {}),
  };
  const host = NodeHttp2.createServer().on("stream", async (stream, headers) => {
    stream.on("error", () => {});
    const url = new URL(headers[":path"]!, "http://computer");
    const path = url.pathname;
    if (url.search === "?guard") {
      const at = guards.push(true) - 1;
      stream.on("close", () => (guards[at] = false));
      stream.respond({ ":status": 200 });
      return stream.write("\n");
    }
    seen.push(path);
    if (path === "/state") return stream.end(JSON.stringify({ computer, entry: { key: MINE } }));
    if (path === "/door") {
      if (["old", "older"].includes(mode)) {
        await wait(60);
        stream.respond({ ":status": 404 });
        return stream.end('"unknown"');
      }
      return stream.write(line(here));
    }
    if (path === "/door/closing" && ["old", "older"].includes(mode)) {
      stream.respond({ ":status": 404 });
      return stream.end('"unknown"');
    }
    if (path === "/door/closing") {
      closings.push(JSON.parse(Buffer.from(url.searchParams.get("said")!, "base64url").toString()));
      if (mode === "slow" && closings.at(-1)?.kind === "visit") {
        held = stream;
        return;
      }
      return stream.end(JSON.stringify(here));
    }
    if (path === "/copy/files") {
      stream.on("data", (bytes: Buffer) => {
        received += bytes.length;
      });
      stream.on("end", () => stream.end("{}"));
      return;
    }
    if (path === "/window") {
      window = stream;
      return stream.write("first");
    }
    stream.resume();
    stream.end("{}");
  });
  await new Promise<void>((resolve, reject) =>
    host.once("error", reject).listen(dir + "/host", resolve),
  );
  const link = NodeNet.connect(dir + "/host");
  link.on("error", () => {});
  const slow = new NodeStream.Writable({
    write(bytes: Buffer, _, done) {
      setTimeout(() => {
        if (!link.destroyed) link.write(bytes);
        done();
      }, bytes.length / 125);
    },
  });
  letKeyIn(paths, MINE, { name: "Studio", system: "linux", person: EVA, at: 0 });
  NodeFS.writeFileSync(
    paths.addresses,
    JSON.stringify({
      vouched: true,
      addresses: ["10.0.0.5", "10.0.0.6"],
      byKey: { [MINE]: ["10.0.0.5"], [THEIRS]: ["10.0.0.6"] },
    }),
  );
  const ended = attach(
    { project: "P", id: RECORD.id, claim: !NodeFS.existsSync(paths.record(RECORD.id)) },
    paths,
    () => EVA,
    link,
    mode === "slow" ? slow : link,
    async () => ({ cgroup: "0::/system.slice/zerops@mate.service", server: true }),
    watch,
  );
  let session: Session | undefined;
  try {
    await expect.poll(() => NodeFS.existsSync(paths.record(RECORD.id))).toBe(true);
    session = (await openLink(paths.socket(RECORD.id)))!;
    await test({
      session,
      paths,
      seen,
      guards,
      proofs,
      closings,
      away: () => peer?.destroy(),
      close: () =>
        peer?.write(line({ closing: { number: ++number, kind: "visit", visit: number, at: 4 } })),
      resume: () => held?.end(JSON.stringify(here)),
      received: () => received,
      picture: () => window?.write("next"),
    });
  } finally {
    session?.destroy();
    link.destroy();
    slow.destroy();
    peer?.destroy();
    watcher.close();
    host.close();
    await ended;
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
};

// witness: apps/server/src/zerops/computer/watch.ts | visit: `${hello.container}:${visit}` → visit: String(visit)
it("YC-BEFORE: Every closing through the watcher's read precedes the run and only the admitted key is vouched for", () =>
  through("active", async ({ session, seen, proofs, closings }) => {
    await askJson(session, "POST", "/runs", {});
    expect(seen.slice(-3)).toEqual(["/door/closing", "/door/closing", "/runs"]);
    expect(closings.slice(-2)).toMatchObject([
      { visit: "c:1", number: 2 },
      { kind: "variables", number: 3 },
    ]);
    expect(proofs).toEqual(["10.0.0.5"]);
  }));

// witness: apps/server/src/zerops/computer/attach.ts | if (!waits) break; → break;
it("YC-REWATCH: Across a watcher restart a run waits but Stop, ending a run and taking clicks back pass", () =>
  through("active", async ({ session, seen, guards, proofs, away }) => {
    await expect.poll(() => guards).toEqual([true]);
    away();
    const run = askJson(session, "POST", "/runs", {});
    await askJson(session, "POST", "/stop", {});
    await askJson(session, "DELETE", "/runs/x");
    await askJson(session, "POST", "/hands", { seconds: 0 });
    await wait(300);
    expect(seen).not.toContain("/runs");
    expect(guards).toEqual([false]);
    await run;
    expect(guards).toEqual([false, true]);
    expect(proofs).toEqual(["10.0.0.5", "10.0.0.5"]);
  }));

// witness: apps/server/src/zerops/computer/attach.ts | last?.cuts && → false &&
it("YC-SHUTUNWATCHED: A closed computer answers at once also while nobody watches the server; breaks: the Mate's work hangs until somebody watches again", () =>
  through("shut", async ({ session, seen }) => {
    const run = askJson(session, "POST", "/runs", {}).catch((error: Error) => error.message);
    expect(await Promise.race([run, wait(2_000)])).toBe(DOOR_WORDS);
    expect(seen).not.toContain("/runs");
  }));

// witness: apps/server/src/zerops/computer/attach.ts | error.status === 404 → error.status === 400
it("YC-BEFOREDOOR: An older connector answers a run as before after one door request", () =>
  through("old", async ({ session, seen }) => {
    const run = askJson(session, "POST", "/runs", {}).catch(() => "lost");
    expect(await Promise.race([run, wait(500)])).toEqual({});
    expect(seen).toEqual(["/state", "/door", "/runs"]);
  }));

// witness: apps/server/src/zerops/computer/attach.ts | if (judge() && !asked.closed) return refuse(UPDATE_WORDS); → if (false) return refuse(UPDATE_WORDS);
it("YC-UPDATEFIRST: Once somebody comes in, a computer whose connector is from before the door starts nothing for the Mate and its record says it has to be updated; breaks: whoever took the Mate over works on through that computer", () =>
  through("older", async ({ session, seen, close, paths }) => {
    const run = () => askJson(session, "POST", "/runs", {});
    expect(await run()).toEqual({});
    // Counting ends while its link is up.
    NodeFS.writeFileSync(paths.inForce, "");
    expect(await run()).toEqual({});
    close();
    await expect.poll(() => readComputerRecords(paths).computers[0]?.tooOld).toBe(true);
    expect(await run().catch((error: Error) => error.message)).toBe(UPDATE_WORDS);
    expect(seen.filter((path) => path === "/runs")).toHaveLength(2);
    // What runs there can still be ended.
    await askJson(session, "DELETE", "/runs/x");
  }));

// witness: apps/server/src/zerops/computer/attach.ts | entered >= since - FORCE_HEARD_MS; → entered >= since;
it("YC-UPDATEHEARD: An entry of the last minutes before the Mate heard that the door is in force holds an older connector's computer back too, an earlier one does not; breaks: who came in between HQ's switch and that moment works on through it", () =>
  through("older", async ({ session, seen, close, paths }) => {
    const run = () => askJson(session, "POST", "/runs", {}).catch((error: Error) => error.message);
    expect(await run()).toEqual({});
    close();
    // The read that follows the closing on the watcher's line.
    expect(await run()).toEqual({});
    NodeFS.writeFileSync(paths.inForce, "");
    const later = (minutes: number) => {
      const at = Date.now() / 1000 + minutes * 60;
      NodeFS.utimesSync(paths.inForce, at, at);
    };
    later(30);
    expect(await run()).toEqual({});
    later(5);
    expect(await run()).toBe(UPDATE_WORDS);
    expect(readComputerRecords(paths).computers[0]?.tooOld).toBe(true);
    expect(seen.filter((path) => path === "/runs")).toHaveLength(3);
    // The Mate's server hears who holds it back, and so leaves this link alone.
    const door = askJson(session, "GET", "/door?port=1").catch((error: Error) => error.message);
    expect(await door).toBe(HELD_BACK);
  }));

// witness: apps/server/src/zerops/computer/attach.ts | // Nobody can tell who came in before this link. → known.resolve(); return;
it("YC-UPDATEUNSEEN: A link of an older connector that came while the door was in force starts nothing, since nobody saw who had come in before it; breaks: an entry during a restart of the Mate opens the computer for good", () =>
  through(
    "older",
    async ({ session, seen }) => {
      const run = askJson(session, "POST", "/runs", {});
      expect(await run.catch((error: Error) => error.message)).toBe(UPDATE_WORDS);
      expect(seen).not.toContain("/runs");
    },
    ({ inForce }) => NodeFS.writeFileSync(inForce, ""),
  ));

// witness: apps/server/src/zerops/computer/attach.ts | markTooOld(paths, id, false); → void markTooOld;
it("YC-UPDATED: An updated connector's computer no longer says it has to be updated; breaks: the page asks for an update that is done", () =>
  through(
    "active",
    async ({ paths }) => {
      const still = () => readComputerRecords(paths).computers[0]?.tooOld;
      for (let looks = 0; still() && looks < 20; looks++) await wait(50);
      expect(still()).toBeUndefined();
    },
    (paths) => writeComputerRecord(paths, { ...RECORD, tooOld: true }),
  ));

// witness: apps/server/src/zerops/computer/attach.ts | if (waits && Date.now() - began >= ASKS_MS) return refuse(CANNOT_CHECK_WORDS); → if (waits && Date.now() - began >= ASKS_MS) return refuse(DOOR_WORDS);
it("YC-NOBODYWATCHES: While nobody watches the Mate's server, or who watches it can't see who comes in, nothing starts at the computer, neither turning its apps on, and the Mate is told why after a while; breaks: the computer works for whoever came in unseen, or the Mate's work hangs without a word", async () => {
  for (const mode of ["unwatched", "blind"] as const)
    await through(mode, async ({ session, seen, guards }) => {
      const said = ["/runs", "/apps"].map((path) =>
        askJson(session, "POST", path, { on: true }).catch((error: Error) => error.message),
      );
      expect(await Promise.race([...said, wait(800)])).toBeUndefined();
      const now = Date.now.bind(Date);
      const later = vi.spyOn(Date, "now").mockImplementation(() => now() + 20_000);
      try {
        expect(await Promise.all(said)).toEqual([CANNOT_CHECK_WORDS, CANNOT_CHECK_WORDS]);
      } finally {
        later.mockRestore();
      }
      expect(seen).not.toContain("/runs");
      expect(seen).not.toContain("/apps");
      await askJson(session, "POST", "/apps", { on: false });
      expect(guards).toEqual([]);
    });
});

// witness: apps/server/src/zerops/computer/attach.ts | const COUNTING_MS = 250; → const COUNTING_MS = 500;
it("YC-COUNTING: With an older loader counting leaves the gap unguarded and lets a run go within a quarter second", () =>
  through("counting", async ({ session, guards }) => {
    const run = askJson(session, "POST", "/runs", {});
    expect(await Promise.race([run, wait(350)])).toEqual({});
    expect(guards).toEqual([]);
  }));

// witness: apps/server/src/zerops/computer/attach.ts | let allowance = 256 * 1024; → let allowance = WINDOW;
it(
  "YC-PACED: Uploads share one second of a slow line and a closing pauses both directions until answered",
  () =>
    through("slow", async ({ session, received, close, resume, picture, closings }) => {
      const screen = await ask(session, "GET", "/window");
      let shown = "";
      screen.on("data", (chunk) => {
        shown += chunk;
      });
      const copies = [1, 2].map(() =>
        ask(session, "PUT", "/copy/files", (s) => s.end(Buffer.alloc(384 * 1024))).catch(
          () => undefined,
        ),
      );
      await expect.poll(received, { timeout: 4000 }).toBeGreaterThan(300 * 1024);
      close();
      await expect.poll(() => closings.at(-1)?.kind, { timeout: 1650 }).toBe("visit");
      picture();
      await wait(1100);
      const paused = received();
      expect(paused).toBeLessThan(768 * 1024);
      await wait(180);
      expect(received()).toBe(paused);
      expect(shown).toBe("first");
      resume();
      await expect.poll(() => shown).toBe("firstnext");
      await Promise.all(copies);
      expect(received()).toBe(768 * 1024);
    }),
  14000,
);
