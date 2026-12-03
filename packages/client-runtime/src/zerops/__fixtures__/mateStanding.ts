import type { ZeropsLeaseStart } from "@t3tools/contracts";
import type { HqPreview } from "@t3tools/shared/hqChanges";

import { mateStandingRows, mateStandingStrip } from "../mateNextStep.ts";
import type { MateFlowChange } from "../projectFlow.ts";
import {
  acceptingAlreadyBuiltLiteral,
  baseStandingLiterals,
  cutoverChangeLiterals,
  failedDraftTold,
  failedDraftWaiting,
  navigationStandingLiteral,
  newerDraftReader,
  readyDraftReader,
  rebuildingPreviewLiteral,
  standingLiterals as hq,
  taskStandingLiterals,
  theoStandingLiterals,
} from "../standingLiterals.ts";
import { acceptingPreviewBuild as build } from "./acceptingPreviewBuild.ts";

export {
  overviewStandingLiterals,
  runVersionLiterals,
  sitesCopyLiterals,
  sitesDraftLiterals,
  sitesStandingLiterals,
} from "../standingLiterals.ts";

export const composerStartQuestion = {
  pendingAsk: "start",
  mate: "Wren",
  choice: "Layout",
} as const;

export const composerLeaseStarts = {
  "S-start-main": { without: [] },
  "S-start-base": { base: { number: 42, version: 3 }, without: [] },
  "S-start-without": { without: [42] },
} as const satisfies Record<string, ZeropsLeaseStart>;

export const composerStartBase = { title: "Layout", acceptedAt: "2026-11-29T08:15:00.000Z" };

const { head } = build;
const revision = { head, text: "words-1", state: "ready" } as const;
const github = {
  number: 358,
  url: "https://github.com/example/site/pull/358",
  state: "open",
} as const;
const asked = { userId: "ada", at: "2026-01-15T08:15:00.000Z" };
const version = {
  number: 1,
  head,
  title: "Colours",
  acceptedAt: "2026-01-15T08:15:00.000Z",
};
const failedBuild = {
  ...build,
  state: "failed",
  parts: [
    { part: "web", setup: "web", stage: "web.example.test", phase: "build", outcome: "failed" },
  ],
} as const;

function colours(
  answer: Parameters<typeof navigationStandingLiteral>[2],
  evidence: Partial<MateFlowChange> = {},
): MateFlowChange {
  return { ...navigationStandingLiteral(1, "Colours", answer), authorUserId: "dana", ...evidence };
}

interface Scenario {
  readonly label: string;
  readonly changes: ReadonlyArray<MateFlowChange>;
  readonly mateName?: string;
  readonly viewerUserId?: string;
  /** Who owns the Mate: Dana unless named; null for an automated Mate, which no person owns. */
  readonly ownerUserId?: string | null;
  readonly related?: ReadonlyArray<MateFlowChange>;
  readonly previews?: ReadonlyArray<HqPreview> | undefined;
}

const fixturePeople: Readonly<Record<string, string>> = {
  ada: "Ada K.",
  dana: "Dana",
  sam: "Sam R.",
  "u-sam": "Sam R.",
};

export function standingFixture(scenario: Scenario) {
  const mateName = scenario.mateName ?? "Wren";
  const userId = scenario.viewerUserId ?? "dana";
  const ownerId = scenario.ownerUserId === undefined ? "dana" : scenario.ownerUserId;
  const ownerName = ownerId === null ? undefined : (fixturePeople[ownerId] ?? ownerId);
  const rows = mateStandingRows(
    scenario.changes,
    {
      mateName,
      userId,
      person: (id) => fixturePeople[id],
      clock: (time) => time.slice(11, 16),
      relatedChange: (repo, number) =>
        scenario.related?.find((change) => change.repo === repo && change.number === number),
    },
    "pill",
    undefined,
    scenario.previews,
  );
  return {
    mateName,
    ownerName,
    rows,
    strip: mateStandingStrip(rows, mateName),
  };
}

