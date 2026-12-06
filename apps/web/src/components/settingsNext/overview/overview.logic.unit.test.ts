import { expect, it } from "vite-plus/test";

import { overviewNextStep } from "./overview.logic";

// witness: apps/web/src/components/settingsNext/overview/overview.logic.ts | if (facts.failing) return viewer.canAskFixer ? "failing" : "none"; → if (facts.failing && !facts.releaseWaiting) return viewer.canAskFixer ? "failing" : "none";
it("SNPA1: Project Overview offers the first next step in priority order only when the viewer can act on it.", () => {
  const calm = {
    failing: false,
    releaseWaiting: false,
    changeReady: false,
    boardWaiting: 0,
    mateCount: 1,
    notLive: false,
  };
  const owner = {
    readOnly: false,
    canAskFixer: true,
    addMate: { kind: "offered" },
    canPutLive: true,
  } as const;
  const failing = { ...calm, failing: true, releaseWaiting: true, mateCount: 0 };
  const fresh = { ...calm, mateCount: 0, notLive: true };
  const cases = [
    [failing, owner, "failing"],
    [{ ...calm, releaseWaiting: true, changeReady: true }, owner, "release"],
    [{ ...calm, changeReady: true, boardWaiting: 3 }, owner, "ready"],
    [{ ...calm, boardWaiting: 2, mateCount: 0 }, owner, "board"],
    [fresh, owner, "add"],
    [{ ...calm, notLive: true }, owner, "not-live"],
    [calm, owner, "none"],
    [failing, { ...owner, readOnly: true }, "none"],
    [failing, { ...owner, canAskFixer: false }, "none"],
    [fresh, { ...owner, addMate: { kind: "off", why: "Ask an Admin" } }, "none"],
    [{ ...fresh, mateCount: undefined, notLive: false }, owner, "none"],
  ] as const;
  for (const [facts, viewer, step] of cases) {
    expect(overviewNextStep(facts, viewer)).toBe(step);
  }
});
