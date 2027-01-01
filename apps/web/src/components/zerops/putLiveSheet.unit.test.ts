import { expect, it } from "vite-plus/test";

import {
  sheetOperation,
  stageFileOf,
  stageSheet,
  stageSheetNow,
  stageStandingOf,
} from "../../zerops/addStage.logic.ts";
import { stageRemovingLine } from "./projects/projectCard.logic.ts";
import { addPeopleWords, type AccessPick } from "./projects/ProjectAccessChips.tsx";
import type { GroupFlowProduction, GroupFlowStop } from "@t3tools/client-runtime/zerops";
import type { GitHome } from "@t3tools/shared/hqGitBrowse/home";
import {
  makerOf,
  productionReleaseOf,
  productionRowsOf,
  productionSlotOf,
  slotHoldsReview,
  firstOfferOf,
  putLiveStandingOf,
  putLiveSheetOf,
  nextReleaseDoor,
  firstFindingsOf,
  answersRead,
  answersTheStop,
  firstReleaseOf,
  firstReviewWanted,
  putLiveAddressFollows,
  putLiveApproves,
  pressedRuns,
  putLiveChanges,
  startBefore,
  startRefusalStands,
  type FirstRelease,
  type PutLiveStanding,
} from "../../zerops/putLive.logic.ts";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { firstReleaseHold } from "../../zerops/useFirstReleaseReads.ts";
import { endOperationIntent } from "./ZeropsOperationEnd.logic.ts";
import { readyNext } from "@t3tools/client-runtime/zerops/__fixtures__/nextRelease";
import type { HqReleaseNext } from "@t3tools/shared/hqStream";
import type { ProductionOffer } from "@t3tools/client-runtime/zerops";
import { environmentOffersOf } from "@t3tools/client-runtime/zerops/addEnvironment";
import { productionOffer } from "@t3tools/client-runtime/zerops/groupEnvironments";
import { releaseAskOf } from "@t3tools/client-runtime/zerops/work/mergedGate";

/** HQ's word of a first release, for one reader. */
const firstNext = (word: string, over: Partial<HqReleaseNext> = {}): HqReleaseNext => ({
  ...readyNext,
  word,
  label: "HQ's label",
  line: "HQ's line.",
  since: "2026-11-24T10:00:00Z",
  operationId: "op-1",
  by: "ada",
  may: [],
  ...over,
});

// witness: apps/web/src/zerops/putLive.logic.ts | nowMs - liveAt < ADDRESS_FOLLOWS_MS) → nowMs - liveAt < 0)
it("MN-PUT-LIVE-ADDRESS-FOLLOWS: Production that went live a moment ago with a web port and no address yet still gets one, for a bounded time; an app with no web port or one live for long is not waited for; breaks: the window says live and offers to add an address seconds before its own stands there, or waits for good", () => {
  const live = Date.parse("2026-12-24T12:35:40Z");
  const web = [{ serviceId: "s1", serviceName: "app", port: 3000 }] as never;
  const follows = (over: object, seconds: number) =>
    putLiveAddressFollows(
      { state: "ready", addresses: [], webTargets: web, nothingDeployed: false, ...over },
      live,
      live + seconds * 1000,
    );
  expect([follows({}, 2), follows({}, 60), follows({ webTargets: [] }, 2)]).toEqual([
    true,
    false,
    false,
  ]);
  expect(follows({ opening: true }, 60)).toBe(true);
  expect(follows({ addresses: [{}] }, 2)).toBe(false);
});

