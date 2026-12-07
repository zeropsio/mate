import type { AppWorkRow } from "@t3tools/client-runtime/data";
import type { AppAddress, GroupFlow } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { projectPlacesFacts } from "./projectPlacesFacts.logic.ts";

const mate = { projectId: "mate-wren", name: "Wren" };

const groupFlow: GroupFlow = {
  groupId: "tea",
  mates: [],
  pullRequests: [],
  main: { head: undefined, hasCode: true, notLive: 0, notLiveAtLeast: false },
  stages: [],
  creatingStages: [],
  production: { kind: "absent" },
  unreadStages: [],
  nextStep: { kind: "none", text: "", verb: undefined, target: undefined },
};

const address = (place: "draft" | "preview", number: number, host: string): AppAddress => ({
  key: host,
  host,
  url: `https://${host}`,
  place,
  kind: place,
  mate,
  part: place === "draft" ? "appdev" : "appstage",
  change: { repo: "tea", number },
  answers: "serves",
  tab: `#${String(number)}`,
  line: [],
  versionKey: undefined,
});

const row = (number: number, state: AppWorkRow["state"], title: string): AppWorkRow => ({
  key: `change:tea#${String(number)}`,
  task: null,
  change: { repo: "tea", number },
  title,
  state,
  standing: null,
  ask: null,
  mine: true,
  holder: null,
  mate: mate.projectId,
  conversations: [],
  busy: [],
  failed: [],
  stands: null,
});

const worksAt = (addresses: ReadonlyArray<AppAddress>, rows: ReadonlyArray<AppWorkRow>) =>
  projectPlacesFacts({
    groupFlow,
    flow: undefined,
    addresses,
    productionChip: undefined,
    stageChips: new Map(),
    down: new Map(),
    work: { rows: new Map(rows.map((work) => [work.key, work])) },
    own: () => true,
  })?.works.map(({ number, stop, addresses: at }) => ({ number, stop, at: at.length }));

// witness: apps/web/src/components/zerops/projectPlacesFacts.logic.ts |     const stop = row?.state === "checked" ? 2 : 1; →     const stop = all.some(({ place }) => place === "preview") ? 2 : 1;
it("MN504: A project's places stand a Mate's open change once, at the stop HQ's Work gives it: a Draft tried on its Mate's Preview is In progress until it is checked; breaks: the menu says In review while the Mate's bar says In progress, or one change stands twice", () => {
  const welcome = row(20, "making", "Redesign the welcome page");
  const freeze = row(22, "making", "Stop the build freezing");
  // #20 is tried on the Preview while the Mate's Draft runs #22.
  expect(
    worksAt(
      [address("preview", 20, "stage.tea"), address("draft", 22, "dev.tea")],
      [welcome, freeze],
    ),
  ).toEqual([
    { number: 20, stop: 1, at: 1 },
    { number: 22, stop: 1, at: 1 },
  ]);
  // Checked, it is In review; at both its addresses it stands once.
  expect(
    worksAt(
      [address("preview", 20, "stage.tea"), address("draft", 20, "dev.tea")],
      [{ ...welcome, state: "checked" }],
    ),
  ).toEqual([{ number: 20, stop: 2, at: 2 }]);
});
