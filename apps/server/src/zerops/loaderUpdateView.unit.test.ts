// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { expect, it } from "@effect/vitest";

import {
  LoaderRequestNotWritten,
  writeLoaderRequest,
  type LoaderInboxRequest,
  type LoaderState,
  type LoaderStateRead,
} from "./loaderState.ts";
import { loaderMateStatus } from "./loaderUpdateView.ts";
import { make as makeMateUpdate } from "./ZeropsMateUpdate.ts";

const state = (overrides: Partial<LoaderState> = {}): LoaderState => ({
  phase: "idle",
  committed: {
    mate: { version: "0.16.700", sha256: "a" },
    zcp: { version: "9.427.0", sha256: "b" },
  },
  zcpGeneration: 3,
  available: {},
  policy: "auto",
  enabled: true,
  lastAsk: "2026-12-13T09:00:00Z",
  waiting: {},
  failed: {},
  requests: [],
  capabilities: { zcp: ["previews"] },
  ...overrides,
});

// witness: apps/server/src/zerops/loaderUpdateView.ts | updateAvailable: nextMate !== undefined || nextZcp !== undefined, → updateAvailable: nextMate !== undefined,
it("RH-LOADERVIEW: Under the loader the update line is state.json's: committed versions, an Update offered while the Mate or zcp alone has something available, the zcp capabilities, and only attended requests as receipts, newest ten; breaks: a zcp-only release is never offered, or the page reads zcp mate status the loader no longer feeds", () => {
  const zcpOnly = loaderMateStatus(state({ available: { zcp: "9.428.0" } }));
  expect(zcpOnly).toMatchObject({
    installed: "0.16.700",
    latest: "0.16.700",
    updateAvailable: true,
    checkedAt: "2026-12-13T09:00:00Z",
    capabilities: ["previews"],
    zcp: { installed: "9.427.0", latest: "9.428.0", behind: true },
  });
  expect(loaderMateStatus(state()).updateAvailable).toBe(false);
  const requests = Array.from({ length: 12 }, (_, index) => ({
    id: `r-${index}`,
    kind: index === 11 ? "pin" : "update",
    targets: ["mate"],
    at: "2026-12-13T09:00:00Z",
    done: true,
    outcome: { mate: { state: "committed" as const, version: "0.16.701" } },
    resolved: {},
    result: "committed" as const,
  }));
  const receipts = loaderMateStatus(state({ requests })).loader?.requests ?? [];
  expect(receipts.map((request) => request.id)).toEqual(
    Array.from({ length: 10 }, (_, index) => `r-${index + 1}`),
  );
});

