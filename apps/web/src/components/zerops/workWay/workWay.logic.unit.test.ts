import type { PlaceRowRead } from "@t3tools/client-runtime/data/projections/place";
import type { MateBarRow, MateTaskGroup } from "@t3tools/client-runtime/zerops/mateBar";
import { expect, it } from "vite-plus/test";

import { tasksPanelView } from "~/components/chat/appBar/tasksPanel.logic";

import {
  WAY,
  wayArrived,
  wayLayout,
  wayPlacesOf,
  wayPlan,
  wayShown,
  type WayPress,
} from "./workWay.logic";

type Press = NonNullable<MateBarRow["act"]>["press"];
const actOf = (press: Press) => ({ press, word: press });
const row = (number: number, press?: Press): MateBarRow => ({
  key: `c:${String(number)}`,
  title: `Task ${String(number)}`,
  stop: 1,
  waits: press !== undefined,
  act: press === undefined ? undefined : actOf(press),
  number,
  open: { kind: "change", number },
});
const groups = (
  progress: ReadonlyArray<MateBarRow>,
  review: ReadonlyArray<MateBarRow> = [],
  merged: ReadonlyArray<MateBarRow> = [],
): ReadonlyArray<MateTaskGroup> => [
  { id: "progress", rows: progress },
  { id: "review", rows: review },
  { id: "merged", rows: merged },
];
const pressed = (press: Press, pending = true): ReadonlyMap<string, WayPress> =>
  new Map([["c:14", { act: actOf(press), at: 100, pending }]]);
