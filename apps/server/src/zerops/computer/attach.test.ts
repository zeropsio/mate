// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { ZeropsUserId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { refusedWork, type Work } from "./ownWork.ts";
import {
  arrived,
  attach,
  computerPerson,
  leaveWithPerson,
  readComputerRecords,
  writeComputerRecord,
} from "./attach.ts";
import { askJson, endComputer, openCurrentLink, openLink, type Session } from "./client.ts";
import { decidedOn, endKey, letKeyIn } from "./entry.ts";
import { type ComputerRecord, computerPaths } from "./record.ts";
import { ATTACH_ELSEWHERE, ATTACH_FORGOTTEN, type Hello, NOT_OWN_WORK_WORDS } from "./wire.ts";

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
  host.on("stream", (stream) => {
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
  const ended = attach(hello, paths, () => owner, link, link, more.who);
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
      await expect(ask()).resolves.toMatchObject({ computer });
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