const draft = colours(hq.ready);
const colleagueDraft = colours(readyDraftReader);
const colleagueLayout = colours(readyDraftReader, { number: 2, title: "Layout" });
const accepting = colours(hq.acceptingBuilding, { revision, previewBuild: build });
const conflict = colours(hq.conflictAuthor, {
  acceptedVersion: version,
  conflictPaths: ["palette.css", "header.css"],
});
const footer = {
  ...navigationStandingLiteral(2, "Footer", hq.mergeableAuthor),
  pullRequest: { ...github, checks: "passing" } as const,
};
const layout = {
  ...navigationStandingLiteral(3, "Layout", hq.mergeableAuthorHasAsked),
  asked,
};
const search = {
  ...navigationStandingLiteral(4, "Search box", hq.conflictAuthor),
  acceptedVersion: version,
  conflictPaths: ["search.ts"],
};
const namedMerger = colours(hq.mergeableMergerAsked, { asked });

function one(label: string, change: MateFlowChange, reader?: string): Scenario {
  return { label, changes: [change], ...(reader === undefined ? {} : { viewerUserId: reader }) };
}

export const composerStandingStates: Readonly<Record<string, Scenario>> = {
  "S-base-first": {
    label: "Merge the base first",
    changes: [baseStandingLiterals.baseFirst],
    related: [baseStandingLiterals.layout],
  },
  "S-blocked-base": {
    label: "Base draft awaits acceptance",
    changes: [baseStandingLiterals.baseNotAccepted],
    related: [baseStandingLiterals.layout],
  },
  "S-base-dropped": {
    label: "Base dropped",
    changes: [baseStandingLiterals.draftBaseDropped],
    related: [baseStandingLiterals.layout],
  },
  "S-blocked-holds": {
    label: "Holds other work",
    changes: [baseStandingLiterals.holdsOtherWork],
    related: [baseStandingLiterals.layout],
  },
  "S-ready": one("Draft ready", draft),
  "S-first": one("First version ready", colours(hq.readyFirstVersion)),
  "S-built": one("Built while working", colours(hq.readyBuiltWhileWorking)),
  "S-after-failure": one("Draft revised after failure", colours(hq.readyAfterFailure)),
  "S-accepting": one("Putting the draft on the Preview", accepting),
  "S-accepting-merge": one(
    "Putting the draft on the Preview, then merging",
    colours(hq.acceptingThenMerges, { revision, previewBuild: build }),
  ),
  "S-accepting-built": one(
    "Checking an already-built draft",
    colours(acceptingAlreadyBuiltLiteral, {
      number: acceptingAlreadyBuiltLiteral.previewBuild.number,
      revision,
      previewBuild: acceptingAlreadyBuiltLiteral.previewBuild,
    }),
  ),
  "S-waiting-offline": one("Waiting for its Mate", { ...accepting, ...hq.acceptingOffline }),
  "S-waiting-stage": one("Waiting for a stage", {
    ...accepting,
    ...hq.acceptingStage,
    next: { who: null, move: "wait-stage", on: { repo: "web", number: 4 } },
  }),
  "S-unavailable": one("A stage did not answer", { ...accepting, ...hq.acceptingUnavailable }),
  "S-failed": one("Preview failed", colours(failedDraftTold, { previewBuild: failedBuild })),
  "S-failed-waiting": one(
    "Preview failure notice waiting",
    colours(failedDraftWaiting, { previewBuild: failedBuild }),
  ),
  "S-rule-stopped": one(
    "Automatic accept stopped",
    colours(hq.ruleStopped, { previewBuild: failedBuild }),
  ),
  "S-sending": one("Sending to GitHub", colours(hq.sendingPending)),
  "S-mergeable": one("Ready to merge", colours(hq.mergeableAuthor)),
  "S-rebuild-preview": one("Rebuild after main moved", colours(hq.mergeableMainMoved)),
  "S-mergeable-automated": {
    ...one(
      "Automated task ready to merge",
      { ...taskStandingLiterals.mergeableMerger, hasHead: true },
      "ada",
    ),
    mateName: "Pax",
    ownerUserId: null,
  },
  "S-mergeable-github": one(
    "Ready to merge on GitHub",
    colours(hq.mergeableWithChecks, { pullRequest: { ...github, checks: "passing" } }),
  ),
  "S-mergeable-task": one(
    "Your change from a task",
    colours(hq.mergeableWithRule, {
      task: taskStandingLiterals.mergeableMerger.task,
      pullRequest: { ...github, checks: "passing" },
    }),
  ),
  "S-mergeable-asked": one("Asked to merge", namedMerger, "ada"),
  "S-mergeable-colleague": one(
    "Another merger was asked",
    colours(hq.mergeableOtherMerger, { asked }),
    "sam",
  ),
  "S-ask-merger": one(
    "May ask a merger",
    colours(hq.mergeableAuthorMayAsk, { mergeCandidates: ["ada", "sam"] }),
  ),
  "S-waits-mergers": one("Waits for a merger", colours(hq.mergeableAuthorHasAsked, { asked })),
  "S-github-checks": one(
    "GitHub checks running",
    colours(hq.githubWaitChecks, { pullRequest: { ...github, checks: "pending" } }),
  ),
  "S-github-checks-failed": one(
    "GitHub checks failed",
    colours(hq.githubWaitChecks, { pullRequest: { ...github, checks: "failing" } }),
  ),
  "S-github-review": one(
    "Needs a GitHub review",
    colours(hq.githubWaitReview, { pullRequest: github }),
  ),
  "S-conflict": one("Author sees a conflict", conflict),
  "S-conflict-waiting": one("Conflict notice waiting", { ...conflict, ...hq.conflictWaiting }),
  "S-conflict-told": one("Mate was told about the conflict", { ...conflict, ...hq.conflictTold }),
  "S-conflict-other": one(
    "Colleague sees a conflict",
    { ...conflict, ...hq.conflictReader },
    "sam",
  ),
  "S-rebuild-failed": one(
    "Rebuild failed",
    colours(hq.rebuildFailedAuthor, {
      previewBuild: { ...failedBuild, origin: "rebuild", version: 1 },
    }),
  ),
  "S-preview-not-yet": one("Not on the Preview yet", cutoverChangeLiterals.author),
  "S-preview-not-yet-colleague": one(
    "Not on the Preview yet, colleague",
    cutoverChangeLiterals.colleague,
    "sam",
  ),
  "S-preview-not-yet-list": {
    label: "A change waiting for its first Preview with other work",
    changes: [cutoverChangeLiterals.author, layout],
  },
  "S-newer-work": one(
    "New draft after accepting",
    colours(hq.newerWorkAuthor, { acceptedVersion: version }),
  ),
  "S-newer-work-other": one(
    "New draft with an earlier version on the Preview",
    colours(newerDraftReader, { acceptedVersion: version }),
    "sam",
  ),
  "S-merging": one("Merging", colours(hq.mergingClaimed)),
  "S-merge-waits": one(
    "Merges when ready",
    colours(hq.mergeWaitsChecks, {
      acceptedVersion: version,
      pullRequest: { ...github, checks: "pending" },
    }),
  ),
  "S-merge-waits-unread": one(
    "Merges when ready, checks unread",
    colours(hq.mergeWaitsChecks, {
      acceptedVersion: version,
      pullRequest: github,
    }),
  ),
  "S-not-merged": one(
    "Automatic merge ended",
    colours(hq.notMergedCheck, {
      acceptedVersion: version,
      pullRequest: { ...github, checks: "failing" },
    }),
  ),
  "S-many-drafts": {
    label: "Two drafts",
    changes: [draft, navigationStandingLiteral(2, "Layout", hq.ready)],
  },
  "S-many-changes": { label: "Two changes", changes: [colours(hq.mergeableAuthor), footer] },
  "S-many-mixed": { label: "One draft and two changes", changes: [accepting, footer, layout] },
  "S-waits-four": {
    label: "Four wait: a draft, two not on the Preview yet, a conflict",
    changes: [
      { ...draft, number: 20, title: "Gift cards at checkout" },
      { ...cutoverChangeLiterals.author, number: 18, title: "Opening hours on the contact page" },
      { ...cutoverChangeLiterals.author, number: 17, title: "Newsletter signup in the footer" },
      search,
    ],
  },
  "S-many-quiet": {
    label: "Three open",
    changes: [accepting, layout, { ...footer, ...hq.sendingBehind }],
  },
  "S-many-more": {
    label: "Five open",
    changes: [
      { ...accepting, ...hq.acceptingOffline },
      footer,
      layout,
      search,
      navigationStandingLiteral(5, "Cards", hq.ready),
    ],
  },
  "S-colleague": one("Colleague's draft", colleagueDraft, "sam"),
  "S-colleague-merger": {
    label: "A colleague's draft and a change to merge",
    changes: [namedMerger, colleagueLayout],
    viewerUserId: "ada",
  },
  "S-theo": {
    label: "Theo has one draft asking",
    changes: theoStandingLiterals.waiting,
    mateName: "Theo",
  },
  "S-theo-after": {
    label: "Theo has two drafts asking",
    changes: theoStandingLiterals.settled,
    mateName: "Theo",
  },
};