const NONE = new Map<string, WayPress>();
const list = groups([row(14, "accept"), row(15)], [row(9, "merge")]);

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts |     step: group, →     step: "progress",
it("AB-WAYSTEP: The work's drawing lights the lane the row under the pointer stands in, and none for a row no longer listed; breaks: pointing at a change In review lights the Drafts step", () => {
  const at = (key: string) =>
    wayShown({
      groups: list,
      point: { key, at: 1, press: false },
      presses: NONE,
      flight: undefined,
    });
  expect(at("c:14")).toMatchObject({ step: "progress", preview: [] });
  expect(at("c:9")).toMatchObject({ step: "review" });
  expect(at("c:15")).toMatchObject({ step: "progress", preview: [] });
  expect(at("c:gone")).toMatchObject({ step: undefined });
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | settled: sent.at < point.at → settled: sent.at > point.at
it("AB-WAYPRESS: The work's drawing shows a press's way while the pointer is on it, and half of it once sent before the pointer came back, until HQ answers; breaks: a sent Accept draws its way as if not yet pressed", () => {
  const point = { key: "c:14", at: 200, press: true };
  expect(wayShown({ groups: list, point, presses: NONE, flight: undefined }).preview).toEqual([
    "accept",
  ]);
  expect(
    wayShown({ groups: list, point, presses: pressed("accept"), flight: undefined }),
  ).toMatchObject({ preview: [], pending: { route: "accept", settled: true } });
  expect(
    wayShown({ groups: list, point, presses: pressed("accept", false), flight: undefined }).pending,
  ).toBeUndefined();
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | group === "review" ? [{ key, route: "accept" }] → group !== undefined ? [{ key, route: "accept" }]
it("AB-WAYACCEPTED: An accepted Draft arrives on the work's drawing once it stands In review, not while it still stands In progress; breaks: the drawing flies a Draft to In review while its Preview is not yet asked for", () => {
  expect(wayArrived(list, pressed("accept"))).toEqual([]);
  expect(wayArrived(groups([row(14)]), pressed("accept"))).toEqual([]);
  expect(wayArrived(groups([], [row(14, "merge")]), pressed("accept"))).toEqual([
    { key: "c:14", route: "accept" },
  ]);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | group === undefined || group === "merged" || group === "live" → group === undefined
it("AB-WAYMERGED: A merged change arrives on the work's drawing once it stands Merged or left the list, not while it still stands In review; breaks: a merged change that now stands under Merged never flies to main", () => {
  expect(wayArrived(groups([], [row(14, "merge")]), pressed("merge"))).toEqual([]);
  expect(wayArrived(groups([], [], [row(14)]), pressed("merge"))).toEqual([
    { key: "c:14", route: "merge" },
  ]);
  expect(wayArrived(groups([]), pressed("merge"))).toEqual([{ key: "c:14", route: "merge" }]);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | if (routes.length === 0) return []; → if (routes.length < 0) return [];
it("AB-WAYREBUILD: An Update Preview pressed on a change In review draws no way and never arrives: the change stays where it stood while its Preview rebuilds; breaks: the drawing flies a change to main the moment its Preview is updated", () => {
  const ready = groups([], [row(14, "rebuild")]);
  const point = { key: "c:14", at: 200, press: true };
  expect(wayShown({ groups: ready, point, presses: NONE, flight: undefined }).preview).toEqual([]);
  expect(
    wayShown({ groups: ready, point, presses: pressed("rebuild"), flight: undefined }).pending,
  ).toBeUndefined();
  expect(wayArrived(groups([]), pressed("rebuild"))).toEqual([]);
});

const EMPTY = { inProgress: [], inReview: [], backlog: [], others: [], merged: [], live: [] };

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts |     merged: bar.release?.waits?.count ?? null, →     merged: null,
it("AB-WAYMERGEDCOUNT: The work's drawing counts main's merged changes as HQ's release offer does, the Release button's number, and no number where the offer says none; breaks: main reads nothing while the Release button says 3 changes wait", () => {
  const offered = (count: number | null) =>
    tasksPanelView({
      ...EMPTY,
      release: {
        look: "offered",
        said: "",
        opens: { kind: "card" },
        waits: { can: true, count },
      },
    }).merged;
  expect([offered(3), offered(null), tasksPanelView(EMPTY).merged]).toEqual([3, null, null]);
});

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts |   const active = groups.filter((group) => isUnderWayGroup(group)); →   const active = groups.filter((group) => group.id === "progress" || group.id === "review");
it("AB-WORKSECTIONS: A Mate's work lists its own work under way (In progress, In review) apart from the Task Board under it (Backlog, the other Mates' work under way, then Merged and Live), counts only its own open work on the button and the drawing, and drops an empty lane; breaks: the Backlog's tasks or another Mate's Drafts stand among the Mate's own work, above the separator, or count on its drawing", () => {
  const view = tasksPanelView({
    ...EMPTY,
    inProgress: [row(14, "accept")],
    backlog: [{ ...row(3), stop: 0, number: undefined }],
    others: [{ ...row(9), stop: 2, mate: "wren" }],
    merged: [{ ...row(7), stop: 3 }],
    live: [{ ...row(5), stop: 4 }],
  });
  expect(view.active.map((group) => group.id)).toEqual(["progress"]);
  expect(view.rest.map((group) => [group.id, group.others === true])).toEqual([
    ["queued", false],
    ["review", true],
    ["merged", false],
    ["live", false],
  ]);
  expect([view.open, view.waits, view.backlog, view.drafts, view.review]).toEqual([
    1,
    true,
    1,
    1,
    0,
  ]);
});

const place = (
  fields: Partial<PlaceRowRead> & Pick<PlaceRowRead, "id" | "kind" | "name">,
): PlaceRowRead => ({
  state: { word: "Running", tone: "success", moving: false },
  version: undefined,
  when: undefined,
  why: undefined,
  cause: undefined,
  raw: undefined,
  addresses: [],
  addressCount: 0,
  noAddress: undefined,
  unmarkedDoor: undefined,
  git: undefined,
  page: fields.id,
  projectId: fields.id,
  action: undefined,
  ...fields,
});
const ROWS = [
  place({ id: "dev", kind: "dev", name: "Dev" }),
  place({ id: "next", kind: "stage", name: "Next", source: { branch: "next", behind: false } }),
  place({ id: "check", kind: "stage", name: "Check", source: { branch: "release", behind: true } }),
  place({ id: "stage", kind: "stage", name: "Stage", source: { branch: "main", behind: false } }),
  place({
    id: "production",
    kind: "production",
    name: "Production",
    version: "v0.4.1",
    state: { word: "Live", tone: "success", moving: false },
  }),
];

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | ...places.filter((place) => place.kind === "stage" && onMain(place)), → ...places.filter((place) => place.kind === "production"),
it("AB-WAYPLACES: The work's drawing hangs the Stages main builds first, on main's own line, then Production, then each other branch's Stages by branch, and never Dev or the row saying there is no Stage; breaks: Production stands on main's line as if it ran what main holds while the Stage that does hangs under it", () => {
  const places = wayPlacesOf([
    ...ROWS,
    place({ id: "none", kind: "stage", name: "Stage", noStage: true }),
  ]);
  expect(places.map(({ id, from }) => [id, from])).toEqual([
    ["stage", "main"],
    ["production", "main"],
    ["next", "next"],
    ["check", "release"],
  ]);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts |         tone: behind ? "warning" : row.state?.tone, →         tone: row.state?.tone,
it("AB-WAYPLACEWORD: A place on the work's drawing says the version Production runs, that a Stage is behind its branch in the attention tone, else its row's state, and a failure before any of them; breaks: a Stage behind its release branch says so beside a green mark", () => {
  const words = (rows: ReadonlyArray<PlaceRowRead>) =>
    Object.fromEntries(wayPlacesOf(rows).map(({ id, word }) => [id, word]));
  expect(words(ROWS)).toEqual({
    production: "v0.4.1 live",
    stage: "Running",
    next: "Running",
    check: "Behind release",
  });
  expect(wayPlacesOf(ROWS).map(({ tone }) => tone)).toEqual([
    "success",
    "success",
    "success",
    "warning",
  ]);
  // A phone's column shows one word of it.
  expect(wayPlacesOf(ROWS).map(({ brief }) => brief)).toEqual([
    undefined,
    "Live",
    undefined,
    "Behind",
  ]);
  const failed = { word: "Deploy failed", tone: "danger", moving: false } as const;
  expect(
    words([
      place({
        id: "check",
        kind: "stage",
        name: "Check",
        state: failed,
        source: { branch: "release", behind: true },
      }),
    ]),
  ).toEqual({ check: "Deploy failed" });
  // The version is live only where the state read says it serves: not while it is read, not after a
  // release that failed.
  const production = (state: PlaceRowRead["state"]) =>
    words([place({ id: "p", kind: "production", name: "Production", version: "v0.1.2", state })]);
  expect([
    production(undefined),
    production({ word: "Release failed", tone: "danger", moving: false }),
  ]).toEqual([{ p: undefined }, { p: "Release failed" }]);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | row.state?.away !== true && → true &&
it("AB-WAYPLACEAWAY: Production on the work's drawing says what the platform does to its service, and its version again while a release builds beside it; breaks: the drawing says v0.1.2 live while Production's web restarts", () => {
  const says = (state: PlaceRowRead["state"]) =>
    wayPlacesOf([
      place({ id: "p", kind: "production", name: "Production", version: "v0.1.2", state }),
    ])[0]?.word;
  expect(says({ word: "Restarting", tone: "info", moving: true, away: true })).toBe("Restarting");
  expect(says({ word: "Deploying", tone: "info", moving: true })).toBe("v0.1.2 live");
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts |           ? Math.max(last.y + WAY.pitch + WAY.branchGap, WAY.firstTag) →           ? last.y + WAY.pitch
it("AB-WAYLAYOUT: The work's drawing stands main's places a row apart down main's trunk, then each other branch's a little further apart, from its branch's one tag and down its own trunk; breaks: a release branch's Stage hangs on main's trunk with no gap, its tag over main's name", () => {
  const release = place({
    id: "check-2",
    kind: "stage",
    name: "Check 2",
    source: { branch: "release", behind: false },
  });
  const layout = wayLayout(wayPlacesOf([...ROWS, release]), 0);
  expect(layout.rows.map(({ place: { id }, y, first, tag }) => [id, y, first, tag])).toEqual([
    ["stage", WAY.main, true, undefined],
    ["production", WAY.main + WAY.pitch, false, undefined],
    ["next", WAY.main + 2 * WAY.pitch + WAY.branchGap, true, "next"],
    ["check", WAY.main + 3 * WAY.pitch + 2 * WAY.branchGap, true, "release"],
    ["check-2", WAY.main + 4 * WAY.pitch + 2 * WAY.branchGap, false, undefined],
  ]);
  expect(layout.trunks).toEqual([
    { from: WAY.main, to: WAY.main + WAY.pitch },
    {
      from: WAY.main + 3 * WAY.pitch + 2 * WAY.branchGap,
      to: WAY.main + 4 * WAY.pitch + 2 * WAY.branchGap,
    },
  ]);
  expect(layout.height).toBe(WAY.main + 4 * WAY.pitch + 2 * WAY.branchGap + WAY.foot);
  const alone = wayLayout(wayPlacesOf(ROWS.slice(-1)), 0);
  expect([alone.trunks, alone.rows[0]?.y]).toEqual([[], WAY.main]);
  const branchOnly = wayLayout(wayPlacesOf([release]), 0);
  expect(branchOnly.rows[0]?.y).toBe(WAY.firstTag);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts |     const awaitsRelease = place.kind === "production" && merged !== 0; →     const awaitsRelease = false;
it("AB-WAYRELEASE: The work's drawing hangs Production from main by a release still to come while main holds merged changes it does not run, or says no number of them, off main's trunk, which reaches only the Stages that run what main holds; and by main's own line once nothing waits; breaks: Production hangs on main's solid trunk as if it ran the 3 changes the Release button says wait", () => {
  const ofMain = wayPlacesOf(ROWS.slice(-2));
  const link = (merged: number | null) => {
    const { rows, trunks } = wayLayout(ofMain, merged);
    return [
      rows.map(({ place: { id }, awaitsRelease, joins }) => [id, awaitsRelease, joins]),
      trunks,
    ];
  };
  expect(link(3)).toEqual([
    [
      ["stage", false, WAY.main],
      ["production", true, WAY.main],
    ],
    [],
  ]);
  expect(link(null)[0]).toEqual(link(3)[0]);
  expect(link(0)).toEqual([
    [
      ["stage", false, WAY.main],
      ["production", false, WAY.main],
    ],
    [{ from: WAY.main, to: WAY.main + WAY.pitch }],
  ]);
  const productionAlone = wayLayout(wayPlacesOf(ROWS.slice(-1)), 2).rows[0];
  expect([productionAlone?.first, productionAlone?.awaitsRelease]).toEqual([true, true]);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts | const NAME_LEAST = 68; → const NAME_LEAST = 56;
it("AB-WAYWIDE: A place's short word of wide letters stands whole at every width; breaks: Moved away loses its last letter", () => {
  const drawn = (width: number, type: number) => {
    const { words, extent } = wayPlan(width, "Moved away".length, type);
    return extent - words;
  };
  expect(drawn(720, 1)).toBeGreaterThanOrEqual(68);
  // A phone's words are drawn larger.
  expect(drawn(334, 1.08)).toBeGreaterThanOrEqual(73);
});

// witness: apps/web/src/components/zerops/workWay/workWay.logic.ts |     Math.floor((room - lead - trunkGap - toWords - names - 6) / 3), →     60,
it("AB-WAYPLAN: The work's drawing keeps its marks and type at their size at every width: its places' names get the column their longest line needs, and its steps spread over the rest of the room, closer together on a phone, so the drawing fills its card; breaks: the drawing bunches at its start with the card's right half empty, or on a phone the places' names are cut to a few letters", () => {
  const plan = (width: number, chars: number) => {
    const { width: room, drafts, merged, words, nameRoom, extent } = wayPlan(width, chars);
    return [room, drafts, merged, words, nameRoom, extent];
  };
  // "Behind release": the longest line of a Stage behind its branch. Where the room is wider than
  // it draws, it stands at what it draws (`extent`), centred.
  expect(plan(456, 14)).toEqual([456, 150, 294, 370, 14, 456]);
  expect(plan(342, 14)).toEqual([342, 114, 186, 255, 14, 342]);
  expect(plan(720, 14)).toEqual([720, 206, 430, 514, 35, 601]);
  expect([wayPlan(1200, 14).width, wayPlan(120, 14).width]).toEqual([WAY.widest, WAY.narrowest]);
});
