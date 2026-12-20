import { expect, it } from "vite-plus/test";

import {
  placeUnderWay,
  setupHolds,
  withHeldClocks,
  withStagesRemoving,
  type PlaceLine,
} from "./projectCard.logic.ts";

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
  expect(placeUnderWay({ words: ["Being created"], run: { done: 1, total: 4 } })).toBe(true);
  expect(placeUnderWay({ words: ["Being created"] })).toBe(true);
  expect(placeUnderWay({ words: ["main"] })).toBe(false);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | return read?.stageSetupGoing === true ? { at: 2 } : undefined; → return undefined;
it("ARR-PLACE-UNDER-WAY-3: A Stage whose birth ended before its first deploy started stays Being created at the deploy's step while HQ's Stage set-up goes, and only then; breaks: its row and page flip to Stage awaits a deploy key for seconds mid-creation", () => {
  const going = { stageSetupGoing: true as const };
  expect(setupHolds({ firstDeploy: { kind: "held" } }, going)).toEqual({ at: 2 });
  expect(setupHolds({ firstDeploy: { kind: "awaited" } }, going)).toEqual({ at: 2 });
  expect(setupHolds({ firstDeploy: { kind: "held" } }, {})).toBeUndefined();
  expect(setupHolds({ firstDeploy: undefined }, going)).toBeUndefined();
  expect(setupHolds({ firstDeploy: { kind: "failed" } }, going)).toBeUndefined();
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

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | return since === undefined ? line : { ...line, clock: { since } }; → return line;
it("ARR-PLACE-UNDER-WAY-5: A Stage being created keeps its clock when HQ's set-up ends before the Stage is up, and forgets it once the Stage is up; breaks: the clock vanishes at Being created 3 of 4 and comes back with the deploy", () => {
  const held = new Map<string, number>();
  const making = (clock?: { since: number }) =>
    ({ ...line("stage", "s2", ["Being created"]), run: { done: 3, total: 4 }, clock }) as PlaceLine;
  withHeldClocks([making({ since: 1000 })], held);
  expect(withHeldClocks([making()], held)[0]?.clock).toEqual({ since: 1000 });
  withHeldClocks([line("stage", "s2", ["main"])], held);
  expect(withHeldClocks([making()], held)[0]?.clock).toBeUndefined();
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | if (drawn.has(key.slice(0, key.lastIndexOf(":"))) && !under.has(key)) held.delete(key); → if (!under.has(key)) held.delete(key);
it("ARR-PLACE-UNDER-WAY-6: A surface drawing another application's places leaves this Stage's held clock alone; breaks: the menu's other applications erase the clock of the Stage being created", () => {
  const held = new Map<string, number>([["s2:Being created", 1000]]);
  withHeldClocks([line("stage", "other", ["main"])], held);
  expect(held.get("s2:Being created")).toBe(1000);
});
