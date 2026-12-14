// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { expect, it } from "@effect/vitest";

import {
  followZcpGenerations,
  parseLoaderState,
  readLoaderStateFile,
  type LoaderStateRead,
} from "./loaderState.ts";
import { loaderView } from "./loaderUpdateView.ts";

const written = {
  schema: 1,
  phase: "idle",
  committed: {
    mate: { version: "0.16.700", sha256: "aa" },
    zcp: { version: "9.427.0", sha256: "bb" },
  },
  zcpGeneration: 7,
  available: { mate: "0.16.701" },
  policy: "auto",
  enabled: true,
  lastDiscovery: "2026-12-13T09:00:00Z",
  waiting: { mate: "drain: a turn is running" },
  requests: [
    {
      id: "r-1",
      kind: "update",
      targets: ["mate", "zcp"],
      at: "2026-12-13T09:00:00Z",
      done: false,
      result: "pending",
      outcome: { zcp: { state: "committed", version: "9.427.0" }, mate: { state: "waiting" } },
    },
  ],
  capabilities: { zcp: ["previews"] },
  later: "a field the loader added",
};

const readOf = (content: string | undefined): LoaderStateRead => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "loader-state-"));
  const path = NodePath.join(dir, "state.json");
  if (content !== undefined) NodeFS.writeFileSync(path, content);
  try {
    return readLoaderStateFile(path);
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
};

// witness: apps/server/src/zerops/loaderState.ts | const offer = value.offer === undefined ? undefined : stringMap(value.offer, "offer"); → const offer = undefined;
it("RH-C2OFFER: state.json's offer, what an attended update installs now, reaches the record per component, and a loader that writes none leaves it absent rather than empty; breaks: the page falls back to available on a loader that decided to offer nothing, or never sees the loader's decision", () => {
  expect(
    parseLoaderState(JSON.stringify({ ...written, offer: { mate: "0.16.699" } })).offer,
  ).toEqual({ mate: "0.16.699" });
  expect(parseLoaderState(JSON.stringify({ ...written, offer: {} })).offer).toEqual({});
  expect("offer" in parseLoaderState(JSON.stringify(written))).toBe(false);
});

// witness: apps/server/src/zerops/loaderState.ts | if (value.schema !== LOADER_STATE_SCHEMA) → if (value.schema === undefined)
it("RH-LOADERSTATE: The loader's state file is read whole as schema 1, absent means not crossed, and a file of another schema or half written is a failed read, never nothing committed; breaks: the Mate takes a foreign or torn file for no version and offers or blocks the wrong update", () => {
  const read = readOf(JSON.stringify(written));
  expect(read).toMatchObject({
    kind: "read",
    state: {
      phase: "idle",
      committed: { mate: { version: "0.16.700" }, zcp: { version: "9.427.0" } },
      zcpGeneration: 7,
      available: { mate: "0.16.701" },
      policy: "auto",
      waiting: { mate: "drain: a turn is running" },
      requests: [{ id: "r-1", done: false, outcome: { zcp: { state: "committed" } } }],
      capabilities: { zcp: ["previews"] },
    },
  });
  expect(readOf(undefined)).toEqual({ kind: "absent" });
  expect(readOf(JSON.stringify({ ...written, schema: 2 })).kind).toBe("failed");
  expect(readOf(JSON.stringify(written).slice(0, 40)).kind).toBe("failed");
  expect(readOf(JSON.stringify({ ...written, zcpGeneration: undefined })).kind).toBe("failed");
});

// witness: apps/server/src/zerops/loaderState.ts | read.kind === "read" && baseline !== undefined && read.state.zcpGeneration > baseline → read.kind === "read" && baseline !== undefined && read.state.zcpGeneration >= baseline
it.effect(
  "RH-ZCPGEN: Sessions are moved to a new zcp once for each generation the loader commits after the server started, never for the one it started with nor on a failed read; breaks: every session restarts at boot or on each rewrite of the file, or keeps the old zcp after a commit",
  () =>
    Effect.gen(function* () {
      const at = (zcpGeneration: number): LoaderStateRead => ({
        kind: "read",
        state: {
          ...(readOf(JSON.stringify(written)) as Extract<LoaderStateRead, { kind: "read" }>).state,
          zcpGeneration,
        },
      });
      const told: Array<number> = [];
      yield* followZcpGenerations(
        Stream.make(at(7), at(7), { kind: "failed", why: "torn" }, at(8), at(8), at(10)),
        (generation) => Effect.sync(() => (told.push(generation), true)),
      );
      expect(told).toEqual([8, 10]);
    }),
);

