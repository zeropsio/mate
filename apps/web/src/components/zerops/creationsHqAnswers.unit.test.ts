import type { SharedBirth } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { creationsHqAnswers } from "../../zerops/newProjectBirth.ts";

const running: SharedBirth = {
  id: "birth-running",
  appId: "app-1",
  appName: "Shop",
  face: "rose:seal",
  projectId: null,
  importProcessId: null,
  intent: undefined,
  startedAt: Date.parse("2026-12-21T13:12:07Z"),
  progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
  state: "running",
  offers: [],
  deletes: null,
};

// witness: apps/web/src/zerops/newProjectBirth.ts | ...births.born.map((born) => born.birthId), → ...[],
it("MN-BORN-LETS-GO: A creation this tab holds is let go of once HQ answers for its birth: open with its project, stopped, or already ended in its Mate, which a birth over within seconds may be before any navigation answer showed it open with its project. Breaks: KRLS birth 88f9f8f7 ended 3.7 s after Create and its page said Creating Rex's project at 0:28 while the menu listed Rex (Karel 12-21 14:12).", () => {
  const placed: SharedBirth = { ...running, id: "birth-placed", projectId: "project-placed" };
  const stopped: SharedBirth = { ...running, id: "birth-stopped", state: "failed" };
  expect(
    creationsHqAnswers({
      read: "answered",
      open: [running, placed, stopped],
      born: [{ birthId: "birth-born", projectId: "project-born" }],
    }),
  ).toEqual(["birth-placed", "birth-stopped", "birth-born"]);
});