// witness: apps/server/src/zerops/loaderUpdateView.ts | const offer = state.offer ?? state.available; → const offer = state.available;
it("RH-LOADEROFFER: The Update and its target are the loader's offer, not the server's reading of available: after a held dev pin ends the loader offers stable below the committed dev and the page offers it, an empty offer or one naming only the loader offers nothing whatever available says, and a loader before 1.2.17 with no offer is read by its available; breaks: a Mate left on an ended dev pin never gets back to stable, or an automatic-only version or a loader-only offer shows an Update the press never ends", () => {
  const dev = {
    mate: { version: "0.99.33-dev.7a30ed58", sha256: "a" },
    zcp: { version: "9.427.0", sha256: "b" },
  };
  const recovery = loaderMateStatus(state({ committed: dev, offer: { mate: "0.99.30" } }));
  expect(recovery).toMatchObject({
    installed: "0.99.33-dev.7a30ed58",
    latest: "0.99.30",
    updateAvailable: true,
  });
  expect(recovery.zcp).toEqual({ installed: "9.427.0", latest: "9.427.0", behind: false });
  const none = loaderMateStatus(state({ available: { mate: "0.16.701" }, offer: {} }));
  expect(none).toMatchObject({ latest: "0.16.700", updateAvailable: false });
  expect(loaderMateStatus(state({ offer: { loader: "1.2.18" } })).updateAvailable).toBe(false);
  expect(loaderMateStatus(state({ available: { mate: "0.16.701" } }))).toMatchObject({
    latest: "0.16.701",
    updateAvailable: true,
  });
});

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | const request = input.request ?? (yield* to.newRequestId); → const request = yield* to.newRequestId;
it.effect(
  "RH-UPDATEREQUEST: Under the loader a person's Update writes the loader's update request itself by the browser's own id, naming the components asked (both when none) newest offered, and answers its acceptance without running zcp; without the loader it runs zcp mate update as before; breaks: a retry makes a second request, the browser cannot find its receipt, or a bad zcp blocks its own repair",
  () =>
    Effect.gen(function* () {
      const written: Array<LoaderInboxRequest> = [];
      const cli = {
        mateStatus: () => Effect.die("zcp mate status was not asked"),
        mateUpdate: () =>
          Effect.succeed({ action: "updated" as const, restarted: true, from: "1", to: "2" }),
      };
      const crossed: LoaderStateRead = { kind: "read", state: state() };
      const service = yield* makeMateUpdate({
        cli: { ...cli, mateUpdate: () => Effect.die("zcp mate update was not asked") },
        isZeropsEnvironment: true,
        loader: {
          current: Effect.succeed(crossed),
          changes: Stream.make(crossed),
          newRequestId: Effect.succeed("server-made"),
          request: (request) => Effect.sync(() => void written.push(request)),
        },
      });
      expect(yield* service.update({ request: "browser-1" })).toEqual({
        request: "browser-1",
        accepted: true,
      });
      expect(yield* service.update({ targets: ["zcp"] })).toEqual({
        request: "server-made",
        accepted: true,
      });
      expect(written).toEqual([
        { id: "browser-1", kind: "update", targets: { mate: "", zcp: "" } },
        { id: "server-made", kind: "update", targets: { zcp: "" } },
      ]);
      const absent: LoaderStateRead = { kind: "absent" };
      const plain = yield* makeMateUpdate({
        cli: { ...cli, mateStatus: () => Effect.die("not asked") },
        isZeropsEnvironment: false,
        loader: {
          current: Effect.succeed(absent),
          changes: Stream.make(absent),
          newRequestId: Effect.succeed("unused"),
          request: () => Effect.die("no loader request without the loader"),
        },
      });
      expect((yield* plain.update({ request: "browser-2" })) as unknown).toMatchObject({
        action: "updated",
      });
      expect(written).toHaveLength(2);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | action: "none" as const, → action: "updated" as const,
it.effect(
  "RH-NOTWRITTEN: A person's Update whose request could not be written into the loader's inbox is answered as an update that did nothing, in plain words, a full disk said with its remedy; breaks: the page takes the definite refusal for a lost answer and says Updating until the loader ran twice, or a person reads a system error with the inbox's path",
  () =>
    Effect.gen(function* () {
      const crossed: LoaderStateRead = { kind: "read", state: state() };
      const answerTo = (code: string) =>
        Effect.gen(function* () {
          const cause = Object.assign(new Error(`${code}: write '/loader/inbox/.browser-1.tmp'`), {
            code,
          });
          const service = yield* makeMateUpdate({
            cli: {
              mateStatus: () => Effect.die("zcp mate status was not asked"),
              mateUpdate: () => Effect.die("zcp mate update was not asked"),
            },
            isZeropsEnvironment: true,
            loader: {
              current: Effect.succeed(crossed),
              changes: Stream.make(crossed),
              newRequestId: Effect.succeed("unused"),
              request: () => new LoaderRequestNotWritten({ cause }),
            },
          });
          return yield* service.update({ request: "browser-1" });
        });
      const full = {
        action: "none",
        restarted: false,
        error:
          "This Mate's disk is full, so the update couldn't start. Free some space and try again.",
      };
      expect(yield* answerTo("ENOSPC")).toEqual(full);
      expect(yield* answerTo("EDQUOT")).toEqual(full);
      expect(yield* answerTo("EACCES")).toEqual({
        action: "none",
        restarted: false,
        error: "The update couldn't start on this Mate. Try again.",
      });
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/loaderState.ts | NodeFS.renameSync(temporary, NodePath.join(inbox, `${request.id}.json`)); → NodeFS.copyFileSync(temporary, NodePath.join(inbox, `${request.id}.json`));
it("RH-INBOXWRITE: A loader request lands as inbox/<id>.json beside state.json, renamed whole from a dot temp file that does not stay; breaks: the loader reads half a request, or a temp file is taken for one", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "loader-inbox-"));
  NodeFS.mkdirSync(NodePath.join(root, "inbox"));
  writeLoaderRequest(NodePath.join(root, "state.json"), {
    id: "browser-1",
    kind: "update",
    targets: { mate: "" },
  });
  expect(NodeFS.readdirSync(NodePath.join(root, "inbox"))).toEqual(["browser-1.json"]);
  expect(
    JSON.parse(NodeFS.readFileSync(NodePath.join(root, "inbox", "browser-1.json"), "utf8")),
  ).toEqual({ id: "browser-1", kind: "update", targets: { mate: "" } });
  NodeFS.rmSync(root, { recursive: true, force: true });
});

// witness: apps/server/src/zerops/loaderUpdateView.ts | (request, index, attended) => !request.done || index >= attended.length - LOADER_RECEIPTS, → (request, index, attended) => index >= attended.length - LOADER_RECEIPTS,
it("RH-OPENRECEIPT: An open receipt stays on the update line however many finished ones came after it; only finished ones beyond the newest ten drop; breaks: a person's press whose receipt fell out of the ten reads as lost and ends failed while the loader still works on it", () => {
  const request = (index: number, done: boolean) => ({
    id: `r-${index}`,
    kind: "update",
    targets: ["mate"],
    at: "2026-12-13T09:00:00Z",
    done,
    outcome: {},
    resolved: {},
    result: done ? ("done" as const) : ("pending" as const),
  });
  const requests = [
    request(0, false),
    ...Array.from({ length: 11 }, (_, index) => request(index + 1, true)),
  ];
  const ids = (loaderMateStatus(state({ requests })).loader?.requests ?? []).map((each) => each.id);
  expect(ids).toEqual(["r-0", ...Array.from({ length: 10 }, (_, index) => `r-${index + 2}`)]);
});
