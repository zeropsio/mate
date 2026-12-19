import { expect, it } from "vite-plus/test";

import type { WorkStanding } from "../../zerops/work/workCard.ts";
import {
  devWorkOf,
  draftStandingOf,
  type DevAddresses,
  type DevWorkFacts,
} from "./work/devWork.ts";

const ann = { projectId: "mate-ann", readable: true };
const bo = { projectId: "mate-bo", readable: true };

// Recorded standings of `stepStanding`: a Draft ready for the reader, one GitHub cannot merge.
const READY: WorkStanding = {
  stop: 2,
  stopName: "In review",
  word: "Ready to try",
  tone: "attention",
  pulse: false,
  waits: true,
};
const CANT_MERGE: WorkStanding = {
  stop: 2,
  stopName: "In review",
  word: "can’t merge · GitHub disconnected",
  tone: "failed",
  pulse: false,
  waits: false,
};

const draft = (mateProjectId: string, number: number, standing: WorkStanding | undefined) => ({
  mateProjectId,
  number,
  standing,
});

const ready = (list: DevAddresses["list"]): DevAddresses => ({ read: "ready", list });

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | const several = first !== undefined && drafts.length > 1; → const several = first !== undefined;
it("PJ324: What every Draft shares is said once for the list only when there are several and all share it, never for one Draft; breaks: a lone Draft's standing moves out of its row, or a mixed list claims one standing", () => {
  const facts = (...drafts: ReadonlyArray<ReturnType<typeof draft>>) => ({
    mates: [ann],
    drafts,
  });
  const two = devWorkOf(
    facts(draft("mate-ann", 1, CANT_MERGE), draft("mate-ann", 2, CANT_MERGE)),
    ready([]),
  );
  expect(two?.together).toEqual({
    state: { word: "none can merge: GitHub disconnected", tone: "danger", moving: false },
    noAddress: true,
  });
  expect(devWorkOf(facts(draft("mate-ann", 1, CANT_MERGE)), ready([]))?.together).toEqual({
    state: undefined,
    noAddress: false,
  });
  expect(
    devWorkOf(facts(draft("mate-ann", 1, CANT_MERGE), draft("mate-ann", 2, READY)), ready([]))
      ?.together.state,
  ).toBe(undefined);
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | facts.drafts === undefined → false
it("PJ326: Dev says no Draft is open only once HQ's Drafts are read, and no Mates yet where the project has none, never a guess; breaks: Dev says no Draft is open while its Drafts are read", () => {
  expect(devWorkOf({ mates: [ann, bo], drafts: undefined }, ready([]))?.line).toBe("2 Mates");
  expect(devWorkOf({ mates: [ann], drafts: [] }, ready([]))?.line).toBe("1 Mate · No Draft open");
  expect(devWorkOf({ mates: [], drafts: [] }, ready([]))?.line).toBe("No Mates yet");
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | if (standing === undefined || mark?.word === undefined) return standing; → return standing;
it("PJ-DRAFTWORD: Mate settings words a Draft as its card does, Waits for its Mate where no turn of it is at work, and breathes only while its Mate works on it; breaks: an idle Mate's Draft reads Building on its settings while its card says Waits for Lux", () => {
  const building: WorkStanding = {
    stop: 1,
    stopName: "In progress",
    word: "Building",
    tone: "busy",
    pulse: true,
    waits: false,
  };
  expect(draftStandingOf(building, { word: "Waits for Lux", tone: "attention" })).toEqual({
    ...building,
    word: "Waits for Lux",
    tone: "attention",
    pulse: false,
  });
  expect(draftStandingOf(building, { word: "Building", tone: "busy", atWork: true })?.pulse).toBe(
    true,
  );
  // The card says it with a press alone: HQ's step stands.
  expect(draftStandingOf(building, { tone: "attention" })).toBe(building);
  expect(draftStandingOf(undefined, { word: "Waits for Lux", tone: "attention" })).toBeUndefined();
});
