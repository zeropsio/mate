import { expect, it } from "vite-plus/test";

import type { CanonicalProjectFlow } from "@t3tools/client-runtime/data";
import { HqEnvironmentId } from "@t3tools/contracts";

import {
  placeLines,
  placeUnderWay,
  setupHolds,
  type HeldProgress,
  withHeldProgress,
  withStagesRemoving,
  type PlaceLine,
} from "./projectCard.logic.ts";
import { placeVaults } from "../vault/placeVault.logic.ts";
import { placeLineView } from "../system/PlaceLine.logic.ts";

const line = (
  kind: PlaceLine["kind"],
  projectId: string,
  words: ReadonlyArray<string>,
): PlaceLine => ({
  projectId,
  kind,
  name: kind === "stage" ? "Stage 2" : "Production",
  dot: "running",
  words,
  trouble: false,
  addresses: [],
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | (line.kind === "stage" || line.kind === "production") && → (line.kind === "stage") &&
it("ARR-PLACE-UNDER-WAY-1: Every surface's lines say Being removed with HQ's clock for a Stage or Production HQ removes, from the one read; breaks: Production's page and row keep Live while HQ removes it", () => {
  const lines = [line("stage", "env-s", ["main"]), line("production", "env-p", ["Live"])];
  const removed = withStagesRemoving(lines, { "env-s": 1000, "env-p": null });
  expect(removed.map(({ words, dot, clock }) => ({ words, dot, clock }))).toEqual([
    { words: ["Being removed"], dot: "releasing", clock: { since: 1000 } },
    { words: ["Being removed"], dot: "releasing", clock: undefined },
  ]);
  expect(withStagesRemoving(lines, {})).toEqual(lines);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | line.words[0] === STAGE_BEING_REMOVED || → false ||
it("ARR-PLACE-UNDER-WAY-2: A place being created or removed is under way, so its page's head says its row's line and no Zerops state; breaks: the Stage's page reads Unknown · project Deleting while its row says Being removed", () => {
  expect(placeUnderWay(withStagesRemoving([line("stage", "s", ["main"])], { s: 1 })[0]!)).toBe(
    true,
  );
  expect(
    placeUnderWay({ kind: "stage", words: ["Being created"], run: { done: 1, total: 4 } }),
  ).toBe(true);
  expect(placeUnderWay({ kind: "stage", words: ["Being created"] })).toBe(true);
  expect(placeUnderWay({ kind: "stage", words: ["main"] })).toBe(false);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | return going ? { at: 2 } : undefined; → return undefined;
it("ARR-PLACE-UNDER-WAY-3: A Stage whose birth ended before its first deploy started stays Being created at the deploy's step while HQ's Stage set-up goes, and only then; breaks: its row and page flip to Stage awaits a deploy key for seconds mid-creation", () => {
  const going = true;
  expect(setupHolds({ firstDeploy: { kind: "held" } }, going)).toEqual({ at: 2 });
  expect(setupHolds({ firstDeploy: { kind: "awaited" } }, going)).toEqual({ at: 2 });
  expect(setupHolds({ firstDeploy: { kind: "held" } }, false)).toBeUndefined();
  expect(setupHolds({ firstDeploy: undefined }, going)).toBeUndefined();
  expect(setupHolds({ firstDeploy: { kind: "failed" } }, going)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | return going ? { at: 0 } : undefined; → return undefined;
it("ARR-PLACE-UNDER-WAY-8: A Stage whose row came before HQ's word of its birth stays Being created at its first step while HQ's Stage set-up goes, and only then; breaks: the row flips Being created, Checking what runs here, Being created in the first seconds after the press", () => {
  const going = true;
  expect(setupHolds({ birth: undefined, state: "checking" }, going)).toEqual({ at: 0 });
  expect(setupHolds({ birth: undefined, state: "checking" }, false)).toBeUndefined();
  expect(setupHolds({ birth: { ended: true }, state: "checking" }, going)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | addressVersion: undefined, → addressVersion: line.addressVersion,
it("ARR-PLACE-UNDER-WAY-4: A Production being removed says Being removed and its clock alone, without its version, moment or address; breaks: its page head reads Being removed v0.1.1 · 11:08 AM 0:01 and its address", () => {
  const live = {
    ...line("production", "env-p", ["Live"]),
    addressVersion: { version: "v0.1.1" },
  } as unknown as PlaceLine;
  const [removing] = withStagesRemoving([live], { "env-p": 1000 });
  expect(removing?.addressVersion).toBeUndefined();
  expect(removing?.clock).toEqual({ since: 1000 });
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | addresses: [] satisfies PlaceLine["addresses"], → addresses: line.addresses,
it("ARR-PLACE-UNDER-WAY-7: A Production being removed draws no address, whose own line says its version and moment; breaks: its page head reads Being removed v0.1.2 · 1:23 PM 0:13 and its weather address", () => {
  const live = {
    ...line("production", "env-p", ["Live"]),
    addresses: [
      { kind: "application", url: "https://a.example", line: ["weather", "v0.1.2", "1:23 PM"] },
    ],
  } as unknown as PlaceLine;
  const [removing] = withStagesRemoving([live], { "env-p": 1000 });
  expect(removing?.addresses).toEqual([]);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | since: was.since ?? line.clock?.since, → since: line.clock?.since,
it("ARR-PLACE-UNDER-WAY-5: A Stage being created keeps its clock when HQ's set-up ends before the Stage is up, and has none once it is up; breaks: the clock vanishes at Being created 3 of 4 and comes back with the deploy", () => {
  const held = new Map<string, HeldProgress>();
  const making = (clock?: { since: number }) =>
    ({ ...line("stage", "s2", ["Being created"]), run: { done: 3, total: 4 }, clock }) as PlaceLine;
  withHeldProgress([making({ since: 1000 })], held);
  expect(withHeldProgress([making()], held)[0]?.clock).toEqual({ since: 1000 });
  expect(withHeldProgress([line("stage", "s2", ["main"])], held)[0]?.clock).toBeUndefined();
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | (was.run !== undefined && was.run.done > line.run.done) → false
it("ARR-PLACE-UNDER-WAY-6: A Stage being created never steps back, nor loses its clock, when a surface with a thinner read draws it not under way; breaks: its head reads 3 of 4 0:42, then 2 of 4 0:52, then 3 of 4 with no clock", () => {
  const held = new Map<string, HeldProgress>();
  const making = (done: number, clock?: { since: number }) =>
    ({ ...line("stage", "s2", ["Being created"]), run: { done, total: 4 }, clock }) as PlaceLine;
  withHeldProgress([making(3, { since: 1000 })], held);
  withHeldProgress([line("stage", "s2", ["Checking what runs here…"])], held);
  const [later] = withHeldProgress([making(2)], held);
  expect(later?.run).toEqual({ done: 3, total: 4 });
  expect(later?.clock).toEqual({ since: 1000 });
});

const releasing = {
  kind: "releasing",
  tag: "v0.1.5",
  line: "v0.1.5 goes live",
  stop: {
    id: HqEnvironmentId.make("env-p"),
    name: "production",
    state: "deploying",
    addresses: [],
  },
} as const;

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | const run = productionLine.kind === "releasing" ? input.read?.productionRun : undefined; → const run = undefined as { meter: { done: number; total: number }; since: number | undefined } | undefined;
it("ARR-PLACE-RELEASE-RUN: Production's line draws a later release's step of its steps and its clock from HQ's taking it, as its first release's row does; breaks: a later release says only its words while the first one shows a meter and a clock", () => {
  const [production] = placeLines({
    flow: { stages: [], production: releasing } as never,
    read: {
      productionRelease: { inFlight: "v0.1.5" },
      productionRun: { meter: { done: 2, total: 4 }, since: 1000 },
    } as unknown as CanonicalProjectFlow,
  });
  expect(production?.dot).toBe("releasing");
  expect(production?.run).toEqual({ done: 2, total: 4 });
  expect(production?.clock).toEqual({ since: 1000 });
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | (line.kind === "stage" && line.run !== undefined) || → line.run !== undefined ||
it("ARR-PLACE-RELEASE-RUNS: Production with a release on its way is not under way, so its page keeps what it runs and what waits; breaks: a later release turns Production's page into one being created, hiding what it serves", () => {
  expect(
    placeUnderWay({ kind: "production", words: ["v0.1.5 goes live"], run: { done: 2, total: 4 } }),
  ).toBe(false);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | state.tone === "warning" → state.tone === "success"
it("ARR-PLACE-LACKS: The Board's and a card's line for a Stage missing a value says so with the value's name under an amber dot, and Restarting once it was given; breaks: the Board says Running with a green dot over an app that answers 503", () => {
  const missing = [
    { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
  ];
  const lineOf = (restarting: boolean, deploying = false) => {
    const lacks = { missing, restarting };
    const [stage] = placeLines({
      flow: {
        stages: [{ id: "s", name: "Stage", lacks }],
        production: { kind: "absent" },
      } as never,
      lines: {
        places: {
          s: {
            chip: {
              label: "stage",
              state: deploying ? "releasing" : restarting ? "restarting" : "lacking",
              lacks,
            },
            down: [],
          },
        },
      } as never,
    });
    return [stage?.dot, stage?.words, stage?.second];
  };
  expect(lineOf(false)).toEqual([
    "lacking",
    ["Missing a value", "SMTP_KEY, read by web"],
    undefined,
  ]);
  expect(lineOf(true)).toEqual(["releasing", ["Restarting"], undefined]);
  expect(lineOf(false, true)).toEqual([
    "releasing",
    ["Deploying"],
    "Stage is missing SMTP_KEY, read by web",
  ]);
});

const stageChip = (state: string, more: object = {}, stage: object = {}) =>
  placeLines({
    flow: {
      stages: [{ id: "s", name: "Stage", addresses: [], ...stage }],
      production: { kind: "absent" },
    } as never,
    lines: { places: { s: { chip: { label: "stage", state, ...more }, down: [] } } } as never,
  })[0]!;

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | (chip === undefined || BRINGING_UP.has(chip.state)) → chip === undefined
it("ARR-PLACE-BRINGING-UP: A Stage HQ still sets up stays Being created while its key, versions and services are read in turn; breaks: its row flips to No deploy key between two steps of its creation", () => {
  const making = { beingMade: { at: 1, step: "adding the app" } };
  for (const state of ["creating", "unverified", "empty", "missing-key"])
    expect(stageChip(state, {}, making).words[0], state).toBe("Being created");
  expect(stageChip("down", {}, making).words[0]).toBe("Down");
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | productionHoldsNothing(productionChip, productionLine.kind, ran) → productionLine.kind === "none"
it("ARR-PLACE-KEY-SITES: Production that runs a release keeps its sites and domains while its deploy key is missing or refused, or its version is only recorded, and one never released has none; breaks: a refused key hides every address of a Production that serves", () => {
  const holdsNothing = (state: string, version?: string, versionRead = true) =>
    placeLines({
      flow: {
        stages: [],
        production: {
          kind: "live",
          stop: { id: "p", name: "production", state: "running", addresses: [] },
        },
      } as never,
      lines: {
        production: { label: "prod", state },
        places: { p: { chip: { label: "prod", state }, down: [], version, versionRead } },
      } as never,
    })[0]?.nothingDeployed;
  expect(holdsNothing("invalid-key", "v0.1.4")).toBeUndefined();
  expect(holdsNothing("missing-key", "v0.1.4")).toBeUndefined();
  expect(holdsNothing("recorded")).toBeUndefined();
  expect(holdsNothing("invalid-key", undefined, false)).toBeUndefined();
  expect(holdsNothing("missing-key")).toBe(true);
  expect(holdsNothing("empty")).toBe(true);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | (keyGapOnLine(chip) && stop.state === "empty") → false
it("ARR-STAGE-KEY-EMPTY: A Stage that runs nothing offers no domains while its deploy key is missing or refused, and one that runs something keeps them; breaks: an empty Stage without a key asks for a domain that leads nowhere", () => {
  for (const key of ["missing-key", "invalid-key"]) {
    expect(stageChip(key, {}, { state: "empty" }).nothingDeployed, key).toBe(true);
    expect(stageChip(key, {}, { state: "deployed" }).nothingDeployed, key).toBeUndefined();
  }
});

// witness: apps/web/src/components/zerops/system/PlaceLine.logic.ts | keyGapOnLine(line) && line.lacks === undefined ? addressLine → keyGapOnLine(line) ? addressLine
it("ARR-PLACE-KEY-VERSION: A place whose deploy key is missing or refused still names the version it runs, and one missing a value does not, its key refused or not; breaks: a Stage that cannot serve for want of a value names a version as running", () => {
  const shown = (state: "invalid-key" | "missing-key" | "lacking", lacks?: object) =>
    placeLineView({
      ...line("production", "p", ["Deploy key refused"]),
      dot: "lacking",
      state,
      lacks,
      addressVersion: { kind: "production", environmentId: "p", line: ["Production", "v0.1.4"] },
    } as unknown as PlaceLine);
  expect(shown("invalid-key").addressLine).toEqual(["Production", "v0.1.4"]);
  expect(shown("missing-key").addressLine).toEqual(["Production", "v0.1.4"]);
  expect(shown("invalid-key").pill?.word).toBe("Deploy key refused");
  expect(shown("lacking").addressLine).toEqual(["Production"]);
  expect(shown("invalid-key", { missing: [], restarting: false }).addressLine).toEqual([
    "Production",
  ]);
});

// witness: apps/web/src/components/zerops/vault/placeVault.logic.ts | line.movedAway === true → false
it("ARR-PLACE-MOVED-VAULT: A place another organization has now offers no Vault on its card, its row or the project's menu; breaks: its key opens a Vault that Zerops refuses", () => {
  const stop = (id: string, movedAway?: true) => ({
    id,
    name: "Stage",
    state: "checking",
    movedAway,
  });
  const flow = {
    stages: [stop("here"), stop("moved", true)],
    production: { kind: "checking", stop: stop("prod", true), line: "" },
  } as never;
  expect(placeVaults(flow).map(({ projectId }) => projectId)).toEqual(["here"]);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | lacks: chip.lacks, → lacks: undefined,
it("ARR-PLACE-LACKS-KEY: A Stage's line carries the value it waits for whatever its word is; breaks: Add value is offered only where no key is refused", () => {
  const lacks = { missing: [{ key: "SMTP_KEY", readers: ["web"] }], restarting: false };
  for (const state of ["lacking", "invalid-key", "releasing"])
    expect(stageChip(state, { lacks }).lacks, state).toEqual(lacks);
  expect(stageChip("invalid-key").lacks).toBeUndefined();
});