export const colleagueReviewScenario: Scenario = {
  label: "A colleague's drafts",
  changes: [colleagueDraft, colleagueLayout],
  viewerUserId: "sam",
};

/** A Mate's open changes, numbered and titled, each with HQ's answer for it. */
const changesOf = (
  changes: ReadonlyArray<
    readonly [number, string, Parameters<typeof navigationStandingLiteral>[2]]
  >,
): ReadonlyArray<MateFlowChange> =>
  changes.map(([number, title, answer]) => ({
    ...navigationStandingLiteral(number, title, answer),
    ...(answer.standing?.change == null
      ? {}
      : { acceptedVersion: { ...version, title, number: 2 } }),
  }));

const trackVersion = (number: number): HqPreview => ({
  kind: "version",
  repo: "web",
  part: "web",
  number,
  version: 2,
});

const trackBuilding = {
  ...navigationStandingLiteral(58, "Offer pick-up at the greenhouse", hq.acceptingBuilding),
  revision: { head, text: "pick-up-description", state: "ready" },
  previewBuild: {
    ...build,
    id: "preview-pick-up",
    number: 58,
    at: "2026-12-01T10:42:00.000Z",
  },
} as const satisfies MateFlowChange;

/** The HQ Preview evidence for Wren's track. */
export const trackPreviewBuilds = {
  building: trackBuilding,
  checking: {
    ...trackBuilding,
    previewBuild: {
      ...trackBuilding.previewBuild,
      alreadyBuilt: true,
      steps: acceptingAlreadyBuiltLiteral.previewBuild.steps,
    },
  },
  watching: { ...trackBuilding, ...hq.acceptingBuildingReader },
  waiting: {
    ...trackBuilding,
    ...hq.acceptingUnavailable,
    previewBuild: { ...trackBuilding.previewBuild, state: "queued", steps: [] },
  },
  rebuilding: {
    ...rebuildingPreviewLiteral,
    title: "A newer draft",
    previewBuild: { ...rebuildingPreviewLiteral.previewBuild, steps: build.steps },
  },
  failed: {
    ...trackBuilding,
    ...failedDraftTold,
    asks: false,
    previewBuild: {
      ...trackBuilding.previewBuild,
      state: "failed",
      parts: [
        {
          part: "web",
          setup: "web",
          stage: "preview-web.plantshop.example",
          outcome: "failed",
          phase: "deploy",
          reason: "The service did not answer",
        },
      ],
    },
  },
} as const satisfies Record<string, MateFlowChange>;

