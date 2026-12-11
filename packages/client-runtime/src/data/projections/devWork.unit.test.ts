import { expect, it } from "vite-plus/test";

import type { AppAddress } from "../../zerops/placeAddresses.ts";
import type { WorkStanding } from "../../zerops/work/workCard.ts";
import { devWorkOf, type DevAddresses, type DevWorkFacts } from "./work/devWork.ts";

const face = { tint: "teal", shape: "orb" } as unknown as DevWorkFacts["mates"][number]["face"];
const ann = { projectId: "mate-ann", name: "Ann", face, readable: true };
const bo = { projectId: "mate-bo", name: "Bo", face, readable: true };

// Recorded shapes of `appAddresses` over a Mate's Zerops routings: a pool address routed live and
// serving, one routed but not answering, a Preview of a many-part application.
const address = (
  host: string,
  facts: Pick<AppAddress, "place" | "kind" | "line"> & Partial<AppAddress>,
): AppAddress => ({
  key: host,
  host,
  url: `https://${host}`,
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: host,
  versionKey: undefined,
  ...facts,
});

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
  title: `Change ${String(number)}`,
  standing,
});

const ready = (list: ReadonlyArray<AppAddress>): DevAddresses => ({ read: "ready", list });

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | address.place === "draft" && address.open && sameChange(address, draft.number), → address.place === "draft" && sameChange(address, draft.number),
it("PJ322: A Draft whose pool address answers carries its host, and one whose address is routed but does not answer carries none; breaks: an address that answers nothing is offered as Try it", () => {
  const work = devWorkOf(
    {
      mates: [ann],
      drafts: [draft("mate-ann", 11, READY), draft("mate-ann", 9, READY)],
      started: [],
    },
    ready([
      address("webpool-4003.zerops.app", {
        place: "draft",
        kind: "draft",
        mate: ann,
        change: { number: 11 },
        line: ["In review", "#11"],
      }),
      address("webpool-4001.zerops.app", {
        place: "draft",
        kind: "draft",
        mate: ann,
        change: { number: 9 },
        answers: "stopped",
        open: false,
        line: ["In review", "#9"],
      }),
    ]),
  );
  expect(work?.drafts.map(({ number, host }) => [number, host])).toEqual([
    [11, { kind: "open", host: "webpool-4003.zerops.app", url: "https://webpool-4003.zerops.app" }],
    [9, { kind: "none" }],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | if (draft.mateProjectId !== mate.projectId) continue; → if (draft.mateProjectId === undefined) continue;
it("PJ323: Every open Draft appears once, under its own Mate, in the Mates' order; breaks: a Draft shows under another Mate or twice", () => {
  const work = devWorkOf(
    {
      mates: [bo, ann],
      started: [],
      drafts: [
        draft("mate-ann", 3, READY),
        draft("mate-bo", 4, READY),
        draft("mate-ann", 5, READY),
      ],
    },
    ready([]),
  );
  expect(work?.drafts.map(({ number, mate }) => [number, mate.name])).toEqual([
    [4, "Bo"],
    [3, "Ann"],
    [5, "Ann"],
  ]);
  expect(work?.line).toBe("2 Mates · 3 Drafts open");
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | const several = first !== undefined && drafts.length > 1; → const several = first !== undefined;
it("PJ324: What every Draft shares is said once for the list only when there are several and all share it, never for one Draft; breaks: a lone Draft's standing moves out of its row, or a mixed list claims one standing", () => {
  const facts = (...drafts: ReadonlyArray<ReturnType<typeof draft>>) => ({
    mates: [ann],
    drafts,
    started: [],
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

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | part: address.part, → part: undefined,
it("PJ325: A Preview of a many-part application names its part and what it runs; breaks: four Previews of one Mate read the same", () => {
  const work = devWorkOf(
    { mates: [ann], drafts: [], started: [] },
    ready([
      address("deckstage-328a.zerops.app", {
        place: "preview",
        kind: "preview",
        mate: ann,
        part: "deck",
        line: ["In review", "version 1"],
      }),
      address("webstage-328a.zerops.app", {
        place: "preview",
        kind: "preview",
        mate: ann,
        part: "web",
        line: ["In review", "Home page film", "version 1"],
      }),
    ]),
  );
  expect(work?.previews.map(({ part, runs }) => [part, runs])).toEqual([
    ["deck", "version 1"],
    ["web", "Home page film · version 1"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | facts.drafts === undefined → false
it("PJ326: Dev says no Draft is open only once HQ's Drafts are read, and no Mates yet where the project has none, never a guess; breaks: Dev says no Draft is open while its Drafts are read", () => {
  expect(devWorkOf({ mates: [ann, bo], drafts: undefined, started: [] }, ready([]))?.line).toBe(
    "2 Mates",
  );
  expect(devWorkOf({ mates: [ann], drafts: [], started: [] }, ready([]))?.line).toBe(
    "1 Mate · No Draft open",
  );
  expect(devWorkOf({ mates: [], drafts: [], started: [] }, ready([]))?.line).toBe("No Mates yet");
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | !== undefined ? {} : UNREAD_DRAFTS → !== undefined ? UNREAD_DRAFTS : {}
it("PJ367: Dev's work says its Drafts are unread until HQ lists them, so a page waits for them rather than growing by each Draft when it lands; breaks: the Overview draws Dev's row without its Drafts and pushes every block below it down when they arrive", () => {
  expect(
    devWorkOf({ mates: [ann, bo], drafts: undefined, started: [] }, ready([]))?.draftsUnread,
  ).toBe(true);
  expect(
    devWorkOf({ mates: [ann], drafts: [], started: [] }, ready([]))?.draftsUnread,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/work/devWork.ts | if (task.mateProjectId === mate.projectId) → if (task.mateProjectId !== mate.projectId)
it("PJ-STARTED: A Mate's page lists each task it started with no Draft yet, as its app bar and menu row count it, and claims no work only once those tasks are read; breaks: the bar counts a work in progress while the Mate's page says no Draft is open", () => {
  const started = [
    { mateProjectId: "mate-ann", key: "t:task-1", title: "Gift wrap at checkout" },
    { mateProjectId: "mate-bo", key: "t:task-2", title: "Order history export" },
  ];
  const work = devWorkOf({ mates: [ann, bo], drafts: [], started }, ready([]), "mate-ann");
  expect(work?.started.map(({ key, title, mate }) => [key, title, mate.name])).toEqual([
    ["t:task-1", "Gift wrap at checkout", "Ann"],
  ]);
  expect(work?.draftsUnread).toBeUndefined();
  expect(
    devWorkOf({ mates: [ann], drafts: [], started: undefined }, ready([]), "mate-ann")
      ?.draftsUnread,
  ).toBe(true);
});
