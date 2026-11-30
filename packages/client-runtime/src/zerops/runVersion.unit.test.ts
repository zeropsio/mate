import { expect, it } from "vite-plus/test";

import {
  isVersionRun,
  runDialog,
  runHolderStop,
  runVersionOffer,
  runWarnings,
  type RunDialog,
} from "./runVersion.ts";
import { runVersionLiterals as L } from "./standingLiterals.ts";

const accepted = { owner: true, supported: true, accepted: true };
const confirm = { kind: "confirm", check: L.check } as const;
const press = {
  change: L.running.change,
  version: L.running.version,
  builtTree: L.running.commit,
  person: L.running.person,
  origin: L.running.origin,
  before: [],
  request: "press",
};
const starting = { kind: "starting", press } as const;
const seen = { ...starting, runId: L.running.id, seen: true } as const;
const running = { kind: "running", runId: L.running.id } as const;

const snap = (...runs: Parameters<typeof runVersionOffer>[0]["run"][]) => ({
  kind: "snapshot" as const,
  runs: runs.flatMap((run) => (run === undefined ? [] : [run])),
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | if (!supported || !accepted || builtTree === null) return null; → if (!accepted || builtTree === null) return null;
it("ZV250: A Mate without run-version offers no version presses.", () => {
  expect(runVersionOffer({ ...accepted, supported: false, run: L.running })).toBeNull();
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | if (!supported || !accepted || builtTree === null) return null; → if (!supported) return null;
it("ZV251: A draft or an Accepted version with no recorded built tree has no run-version presses.", () => {
  expect(runVersionOffer({ ...accepted, accepted: false })).toBeNull();
  expect(runVersionOffer({ ...accepted, builtTree: null })).toBeNull();
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | return owner ? { kind: "start" } : null; → return { kind: "start" };
it("ZV252: Only the owner can start an accepted version.", () => {
  expect(runVersionOffer({ ...accepted })).toEqual({ kind: "start" });
  expect(runVersionOffer({ ...accepted, owner: false })).toBeNull();
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | stop: owner ? run.id : null, → stop: run.id,
it("ZV253: An active version is visible to both readers and only the owner can stop it.", () => {
  expect(runVersionOffer({ ...accepted, owner: false, run: L.running })).toEqual({
    kind: "active",
    running: true,
    places: L.running.parts,
    addresses: [L.running.parts[0]?.address],
    stop: null,
    words: "Version 3 runs in the temporary place dev-2 on dev, separate from the Preview.",
  });
  expect(runVersionOffer({ ...accepted, run: L.running })).toMatchObject({
    kind: "active",
    running: true,
    stop: L.running.id,
  });
  expect(runVersionOffer({ ...accepted, run: L.starting })).toEqual({
    kind: "active",
    running: false,
    places: [],
    addresses: [],
    stop: L.starting.id,
    words:
      "Version 3 is starting in a temporary development place, separate from the Preview. Stopping this version run frees its place.",
  });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | places: run.parts, → places: [],
it("ZV380: An active version offer keeps zcp's temporary places with the run ID that Stop receives; breaks: the sheet cannot say where the version runs or which run Stop ends", () => {
  expect(runVersionOffer({ ...accepted, run: L.running })).toMatchObject({
    kind: "active",
    places: L.running.parts,
    stop: L.running.id,
  });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | if (!mayStop) return sentence; → if (mayStop) return sentence;
it("ZV381: An active version says where it runs, and only a person offered Stop is told what Stop frees; breaks: a reader is told about an action they cannot take", () => {
  const owner = runVersionOffer({ ...accepted, run: L.running });
  const reader = runVersionOffer({ ...accepted, owner: false, run: L.running });

  expect(owner?.kind === "active" ? owner.words : undefined).toBe(
    "Version 3 runs in the temporary place dev-2 on dev, separate from the Preview. Stopping this version run frees that place.",
  );
  expect(reader?.kind === "active" ? reader.words : undefined).toBe(
    "Version 3 runs in the temporary place dev-2 on dev, separate from the Preview.",
  );
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | run.commit === version.builtTree → true
it("ZV254: Two repository-local version numbers match a run only with the same built tree.", () => {
  expect(isVersionRun(L.running, press)).toBe(true);
  expect(isVersionRun(L.running, { ...press, builtTree: "b".repeat(40) })).toBe(false);
  expect(isVersionRun(L.running, { ...press, builtTree: null })).toBe(false);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | state.kind === "confirm" && state.check !== undefined → state.kind === "confirm"
it("ZV255: Only a checked confirmation can submit the person's press.", () => {
  expect(runDialog({ kind: "confirm" }, { kind: "run", press })).toEqual({ kind: "confirm" });
  expect(runDialog(confirm, { kind: "run", press })).toEqual(starting);
  expect(runDialog(starting, { kind: "run", press })).toBe(starting);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | ? { ...state, runId: event.runId } → ? { kind: "running", runId: event.runId }
it("ZV256: The start receipt names the run and its snapshot makes it running.", () => {
  expect(runDialog(starting, { kind: "receipt", request: "old-press", runId: L.running.id })).toBe(
    starting,
  );
  const receipt = runDialog(starting, {
    kind: "receipt",
    request: press.request,
    runId: L.running.id,
  });
  expect(receipt).toEqual({ ...starting, runId: L.running.id });
  expect(runDialog(receipt, snap(L.running))).toEqual(running);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | !press.before.includes(run.id) → true
it("ZV257: After a lost response the dialog follows only a newly published run for that press.", () => {
  const baseline = { ...starting, press: { ...press, before: ["earlier"] } };
  const waiting = runDialog(baseline, {
    kind: "uncertain",
    request: press.request,
    reason: "Lost",
  });
  expect(waiting).toMatchObject({ kind: "starting", uncertain: "Lost" });
  expect(
    runDialog(
      waiting,
      snap({ ...L.running, id: "earlier" }, { ...L.running, origin: "different" }, L.otherRun),
    ),
  ).toBe(waiting);
  expect(runDialog(waiting, snap(L.starting))).toMatchObject({ ...seen, press: baseline.press });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | return { kind: "failed", reason: run.reason ?? "The version did not start." }; → return state;
it("ZV258: The published failure ends a start with the source reason.", () => {
  expect(runDialog(seen, snap(L.failed))).toEqual({ kind: "failed", reason: L.failed.reason });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | return state.seen ? { kind: "closed" } : state; → return state;
it("ZV259: A previously observed run leaving the snapshot closes its starting dialog.", () => {
  expect(runDialog(starting, snap())).toBe(starting);
  expect(runDialog(seen, snap())).toEqual({ kind: "closed" });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | return run === undefined || run.state === "stopped" ? { kind: "closed" } : state; → return state;
it("ZV260: A running dialog closes when its run stops or leaves the snapshot.", () => {
  expect(runDialog(running, snap(L.running))).toBe(running);
  expect(runDialog(running, snap())).toEqual({ kind: "closed" });
  expect(runDialog(running, snap({ ...L.running, state: "stopped" }))).toEqual({ kind: "closed" });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | && state.runId === event.runId → && false
it("ZV261: A completed stop closes only the dialog of that run.", () => {
  expect(runDialog(seen, { kind: "stopped", runId: L.running.id })).toEqual({ kind: "closed" });
  expect(runDialog(running, { kind: "stopped", runId: L.otherRun.id })).toBe(running);
  expect(runDialog(running, { kind: "stopped", runId: L.running.id })).toEqual({ kind: "closed" });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | return { kind: "confirm", replace: refusal.run }; → return { kind: "confirm" };
it("ZV262: An existing run must be named in the next confirmation.", () => {
  expect(
    runDialog(starting, {
      kind: "refused",
      request: press.request,
      refusal: {
        code: "run_exists",
        run: L.running.id,
        message: "",
        suggestion: "",
      },
    }),
  ).toEqual({ kind: "confirm", replace: L.running.id });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | pools: refusal.pools ?? [] → pools: []
it("ZV263: A full pool names the holders zcp supplied.", () => {
  expect(
    runDialog(starting, {
      kind: "refused",
      request: press.request,
      refusal: {
        code: "pool_full",
        pools: L.pools,
        message: "",
        suggestion: "",
      },
    }),
  ).toEqual({ kind: "full", pools: L.pools });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | refusal.code === "tree_missing" → false
it("ZV264: A missing built tree fails the exact version without offering the current head.", () => {
  const failed = runDialog(confirm, {
    kind: "refused",
    refusal: {
      code: "tree_missing",
      message: "Tree missing",
      suggestion: "",
    },
  });
  expect(failed).toMatchObject({ kind: "failed", missingTree: true });
  expect(runDialog(failed, { kind: "again" })).toEqual({ kind: "confirm" });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | if (event.kind === "unavailable") return { kind: "failed", reason: event.reason }; → if (event.kind === "unavailable") return state;
it("ZV265: A command that could not be sent can be tried again.", () => {
  const failed = runDialog(confirm, { kind: "unavailable", reason: "Unavailable" });
  expect(failed).toEqual({ kind: "failed", reason: "Unavailable" });
  expect(runDialog(failed, { kind: "again" })).toEqual({ kind: "confirm" });
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | return state.kind === "confirm" ? { ...state, check: event.check } : state; → return state;
it("ZV266: Only a visible confirmation takes the check answer.", () => {
  const closed = { kind: "closed" } satisfies RunDialog;
  expect(runDialog({ kind: "confirm" }, { kind: "check", check: L.check })).toEqual(confirm);
  expect(runDialog(closed, { kind: "check", check: L.check })).toBe(closed);
  expect(runDialog(starting, { kind: "check", check: L.check })).toBe(starting);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | run.person === ownerId && run.state === "running" → true
it("ZV267: In a full pool only this owner's running version has Stop it.", () => {
  const runs = [L.running, L.otherRun];
  expect(L.pools[0].holders.map((holder) => runHolderStop(holder, L.running.person, runs))).toEqual(
    [undefined, L.running.id, undefined],
  );
  expect(runHolderStop(L.pools[0].holders[1], L.running.person, [L.starting])).toBeUndefined();
});

const evidence = {
  version: L.version,
  latest: L.version.number,
  keepsData: false,
  check: undefined,
};
const same = { ...L.check, snapshot: L.version.snapshot, lockfileDiffers: false };
const warningKeys = (overrides: Partial<Parameters<typeof runWarnings>[0]> = {}) =>
  runWarnings({ ...evidence, ...overrides }).map((warning) => warning.kind);

// witness: packages/client-runtime/src/zerops/runVersion.ts | const warnings: RunWarning[] = [{ kind: "today" }]; → const warnings: RunWarning[] = [];
it("ZV268: The current data and vault line is always offered first.", () => {
  expect(warningKeys()).toEqual(["today"]);
  expect(warningKeys({ check: L.check })).toEqual(["today", "service-changed", "dependencies"]);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | if (keepsData && latest !== undefined && latest > version.number) → if (latest !== undefined && latest > version.number)
it("ZV269: Later versions warn only when the project keeps data.", () => {
  const latest = L.version.number + 2;
  expect(runWarnings({ ...evidence, keepsData: true, latest })).toContainEqual({
    kind: "later",
    count: 2,
  });
  expect(warningKeys({ keepsData: true })).toEqual(["today"]);
  expect(warningKeys({ latest })).toEqual(["today"]);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | previous.type !== now.type || previous.version !== now.version → previous.type !== now.type
it("ZV270: Services warn separately when changed, newly present or gone.", () => {
  const check = {
    ...same,
    snapshot: {
      ...same.snapshot,
      services: [...L.check.snapshot.services, { name: "files", type: "storage" }],
    },
  };
  expect(warningKeys({ check: same })).toEqual(["today"]);
  expect(warningKeys({ check })).toEqual(["today", "service-changed", "service-added"]);
  expect(warningKeys({ check, version: { ...L.version, snapshot: null } })).toEqual(["today"]);
  expect(
    warningKeys({ check: { ...check, snapshot: { ...check.snapshot, services: [] } } }),
  ).toEqual(["today", "service-removed"]);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | check.snapshot.vaultDigest !== version.snapshot.vaultDigest && → true &&
it("ZV271: The vault warns only with differing digests and a count and emits no names.", () => {
  const check = { ...same, snapshot: { ...same.snapshot, vaultDigest: "new-digest" } };
  expect(warningKeys({ check })).toEqual(["today"]);
  expect(warningKeys({ check: same, vaultChangeCount: 2 })).toEqual(["today"]);
  expect(runWarnings({ ...evidence, check, vaultChangeCount: 2 })).toEqual([
    { kind: "today" },
    { kind: "vault", count: 2 },
  ]);
});

// witness: packages/client-runtime/src/zerops/runVersion.ts | if (check.lockfileDiffers) warnings.push({ kind: "dependencies" }); → if (!check.lockfileDiffers) warnings.push({ kind: "dependencies" });
it("ZV272: Dependencies warn only when zcp reports a changed lockfile.", () => {
  expect(warningKeys({ check: same })).toEqual(["today"]);
  expect(warningKeys({ check: { ...same, lockfileDiffers: true } })).toEqual([
    "today",
    "dependencies",
  ]);
});
