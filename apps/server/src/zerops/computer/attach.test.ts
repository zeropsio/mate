// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { ZeropsUserId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { attach, leaveWithPerson, readComputerRecords, writeComputerRecord } from "./attach.ts";
import { endComputer } from "./client.ts";
import { decidedOn, endKey, letKeyIn } from "./entry.ts";
import { type ComputerRecord, computerPaths } from "./record.ts";
import { ATTACH_ELSEWHERE, ATTACH_FORGOTTEN, type Hello } from "./wire.ts";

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
  more: { readonly hello?: Partial<Hello>; readonly said?: () => void } = {},
): Promise<number | "stays"> => {
  const host = NodeHttp2.createServer();
  host.on("stream", (stream) => {
    more.said?.();
    stream.respond({ ":status": 200 });
    stream.end(JSON.stringify({ computer, entry: { key: MINE } }));
  });
  const listening = NodeNet.createServer((socket) => void host.emit("connection", socket));
  await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve));
  const { port } = listening.address() as NodeNet.AddressInfo;
  const link = NodeNet.connect(port, "127.0.0.1");
  link.on("error", () => {});
  const hello = { project: "P1", id: RECORD.id, claim: true, ...more.hello };
  const ended = attach(hello, paths, () => owner, link, link);
  const came = await Promise.race([
    ended,
    new Promise<"stays">((resolve) => setTimeout(() => resolve("stays"), 1_000)),
  ]);
  link.destroy();
  listening.close();
  await ended.catch(() => {});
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