// witness: apps/web/src/zerops/putLive.logic.ts | (address.webTargets.length > 0 || address.nothingDeployed) → (address.webTargets.length > 0)
it("MN-PUT-LIVE-RECORD-BEHIND: While Zerops' record of the app is still before the deploy HQ saw run, its ports are not known, and its address is waited for, for the same bounded time; breaks: the window says live and offers to add an address to an app that is about to have one", () => {
  const live = Date.parse("2026-12-24T23:58:20Z");
  const behind = { state: "ready", addresses: [], webTargets: [], nothingDeployed: true } as const;
  expect([2, 60].map((s) => putLiveAddressFollows(behind, live, live + s * 1000))).toEqual([
    true,
    false,
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | : { unplacedProjectId: operation.unplacedProjectId }), → : {}),
it("MN130: A failed Put live keeps the project HQ says it could not place, and names none when HQ omits it; breaks: its production row cannot identify the project involved.", () => {
  const operation: HqOperation = {
    id: "op-1",
    kind: "put_live",
    phase: "project_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    failure: {
      step: "place",
      code: "placed_or_production_taken",
      origin: "hq",
      at: "2026-11-24T10:00:00Z",
    },
    unplacedProjectId: "project-1",
  };
  const next = firstNext("first_failed");
  expect(putLiveStandingOf({ next, operation })).toMatchObject({
    kind: "failed",
    unplacedProjectId: "project-1",
  });
  const { unplacedProjectId: _unplaced, ...withoutProject } = operation;
  expect(putLiveStandingOf({ next, operation: withoutProject })).not.toHaveProperty(
    "unplacedProjectId",
  );
});

const failed: PutLiveStanding = {
  kind: "failed",
  line: "It stopped.",
  failure: {
    step: "create",
    code: "projectLimitReached",
    origin: "zerops",
    at: "2026-11-24T10:00:00Z",
  },
};
const review: PutLiveStanding = {
  kind: "review",
  may: true,
  label: "Waits for your review",
  line: "This release creates a new service: cache.",
};
const going: PutLiveStanding = {
  kind: "going",
  id: "op-1",
  releasing: false,
  startedAt: Date.parse("2026-11-24T10:00:00Z"),
  by: "maker",
};

const SHEET = {
  pressedHere: false,
  placed: false,
  version: undefined,
  offered: false,
  refusal: undefined,
  shapes: 0,
  shape: undefined,
  hold: undefined,
  elsewhereOffered: false,
  nameOf: () => undefined,
  asker: undefined,
  firstRelease: "clear",
} as const;

// witness: apps/web/src/zerops/putLive.logic.ts |       return input.offer.kind === "offered" →       return true
it("MN-PRODUCTION-SLOT: Production's one slot holds a run HQ shows before any offer, Put live again only for a reader HQ still offers production, and with no run what HQ offers the reader, the same on both doors; breaks: a reader HQ refuses is pressed into a sheet that cannot start, or a run is hidden behind Put live", () => {
  const kinds = ["offered", "refused", "nothing-yet", "none"] as const;
  const slot = (standing: PutLiveStanding, kind: (typeof kinds)[number]) =>
    productionSlotOf({
      standing,
      offer: kind === "refused" || kind === "nothing-yet" ? { kind, reason: "Who can" } : { kind },
      nameOf: () => undefined,
    });
  for (const kind of kinds) expect(slot(going, kind).kind).toBe("run");
  expect(slot(failed, "offered")).toEqual({ kind: "again", may: true });
  expect(slot(failed, "refused")).toMatchObject({ kind: "again", may: false });
  expect(slot(review, "none").kind).toBe("review");
  const none: PutLiveStanding = { kind: "none" };
  expect(kinds.map((kind) => slot(none, kind).kind)).toEqual([
    "offer",
    "who-can",
    "nothing-yet",
    "place",
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |       if (input.hidden !== undefined) →       if (input.hidden === null)
it("MN-PRODUCTION-SLOT-HIDDEN: A production the reader does not reach says it moved to another organization, or that they have no access, whatever HQ offers; breaks: a member reads Not live yet of a production that runs", () => {
  const slot = (hidden: { readonly elsewhere?: true }) =>
    productionSlotOf({
      standing: { kind: "none" },
      offer: { kind: "none" },
      hidden,
      nameOf: () => undefined,
    });
  expect(slot({ elsewhere: true })).toEqual({ kind: "hidden", moved: true });
  expect(slot({})).toEqual({ kind: "hidden", moved: false });
});

// witness: apps/web/src/zerops/putLive.logic.ts |         may: releaseAct(next, "review_release").allowed, →         may: next.by === "ada",
it("MN-PL-REVIEWER: A first release that waits for a review is reviewed by whoever HQ lets decide it, on the row and in the sheet, with what is decided; anyone else reads who may; breaks: another releaser opens the review and reads that it waits for its maker alone", () => {
  const doors = (next: HqReleaseNext) => {
    const standing = putLiveStandingOf({ next, operation: undefined });
    return [
      productionSlotOf({ standing, offer: { kind: "none" }, nameOf: () => undefined }),
      putLiveSheetOf({ ...SHEET, standing }),
    ];
  };
  const [row, sheet] = doors(
    firstNext("first_review", {
      label: "Waits for your review",
      line: "This release creates a new service: cache.",
      by: "someone-else",
      may: [{ act: "review_release" }],
    }),
  );
  expect(row).toEqual({
    kind: "review",
    may: true,
    label: "Waits for your review",
    line: "This release creates a new service: cache.",
  });
  expect(sheet).toMatchObject({
    at: "review",
    press: { act: "review", held: false },
    hold: "This release creates a new service: cache.",
  });
  const [refused, closed] = doors(
    firstNext("first_review", {
      label: "Waits for a release review",
      line: "Only a developer can.",
      may: [{ act: "review_release", not: "not_app_merger", line: "Only a developer can." }],
    }),
  );
  expect(refused).toMatchObject({ kind: "review", may: false, line: "Only a developer can." });
  expect(closed).toMatchObject({
    title: "Waits for a release review",
    press: undefined,
    hold: "Only a developer can.",
  });
});

// witness: apps/web/src/zerops/putLive.logic.ts |   const { next } = facts; →   const next = facts.next && (facts.operation?.needs ? { ...facts.next, word: "first_review" } : facts.next);
it("MN-PL-ENDED: Once a newer release has HQ's word, whatever its end, no opener shows the Put live it followed; breaks: an old Put live's review or failure opens in place of the release that went out", () => {
  const old: HqOperation = {
    id: "op-1",
    kind: "put_live",
    phase: "release_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    needs: "release_review",
  };
  for (const word of ["releasing", "failed", "nothing", "ready"]) {
    const next = { ...firstNext(word), may: [{ act: "review_release" }] };
    const standing = putLiveStandingOf({ next, operation: old });
    expect([
      word,
      standing.kind,
      productionSlotOf({ standing, offer: { kind: "none" }, nameOf: () => undefined }).kind,
      putLiveSheetOf({ ...SHEET, standing, placed: true }).at,
      nextReleaseDoor({ firstProduction: false, next }),
    ]).toEqual([word, "none", "place", "live", "release"]);
  }
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (next == null || UNTOLD_WORDS.has(next.word)) return { kind: "none" }; →   if (next == null) return offer;
it("MN-PL-UNREAD: Until HQ says how the first release stands, no door offers Put live, and one it holds back is refused in HQ's sentence; breaks: Put live flashes on a row whose release is not read, or opens over a reason nobody says", () => {
  const offered: ProductionOffer = { kind: "offered" };
  expect(firstOfferOf(offered, undefined)).toEqual({ kind: "none" });
  expect(firstOfferOf(offered, firstNext("unreadable"))).toEqual({ kind: "none" });
  expect(firstOfferOf(offered, firstNext("first_ready", { may: [{ act: "put_live" }] }))).toEqual(
    offered,
  );
  const line = "Setup files are missing.";
  const waits = firstNext("first_waits", { may: [{ act: "put_live", not: "setup", line }] });
  expect(firstOfferOf(offered, waits)).toEqual({ kind: "refused", reason: line });
  expect(putLiveStandingOf({ next: undefined, operation: undefined })).toEqual({
    kind: "none",
    unread: true,
  });
});

// witness: apps/web/src/zerops/putLive.logic.ts |         yours: releaseAct(next, "continue").allowed, →         yours: true,
it("MN-PL-CONTINUE: A stopped first release is continued only by whom HQ offers its Continue, on the doors as in the sheet; anyone else reads whose it waits for; breaks: a colleague presses Continue and HQ refuses them, or reads On hold with nobody named", () => {
  const at = (may: HqReleaseNext["may"]) =>
    productionSlotOf({
      standing: putLiveStandingOf({
        next: firstNext("first_stopped", { may }),
        operation: undefined,
      }),
      offer: { kind: "none" },
      nameOf: (userId) => (userId === "ada" ? "Ada" : undefined),
    });
  expect(at([{ act: "continue" }])).toEqual({ kind: "waiting", press: "Continue" });
  expect(at([{ act: "continue", not: "not_yours", line: "Waits for its maker." }])).toEqual({
    kind: "waiting",
    press: undefined,
    maker: "Ada",
  });
});

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts |   return refusal === undefined ? NO_PRODUCTION_OFFER : { kind: "refused", reason: refusal.reason }; →   return { kind: "refused", reason: refusal?.reason ?? "" };
it("MN-PRODUCTION-WHO-CAN: Where HQ's Put live verdict refuses the reader, the doors name who can in HQ's words, carried from its can record through the production offer; where HQ sends no verdict, no door offers production; breaks: a reader reads who can put it live where a production stands or nothing waits for one", () => {
  const reason = "Releasing needs the right to merge changes and access to Production.";
  const refusedBy = (decision?: { allow: false; reason: string; code: string }) =>
    productionOffer({
      held: { stages: 0, production: false },
      offered: environmentOffersOf({
        add_stage: { allow: true },
        ...(decision === undefined ? {} : { add_production: decision }),
      }),
    });
  const slot = (offer: ProductionOffer) =>
    productionSlotOf({
      standing: { kind: "none" },
      offer,
      nameOf: () => undefined,
    });
  expect(slot(refusedBy({ allow: false, reason, code: "not_app_merger" }))).toEqual({
    kind: "who-can",
    reason,
  });
  expect(slot(refusedBy())).toEqual({ kind: "place" });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (own?.asked.some(owesAnswer) === true) return "asked"; →   if (own !== undefined) return "asked";
it("MN-PRODUCTION-SLOT-ASK: Before the first release, whoever can't put it live is offered to ask for it where HQ takes their ask, reads that they asked while it stands, and may ask again after a not now; breaks: the one who can't release reads only a held Put live, or a declined ask reads as standing", () => {
  const at = "2026-12-22T01:00:00Z";
  const ask = (release: Parameters<typeof releaseAskOf>[0]) => {
    const slot = productionSlotOf({
      standing: { kind: "none" },
      offer: { kind: "refused", reason: "Who can" },
      ask: releaseAskOf(release, "dana"),
      nameOf: () => undefined,
    });
    return slot.kind === "who-can" ? slot.ask : slot.kind;
  };
  const mine = { by: "dana", at, changes: [15], asked: [{ id: "ana", at }] };
  expect([
    ask({}),
    ask({ mayRequest: true }),
    ask({ mayRequest: true, requests: [mine] }),
    ask({ mayRequest: true, requests: [{ ...mine, asked: [{ id: "ana", at, declinedAt: at }] }] }),
    ask({ mayRequest: true, requests: [{ ...mine, by: "kim" }] }),
  ]).toEqual([undefined, "may", "asked", "may", "may"]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | (input.shapes > 0 && input.shape === undefined), → (input.shapes > 0 && input.shape !== undefined),
it("MN-PUT-LIVE-SHEET: The sheet's press waits until who production is for is answered, stays held while the sheet says why, gives way to the run the moment it is pressed here, and after a stop is the reader's again; breaks: production is made for nobody's answer, a second press starts a second run, or a stopped run cannot be put live again", () => {
  const ready = {
    standing: { kind: "none" } as const,
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: true,
    refusal: undefined,
    shapes: 2,
    shape: undefined,
    hold: undefined,
    elsewhereOffered: true,
    nameOf: () => undefined,
    asker: "Nova",
    firstRelease: "clear" as const,
  };
  expect(putLiveSheetOf(ready).press?.held).toBe(true);
  expect(putLiveSheetOf({ ...ready, shape: "small" }).press?.held).toBe(false);
  expect(putLiveSheetOf({ ...ready, shape: "small", hold: "Reading…" }).press?.held).toBe(true);
  const pressed = putLiveSheetOf({ ...ready, shape: "small", pressedHere: true });
  expect([pressed.at, pressed.press, pressed.elsewhere]).toEqual(["running", undefined, false]);
  const stopped = putLiveSheetOf({ ...ready, standing: failed, shape: "small" });
  expect([stopped.at, stopped.press?.act, stopped.press?.held]).toEqual([
    "failed",
    "put-live",
    false,
  ]);
  expect(putLiveSheetOf({ ...ready, offered: false }).press).toBeUndefined();
  expect(putLiveSheetOf({ ...ready, placed: true }).at).toBe("live");
});

// witness: apps/web/src/zerops/putLive.logic.ts |   return steps.some((step) => step.name === "live" && step.state === "done") ? "live" : "going"; →   return "live";
it("MN-PUT-LIVE-REACHED: Once production is placed, the sheet's title and what it lists say only as much as its first release's steps: live and went out once its Live step is done (or a Git production's release draws none), putting it live while its steps run, not live yet once one failed; breaks: a first release that didn't build sits under v0.1.0 is live and What went out", () => {
  const steps = (states: ReadonlyArray<"done" | "now" | "next" | "failed">) =>
    (["build", "deploy", "check", "live"] as const).map((name, index) => ({
      name,
      state: states[index] ?? ("next" as const),
      at: null,
    }));
  const placed = {
    standing: { kind: "none" } as const,
    pressedHere: false,
    placed: true,
    version: "v0.1.0",
    offered: false,
    refusal: undefined,
    shapes: 2,
    shape: "small" as const,
    hold: undefined,
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: "Nova",
    firstRelease: "clear" as const,
  };
  const cases = [
    ["live", { tag: "v0.1.0", steps: steps(["done", "done", "done", "done"]) }],
    ["a Git production's", { tag: "v0.1.0", steps: [] }],
    ["none held", undefined],
    ["building", { tag: "v0.1.0", steps: steps(["now"]) }],
    ["checking", { tag: "v0.1.0", steps: steps(["done", "done", "done", "next"]) }],
    ["didn't build", { tag: "v0.1.0", steps: steps(["failed"]) }],
    ["unnamed, stopped", { tag: undefined, steps: steps(["done", "failed"]) }],
  ] as const;
  expect(
    cases.map(([name, release]) => {
      const sheet = putLiveSheetOf({ ...placed, release });
      return [name, sheet.at, sheet.title, sheet.wentOut];
    }),
  ).toEqual([
    ["live", "live", "v0.1.0 is live", true],
    ["a Git production's", "live", "v0.1.0 is live", true],
    ["none held", "live", "v0.1.0 is live", true],
    ["building", "live", "Releasing", false],
    ["checking", "live", "Releasing", false],
    ["didn't build", "live", "v0.1.0 isn't live yet", false],
    ["unnamed, stopped", "live", "It isn't live yet", false],
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   const unoffered = input.refusal ?? input.hold ?? PUT_LIVE_UNOFFERED; →   const unoffered = input.refusal;
it("MN-PUT-LIVE-UNOFFERED: A sheet that offers no Put live says why: who can, in HQ's words, where it refuses the reader; else its hold, such as production's setup file being read, absent or unreadable; never nothing; breaks: a reader HQ allows opens a sheet titled Put live with no press and no words", () => {
  const unoffered: Parameters<typeof putLiveSheetOf>[0] = {
    standing: { kind: "none" },
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: false,
    refusal: undefined,
    shapes: undefined,
    shape: undefined,
    hold: "Reading how the project runs…",
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: undefined,
    firstRelease: "clear",
  };
  const said = (input: Partial<typeof unoffered>) => {
    const sheet = putLiveSheetOf({ ...unoffered, ...input });
    return [sheet.press, sheet.hold !== undefined && sheet.hold.length > 0];
  };
  const reason = "Releasing needs the right to merge changes and access to Production.";
  expect(putLiveSheetOf({ ...unoffered, refusal: reason }).hold).toBe(reason);
  expect(putLiveSheetOf(unoffered).hold).toBe(unoffered.hold);
  expect([said({ hold: undefined }), said({ standing: failed, hold: undefined })]).toEqual([
    [undefined, true],
    [undefined, true],
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |       if (input.outside === true) return { kind: "place" }; →       if (input.outside === false) return { kind: "place" };
it("MN-PUT-LIVE-OUTSIDE: Beside a production outside Mate, the slot is that production's own line whatever HQ offers, with no Put live: its Change takes it back into Mate first; breaks: a reader reads Put live beside a production that already runs, or Not live yet about it", () => {
  const slot = (offer: ProductionOffer, outside: boolean) =>
    productionSlotOf({
      standing: { kind: "none" },
      offer,
      outside,
      nameOf: () => undefined,
    }).kind;
  const offers: ReadonlyArray<ProductionOffer> = [
    { kind: "offered" },
    {
      kind: "refused",
      reason: "Releasing needs the right to merge changes and access to Production.",
    },
    { kind: "nothing-yet", reason: "Nothing is merged to put live yet." },
  ];
  expect(offers.map((offer) => slot(offer, true))).toEqual(["place", "place", "place"]);
  expect(offers.map((offer) => slot(offer, false))).toEqual(["offer", "who-can", "nothing-yet"]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |             { hold: input.placed ? PRODUCTION_STANDS : unoffered }, →             { hold: unoffered },
it("MN-PUT-LIVE-STOPPED-PLACED: A Put live that stopped after its production was placed says production is there and sends the reader to production's own row, never that Put live isn't open to them; breaks: a run that made production reads Put live isn't open to you yet, with nowhere to go", () => {
  const stopped = (placed: boolean) =>
    putLiveSheetOf({
      standing: failed,
      pressedHere: false,
      placed,
      version: undefined,
      offered: false,
      refusal: undefined,
      shapes: 0,
      shape: undefined,
      hold: undefined,
      elsewhereOffered: false,
      nameOf: () => undefined,
      asker: undefined,
      firstRelease: "clear",
    }).hold;
  expect(stopped(true)).not.toBe(stopped(false));
  expect(stopped(true)).toMatch(/^Production is there/u);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   return { own: slot.kind === "again", slot: true }; →   return { own: false, slot: true };
it("MN-PRODUCTION-ROWS: Each door draws production's own line alone where its slot holds nothing else, that line and the stopped run's row where a run stopped after production stood, and the slot's row alone where no line stands or a run goes on; breaks: a stopped run sends the reader to production's row and no door draws it", () => {
  const again = { kind: "again", may: false } as const;
  const run = {
    kind: "run",
    step: "releasing",
    meter: { done: 3, total: 5 },
    since: undefined,
  } as const;
  expect([
    productionRowsOf({ kind: "place" }, true),
    productionRowsOf(again, true),
    productionRowsOf(run, true),
    productionRowsOf({ kind: "offer" }, false),
    productionRowsOf(again, false),
  ]).toEqual([
    { own: true, slot: false },
    { own: true, slot: true },
    { own: false, slot: true },
    { own: false, slot: true },
    { own: false, slot: true },
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   slot.kind === "review" && slot.may; →   slot.kind === "offer";
it("MN-REVIEW-ONCE: While production's row holds the reader's press to a release's review, the card offers that release nowhere else; breaks: one card says Review release twice, once with why it waits and once as if it were ready", () => {
  const review = { kind: "review", label: "Waits for your review", line: "Why." } as const;
  expect([
    slotHoldsReview({ ...review, may: true }),
    slotHoldsReview({ ...review, may: false }),
    slotHoldsReview({ kind: "place" }),
  ]).toEqual([true, false, false]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |             ...(input.offer.kind === "refused" ? { reason: input.offer.reason } : {}), →             ...{},
it("MN-PUT-LIVE-AGAIN-WHO-CAN: A colleague's Put live that stopped tells a reader HQ refuses who can put it live again, on the doors and in the sheet, in HQ's words; breaks: a Basic user outside the merge limit reads Didn't go live with no press and no reason", () => {
  const reason = "Releasing needs the right to merge changes and access to Production.";
  expect(
    productionSlotOf({
      standing: failed,
      offer: { kind: "refused", reason },
      nameOf: () => undefined,
    }),
  ).toEqual({ kind: "again", may: false, reason });
  const sheet = putLiveSheetOf({
    standing: failed,
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: false,
    refusal: reason,
    shapes: 0,
    shape: undefined,
    hold: undefined,
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: "Nova",
    firstRelease: "clear",
  });
  expect([sheet.at, sheet.press, sheet.hold]).toEqual(["failed", undefined, reason]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   const unoffered = input.refusal ?? input.hold ?? PUT_LIVE_UNOFFERED; →   const unoffered = input.hold ?? PUT_LIVE_UNOFFERED;
it("MN-PUT-LIVE-SHEET-WHO-CAN: A reader HQ refuses Put live who opens the sheet from the menu's mark or Next release reads who can in HQ's words, with no press; breaks: the sheet stands ready with nothing to press and no reason", () => {
  const reason = "Releasing needs the right to merge changes and access to Production.";
  const sheet = putLiveSheetOf({
    standing: { kind: "none" },
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: false,
    refusal: reason,
    shapes: 0,
    shape: undefined,
    hold: undefined,
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: "Nova",
    firstRelease: "clear",
  });
  expect([sheet.at, sheet.press, sheet.hold]).toEqual(["ready", undefined, reason]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | return { ...ready(label, FIRST_RELEASE_CHECKING), reading: true }; → return { ...ready(label), reading: true };
it("MN-PUT-LIVE-FIRST-REVIEW: Put live is offered only once HQ's review of the first release passed: while it reads the press waits and says why, where it blocks nothing is offered that would set production up, its Mate's fix is the one press, and where someone else acts the reader may check again; breaks: production is set up, paid core included, for a release HQ then refuses", () => {
  const ready = {
    standing: { kind: "none" } as const,
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: true,
    refusal: undefined,
    shapes: 2,
    shape: "small" as const,
    hold: undefined,
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: "Nova",
  };
  const said = (firstRelease: FirstRelease, asker: string | undefined) => {
    const sheet = putLiveSheetOf({ ...ready, asker, firstRelease });
    return [sheet.press?.act, sheet.press?.held, sheet.hold !== undefined];
  };
  expect(said("clear", "Nova")).toEqual(["put-live", false, false]);
  expect(said("checking", "Nova")).toEqual(["put-live", true, true]);
  expect(said("blocked-mate", "Nova")).toEqual(["ask-to-fix", false, false]);
  expect(said("blocked-mate", undefined)).toEqual([undefined, undefined, false]);
  expect(said("blocked", "Nova")).toEqual(["check-again", false, false]);
});

/** A finding HQ codes, its fix the given actor's. */
const finding = (code: string, actor = "application-mate") => ({
  code,
  what: `${code} found`,
  where: { appId: "g-1", tier: "production", service: "api" },
  rule: { source: "hq" as const, code },
  next: { actor, action: "Fix it." },
});

/** The first release read from a review still pending, asked as `r1`, with no start refused. */
const firstAt = (over: Partial<Parameters<typeof firstReleaseOf>[0]>) => ({
  wanted: true,
  reviewing: "r1",
  review: { kind: "pending" } as const,
  start: undefined,
  ...over,
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (input.reviewing === null || review.kind === "pending") return "checking"; →   if (input.reviewing !== null && review.kind === "pending") return "checking";
it("MN-PUT-LIVE-FIRST-RELEASE-OF: The first release stands checking while its review is wanted and not asked yet or not answered, clear once it passed, blocked on HQ's findings (the start's own refusal first), refused where HQ refuses the reader; breaks: while the candidate is re-read the sheet offers a Put live HQ never checked", () => {
  const at = (over: Partial<Parameters<typeof firstReleaseOf>[0]>) => firstReleaseOf(firstAt(over));
  expect(at({ reviewing: null })).toBe("checking");
  expect(at({})).toBe("checking");
  expect(at({ review: { kind: "ready" } })).toBe("clear");
  expect(at({ wanted: false, reviewing: null })).toBe("clear");
  const blocked = {
    kind: "failed",
    reason: "blocked",
    problems: [finding("tier_runtime_missing")],
  } as const;
  expect(at({ review: blocked })).toBe("blocked-mate");
  expect(
    at({ review: { ...blocked, problems: [finding("release_tier_unreadable", "hq-operator")] } }),
  ).toBe("blocked");
  expect(
    at({
      review: { kind: "ready" },
      start: { problems: [finding("release_code_unpinned", "author")], moved: false, over: "r1" },
    }),
  ).toBe("blocked-mate");
  expect(
    at({ review: { kind: "failed", reason: "Only Ada releases here.", refused: true } }),
  ).toEqual({ refused: "Only Ada releases here." });
  expect(at({ review: { kind: "failed", reason: "No answer right now." } })).toBe("clear");
});

// witness: apps/web/src/zerops/putLive.logic.ts |   input.start !== undefined && input.start.over === input.reviewing ? input.start : undefined; →   input.start;
it("MN-PUT-LIVE-SUPERSEDED: A start HQ refused on its findings stands until a review of another request answers: once the Mate's fix is merged and its review passes, Put live is offered again, the old findings gone; breaks: the sheet stays blocked on a fix already made until it is closed", () => {
  const start = {
    problems: [finding("release_code_unpinned", "author")],
    moved: false,
    over: "r1",
  };
  const after = firstAt({ reviewing: "r2", review: { kind: "ready" }, start });
  expect([firstReleaseOf(after), firstFindingsOf(after)]).toEqual(["clear", undefined]);
  expect(firstReleaseOf(firstAt({ reviewing: "r2", start }))).toBe("checking");
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (firstReleaseMoved(input)) return "moved"; →   if (false) return "moved";
it("MN-PUT-LIVE-MOVED: Where HQ refuses the first release's review or its start because what it read moved meanwhile (candidate_moved, group_moved), the sheet offers Check again whatever findings ride along, never holds the press on HQ's refusal nor shows findings of a request now gone; breaks: a sheet whose Work moved stays refused until it is closed", () => {
  const problems = [finding("release_code_unpinned", "author")];
  const reviewMovedAt = firstAt({
    review: {
      kind: "failed",
      reason: "The release moved.",
      refused: true,
      refusal: "group_moved",
      problems,
    },
  });
  const startMovedAt = firstAt({
    review: { kind: "ready" },
    start: { problems, moved: true, over: "r1" },
  });
  expect([firstReleaseOf(reviewMovedAt), firstFindingsOf(reviewMovedAt)]).toEqual([
    "moved",
    undefined,
  ]);
  expect([firstReleaseOf(startMovedAt), firstFindingsOf(startMovedAt)]).toEqual([
    "moved",
    undefined,
  ]);
  const sheet = putLiveSheetOf({
    standing: { kind: "none" },
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: true,
    refusal: undefined,
    shapes: 2,
    shape: "small",
    hold: undefined,
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: undefined,
    firstRelease: "moved",
  });
  expect([sheet.press?.act, sheet.press?.held, sheet.hold !== undefined]).toEqual([
    "check-again",
    false,
    true,
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |     (input.standing.kind === "none" || input.standing.kind === "failed") && →     input.standing.kind === "none" &&
it("MN-PUT-LIVE-REVIEW-GATE: The first release is reviewed only while the sheet could offer Put live, first or again: no run or a stopped one, no production, HQ offering it, nothing else holding the press; breaks: Put live again after a stop names no number of containers, or HQ is asked a review for a sheet with a run under way", () => {
  const gate = {
    standing: { kind: "none" } as const,
    placed: false,
    offered: true,
    refusal: undefined,
    hold: undefined,
  };
  expect(firstReviewWanted(gate)).toBe(true);
  expect(firstReviewWanted({ ...gate, standing: failed })).toBe(true);
  expect(
    [
      { ...gate, hold: "Reading the project…" },
      { ...gate, placed: true },
      { ...gate, offered: false },
      { ...gate, standing: review },
    ].map(firstReviewWanted),
  ).toEqual([false, false, false, false]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (!input.limits || input.reading || !input.told) return false; →   if (!input.limits || !input.told) return false;
it("MN-PUT-LIVE-ANSWER-READ: Whether Put live has something to ask is known only once what goes live, HQ's offer, its prices' limits and HQ's review of the first release are read, and at once where HQ offers it to someone else; breaks: a question stands before the review, then its findings or the one answer take it away", () => {
  const read = {
    limits: true,
    reading: false,
    told: true,
    offered: true,
    wanted: true,
    firstRelease: "clear",
  } as const;
  expect(answersRead(read)).toBe(true);
  expect(answersRead({ ...read, firstRelease: { refused: "Only a developer can." } })).toBe(true);
  expect(answersRead({ ...read, offered: false, wanted: false })).toBe(true);
  expect(
    [
      { ...read, limits: false },
      { ...read, told: false, offered: false, wanted: false },
      { ...read, reading: true, offered: false, wanted: false },
      { ...read, wanted: false },
      { ...read, firstRelease: "checking" as const },
      { ...read, firstRelease: "blocked" as const },
      { ...read, firstRelease: "moved" as const },
    ].map(answersRead),
  ).toEqual(Array(7).fill(false));
});

// witness: apps/web/src/zerops/putLive.logic.ts |         operation.kind === "create" ? [operation.service] : [], →         [operation.service],
it("MN-PUT-LIVE-APPROVES: Put live approves the services HQ's review creates and no other, else those production's setup files name; breaks: the press approves a deploy or an update HQ then runs unreviewed", () => {
  const plan = {
    operations: [
      { kind: "create", service: "db" },
      { kind: "deploy", service: "app" },
      { kind: "create", service: "queue" },
    ],
  };
  expect(putLiveApproves(plan, [{ hostname: "cache" }])).toEqual(["db", "queue"]);
  expect(putLiveApproves(undefined, [{ hostname: "cache" }, { hostname: "db" }])).toEqual([
    "cache",
    "db",
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |     if (typeof firstRelease === "object") return ready(label, firstRelease.refused); →     // dropped
it("MN-PUT-LIVE-WHO: Where HQ refuses the reader the first release itself (who may release here), Put live is held with HQ's words before anything is set up; breaks: the press is offered and HQ refuses it only after the reader presses", () => {
  const ready = {
    standing: { kind: "none" } as const,
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: true,
    refusal: undefined,
    shapes: 2,
    shape: "small" as const,
    hold: undefined,
    elsewhereOffered: false,
    nameOf: () => undefined,
    asker: "Nova",
  };
  const who =
    "Only the organization's Owner and Admins, and the people they pick, merge and release here.";
  const sheet = putLiveSheetOf({ ...ready, firstRelease: { refused: who } });
  expect([sheet.press?.act, sheet.press?.held, sheet.hold]).toEqual(["put-live", true, who]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | ...(waiting?.endable === true ? { endable: true as const } : {}), → ...({}),
it("MN73: A Put live waiting on a lost answer can be ended by whoever HQ offers its End, and by nobody else; breaks: the application stays held with no way out", () => {
  const waiting = (offers: ReadonlyArray<string>): HqOperation => ({
    id: "op-1",
    kind: "put_live",
    phase: "project_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    continueBy: "maker",
    failure: {
      step: "zerops",
      code: "zerops_not_answering",
      origin: "hq",
      at: "2026-11-24T10:00:00Z",
    },
    offers,
  });
  const stopped = (offers: ReadonlyArray<string>) =>
    putLiveStandingOf({ next: firstNext("first_stopped"), operation: waiting(offers) });
  expect(endOperationIntent(stopped(["continue", "end"]), "org-1", "app-1")).toEqual({
    kind: "end-operation",
    orgId: "org-1",
    id: "op-1",
    appId: "app-1",
  });
  expect(endOperationIntent(stopped(["continue"]), "org-1", "app-1")).toBeUndefined();
});

const stageService = (hostname: string, type: string, copies = 1) =>
  ({ hostname, type, role: "managed", available: false, copies }) as const;
const stageFacts = { corePackage: "LIGHT", services: [stageService("app", "static")] } as const;

// witness: apps/web/src/zerops/addStage.logic.ts | "Lightweight core adds no monthly fee" → "Lightweight core is free"
it("MN-PLACE-COSTS: A new Stage's cost says what Zerops bills, its services by what they use and that the core adds no monthly fee, never free or paid; breaks: a Stage reads as free while its services cost by use (Karel 12-20 19:26)", () => {
  const costs = (...services: ReturnType<typeof stageService>[]) =>
    stageSheet({
      project: "Shop",
      recipe: "present",
      tierFacts: { corePackage: "LIGHT", services },
    }).stage.costs;
  const two = costs(stageService("app", "bun@1.4"), stageService("db", "postgresql@18"));
  expect(two).toBe("What its 2 running copies use; the Lightweight core adds no monthly fee.");
  expect(two).not.toMatch(/\b(?:free|paid)\b/iu);
  expect(costs(stageService("site", "static"))).toBe(
    "What its 1 running copy uses; the Lightweight core adds no monthly fee.",
  );
});

// witness: apps/web/src/zerops/addStage.logic.ts |     facts.corePackage === "SERIOUS" →     false
it("MN-PLACE-CORE: A new Stage's cost names the core package its setup file gives the project, with the Serious core's $10 a month; breaks: a person reads that the core is without a fee and pays for it every month", () => {
  const costs = (corePackage: "SERIOUS" | "LIGHT") =>
    stageSheet({ project: "Shop", recipe: "present", tierFacts: { ...stageFacts, corePackage } })
      .stage.costs;
  const runs = "What its 1 running copy uses; ";
  const serious = `${runs}the Serious core adds $10 a month.`;
  const light = `${runs}the Lightweight core adds no monthly fee.`;
  expect(costs("SERIOUS")).toBe(serious);
  expect(costs("LIGHT")).toBe(light);
});

// witness: apps/web/src/components/zerops/projects/ProjectAccessChips.tsx |   const who = picks.length === 1 ? first.candidate.name : `${picks.length} people`; →   const who = `${picks.length} people`;
it("MN-PLACE-ADD-PEOPLE: Add access's press names what it adds, the one person by name or how many, at their level when they share one, and never offers to add nobody; breaks: the press reads Add 0 people or hides whom it adds (Karel 12-20 19:49)", () => {
  const person = (name: string, level: AccessPick["level"]): AccessPick => ({
    candidate: {
      clientUserId: name,
      name,
      role: "Developer",
      pending: false,
    } as AccessPick["candidate"],
    level,
  });
  expect(addPeopleWords([])).toBe("Pick someone to add");
  expect(addPeopleWords([person("Krls", "read")])).toBe("Add Krls with Read access");
  expect(addPeopleWords([person("Krls", "full"), person("Ada", "full")])).toBe(
    "Add 2 people with Full access",
  );
  expect(addPeopleWords([person("Krls", "read"), person("Ada", "full")])).toBe("Add 2 people");
});

// witness: apps/web/src/zerops/addStage.logic.ts |   if (draft.source === "main") return { kind: "main" }; →   if (draft.source === "main" || draft.ownMate) return { kind: "main" };
it("MN-PLACE-BRANCH: A Stage from a branch is priced from the setup file on that branch, main's only where HQ imports main's, and says its price is not known while that file isn't read; breaks: a person reads main's price and pays for what the branch's file makes", () => {
  const main = stageFacts;
  const sha = "a".repeat(40);
  const settled = { busy: false, failed: false } as const;
  const home = {
    state: "known",
    answer: { sha, ref: { name: "release", kind: "branch" }, readme: null } as GitHome,
    ...settled,
  } as const;
  const blob = (
    tierFacts: typeof main | { corePackage: "SERIOUS"; services: typeof main.services } | null,
    truncated = false,
  ) =>
    ({
      state: "known",
      answer: {
        path: "3 — Stage/import.yaml",
        blobSha: sha,
        size: 1,
        binary: tierFacts === null,
        content: tierFacts === null ? null : "services: []",
        truncated,
        ...(tierFacts === null ? {} : { tierFacts }),
      },
      ...settled,
    }) as const;
  const branch = { source: "branch", branch: "release", ownMate: false } as const;
  const stage = (input: Partial<Parameters<typeof stageFileOf>[0]>) =>
    stageSheet({
      project: "Shop",
      recipe: "present",
      tierFacts: main,
      file: stageFileOf({ draft: branch, asked: "release", home, blob: undefined, ...input }),
    });
  const mains = {
    creates: [{ hostname: "app", kind: "Static site" }],
    costs: "What its 1 running copy uses; the Lightweight core adds no monthly fee.",
  };
  const unknown = {
    creates: undefined,
    costs: "Not known yet: Mate hasn't read the setup file on that branch.",
  };
  const own = blob({ corePackage: "SERIOUS", services: [stageService("app", "bun@1.4")] });
  const refused = (reason: string) => ({ state: "refused", reason, words: "" }) as const;
  for (const ownMate of [false, true]) {
    const draft = { ...branch, ownMate };
    expect(stage({ draft, blob: own }).stage).toEqual({
      creates: [{ hostname: "app", kind: "Bun 1.4" }],
      costs: "What its 1 running copy uses; the Serious core adds $10 a month.",
    });
    expect(stage({ draft, home: refused("commit_not_found") }).stage).toEqual(mains);
  }
  // Typing, reading, an answer read again, a failure, no access, or a file that is not whole.
  for (const input of [
    { asked: "relea", blob: own },
    { draft: { ...branch, branch: "" }, asked: "" },
    { home: undefined },
    { home: { ...home, busy: true }, blob: own },
    { home: { state: "failed", words: "" } as const },
    { home: refused("repo_not_found") },
    { home: { state: "withheld" } as const },
    { blob: { state: "unread", busy: true } as const },
    { blob: blob(null) },
    { blob: blob(main, true) },
  ])
    expect(stage(input).stage).toEqual(unknown);
  expect(stage({ home: undefined }).press?.held).toBe(true);
  // No setup file for a Stage on that branch: HQ refuses the start, so nothing is priced.
  expect(stage({ blob: refused("path_not_found") }).stage).toEqual({ creates: [], costs: "" });
});

// witness: apps/web/src/zerops/addStage.logic.ts |   if (input.otherSetup !== false) →   if (input.otherSetup !== false && standing.kind === "going")
it("MN547: The Stage sheet names the services and running copies the project's Stage setup file makes, and its press waits while another setup runs on the application; breaks: a press HQ refuses with operation_in_flight is offered, or the sheet counts copies the Stage does not run", () => {
  const model = stageSheet({
    project: "Shop",
    recipe: "present",
    tierFacts: {
      corePackage: "LIGHT",
      services: [stageService("app", "bun@1.4", 2), stageService("db", "postgresql@18")],
    },
  });
  expect(model.stage.creates?.map(({ hostname }) => hostname)).toEqual(["app", "db"]);
  expect(model.stage.costs).toContain("3 running copies");
  const idle = {
    pressedHere: false,
    standing: { kind: "none" } as const,
    otherSetup: false,
    zeropsStage: true,
    waits: undefined,
    refused: undefined,
  };
  expect(stageSheetNow(model, idle).hold).toBeUndefined();
  expect(stageSheetNow(model, { ...idle, otherSetup: true }).press?.held).toBe(true);
});

// witness: apps/web/src/zerops/addStage.logic.ts |   if (input.blocked !== undefined) →   if (false)
it("MN-STAGE-BLOCKED: Where HQ refuses the Stage on findings its Mate fixes, the reader's one press is Ask ‹Mate› to fix it and nothing else is said beside the finding; with no Mate of theirs to ask, no press; breaks: Add a Stage is offered again, which HQ refuses the same way", () => {
  const model = stageSheet({ project: "Shop", recipe: "present", tierFacts: stageFacts });
  const blocked = {
    pressedHere: false,
    standing: { kind: "none" } as const,
    otherSetup: false,
    zeropsStage: true,
    waits: undefined,
    refused: "The Stage can't be made from its setup files.",
    blocked: "mate" as const,
    asker: "Juno",
  };
  const sheet = stageSheetNow(model, blocked);
  expect([sheet.press?.act, sheet.press?.held]).toEqual(["ask-to-fix", false]);
  expect([sheet.hold, sheet.refused]).toEqual([undefined, undefined]);
  expect(stageSheetNow(model, { ...blocked, asker: undefined }).press).toBeUndefined();
});

// witness: apps/web/src/zerops/putLive.logic.ts | production?.onItsWay === true && production.first && → production?.onItsWay === true &&
it("MN-SLOT-RELEASE-STATE: Once its review let the first release go, production is still being created on the run's line until it is live; a later or failed release is production's own line; breaks: the run's row turns into a place mid-run, or a live application reads as being created", () => {
  const stop = (served: string | undefined) =>
    ({ served: served === undefined ? undefined : { label: served } }) as unknown as GroupFlowStop;
  const rows: ReadonlyArray<
    readonly [
      string,
      GroupFlowProduction,
      { readonly inFlight?: string; readonly failed?: string; readonly first?: true },
      "place" | "run",
    ]
  > = [
    // Its first release: production serves nothing yet, so it is still being created, on the run's
    // line (Karel, 12-20 10:55: nothing swaps in for it mid-run).
    [
      "first release",
      { kind: "releasing", stop: stop(undefined), line: "", tag: "v0.1.0" },
      { first: true },
      "run",
    ],
    [
      "a later release",
      { kind: "releasing", stop: stop("v0.1.0"), line: "", tag: "v0.1.1" },
      {},
      "place",
    ],
    // A live application's release that adds a service: the service it deploys first ran nothing.
    [
      "a later release's new service",
      { kind: "releasing", stop: stop(undefined), line: "", tag: "v0.1.1" },
      {},
      "place",
    ],
    // A first release's services being created: production reads unknown, HQ's release is in flight.
    [
      "releasing, services unknown",
      { kind: "checking", stop: stop(undefined), line: "" },
      { inFlight: "v0.1.0", first: true },
      "place",
    ],
    [
      "failed with no version",
      { kind: "empty", stop: stop(undefined), line: "" },
      { failed: "v0.1.0", first: true },
      "place",
    ],
    [
      "down with a version",
      { kind: "deploy-failed", stop: stop("v0.1.0"), line: "", candidate: undefined },
      {},
      "place",
    ],
    ["serving", { kind: "live", stop: stop("v0.1.0"), line: "" }, {}, "place"],
  ];
  for (const [row, production, release, slot] of rows)
    expect([
      row,
      productionSlotOf({
        standing: { kind: "none" },
        offer: { kind: "none" },
        nameOf: () => undefined,
        production: productionReleaseOf({
          production,
          inFlight: release.inFlight ?? null,
          failed: release.failed ?? null,
          since: "2026-11-24T10:00:00Z",
          first: release.first,
        }),
      }),
    ]).toEqual([
      row,
      slot === "place"
        ? { kind: "place" }
        : expect.objectContaining({ kind: "run", since: Date.parse("2026-11-24T10:00:00Z") }),
    ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (input.removing === true) return { kind: "removing" }; →   if (false) return { kind: "removing" };
it("MN-PROD-REMOVING: While HQ removes Production its one row says Being removed on every device, over whatever Put live or its place read, with no press; breaks: Production stays Live or Not live yet while it is removed, or offers Put live during its removal", () => {
  const slot = (removing: boolean) =>
    productionSlotOf({
      standing: { kind: "none" },
      offer: { kind: "offered" },
      nameOf: () => undefined,
      removing,
    });
  expect([slot(true), slot(false).kind, productionRowsOf(slot(true), true)]).toEqual([
    { kind: "removing" },
    "offer",
    { own: false, slot: true },
  ]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (input.deleting === true) return { kind: "deleting" }; →   if (false) return { kind: "deleting" };
it("MN-PROD-DELETING: While HQ deletes the project and no Production stands, its row says the project is being deleted, over whatever HQ still offers, and a removal of Production under way keeps its own words; breaks: the last second of a project's deletion reads Not live yet with Put live offered", () => {
  const slot = (removing: boolean) =>
    productionSlotOf({
      standing: { kind: "none" },
      offer: { kind: "offered" },
      nameOf: () => undefined,
      removing,
      deleting: true,
    }).kind;
  expect([slot(false), slot(true)]).toEqual(["deleting", "removing"]);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts |     words: [STAGE_BEING_REMOVED], →     words: line.words,
it("MN-STAGE-REMOVING: While HQ removes a Stage its row says Being removed, busy, with a clock from HQ's acceptedAt and no trouble, on every device; breaks: a Stage being removed stays Live with its Sites until it vanishes", () => {
  const line = {
    projectId: "env-1",
    kind: "stage",
    name: "Stage",
    dot: "up",
    words: ["Live"],
    trouble: false,
    addresses: [],
  } as const;
  expect(stageRemovingLine(line as never, 1000)).toMatchObject({
    dot: "releasing",
    words: ["Being removed"],
    trouble: false,
    clock: { since: 1000 },
  });
});

// witness: apps/web/src/zerops/addStage.logic.ts |   if (input.pressedId !== undefined) return operationById(input.app, input.pressedId); →   if (input.pressedId !== undefined) return placeCreations(input.app, "stage").at(-1)?.operation;
it("MN-STAGE-OWN-RUN: An Add a Stage sheet reads its own Stage's creation from HQ's application.places: the one pressed here by its id, the row's own Stage when opened from it, a stopped one on any device; another Stage being created is never its run and holds nothing; breaks: a second Add a Stage is held with Stage 2 is being created, or shows Stage 2's steps as its own (Karel #1372)", () => {
  const at = "2026-12-20T13:00:00Z";
  const op = (id: string, more: Partial<HqOperation> = {}): HqOperation => ({
    id,
    kind: "environment",
    tier: "stage",
    phase: "project_requested",
    at,
    acceptedAt: at,
    ...more,
  });
  const lapsed = { step: "grants", code: "token_expired", at, origin: "zerops" } as never;
  const app = {
    places: [
      { name: "stage-2", tier: "stage" as const, operation: op("op-2") },
      { name: "stage-3", tier: "stage" as const, operation: op("op-3") },
    ],
    environments: [{ name: "stage-2", target: { kind: "zerops", projectId: "p-2" } }],
  };
  const stopped = {
    places: [
      { name: "stage-4", tier: "stage" as const, operation: op("op-4", { failure: lapsed }) },
    ],
  };
  const own = (input: Partial<Parameters<typeof sheetOperation>[0]>) =>
    sheetOperation({ app, pressedId: undefined, follows: false, ...input })?.id;
  expect({
    fresh: own({}),
    pressed: own({ pressedId: "op-2" }),
    row: own({ follows: "p-2" }),
    newest: own({ follows: true }),
    stoppedAnywhere: sheetOperation({ app: stopped, pressedId: undefined, follows: false })?.id,
  }).toEqual({
    fresh: undefined,
    pressed: "op-2",
    row: "op-2",
    newest: "op-3",
    stoppedAnywhere: "op-4",
  });
  const model = stageSheet({ project: "Shop", recipe: "present", tierFacts: stageFacts });
  const sheet = stageSheetNow(model, {
    pressedHere: false,
    standing: stageStandingOf(undefined),
    otherSetup: false,
    zeropsStage: true,
    waits: undefined,
    refused: undefined,
  });
  expect([sheet.press?.act, sheet.press?.held, sheet.hold]).toEqual(["add", false, undefined]);
});

// witness: apps/web/src/zerops/addStage.logic.ts |   if (standing.kind === "waiting") →   if (false)
it("MN-STAGE-STANDS: The Stage sheet stands as HQ's operation for a Stage does, on any device: one that waits for its maker offers them Continue and anyone else nothing, never Add a Stage; one that stopped offers Add a Stage again; another environment's operation is none of it; breaks: a set-up waiting for its maker's Continue reads Set-up failed and offers a second Stage", () => {
  const operation: HqOperation = {
    id: "op-2",
    kind: "environment",
    tier: "stage",
    phase: "project_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    failure: { step: "create", code: "token_expired", origin: "hq", at: "2026-11-24T10:00:00Z" },
    continueBy: "dana",
    offers: ["continue"],
  };
  const waiting = stageStandingOf(operation);
  const { continueBy: _maker, ...ended } = operation;
  const stopped = stageStandingOf({ ...ended, offers: [] });
  expect([waiting.kind, stopped.kind]).toEqual(["waiting", "failed"]);
  expect(stageStandingOf({ ...operation, tier: "production" }).kind).toBe("none");
  const model = stageSheet({ project: "Shop", recipe: "present", tierFacts: stageFacts });
  const at = (standing: ReturnType<typeof stageStandingOf>) =>
    stageSheetNow(model, {
      pressedHere: false,
      standing,
      otherSetup: false,
      zeropsStage: true,
      waits: undefined,
      refused: undefined,
    });
  const yours = at(waiting);
  expect([yours.press?.act, yours.press?.held, yours.hold !== undefined, yours.gitOnly]).toEqual([
    "continue",
    false,
    true,
    undefined,
  ]);
  const git = stageSheetNow(model, {
    pressedHere: false,
    standing: { kind: "none" },
    otherSetup: false,
    zeropsStage: false,
    waits: undefined,
    refused: undefined,
  });
  expect([git.gitOnly, git.press?.held]).toEqual([true, true]);
  const theirs = at(stageStandingOf({ ...operation, offers: [] }));
  expect([theirs.press, theirs.hold !== undefined]).toEqual([undefined, true]);
  expect([at(stopped).press?.act, at(stopped).press?.held]).toEqual(["add", false]);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (madeBy !== undefined && madeBy === reader.id) return reader; →   return reader;
it("MN-STAGE-MAKER: A Stage set-up and Put live name their maker as HQ's operation does: the reader only where it is theirs, a colleague by name, one whose name is not read never as the reader; waiting on a colleague they say whom they wait for, and a Stage offers the End HQ offers; breaks: a colleague's set-up reads Started · You and waits on nobody named", () => {
  const dana = { id: "dana", name: "Dana" };
  const personOf = (userId: string) => (userId === "ada" ? { id: "ada", name: "Ada" } : undefined);
  expect(makerOf("dana", dana, personOf)).toBe(dana);
  expect(makerOf("ada", dana, personOf).name).toBe("Ada");
  expect(makerOf("zed", dana, personOf).id).not.toBe(dana.id);
  const operation: HqOperation = {
    id: "op-3",
    kind: "environment",
    tier: "stage",
    phase: "project_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    failure: { step: "create", code: "token_expired", origin: "hq", at: "2026-11-24T10:00:00Z" },
    madeBy: "ada",
    continueBy: "ada",
    offers: ["end"],
  };
  const sheet = stageSheetNow(
    stageSheet({ project: "Shop", recipe: "present", tierFacts: stageFacts }),
    {
      pressedHere: false,
      standing: stageStandingOf(operation),
      maker: makerOf(operation.madeBy, dana, personOf).name,
      otherSetup: false,
      zeropsStage: true,
      waits: undefined,
      refused: undefined,
    },
  );
  expect([sheet.press, sheet.end, sheet.hold]).toEqual([
    undefined,
    true,
    expect.stringContaining("Ada"),
  ]);
  const putLive = putLiveSheetOf({
    standing: { kind: "waiting", id: "op-4", yours: false, by: "ada", press: "Continue", line: "" },
    pressedHere: false,
    placed: false,
    version: undefined,
    offered: true,
    refusal: undefined,
    shapes: 0,
    shape: undefined,
    hold: undefined,
    elsewhereOffered: false,
    nameOf: (userId) => personOf(userId)?.name,
    asker: undefined,
    firstRelease: "clear",
  });
  expect([putLive.press, putLive.title]).toEqual([undefined, expect.stringContaining("Ada")]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | ): boolean => under === standing.kind; → ): boolean => true;
it("MN-PUT-LIVE-REFUSAL-STANDS: A start HQ refused because a colleague's run took the slot mid-press holds the sheet only while HQ's run stands as it did then; once that run stops, Put live again is the reader's; breaks: the reader's sheet stays held by a refusal over a run that has ended", () => {
  expect(startRefusalStands("none", { kind: "none" })).toBe(true);
  expect(startRefusalStands("none", failed)).toBe(false);
  expect(startRefusalStands("failed", failed)).toBe(true);
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (release.firstProduction) return "put-live"; →
it("MN-NEXT-RELEASE-DOOR: While the application has no production, the doors to its next release (the menu's release mark, Next release) open Put live, whose first production is that release; once it has one, the release's sheet; breaks: a row that says a change waits for its first production opens a sheet that only says there is no production to release to", () => {
  expect(nextReleaseDoor({ firstProduction: true })).toBe("put-live");
  expect(nextReleaseDoor({ firstProduction: false })).toBe("release");
  // Under way it is Put live's; at a review, the release's for whoever decides it.
  const door = (word: string, may: HqReleaseNext["may"]) =>
    nextReleaseDoor({ firstProduction: false, next: firstNext(word, { may }) });
  expect(door("first_making", [])).toBe("put-live");
  expect(door("first_review", [{ act: "review_release" }])).toBe("release");
  expect(door("first_review", [])).toBe("put-live");
});

// witness: apps/web/src/zerops/putLive.logic.ts |   if (facts.starting) return pressed?.changes; →   if (facts.starting) return facts.offered;
it("MN-PUT-LIVE-LISTS-PRESSED: From the press until HQ holds its release, the window lists the changes the press named, on another device or for another person none, never one merged since; breaks: Putting live lists a change that is not going live", () => {
  const two = ["#3", "#5"];
  const three = ["#3", "#4", "#5"];
  const going: PutLiveStanding = {
    kind: "going",
    id: "op-1",
    releasing: false,
    startedAt: 1,
    by: "u1",
  };
  const said = (over: Partial<Parameters<typeof putLiveChanges<ReadonlyArray<string>>>[0]>) =>
    putLiveChanges({
      standing: going,
      starting: false,
      recorded: false,
      offered: three,
      pressed: { id: "op-1", changes: two },
      ...over,
    });
  expect(said({ standing: { kind: "none" }, pressed: undefined })).toEqual(three);
  expect(said({ standing: { kind: "none" }, starting: true })).toEqual(two);
  expect(said({})).toEqual(two);
  expect(said({ pressed: undefined })).toBeUndefined();
  expect(said({ pressed: { id: "op-2", changes: three } })).toBeUndefined();
  expect(said({ recorded: true, offered: two })).toEqual(two);
});

// witness: apps/web/src/zerops/putLive.logic.ts | standing.id === pressed.id → true
it("MN-CDS-RUN-QUOTE: What was approved at the press stands while its own run goes on or waits, and never beside another run; breaks: a second Put live is shown with the services and price of the first", () => {
  const pressed = { id: "op-1" };
  const waiting: PutLiveStanding = {
    kind: "waiting",
    id: "op-1",
    yours: true,
    by: "maker",
    press: "Continue",
    line: "",
  };
  expect(pressedRuns(going, pressed)).toBe(true);
  expect(pressedRuns(waiting, pressed)).toBe(true);
  expect(pressedRuns({ ...going, id: "op-2" }, pressed)).toBe(false);
  expect(pressedRuns({ ...waiting, id: "op-2" }, pressed)).toBe(false);
  expect(pressedRuns(failed, pressed)).toBe(false);
});

// witness: apps/web/src/zerops/useFirstReleaseReads.ts | if (facts.nothingMerged) return → if (facts.recipe !== "absent" && facts.nothingMerged) return
it("MN-CDS-NOTHING-MERGED: Put live says nothing is merged where HQ says so, before the setup files that leaves missing, and a merge with no commit of its own to list is not called nothing; breaks: a new project is told to ask for setup files when its first change only waits to be merged", () => {
  const hold = (over: Partial<Parameters<typeof firstReleaseHold>[0]>) =>
    firstReleaseHold({
      recipe: "present",
      nothingMerged: false,
      otherSetup: undefined,
      read: true,
      refused: undefined,
      ...over,
    }).hold;
  expect(hold({ recipe: "absent", nothingMerged: true })).toContain("Nothing is merged yet");
  expect(hold({ recipe: "absent" })).toContain("no setup files");
  expect(hold({})).toBeUndefined();
});

// witness: apps/web/src/zerops/useFirstReleaseReads.ts | return held(SETUP_TOO_LARGE); → return held(undefined);
it("MN-PUT-LIVE-TOO-LARGE: Put live waits on setup files too large to read and says so, with no wait beside it; breaks: it can be pressed, or reads for good, over files nobody can read", () => {
  const facts = { nothingMerged: false, otherSetup: undefined, read: false, refused: undefined };
  const { hold, reading } = firstReleaseHold({ ...facts, recipe: "too_large" });
  expect(hold).toContain("too large");
  expect(reading).toBe(false);
});

// witness: apps/web/src/zerops/addStage.logic.ts |   if (input.pressedHere && input.done !== true) →   if (false)
it("MN-STAGE-PRESS-STAYS: Pressed here, Add a Stage stands where it was, disabled, until the Stage is set up; once set up nothing is left to press; breaks: the press band turns into a shorter Started row at the press and the sheet jumps (Karel, 12-20)", () => {
  const model = stageSheet({ project: "Shop", recipe: "present", tierFacts: stageFacts });
  const input = {
    pressedHere: true,
    standing: { kind: "none" } as const,
    otherSetup: false,
    zeropsStage: true,
    waits: undefined,
    refused: undefined,
  };
  expect(stageSheetNow(model, input).press).toEqual({
    act: "add",
    label: "Add a Stage",
    held: false,
    sent: true,
  });
  expect(stageSheetNow(model, { ...input, done: true }).press).toBeUndefined();
  expect(
    stageSheetNow(model, { ...input, pressedHere: false, standing: { kind: "going" } as never })
      .press,
  ).toBeUndefined();
});

// witness: apps/web/src/zerops/putLive.logic.ts | if (creates === undefined || creates.length === 0) return undefined; → if (creates?.length === 0) return undefined;
it("MN-PJ-WAIT: A review cannot approve a service when the production setup is unread or empty", () => {
  const plan = { operations: [{ kind: "create", service: "cache" }] };
  expect(putLiveApproves(plan, undefined)).toBeUndefined();
  expect(putLiveApproves(plan, [])).toBeUndefined();
});

const retryStart = {
  standing: { kind: "none" },
  pressedHere: false,
  placed: false,
  version: undefined,
  offered: true,
  refusal: undefined,
  shapes: 0,
  shape: undefined,
  hold: undefined,
  elsewhereOffered: false,
  readerId: undefined,
  nameOf: () => undefined,
  asker: undefined,
  firstRelease: "clear",
} as const;

// witness: apps/web/src/zerops/putLive.logic.ts | input.retry === "uncertain" → input.retry === "unsent"
it("MN-PL-HIDDEN-END: If navigation omits a run after a lost answer, Put live stays unconfirmed and shows Production once placed", () => {
  const input = { ...retryStart, retry: "uncertain" } as const;
  const sheet = putLiveSheetOf(input);
  expect(sheet.lost).toContain("couldn't confirm");
  expect(sheet.press).toEqual({ act: "put-live", label: "Try again", held: false });
  const placed = putLiveSheetOf({ ...input, placed: true });
  expect([placed.at, placed.press, placed.lost]).toEqual(["live", undefined, undefined]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | input.retry === "unsent" → false
it("MN-PL-UNSENT: If HQ was busy or unavailable, the reader can try Put live again while the offer stands", () => {
  const input = { ...retryStart, retry: "unsent" } as const;
  const sheet = putLiveSheetOf(input);
  expect(sheet.press).toEqual({ act: "put-live", label: "Try again", held: false });
  expect(sheet.lost).toBeDefined();
  expect(putLiveSheetOf({ ...input, offered: false }).press).toBeUndefined();
});

// witness: apps/web/src/zerops/putLive.logic.ts | : held?.stage === "unconfirmed" → : held?.stage === "applied"
it("MN-PL-NO-SETTLE: A sheet opened again after its start's answer was lost says it couldn't confirm it and offers the same start, and one still on its way stays under way; breaks: a start HQ took reads as never sent, or a second press stands beside the first", () => {
  const none = { kind: "none" } as const;
  const lost = { stage: "unconfirmed", taken: false } as const;
  expect([
    startBefore(lost, none),
    startBefore({ stage: "sending" }, none),
    startBefore({ stage: "applied" }, none),
    startBefore({ stage: "refused", reason: null, taken: false }, none),
    startBefore(null, none),
    startBefore(lost, going),
    startBefore(lost, failed),
  ]).toEqual(["uncertain", "sending", "idle", "idle", "idle", "idle", "idle"]);
});

// witness: apps/web/src/zerops/putLive.logic.ts | standing.kind === "failed" && standing.id === requestId; → standing.kind !== "failed" && requestId === "";
it("MN-PL-AGAIN-LOST: Put live again over a stop whose own start's answer was lost starts the next run; breaks: HQ answers with the run that stopped and the sheet waits on it for good", () => {
  const stopped = putLiveStandingOf({
    next: firstNext("first_failed", { operationId: "live-1" }),
    operation: undefined,
  });
  expect(["live-1", "live-2"].map((id) => answersTheStop(stopped, id))).toEqual([true, false]);
});