/** Wren's open changes in a made-up plant shop, for its top bar's track. */
export const trackStandingStates = {
  oneDraft: {
    label: "One Draft",
    changes: changesOf([[58, "Offer pick-up at the greenhouse", hq.ready]]),
  },
  onePreview: {
    label: "One on the Preview",
    changes: changesOf([[58, "Offer pick-up at the greenhouse", hq.mergeableAuthor]]),
    previews: [trackVersion(58)],
  },
  acrossStops: {
    label: "Drafts and changes on the Preview",
    changes: changesOf([
      [61, "Show the care guide on every plant", hq.ready],
      [60, "Let people save a wish list", hq.working],
      [59, "Send a reminder to water", hq.mergeableAuthor],
      [57, "Sort the shop by light", hq.githubWaitChecks],
    ]),
    previews: [trackVersion(59)],
  },
  threeDrafts: {
    label: "Three Drafts",
    changes: changesOf([
      [63, "Add a gift note at checkout", hq.working],
      [62, "Show stock per greenhouse", hq.working],
      [61, "Show the care guide on every plant", hq.acceptingBuilding],
    ]),
  },
  many: {
    label: "Five Drafts and three accepted changes",
    changes: changesOf([
      [70, "Add a gift note at checkout", hq.ready],
      [69, "Show stock per greenhouse", hq.working],
      [68, "Let people save a wish list", hq.working],
      [67, "Show the care guide on every plant", hq.ready],
      [66, "Offer a plant subscription", hq.working],
      [65, "Send a reminder to water", hq.mergeableAuthor],
      [64, "Sort the shop by light", hq.githubWaitChecks],
      [63, "Translate the shop to German", hq.mergeableAuthor],
    ]),
    previews: [trackVersion(65)],
  },
} satisfies Record<string, Scenario>;