// witness: apps/server/src/zerops/loaderState.ts |           } else wanted = generation; →           }
it.effect(
  "RH-ZCPKEEP: A zcp generation some open session did not take is told again at the next read until every session took it; breaks: a conversation that could not take the new tools at the moment of the commit keeps the old zcp for its life",
  () =>
    Effect.gen(function* () {
      const at = (zcpGeneration: number): LoaderStateRead => ({
        kind: "read",
        state: {
          ...(readOf(JSON.stringify(written)) as Extract<LoaderStateRead, { kind: "read" }>).state,
          zcpGeneration,
        },
      });
      const told: Array<number> = [];
      yield* followZcpGenerations(
        Stream.make(at(7), at(8), { kind: "failed", why: "torn" }, { kind: "absent" }, at(8)),
        (generation) => Effect.sync(() => (told.push(generation), told.length >= 3)),
      );
      expect(told).toEqual([8, 8, 8]);
    }),
);

// witness: apps/server/src/zerops/loaderState.ts | const POLICIES = new Set(["hold", "auto", "unknown"]); → const POLICIES = new Set(["hold", "auto", "pool", "unknown"]);
it("RH-C2REV7: The state file is read as revision 7's C2 names it: enabled false after off and each receipt's resolved versions and real result reach the update line, and a pool policy or any other word C2 does not name is a failed read; breaks: the page shows a policy the loader no longer has, says automatic updates run while the loader is off, or loses which versions a request chose and how it ended", () => {
  const read = readOf(
    JSON.stringify({
      ...written,
      enabled: false,
      requests: [
        { ...written.requests[0], done: true, resolved: { mate: "0.16.701" }, result: "partial" },
      ],
    }),
  );
  if (read.kind !== "read") throw new Error(`not read: ${JSON.stringify(read)}`);
  const view = loaderView(read.state);
  expect(view.enabled).toBe(false);
  expect(view.requests[0]).toMatchObject({ resolved: { mate: "0.16.701" }, result: "partial" });
  expect(readOf(JSON.stringify({ ...written, policy: "pool" }))).toMatchObject({ kind: "failed" });
  expect(
    readOf(
      JSON.stringify({ ...written, requests: [{ ...written.requests[0], result: "someday" }] }),
    ),
  ).toMatchObject({ kind: "failed" });
  const { enabled: _enabled, ...noEnabled } = written;
  expect(readOf(JSON.stringify(noEnabled))).toMatchObject({ kind: "failed" });
});

// witness: apps/server/src/zerops/loaderState.ts | const OUTCOMES = new Set(["committed", "failed", "waiting", "held"]); → const OUTCOMES = new Set(["committed", "failed", "waiting"]);
it("RH-HELDRECEIPT: A hold-local receipt whose part the loader marks held is read like any receipt; breaks: one hold-local request turns the whole state file into a failed read, and the update line goes dark until the receipt ages out", () => {
  const read = readOf(
    JSON.stringify({
      ...written,
      requests: [
        {
          id: "h-1",
          kind: "hold-local",
          targets: [],
          at: "2026-12-13T09:00:00Z",
          done: true,
          result: "held",
          outcome: { "hold-local": { state: "held", why: "server stopped" } },
        },
      ],
    }),
  );
  expect(read).toMatchObject({
    kind: "read",
    state: { requests: [{ id: "h-1", result: "held" }] },
  });
});

// witness: apps/server/src/zerops/loaderState.ts | failed: parseFailed(value.failed), → failed: {},
it("RH-C2FAILED: A version the loader judged bad reaches the update line beside the hold: state.json's failed mark per component with its version, why, class and backoff end, and a missing failed is none; a mark with no version is a failed read; breaks: after the loader went back from a bad version the page says only that it is available, or forgets the organisation's hold", () => {
  const mate = {
    version: "0.99.28",
    why: "the package says version 0.99.20",
    class: "bad-artifact",
    at: "2026-12-13T20:00:00Z",
  };
  const zcp = {
    version: "9.428.0",
    why: "download failed",
    class: "transient",
    until: "2026-12-13T21:00:00Z",
  };
  const read = readOf(JSON.stringify({ ...written, policy: "hold", failed: { mate, zcp } }));
  if (read.kind !== "read") throw new Error(`not read: ${JSON.stringify(read)}`);
  const view = loaderView(read.state);
  expect(view.policy).toBe("hold");
  expect(view.failed).toEqual({ mate, zcp });
  const plain = readOf(JSON.stringify(written));
  if (plain.kind !== "read") throw new Error("not read");
  expect(loaderView(plain.state).failed).toBeUndefined();
  expect(readOf(JSON.stringify({ ...written, failed: { mate: { why: "x" } } }))).toMatchObject({
    kind: "failed",
  });
});
