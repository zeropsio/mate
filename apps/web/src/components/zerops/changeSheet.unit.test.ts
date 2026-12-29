import { CLASHES_WITH_MAIN } from "@t3tools/shared/hqChanges";
import { actOnBasePress, changeStandingLine } from "@t3tools/client-runtime/zerops";
import { changeReviewLook, versionHeads } from "@t3tools/client-runtime/zerops/draftLook";
import {
  baseStandingLiterals as B,
  changeNoticeLiterals,
  cutoverPreviewBuild,
  readyNoteColleagueLiterals,
  standingLiterals as S,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { workPhase, type WorkCellId } from "@t3tools/client-runtime/zerops/phaseWords";
import { HqChange, type ChangeLink } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";
import { changeSheetVerdict } from "@t3tools/client-runtime/zerops/work/changeSheetWords";

/** A sheet reader's clock in tests: the UTC hour and minute. */
const TEST_CLOCK = (iso: string): string => iso.slice(11, 16);

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | const title = standingTitle(step, readerWords.draftLabel); → const title = readerWords.draftLabel ?? "Change";
it("MN520: Every HQ standing that once had its own phrase stands in one work cell, and the review sheet's title and the strip's word are that cell's word; breaks: the review sheet says Conflicts with main while the strip says clashes with main", () => {
  const L = { ...S, ...readyNoteColleagueLiterals };
  type Name = {
    [K in keyof typeof L]: (typeof L)[K] extends { readonly standing: unknown } ? K : never;
  }[keyof typeof L];
  // One row per former phrase key: the HQ answer that carried it, its cell and the cell's word.
  const cases: Partial<Record<Name, readonly [WorkCellId, string]>> = {
    working: ["D1", "Building"],
    acceptingBuilding: ["C1", "Checking"],
    acceptingThenMerges: ["C2", "Checking · then it merges"],
    acceptingOffline: ["C1", "Checking"],
    acceptingUnavailable: ["C1", "Checking"],
    rebuilding: ["C1", "Checking again on today’s merged code"],
    failed: ["D6", "Check didn’t pass"],
    ruleStopped: ["D7", "Automatic accept stopped"],
    blockedBaseNotAccepted: ["D8", "Couldn’t prepare it"],
    blockedBaseDropped: ["D8", "Couldn’t prepare it"],
    blockedGitHubDisconnected: ["C13", "Can’t merge · GitHub disconnected"],
    ready: ["D9", "Ready to accept"],
    readyFirstVersion: ["D9", "Ready to accept"],
    readyAfterFailure: ["D9", "Ready to accept"],
    readyStopped: ["D9", "Ready to accept"],
    readyCouldNotBuild: ["D9", "Ready to accept"],
    newerWorkMerger: ["D10", "Waits for Wren"],
    mergedInMate: ["M15", "Not live yet"],
    mergedOnGitHub: ["M15", "Not live yet"],
    mergedAsPartOf: ["M15", "Not live yet"],
    droppedInMate: ["C12", "Dropped"],
    droppedOnGitHub: ["C12", "Dropped"],
    mergingClaimed: ["C11", "Merging"],
    mergingUnknown: ["C11", "Merging"],
    sendingPending: ["C7", "Sending to GitHub"],
    sendingBehind: ["C7", "Sending to GitHub"],
    sendingDiverged: ["C7", "Changed on GitHub"],
    conflictAuthor: ["C8", "Clashes with the merged code"],
    conflictWith: ["C8", "Clashes with #12"],
    notMergedConflict: ["C9", "Didn’t merge"],
    rebuildFailedAuthor: ["C10", "Doesn’t build on today’s merged code"],
    baseDropped: ["C6c", "Base was dropped"],
    baseFirst: ["C6c", "Waits for another work"],
    mergeWaitsBase: ["C6c", "Waits for another work"],
    githubWaitChecks: ["C6", "Waits for GitHub checks"],
    mergeWaitsChecks: ["C6", "Waits for GitHub checks"],
    githubWaitReview: ["C6b", "Waits for a GitHub review"],
    mergeWaitsReview: ["C6b", "Waits for a GitHub review"],
    mergeWaitsSetup: ["C6d", "Merges once the code it needs is merged"],
    mergeWaitsSetupWith: ["C6d", "Merges once #12 is merged"],
    notMergedAuthor: ["C9", "Didn’t merge"],
    notMergedCheck: ["C9", "Didn’t merge"],
    notMergedNoRight: ["C9", "Didn’t merge"],
    notMergedTurnedOff: ["C9", "Didn’t merge"],
    notMergedNotNow: ["C9", "Didn’t merge"],
    notMergedUnknown: ["C9", "Didn’t merge"],
    mergeableAuthor: ["C3", "Ready to merge"],
    unknownDraft: ["unknown", "Draft"],
  };
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const read = Schema.decodeUnknownSync(HqChange);
  const reader = { mateName: "Wren", userId: "dana", person: (id: string) => id };
  const titles = (answer: (typeof L)[Name], previewBuild?: typeof cutoverPreviewBuild) => {
    const { standing } = answer;
    // A setup change has no Draft side: HQ sends it no accepted version.
    const setup = "repos" in answer && answer.repos.some(({ repo }) => repo === RECIPE_REPO);
    const change = read({
      ...record,
      ...(standing.change == null || setup ? {} : { acceptedVersion }),
      ...(standing.draft == null
        ? {}
        : {
            revision: { heads: versionHeads(acceptedVersion), text: "draft-text", state: "ready" },
          }),
      ...answer,
      ...(previewBuild === undefined ? {} : { previewBuild }),
    });
    const line = changeStandingLine(change, { ...reader, clock: (iso: string) => iso });
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: reader.mateName,
      nameOf: reader.person,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: reader.userId,
    });
    const strip = workPhase(line!.step);
    return {
      cell: line?.step.cell,
      sheet: sheet.title,
      strip: strip.charAt(0).toUpperCase() + strip.slice(1),
    };
  };
  for (const [name, [cell, title]] of Object.entries(cases) as [Name, [WorkCellId, string]][]) {
    expect(titles(L[name]), name).toEqual({
      cell,
      sheet: title,
      strip: cell === "unknown" ? "" : title,
    });
  }
  expect(titles(S.rebuildFailedAcceptAgain, cutoverPreviewBuild)).toEqual({
    cell: "C10-not-yet",
    sheet: "Not on the Preview yet",
    strip: "Not on the Preview yet",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | related?.mateProjectId === undefined || related.mateProjectId !== change.mateProjectId → related === undefined
it("MN-HELD-ONE: A Draft holding work it was not started from names that problem in its sheet's title, and offers Keep it as one Draft only where the held Draft is its own Mate's open change, which HQ alone combines; another Mate's gets Rebuild without and the reason; breaks: a person presses Keep it as one Draft and HQ refuses combine_not_own", () => {
  const { acceptedVersion: _a, versions: _v, ...record } = changeNoticeLiterals.accepted;
  const change = Schema.decodeUnknownSync(HqChange)({
    ...record,
    ...B.holdsOtherWork,
    repos: record.repos,
  });
  const sheetOf = (mateProjectId: string) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id) => (id === "u-sam" ? "Sam R." : undefined),
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      relatedChange: (number) =>
        number === B.layout.number
          ? { title: "Layout", authorUserId: "u-sam", mateProjectId }
          : undefined,
      viewerId: "dana",
      writeRefused: true,
    });
  const own = sheetOf(change.mateProjectId);
  expect(own.title).toBe(`Contains #${B.layout.number} "Layout", not started from it`);
  expect(own.basePresses.map(({ label }) => label)).toEqual([
    "Keep it as one Draft",
    'Rebuild without "Layout"',
  ]);
  const other = sheetOf("another-mate");
  expect(other.title).toBe(own.title);
  expect(other.body).toBe(
    "It can't be combined with Sam R.'s Draft. Wren can rebuild it without that work.",
  );
  expect(other.basePresses.map(({ label }) => label)).toEqual(['Rebuild without "Layout"']);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | : [[clashWords, clashTurnLine].filter(Boolean).join(" ")]; → : [clashWords];
it("MN-SHEETCLASH: A Draft that clashes with the merged code says so in its sheet, in which repositories where it touches several, and whose turn it is as HQ names it, and a Draft that does not says nothing of it; breaks: a person opens a Draft that cannot land and reads only that it is ready to accept", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const notes = (
    repos: ReadonlyArray<string>,
    clashes: ReadonlyArray<string>,
    next?: unknown,
    notice?: string,
  ) => {
    const change = Schema.decodeUnknownSync(HqChange)({
      ...record,
      ...S.ready,
      repos: repos.map((repo) => ({ ...record.repos[0], repo })),
      ...(next === undefined ? {} : { next }),
      standing: {
        change: null,
        draft: {
          kind: "ready",
          ...(notice === undefined ? {} : { notice }),
          ...(clashes.length === 0
            ? {}
            : { note: CLASHES_WITH_MAIN, repo: clashes[0], repos: clashes }),
        },
      },
    });
    return changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id: string) => id,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    }).notes;
  };
  expect(notes(["api", "web"], ["api", "web"])).toEqual([
    "It clashes with the merged code in api and web.",
  ]);
  expect(notes(["api", "web"], ["web"])).toEqual(["It clashes with the merged code in web."]);
  expect(notes(["web"], ["web"])).toEqual(["It clashes with the merged code."]);
  expect(notes(["api", "web"], [])).toEqual([]);
  const mate = { who: "mate", move: "merge-main" };
  expect(notes(["web"], ["web"], mate, "taken")).toEqual([
    "It clashes with the merged code. Wren is bringing in the merged code.",
  ]);
  expect(notes(["web"], ["web"], { ...mate, waitsAnswer: true }, "taken")).toEqual([
    "It clashes with the merged code. Wren waits for an answer.",
  ]);
  expect(notes(["web"], ["web"], mate, "waiting")).toEqual([
    "It clashes with the merged code. Wren brings in the merged code once it picks this up.",
  ]);
  expect(notes(["web"], ["web"], { who: ["dana"], move: "review" })).toEqual([
    "It clashes with the merged code. Review it.",
  ]);
  expect(notes(["web"], ["web"], { who: ["Omar"], move: "review" })).toEqual([
    "It clashes with the merged code. Omar reviews it.",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | cell === "C8" ? copyStanding(change).clashes : draftClashes(change); → copyStanding(change).clashes;
it("MN-SHEETBOTH: A newer Draft over an accepted version that clashes says its own clash alone in its sheet, where it clashes and that its Mate has yet to pick it up, and nothing of a clash it settled; breaks: a person opens it and reads only Ready to accept, or that a Draft ready to land clashes", () => {
  const notesOf = (draft: object) => {
    const change = Schema.decodeUnknownSync(HqChange)({
      ...changeNoticeLiterals.accepted,
      repos: ["api", "web"].map((repo) => ({ ...changeNoticeLiterals.accepted.repos[0], repo })),
      revision: { heads: { web: "a".repeat(40) }, text: "draft-text", state: "ready" },
      next: { who: "mate", move: "merge-main" },
      standing: {
        change: { kind: "conflict", repo: "api", repos: ["api"], notice: "taken", mateAsked: true },
        draft: { kind: "ready", ...draft },
      },
    });
    const { body, notes } = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id: string) => id,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    });
    return [body, ...notes];
  };
  expect(
    notesOf({ notice: "waiting", note: CLASHES_WITH_MAIN, repo: "web", repos: ["web"] }),
  ).toEqual([
    "",
    "It clashes with the merged code in web. Wren brings in the merged code once it picks this up.",
  ]);
  expect(notesOf({})).toEqual([""]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | change.work?.ask?.kind === "fix" → false
it("MN-SHEETTURN: A clash of an accepted version says once in its sheet that its Mate brings main in, and beside the press that asks the Mate again it orders nothing else; breaks: its author reads Ask Wren to fix it and Review it as two different next steps", () => {
  const body = (next: unknown, side: object, ask?: object) => {
    const change = Schema.decodeUnknownSync(HqChange)({
      ...changeNoticeLiterals.accepted,
      next,
      ...(ask === undefined
        ? {}
        : {
            work: {
              key: "c:1",
              title: "Dates",
              state: "checked",
              stands: null,
              ask,
              mine: true,
              holder: null,
              busy: [],
              failed: [],
            },
          }),
      standing: { draft: null, change: { kind: "conflict", repo: "web", repos: ["web"], ...side } },
    });
    return changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id: string) => id,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    }).body;
  };
  const mate = { who: "mate", move: "merge-main" };
  expect(body(mate, { notice: "taken", mateAsked: true })).toBe(
    "Wren is bringing in the merged code.",
  );
  const mine = { who: ["dana"], move: "review" };
  expect(body(mine, {})).toBe("Review it.");
  expect(body(mine, {}, { kind: "fix", since: "2026-01-15T08:00:00Z", mate: "m" })).toBe("");
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts |       status.build?.kind === "waiting" && status.build.reason.kind !== "queued", →       status.build?.kind === "waiting",
it("MN-QUEUED-ONCE: A check queued for its build is said once, by the moment's running check, while one waiting on its offline Mate also says why under it; breaks: the sheet repeats Checking and Putting it on the Preview beneath the check already running", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const read = Schema.decodeUnknownSync(HqChange);
  const { reason: _reason, ...queuedBuild } = { ...cutoverPreviewBuild, origin: "accept" };
  const speaks = (
    answer: typeof S.acceptingBuilding | typeof S.acceptingOffline,
    state: string,
  ) => {
    const change = read({
      ...record,
      revision: { heads: { web: "a".repeat(40) }, text: "draft-text", state: "ready" },
      ...answer,
      previewBuild: { ...queuedBuild, state },
    });
    return changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id: string) => id,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    }).speaks;
  };
  expect([speaks(S.acceptingBuilding, "queued"), speaks(S.acceptingOffline, "queued")]).toEqual([
    false,
    true,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts |   "S5", →   "S4",
it("MN-SETUP-MERGED: A merged setup change says Merged once, by the step that says when, and its sheet says nothing more under it; breaks: the sheet repeats Merged and Merged 4 minutes ago under the step that already says it merged", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const change = Schema.decodeUnknownSync(HqChange)({
    ...record,
    ...S.mergedInMate,
    repos: S.mergeWaitsSetup.repos,
    state: "merged",
    mergedAt: "2026-01-15T08:26:00.000Z",
  });
  const reader = { mateName: "Wren", userId: "dana", person: (id: string) => id };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
    canViewBase: true,
    conflictCount: 0,
    mateName: reader.mateName,
    nameOf: reader.person,
    now: Date.parse("2026-01-15T08:30:00Z"),
    clock: TEST_CLOCK,
    parts: [],
    viewerId: reader.userId,
  });
  expect({
    cell: changeStandingLine(change, { ...reader, clock: TEST_CLOCK })?.step.cell,
    speaks: sheet.speaks,
  }).toEqual({ cell: "S5", speaks: false });
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | if (cell === "M20") return sheet → if (cell === "M19") return sheet
it("MN-PUTLIVE-STOPPED: The sheet of a merged change whose Merge and put live stopped says why under its title; breaks: a person who asked to put it live opens the change and reads nothing but Merged", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const change = Schema.decodeUnknownSync(HqChange)({
    ...record,
    ...S.mergedInMate,
    work: {
      key: "c:25",
      title: "Postcards",
      state: "merged",
      stands: null,
      goal: { step: "stopped", tag: null, end: "needs_review" },
    },
    state: "merged",
    mergedAt: "2026-01-15T08:26:00.000Z",
  });
  const reader = { mateName: "Wren", userId: "dana", person: (id: string) => id };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
    canViewBase: true,
    conflictCount: 0,
    mateName: reader.mateName,
    nameOf: reader.person,
    now: Date.parse("2026-01-15T08:30:00Z"),
    clock: TEST_CLOCK,
    parts: [],
    viewerId: reader.userId,
  });
  expect([sheet.cell, sheet.speaks, sheet.body]).toEqual([
    "M20",
    true,
    "It didn’t go live by itself: its release waits for a person’s review.",
  ]);
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | changePastActor(version?.acceptedBy, reader) → changePastActor(authorId ?? undefined, reader)
it("MN338: The sheet credits the selected version's recorded acceptor after a hand-over and uses You only for that person; breaks: a version is credited to the current author or an unrecorded acceptor", () => {
  const { accepted } = changeNoticeLiterals;
  const version = accepted.acceptedVersion;
  const read = Schema.decodeSync(HqChange);
  const names: Readonly<Record<string, string>> = { lee: "Lee", dana: "Dana" };
  const verdict = (
    authorUserId: string | null,
    viewerId: string,
    acceptedVersion: NonNullable<HqChange["acceptedVersion"]>,
  ) => {
    const change = read({
      ...accepted,
      ...(viewerId === "lee" ? S.mergeableAutomatedMate : S.mergeableReader),
      authorUserId,
      acceptedVersion,
    });
    return changeSheetVerdict(
      change,
      changeReviewLook(change, undefined, authorUserId === viewerId),
      {
        canViewBase: true,
        conflictCount: 0,
        mateName: "Wren",
        nameOf: (id) => names[id],
        now: Date.parse("2026-01-15T08:30:00Z"),
        clock: TEST_CLOCK,
        parts: [],
        viewerId,
      },
    );
  };
  const acceptedByLee = { ...version, acceptedBy: "lee" };
  expect(verdict(null, "lee", acceptedByLee).body).toContain("You accepted this version");
  expect(verdict(null, "sam", acceptedByLee).body).toContain("Lee accepted this version");
  expect(verdict("dana", "dana", acceptedByLee).body).toContain("Lee accepted this version");
  expect(verdict("dana", "dana", version).body).not.toContain("accepted this version");
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | cell === "C10-not-yet" && firstAccept !== undefined → false
it("MN224: A sheet that offers Accept calls its work a draft and a blocked one opens its base", () => {
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const { base, number, title } = B.baseNotAccepted;
  const draft = {
    ...record,
    number,
    title,
    base,
    revision: { heads: versionHeads(acceptedVersion), text: "draft-text", state: "ready" },
  } as const;
  const blocked = { ...draft, ...S.blockedBaseNotAccepted };
  const blockedReader = { ...blocked, asks: false, may: [] };
  const cutover = { ...record, acceptedVersion, previewBuild: cutoverPreviewBuild };
  const baseLink = { appId: "app", number: 6 };
  const repairs = ["keep-base-work", "take-out-base-work", "drop"] as const;
  const rows = [
    {
      change: blocked,
      cell: "D8",
      author: true,
      baseVisible: true,
      heading: "Draft",
      work: undefined,
      presses: ["view-base", "drop"],
      opens: [baseLink],
    },
    {
      change: blockedReader,
      cell: "D8",
      author: false,
      baseVisible: true,
      heading: "Draft",
      work: undefined,
      presses: ["view-base"],
      opens: [baseLink],
    },
    {
      change: blockedReader,
      cell: "D8",
      author: false,
      baseVisible: false,
      heading: "Draft",
      work: undefined,
      presses: [],
      opens: [],
    },
    {
      change: { ...draft, ...S.blockedBaseDropped },
      cell: "D8",
      author: true,
      baseVisible: true,
      heading: "Draft",
      work: "draft",
      presses: repairs,
      opens: [],
    },
    {
      change: { ...record, number, title, base, ...S.baseDropped, acceptedVersion },
      cell: "C6c",
      author: true,
      baseVisible: true,
      heading: "Change",
      work: "change",
      presses: repairs,
      opens: [],
    },
    {
      change: { ...cutover, ...S.rebuildFailedAcceptAgain },
      cell: "C10-not-yet",
      author: true,
      baseVisible: false,
      heading: "Draft",
      work: "draft",
      presses: ["accept", "drop"],
      opens: [],
    },
    {
      change: { ...cutover, ...S.rebuildFailedReader },
      cell: "C10-not-yet",
      author: false,
      baseVisible: false,
      heading: "Change",
      work: "change",
      presses: [],
      opens: [],
    },
  ] as const;

  for (const row of rows) {
    const relatedChange = (number: number) =>
      row.baseVisible && number === B.layout.number ? B.layout : undefined;
    const look = changeReviewLook(row.change, undefined, row.author);
    const sheet = changeSheetVerdict(row.change, look, {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => "Dana",
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      relatedChange,
      viewerId: row.author ? "dana" : "sam",
    });
    expect(sheet.cell).toBe(row.cell);
    expect(sheet.kindLabel, row.cell).toBe(row.heading);
    expect(sheet.body.match(/\b(?:draft|change)\b/u)?.[0], row.cell).toBe(row.work);
    expect([
      ...sheet.basePresses.map(({ press }) => press.kind),
      ...sheet.writes.map(({ press }) => press),
    ]).toEqual(row.presses);

    const opened: ChangeLink[] = [];
    for (const { press } of sheet.basePresses) {
      if (press.kind !== "view-base") continue;
      actOnBasePress(row.change, press, {
        mate: "Wren",
        title: look.title,
        titleOf: (number) => relatedChange(number)?.title,
        view: (link) => opened.push(link),
        askMate: () => {
          throw new Error("Reviewing a base should only open its sheet");
        },
      });
    }
    expect(opened).toEqual(row.opens);
  }
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | firstAccept === "accept-merge" → firstAccept === "accept"
it("MN243: The work sheet's Accept under Now presses the first Accept HQ offers, and plain Accept reads Accept only where Accept and merge comes first; breaks: the Accept under Now and Accept only invert against HQ's order", () => {
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const draft = {
    ...record,
    revision: { heads: versionHeads(acceptedVersion), text: "draft-text", state: "ready" },
  } as const;
  const rows = [
    { answer: S.readyMergeFirst, first: "accept-merge", label: "Accept only" },
    { answer: S.readyAcceptFirst, first: "accept", label: "Accept" },
  ] as const;
  for (const { answer, first, label } of rows) {
    const change = { ...draft, ...answer };
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => "Dana",
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    });
    const accept = sheet.writes.find(({ press }) => press === "accept");
    expect([sheet.writes.map(({ press }) => press), sheet.firstAccept, accept?.label]).toEqual([
      answer.may,
      first,
      label,
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | return sheet({ body: "", notes: [PREVIEW_BUILD_MAY_FINISH] }); → return sheet({ body: PREVIEW_BUILD_MAY_FINISH });
it("MN-STOPNOTE: A stopped accept says in the sheet's notes, which its moment never hides, that a build already started may still finish; breaks: after Stop the sheet offers Accept again and holds back that the build goes on", () => {
  const change = { ...changeNoticeLiterals.accepted, ...S.readyStopped };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, false), {
    canViewBase: true,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: () => undefined,
    now: Date.parse(change.updatedAt),
    clock: TEST_CLOCK,
    parts: [],
  });
  expect(sheet.notes).toEqual(["A build already started may still finish."]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | draftSide?.kind === "ready" && draftSide.note === "could not build" → draftSide?.kind === "ready" && draftSide.note === "stopped"
it("MN-NOTCHECKED: The sheet of a Draft whose check could not be done gives HQ's reason, in words where HQ gives a code, also over an accepted version; breaks: a person accepts it again without knowing what did not answer", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...draft
  } = changeNoticeLiterals.accepted;
  const { reason: _reason, ...unsaid } = cutoverPreviewBuild;
  const notes = (reason: string | undefined, over: object = draft, standing: object = {}) => {
    const change = Schema.decodeUnknownSync(HqChange)({
      ...over,
      ...S.readyCouldNotBuild,
      standing: { ...S.readyCouldNotBuild.standing, ...standing },
      previewBuild: {
        ...unsaid,
        origin: "accept",
        state: "unavailable",
        ...(reason === undefined ? {} : { reason }),
      },
    });
    return changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    }).notes;
  };
  expect(notes("a Preview stage did not answer")).toEqual(["A Preview stage did not answer."]);
  expect(notes("not_taken")).toEqual(["Wren didn’t take it in two hours."]);
  expect(notes("no_report")).toEqual(["Wren stopped reporting."]);
  expect(notes(undefined)).toEqual([]);
  expect(
    notes("no_report", changeNoticeLiterals.accepted, { change: { kind: "newer-work" } }),
  ).toEqual(["Wren stopped reporting."]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts |     writes, →     writes: watching ? [] : writes,
it("MN244: A watcher gets the change presses HQ offers even when they cannot write in the conversation", () => {
  for (const [answer, expected] of [
    [S.mergeableOtherMerger, ["merge", "drop"]],
    [S.mergeableReader, []],
  ] as const) {
    const change = { ...changeNoticeLiterals.accepted, ...answer };
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, false), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(change.updatedAt),
      clock: TEST_CLOCK,
      parts: [],
      watching: true,
    });
    expect(sheet.writes.map(({ press }) => press)).toEqual(expected);
  }
});