/** One Mate of a Mate-line case: its last words and its changes, oldest first. */
export interface MateLineMate {
  readonly id: string;
  readonly name: string;
  readonly says: string;
  readonly changes: ReadonlyArray<MateFlowChange>;
}

/** One project of a Mate-line case, holding one Mate or more. */
export interface MateLineCase {
  readonly id: string;
  readonly project: string;
  readonly mates: ReadonlyArray<MateLineMate>;
}

function lineMate(
  id: string,
  name: string,
  says: string,
  changes: ReadonlyArray<
    readonly [number, string, Parameters<typeof navigationStandingLiteral>[2]]
  >,
): MateLineMate {
  return {
    id,
    name,
    says,
    changes: changes.map(([number, title, answer]) => ({
      ...navigationStandingLiteral(number, title, answer),
      mateProjectId: id,
      hasHead: answer.standing?.change != null,
    })),
  };
}

/**
 * The line under a Mate's name in each standing: one ready Draft, five changes waiting, a failure,
 * a conflict, nothing waiting, a change on its way, and a project of two Mates whose folded row
 * speaks for its first.
 */
export const mateLineLiterals: ReadonlyArray<MateLineCase> = [
  {
    id: "tea",
    project: "Tea",
    mates: [
      lineMate("tea-wren", "Wren", "The README now says how to ask the start question.", [
        [1, "Append start question check to the README", hq.ready],
      ]),
    ],
  },
  {
    id: "postcards",
    project: "Postcards",
    mates: [
      lineMate("postcards-finch", "Finch", "Both filters are in and the grid follows them.", [
        [1, "Tidy the catalogue", hq.mergeableAuthor],
        [2, "Add item filters", hq.ready],
        [3, "Group postcards by city", hq.readyFirstVersion],
        [4, "Sort cities by distance", hq.mergeableMergerAsked],
        [5, "Show a map beside the grid", hq.mergeableSoleMerger],
      ]),
    ],
  },
  {
    id: "bakery",
    project: "Bakery",
    mates: [
      lineMate("bakery-lark", "Lark", "The order form is done.", [
        [1, "Take orders for whole cakes", hq.failed],
        [2, "Print the daily menu", hq.ready],
      ]),
    ],
  },
  {
    id: "harbor",
    project: "Harbor",
    mates: [
      lineMate("harbor-dove", "Dove", "The checkout total rounds to cents now.", [
        [1, "Fix the checkout total", hq.conflictAuthor],
      ]),
    ],
  },
  {
    id: "lantern",
    project: "Lantern",
    mates: [
      lineMate(
        "lantern-robin",
        "Robin",
        "Archived books stay out of the search until you say otherwise.",
        [],
      ),
    ],
  },
  {
    id: "orchard",
    project: "Orchard",
    mates: [
      lineMate("orchard-juno", "Juno", "The ferns get water on Fridays now.", [
        [1, "Water the ferns on Fridays", hq.acceptingBuilding],
      ]),
    ],
  },
  {
    id: "glade",
    project: "Glade",
    mates: [
      lineMate("glade-ivy", "Ivy", "The plant pages load their pictures lazily.", [
        [1, "Load plant pictures lazily", hq.ready],
      ]),
      lineMate("glade-moss", "Moss", "I have read the watering schedule.", []),
    ],
  },
];
