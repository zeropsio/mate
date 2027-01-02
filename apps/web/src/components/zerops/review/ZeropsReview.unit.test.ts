import { now, withHandOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import { expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { stateElement } from "~/design/mount";
import reviewFlow from "~/design/review.flow";
import { keyRenewFailureWords, keyRenewOffer } from "../../../zerops/renewDeployKey.logic.ts";
import { operationFailureWords, type HqOperationStanding } from "@t3tools/client-runtime/data";
import { carriedMoved, changePressWords, changeStandingLine } from "@t3tools/client-runtime/zerops";
import type { ProcessAct, ProcessStepView } from "@t3tools/client-runtime/zerops/work/processSteps";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { previewBuildParts } from "@t3tools/client-runtime/zerops/partLook";
import {
  changeNoticeLiterals,
  failedDraftTold,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { CrewTask } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
} from "@t3tools/client-runtime/zerops/work/changeSheetWords";
import { sheetFootPresses } from "@t3tools/client-runtime/zerops/work/actPresses";
import { crewAcceptWaits } from "@t3tools/client-runtime/zerops/crew/builderWork";
import { reviewCrewTask } from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";
import { crewShownReview, crewTaskSheetVerdict } from "~/zerops/useCrewTaskSheet";
import { changeReadReason } from "../../../zerops/changeRead.ts";
import { sendBackNote, sheetFilesOpen, sheetFoldsOpen } from "./ZeropsChangeReview.logic.ts";
import {
  crewLandCommand,
  releaseChangeRows,
  releaseSheetRows,
  reviewDescription,
} from "./ZeropsReview.logic.ts";
import { descriptionPicture } from "~/zerops/useProjectedHqPicture";

/** A sheet reader's clock in tests: the UTC hour and minute. */
const TEST_CLOCK = (iso: string): string => iso.slice(11, 16);

const reviewNames = new Map([
  ["dana", "Dana"],
  ["ada", "Ada K."],
  ["sam", "Sam R."],
]);
const reviewContext = {
  canViewBase: false,
  conflictCount: 0,
  mateName: "Wren",
  nameOf: (userId: string) => reviewNames.get(userId),
  now: Date.parse("2026-11-29T08:15:00Z"),
  clock: TEST_CLOCK,
  parts: [],
  viewerId: "dana",
};

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | github: changeUsesGithub(change), → github: false,
it("RV29: Review describes HQ T4 and T7 with the GitHub destination before there is a pull request", () => {
  const { accepted } = changeNoticeLiterals;
  const heads = { web: accepted.repos[0]!.head! };
  const revision = { state: "ready", heads, text: "described-draft" } as const;
  const draft = { ...accepted, ...standingLiterals.readyAcceptFirst, revision };
  const sheet = (change: HqChange) =>
    changeSheetVerdict(withHandOffers(change), changeReviewLook(change, undefined), reviewContext);
  const internal = sheet(draft).writes;
  const github = sheet({
    ...draft,
    repos: draft.repos.map((repo) => ({ ...repo, mergeRoute: { via: "github" as const } })),
  }).writes;
  const automatic = sheet({ ...draft, ...standingLiterals.readyMergeFirst });
  expect(internal.map(({ press }) => press)).toEqual(["accept", "accept-merge", "drop"]);
  expect(internal.every(({ sentence }) => sentence !== undefined)).toBe(true);
  expect(github[0]?.sentence).toContain("GitHub");
  expect(github[0]?.sentence).not.toBe(internal[0]?.sentence);
  expect(github[0]?.write).toEqual(internal[0]?.write);
  expect(automatic.firstAccept).toBe("accept-merge");
  expect(automatic.writes.map(({ write }) => write)).toEqual([
    expect.objectContaining({ basis: "accept-merge", wish: "merge" }),
    expect.objectContaining({ basis: "accept", wish: "change" }),
    expect.objectContaining({ kind: "close-reviewed-change" }),
  ]);
  expect(automatic.writes[1]?.sentence).not.toBe(internal[0]?.sentence);
  expect(automatic.writes[0]?.sentence).toBe(internal[1]?.sentence);
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | action.press !== "ask" && action.press !== "take-back" → action.press !== "take-back"
it("RV30: Review leaves asking for the merge to its card and says who asked whom, without the general wait; breaks: two places ask for one merge, or the sheet says it waits for a merger while somebody is asked", () => {
  const { accepted } = changeNoticeLiterals;
  const sheet = (change: HqChange) => {
    const offered = withHandOffers(change);
    const said = {
      ...offered.said,
      now: { ...offered.said.now, word: change.mergeAsks ? "asked-by-you" : "mergeable-others" },
      facts: { side: "change", ...(change.mergeAsks?.[0] && { by: change.mergeAsks[0].userId }) },
    };
    return changeSheetVerdict(
      { ...offered, said },
      changeReviewLook(change, undefined),
      reviewContext,
    );
  };
  const change = {
    ...accepted,
    ...standingLiterals.mergeableAuthorMayAsk,
    mergeCandidates: ["ada", "sam"],
  };
  const asked = {
    ...change,
    ...standingLiterals.mergeableAuthorHasAsked,
    mergeAsks: [
      { userId: change.mergeCandidates[0]!, by: reviewContext.viewerId, at: accepted.updatedAt },
    ],
  };
  for (const value of [change, asked]) {
    expect(sheet(value).writes.map(({ press }) => press)).toEqual(["drop"]);
    expect(JSON.stringify(sheet(value))).not.toContain("Waits for a merger");
  }
  expect(sheet(asked)).toMatchObject({
    title: `waits for ${reviewNames.get(change.mergeCandidates[0]!)!}`,
    body: "",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | change.acceptedVersion?.byRule && { → false && {
it("RV31: Review credits a rule acceptance to the rule for every reader; breaks: a rule acceptance is attributed to the current author or loses its rule label", () => {
  const value = changeNoticeLiterals.acceptedByRule;
  const { authorUserId: _unread, ...unknownAuthor } = value;
  const verdict = (change: HqChange, viewerId: string) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), {
      ...reviewContext,
      viewerId,
    });
  const label = verdict({ ...value, authorUserId: null }, "ada").statusDetail;
  expect(label).toBe("Accepted by rule");
  for (const [change, viewer] of [
    [value, "dana"],
    [value, "ada"],
    [unknownAuthor, "ada"],
  ] as const) {
    const sheet = verdict(change, viewer);
    expect(sheet.statusDetail).toBe(label);
    expect(sheet.body).not.toContain("accepted this version");
  }
  expect(verdict(changeNoticeLiterals.accepted, "ada").statusDetail).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | return actor ? say(`Merged by ${actor}${date}`.replace(/\.$/u, "") + ".") : says; → return says;
it("RV37: A merged change's sheet names the person HQ recorded merging it, as you for that person; breaks: a colleague's merge reads as anonymous once the conversation no longer has a line for it", () => {
  const change = changeNoticeLiterals.merged;
  const body = (viewerId: string) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), { ...reviewContext, viewerId })
      .body;
  expect(body("dana")).toContain("Ada K.");
  expect(body("ada")).toContain("you");
  expect(body("ada")).not.toContain("Ada K.");
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "failed-mate": → case "failed-none":
it("RV16: The sheet's body says whether the Mate was told of a failure", () => {
  const at = "2026-11-29T08:15:00Z";
  const head = "a".repeat(40);
  const base = {
    appId: "app",
    repos: [
      {
        repo: "web",
        head,
        mergedSha: null,
        landedHead: null,
        mergeability: "clean",
        behind: false,
      },
    ],
    number: 7,
    branch: "colours",
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Colours",
    body: "Use the same palette in the web app and in email.",
    state: "open",
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    comments: 0,
  } as const;
  const failed = {
    ...base,
    ...standingLiterals.failed,
    previewBuild: {
      id: "preview-3",
      check: { says: { ...now, word: "failed" }, reason: "build", done: null, total: null },
      number: 7,
      repos: [{ repo: "web", head }],
      state: "failed",
      origin: "accept",
      at,
      parts: [
        {
          repo: "web",
          part: "web",
          setup: "web",
          role: "changed",
          outcome: "failed",
          phase: "build",
          reason: "The colour check failed",
        },
      ],
    },
  } as const satisfies HqChange;
  const rows: ReadonlyArray<{
    readonly label: string;
    readonly change: HqChange;
    readonly title: string;
    readonly body: string;
  }> = [
    {
      label: "failed, Mate told",
      change: { ...failed, ...failedDraftTold },
      title: "Wren is fixing it",
      body: "web didn’t build.",
    },
    {
      label: "failed, Mate not told",
      change: failed,
      title: "web didn’t build",
      body: "",
    },
  ];
  const names = new Map([["dana", "Dana"]]);
  for (const { label, change, title, body } of rows) {
    const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      conflictCount: 2,
      mateName: "Wren",
      nameOf: (id) => names.get(id),
      now: Date.parse(at),
      clock: TEST_CLOCK,
      parts: previewBuildParts(change.previewBuild),
      viewerId: "dana",
    });
    expect(verdict, label).toMatchObject({ title, body });
    expect(verdict.notes).toContain("Build failed: The colour check failed.");
  }
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | check.cause && display.label === check.cause ? check.cause : undefined → undefined
it("RV-SAIDONCE: A sheet whose title says which tests failed says it nowhere else; breaks: the title reads 12 tests failed and a note under it Build failed: 12 tests failed", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...base
  } = changeNoticeLiterals.accepted;
  const at = "2026-11-29T08:15:00Z";
  const change = {
    ...base,
    ...standingLiterals.failed,
    next: { who: ["dana"], move: "accept" },
    previewBuild: {
      id: "preview-3",
      check: { says: { ...now, word: "failed" }, reason: "build", done: null, total: null },
      number: 7,
      repos: [{ repo: "web", head: "b".repeat(40) }],
      state: "failed",
      origin: "accept",
      at,
      parts: [
        {
          repo: "web",
          part: "web",
          setup: "web",
          role: "changed",
          outcome: "failed",
          phase: "build",
          reason: "12 tests failed",
        },
      ],
    },
  } as const satisfies HqChange;
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
    canViewBase: false,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: () => "Dana",
    now: Date.parse(at),
    clock: TEST_CLOCK,
    parts: previewBuildParts(change.previewBuild),
    viewerId: "dana",
  });
  expect(verdict.title).toBe("12 tests failed");
  expect([verdict.body, ...verdict.notes].join(" ")).not.toContain("12 tests failed");
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "failed-mate": → case "unknown-repair":
it("RV-KEPTFAIL: A Draft whose check failed on a clash with main, under the Accept HQ keeps for its fix, says the clash in the person's words and that the Accept holds, never that the version wasn't accepted; breaks: the sheet denies the Accept its steps show, or says git's merge conflict", () => {
  const at = "2026-11-29T08:15:00Z";
  const head = "b".repeat(40);
  const change = {
    appId: "app",
    repos: [
      {
        repo: "web",
        head,
        mergedSha: null,
        landedHead: null,
        mergeability: "clean",
        behind: false,
      },
    ],
    number: 55,
    branch: "greeting",
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Greeting",
    body: "Greet by name.",
    state: "open",
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    comments: 0,
    ...failedDraftTold,
    work: { key: "c:55", title: "Greeting", state: "checked", stands: null },
    previewBuild: {
      id: "preview-9",
      check: { says: { ...now, word: "clash" }, reason: "merge_conflict", done: null, total: null },
      number: 55,
      repos: [{ repo: "web", head }],
      state: "failed",
      origin: "accept",
      at,
      parts: [
        {
          repo: "web",
          part: "web",
          setup: "web",
          role: "changed",
          outcome: "failed",
          phase: "build",
          reason: "merge conflict: src/server.js",
        },
      ],
    },
  } as const satisfies HqChange;
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
    canViewBase: false,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: () => "Dana",
    now: Date.parse(at),
    clock: TEST_CLOCK,
    parts: previewBuildParts(change.previewBuild),
    viewerId: "dana",
  });
  expect(verdict.notes?.join(" ")).toContain("server.js");
  expect(verdict.title).toBe("Wren is fixing it");
  expect(`${verdict.title} ${verdict.body}`).not.toMatch(/accepted|merge conflict/u);
});
// witness: packages/client-runtime/src/zerops/changeWords.ts | "A newer version waits." → "Ready."
it("RV25: An older Preview directs each reader to the newer version", () => {
  const change = {
    ...changeNoticeLiterals.accepted,
    ...standingLiterals.newerWorkReader,
    next: { who: ["ada"], move: "review" },
  } as const satisfies HqChange;
  const look = changeReviewLook(change, change.acceptedVersion.number);
  const context = {
    canViewBase: false,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: (id: string) => (id === "ada" ? "Ada" : "Dana"),
    now: Date.parse(change.updatedAt),
    clock: TEST_CLOCK,
    parts: [],
  };
  expect(changeSheetVerdict(change, look, { ...context, viewerId: "ada" }).body).toContain(
    "A newer version waits",
  );
  expect(changeSheetVerdict(change, look, { ...context, viewerId: "dana" }).body).toContain(
    "A newer version waits",
  );
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "clash-asks": → case "clash-none":
it("RV22: A conflict sheet names the Mate while HQ's notice waits or was taken, and not once it is released, and a failed build's sheet says the Mate was told", () => {
  const mateName = "Wren";
  const { accepted } = changeNoticeLiterals;
  const verdicts = [
    {
      ...standingLiterals.conflictWaiting,
      said: { ...standingLiterals.conflictWaiting.said, now: { ...now, word: "clash-asks" } },
    },
    standingLiterals.conflictTold,
    standingLiterals.conflictAuthor,
    standingLiterals.conflictReader,
    failedDraftTold,
  ].map((answer) => {
    const change = { ...accepted, ...answer };
    return changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      conflictCount: 2,
      mateName,
      nameOf: () => undefined,
      now: Date.parse(accepted.updatedAt),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    });
  });
  const [waiting, taken, released, reader, failed] = verdicts.map(
    ({ title, body }) => `${title}. ${body}`,
  );
  expect(waiting).toContain(mateName);
  expect(taken).toContain(mateName);
  expect(waiting).not.toBe(taken);
  expect(released).not.toContain(mateName);
  expect(reader).not.toContain(mateName);
  expect(failed).toContain(`${mateName} is fixing it`);
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | if (version === undefined || latest === 0 || latest === version) return undefined; → if (version === undefined || latest === 0) return undefined;
it("RV47: An earlier Accepted version the sheet shows names the version its change's preview runs instead, the latest one shown adds no note, and one whose preview newer work stopped says it is not on the Preview now; breaks: the sheet tells a reader an old version runs on the Preview", () => {
  const change = {
    ...changeNoticeLiterals.acceptedByRule,
    ...standingLiterals.mergeableOtherMerger,
    open: { slot: "preview", address: "https://webc1.example.test", state: "running" },
    copyAt: "preview",
  } as const;
  const latest = change.acceptedVersion.number;
  const older = { ...change, acceptedVersion: { ...change.acceptedVersion, number: latest - 1 } };
  const sheet = (value: HqChange & { readonly copyAt?: "draft" | "preview" }) =>
    changeSheetVerdict(value, changeReviewLook(value, value.acceptedVersion?.number), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(value.updatedAt),
      clock: TEST_CLOCK,
      parts: [],
    });
  const { title, acceptedAt } = change.acceptedVersion;
  const heads = Object.fromEntries(
    change.acceptedVersion.repos.map((repo) => [repo.repo, repo.head]),
  );
  const versions = [{ number: latest, title, acceptedAt, heads }];
  expect(sheet({ ...older, versions }).notes).toEqual([
    `This version is no longer on the Preview. Version ${latest} is there now.`,
  ]);
  expect(sheet({ ...change, versions }).notes).toEqual([]);
  const devOpen = {
    slot: "dev",
    address: "https://webpool-2.example.test",
    state: "running",
  } as const;
  expect(sheet({ ...older, versions, open: devOpen, copyAt: "draft" }).notes).toEqual([
    "This version is not on the Preview now.",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | if (beside) notes.push(beside.line); → if (false) notes.push(beside.line);
it("RV17: A change ready to merge says HQ's checks state note on its own line; breaks: a merger merges past GitHub's failing checks without being told", () => {
  const at = "2026-11-29T08:15:00Z";
  const head = "a".repeat(40);
  const base = {
    appId: "app",
    repos: [
      {
        repo: "web",
        head,
        mergedSha: null,
        landedHead: null,
        mergeability: "clean",
        behind: false,
      },
    ],
    number: 7,
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Colours",
    body: "Use the same palette in the web app and in email.",
    state: "open",
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    comments: 0,
  } as const;
  const pullRequest = (checks: "pending" | "failing" | "passing") =>
    ({ number: 358, url: "https://github.com/acme/web/pull/358", state: "open", checks }) as const;
  const rows: ReadonlyArray<{
    readonly label: string;
    readonly change: HqChange;
    readonly title: string;
    readonly notes: ReadonlyArray<string>;
  }> = [
    {
      label: "no notes",
      change: { ...base, ...standingLiterals.mergeableOtherMerger },
      title: "Ready to merge",
      notes: [],
    },
    {
      label: "every note, checks running",
      change: {
        ...base,
        ...standingLiterals.mergeableWithRule,
        repos: base.repos.map((repo) => ({ ...repo, pullRequest: pullRequest("pending") })),
        said: {
          ...standingLiterals.mergeableWithRule.said,
          beside: {
            ...now,
            word: "github-optional",
            line: "An optional GitHub check is still running.",
          },
          besideFacts: { side: "change" },
        },
      },
      title: "Ready to merge",
      notes: ["An optional GitHub check is still running."],
    },
    {
      label: "every note, checks failed",
      change: {
        ...base,
        ...standingLiterals.mergeableWithRule,
        repos: base.repos.map((repo) => ({ ...repo, pullRequest: pullRequest("failing") })),
        said: {
          ...standingLiterals.mergeableWithRule.said,
          beside: { ...now, word: "github-optional", line: "An optional GitHub check failed." },
          besideFacts: { side: "change" },
        },
      },
      title: "Ready to merge",
      notes: ["An optional GitHub check failed."],
    },
    {
      label: "every note, checks passed",
      change: {
        ...base,
        ...standingLiterals.mergeableWithRule,
        repos: base.repos.map((repo) => ({ ...repo, pullRequest: pullRequest("passing") })),
      },
      title: "Ready to merge",
      notes: [],
    },
  ];
  for (const { label, change: row, title, notes } of rows) {
    const change = {
      ...row,
      open: { slot: "preview", address: "https://webc7.example.test", state: "running" } as const,
      copyAt: "preview" as const,
      acceptedVersion: {
        ...changeNoticeLiterals.accepted.acceptedVersion,
        number: 1,
        title: "Colours",
        head,
        acceptedAt: at,
      },
    };
    const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(at),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "ada",
    });
    expect({ title: verdict.title, notes: verdict.notes }, label).toEqual({ title, notes });
  }
});

const footerChange = (): HqChange => {
  const at = "2026-11-30T08:15:00Z";
  return {
    appId: "app",
    repos: [
      {
        repo: "web",
        head: "a".repeat(40),
        mergedSha: null,
        landedHead: null,
        mergeability: "clean",
        behind: false,
      },
    ],
    number: 8,
    branch: "footer",
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Footer",
    body: "Use the shared footer.",
    state: "open",
    revision: { heads: { web: "a".repeat(40) }, text: "draft-text", state: "ready" },
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    comments: 0,
    ...standingLiterals.acceptingOffline,
  };
};

const mergeWaitsChange = (checks?: "pending"): HqChange => {
  const base = footerChange();
  return {
    ...base,
    ...standingLiterals.mergeWaitsChecks,
    said: {
      ...standingLiterals.mergeWaitsChecks.said,
      now: {
        ...now,
        word: "github-checks",
        label: checks ? "GitHub checks running" : "Waits for GitHub checks",
      },
    },
    repos: base.repos.map((repo) => ({
      ...repo,
      pullRequest: {
        number: 358,
        url: "https://github.com/example/site/pull/358",
        state: "open",
        ...(checks === undefined ? {} : { checks }),
      },
      mergeRoute: { via: "github" },
    })),
  };
};

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | title: display.label, → title: display.line,
it("RV21: The strip and sheet share whether merge waits on checks still running or checks GitHub has not reported; breaks: the two surfaces contradict each other before the first checks read", () => {
  for (const [checks, expected] of [
    ["pending", "GitHub checks running"],
    [undefined, "Waits for GitHub checks"],
  ] as const) {
    const change = mergeWaitsChange(checks);
    const look = changeReviewLook(change, undefined);
    const reader = {
      mateName: "Wren",
      userId: "dana",
      person: () => undefined,
      clock: (iso: string) => iso.slice(11, 16),
    };
    const { acceptedVersion: _version, ...listed } = change;
    const line = changeStandingLine(
      {
        ...listed,
        repos: change.repos.map(({ repo, pullRequest }) => ({
          repo,
          hasHead: true,
          ...(pullRequest === undefined ? {} : { pullRequest }),
        })),
      },
      reader,
    );
    const verdict = changeSheetVerdict(change, look, {
      canViewBase: false,
      conflictCount: 0,
      mateName: reader.mateName,
      nameOf: reader.person,
      now: Date.parse("2026-11-30T08:15:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: reader.userId,
    });

    expect(verdict.title).toBe(expected);
    expect(line?.status.word.toLowerCase()).toBe(expected.toLowerCase());
  }
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts |   if (change.mergedAt !== null) return mergedGithubCheck(change); →   if (change.mergedAt === "") return mergedGithubCheck(change);
it("RV-MERGEDCHECKS: A merged change's GitHub checks say how they last ended, one still running when it merged ended unfinished; breaks: a forced merge's sheet shows its checks running for ever", () => {
  const mergedWith = (checks?: "pending" | "passing" | "failing"): HqChange => {
    const { revision: _draft, ...change } = mergeWaitsChange();
    return {
      ...change,
      mergedAt: "2026-11-30T08:10:00Z",
      repos: change.repos.map((repo) => ({
        ...repo,
        pullRequest: {
          number: 358,
          url: "https://github.com/example/site/pull/358",
          state: "merged" as const,
          ...(checks === undefined ? {} : { checks }),
        },
      })),
    };
  };
  const look = changeReviewLook(mergedWith("pending"), undefined);
  expect(
    (["pending", "passing", "failing", undefined] as const).map((checks) => {
      const read = reviewGithubCheck(mergedWith(checks), look);
      return read === undefined ? undefined : [read.words, read.tone];
    }),
  ).toEqual([
    ["Not finished when it merged", "ended"],
    ["Passed", "quiet"],
    ["Failed", "failed"],
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | branch: change.branch, → branch: "main",
it("RV26: Review shows GitHub's aggregate on the accepted version, and sends main reconciliation and an outside branch push to their own targets", () => {
  const { revision: _draft, ...pending } = mergeWaitsChange("pending");
  const look = changeReviewLook(pending, undefined);
  expect(reviewGithubCheck(pending, look)).toEqual({
    required: true,
    words: "Running",
    tone: "busy",
  });
  expect(reviewGithubCheck(pending, { ...look, draft: true })).toBeUndefined();
  const missing = mergeWaitsChange(undefined);
  expect(reviewGithubCheck(missing, look)?.words).toBe("Waiting for GitHub");
  const sending = (reason: "pending" | "diverged") => ({
    ...pending,
    said:
      reason === "pending"
        ? standingLiterals.sendingPending.said
        : standingLiterals.sendingDiverged.said,
    branch: "mate/web-7",
    standing: { draft: null, change: { kind: "sending" as const, reason } },
  });
  expect(reviewGithubRecovery(sending("pending"), undefined)).toBeUndefined();
  expect(reviewGithubRecovery(sending("pending"), "web")).toMatchObject({ branch: "main" });
  expect(reviewGithubRecovery(sending("diverged"), "web")).toMatchObject({
    branch: "mate/web-7",
    prompt: expect.stringContaining(`change #${pending.number} in web`),
  });
});

const renderChangeState = (id: string) => renderToStaticMarkup(stateElement(reviewFlow, id));

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | const ladder = delivery?.ladder; → const ladder = undefined;
it("RV36: Merge describes HQ T9 and T10 including the rollout only when a Stage follows main", () => {
  const { accepted } = changeNoticeLiterals;
  const change = { ...accepted, ...standingLiterals.mergeableOtherMerger };
  const merge = (mainStages: ReadonlyArray<{ readonly id: string }>) =>
    changeSheetVerdict(withHandOffers(change), changeReviewLook(change, undefined), {
      ...reviewContext,
      delivery: { ladder: { mainStages } },
    }).writes.find(({ press }) => press === "merge")?.sentence;
  const sentence = "Adds this change to the merged code; Stage then builds it by itself.";
  expect(merge([{ id: "stage" }])).toBe(sentence);
  expect(merge([])).toBe("Adds this change to the merged code.");
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | active && order.includes("stop") → false
it("RV32: Accept and Try show their running check in the sheet's steps, part by part, with Stop described by HQ T8; breaks: a person who pressed Accept is offered Accept again, or cannot tell what Stop will do", () => {
  for (const id of ["B-accepting", "B-rebuilding"]) {
    const markup = renderChangeState(id);
    const stopId = markup.match(
      /<button\b[^>]*aria-describedby="([^"]+)"[^>]*>(?:<svg\b.*?<\/svg>)?Stop<\/button>/u,
    )?.[1];
    expect(stopId, id).toBeDefined();
    expect(markup, id).toContain(
      `<span hidden="" id="${stopId}">${changePressWords("stop").sentence}</span>`,
    );
    expect(markup, id).not.toMatch(/<button\b[^>]*>Accept<\/button>/u);
  }
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | changeStageDeployment(change, placement) → changeStageDeployment(change, {})
it("RV33: A merged sheet shows the matching Stage result and carries its refusal reason when reported; breaks: a merged change can look deployed when its Stage deploy failed", () => {
  const status = (id: string) =>
    renderChangeState(id).match(/<p\b[^>]*role="status"[^>]*>.*?<\/p>/gu) ?? [];
  expect(status("B-stage-failed-late")).toHaveLength(0);
  expect(status("B-merged-on-stage")).toHaveLength(1);
  expect(status("B-stage-failed")).toEqual([
    expect.stringContaining("The health check returned 503."),
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | action.press !== "ask" && action.press !== "take-back" → action.press !== "ask" && action.press !== "take-back" && action.press !== "rebuild"
it("RV34: Try is offered for the shown version whenever HQ offers it", () => {
  const { accepted } = changeNoticeLiterals;
  const mainMoved = { ...accepted, ...standingLiterals.mainMoved };
  const verdict = (change: HqChange) =>
    changeSheetVerdict(withHandOffers(change), changeReviewLook(change, undefined), reviewContext);
  const offered = (change: HqChange) =>
    verdict(change).writes.find(({ press }) => press === "rebuild");
  const ordinary: HqChange = {
    ...accepted,
    ...standingLiterals.mergeableAuthor,
    may: mainMoved.may,
  };
  expect(offered(ordinary)?.press).toBe("rebuild");
  expect(offered({ ...mainMoved, may: ["review", "drop"] })).toBeUndefined();
  expect(offered(mainMoved)).toMatchObject({
    press: "rebuild",
    sentence: expect.any(String),
    write: { kind: "rebuild-version", basis: "rebuild" },
  });
  expect(offered({ ...accepted, ...standingLiterals.rebuildFailedAuthor })).toBeDefined();
  expect(offered({ ...accepted, ...standingLiterals.rebuildFailedReader })).toBeUndefined();
});

const hq = "https://hq.bakery.test";
const picturePath = "/api/apps/app-bakery/changes/12/attachments/pic-7";

// witness: apps/web/src/zerops/useProjectedHqPicture.ts | return hqAddress !== undefined && parseAttachmentUrl(url.href, hqAddress) !== null → return parseAttachmentUrl(url.href, hqAddress ?? url.origin) !== null
it("RV2: A description picture is read as the person's only when it is a change's picture at the official HQ's own origin, and none is while the official HQ is unknown", () => {
  expect(descriptionPicture(picturePath, hq)).toEqual({ kind: "hq", url: `${hq}${picturePath}` });
  expect(descriptionPicture(`https://hq.bakery.test.evil.example${picturePath}`, hq).kind).toBe(
    "elsewhere",
  );
  expect(descriptionPicture(`${hq}/files/loaf.png`, hq).kind).toBe("elsewhere");

  expect(descriptionPicture(`${hq}${picturePath}`, undefined).kind).not.toBe("hq");
  expect(descriptionPicture(picturePath, undefined).kind).toBe("none");
});

// witness: apps/web/src/zerops/useCrewTaskSheet.ts | stage === "working" || stage === "rework" ? "landNow" : "land" → stage === "working" ? "landNow" : "land"
it("RV4: Land now is pressed only for a crew task still working or sent back for rework; ready, in-review and waiting-on-you tasks are landed with land", () => {
  const tagOf = (state: CrewTask["state"]) => crewLandCommand({ id: `task-${state}`, state })._tag;
  expect(tagOf("working")).toBe("landNow");
  expect(tagOf("rework")).toBe("landNow");
  expect(tagOf("ready")).toBe("land");
  expect(tagOf("review")).toBe("land");
  expect(tagOf("waiting-on-you")).toBe("land");
  expect(crewLandCommand({ id: "task-7", state: "rework" }).taskId).toBe("task-7");
});

// witness: apps/web/src/zerops/useCrewTaskSheet.ts | const seen = (read.kind === "unread" ? undefined : read.version) ?? drawn; → const seen = drawn;
it("RV-LANDSEEN: Add names the version of the change its person read, and with none read the version drawn; breaks: a piece rebuilt while its change stood open goes in on a press made for the older one", () => {
  const task = { id: "task-7", state: "ready", version: 2 } as const;
  const read = { kind: "read", files: [], truncated: false, version: 1 } as const;
  expect([
    crewLandCommand(task, read).version,
    crewLandCommand(task, { kind: "reading", version: 1 }).version,
    crewLandCommand(task, { kind: "failed", words: "No answer.", version: 1 }).version,
    crewLandCommand(task).version,
    "version" in crewLandCommand({ id: "task-7", state: "ready" }),
  ]).toEqual([1, 1, 1, 2, false]);
});

// witness: apps/web/src/zerops/useCrewTaskSheet.ts | (press.kind !== "refused" && JUDGED_STATES.has(stage) ? review : null) → (JUDGED_STATES.has(stage) ? review : null)
it("RV-REFUSEDSAID: A piece's sheet leads with its reviewer's verdict until a press on it is refused, whose reason and Accept then stand there; breaks: the press seems to do nothing and its button is gone until the sheet opens again", () => {
  const leads = (press: Parameters<typeof crewShownReview>[2]) =>
    crewShownReview("Rita accepted it", "review", press);
  expect([leads({ kind: "idle" }), leads({ kind: "refused", reason: "It changed." })]).toEqual([
    "Rita accepted it",
    null,
  ]);
});

// witness: apps/web/src/zerops/renewDeployKey.logic.ts | return mayKeep === false ? "none" : "start"; → return mayKeep !== true ? "none" : "start";
it("RV6: The renewal's press is a start for whoever HQ's keep rule admits or has not answered yet, Continue only for the maker of a renewal that waits, and none for a person the rule refuses or while another person's renewal waits; breaks: a Basic user who may renew gets no press, or a person HQ refuses gets one that fails.", () => {
  const failure = { step: "key", code: "refused", at: "now", origin: "zerops" };
  const waiting = {
    kind: "waiting",
    id: "op",
    continueBy: "maker",
    press: "Continue",
    why: "wait",
    line: "wait",
  } as const;
  const rows: ReadonlyArray<
    readonly [HqOperationStanding, boolean | undefined, "start" | "continue" | "none"]
  > = [
    [{ kind: "none" }, true, "start"],
    [{ kind: "none" }, undefined, "start"],
    [{ kind: "none" }, false, "none"],
    [{ kind: "failed", id: "op", failure }, true, "start"],
    [{ kind: "failed", id: "op", failure }, false, "none"],
    [{ kind: "going", id: "op" }, true, "start"],
    [{ kind: "needs", needs: "decision" }, true, "start"],
    [{ ...waiting, yours: true }, true, "continue"],
    [{ ...waiting, yours: true }, false, "continue"],
    [{ ...waiting, yours: true }, undefined, "continue"],
    [{ ...waiting, yours: false }, true, "none"],
  ];
  for (const [standing, mayKeep, answer] of rows)
    expect(keyRenewOffer(standing, mayKeep)).toBe(answer);
});

// witness: apps/web/src/zerops/renewDeployKey.logic.ts | if (failure.step !== "retire") return operationFailureWords(failure, "deploy_key"); → if (failure.step === "retire") return operationFailureWords(failure, "deploy_key");
it("RV7: A renewal HQ ended at its retire step is told as a kept key whose previous token stays, with who deletes it by Zerops' code, and a stop at any other step in the operation's own words; breaks: a person whose renewal worked reads that it failed.", () => {
  const owner = { step: "retire", code: "ownerRoleRequired", at: "now", origin: "zerops" };
  const other = { ...owner, code: "other" };
  const key = { ...other, step: "key" };
  expect(keyRenewFailureWords(owner)).not.toBe(keyRenewFailureWords(other));
  expect(keyRenewFailureWords(owner)).not.toBe(operationFailureWords(owner, "deploy_key"));
  expect(keyRenewFailureWords(other)).not.toBe(operationFailureWords(other, "deploy_key"));
  expect(keyRenewFailureWords(key)).toBe(operationFailureWords(key, "deploy_key"));
});

// witness: apps/web/src/zerops/changeRead.ts | return read.reason.trim() || "No answer right now."; → return undefined;
it("RV-READREASON: An unavailable change explains a refused or unanswered read separately from a missing change; breaks: a reader sees only Change unavailable when access could not be checked", () => {
  const unanswered = "Access could not be checked.";
  const refused = "You have no access to that project.";
  const cases = [
    [{ kind: "reading" }, undefined],
    [{ kind: "gone" }, "This change is gone, or you can no longer reach it."],
    [{ kind: "refused", reason: refused }, refused],
    [{ kind: "unavailable", reason: unanswered }, unanswered],
    [{ kind: "unavailable", reason: "" }, "No answer right now."],
  ] as const;
  for (const [read, why] of cases) expect(changeReadReason(read)).toBe(why);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts |       facts.draft && →       true &&
it("RV-FOLDS: A change's sheet opens its Description, and a Draft's Files while they are known and few; an accepted change's Files and a Draft's HQ recorded none start closed, and while it walks several changes both do; breaks: every accepted change opens its file list over its checks, or a change of three hundred files buries its checks and versions under them", () => {
  expect(
    [
      { draft: true, files: 20, walking: false },
      { draft: true, files: 2, walking: true },
      { draft: true, files: 300, walking: false },
      { draft: true, files: undefined, walking: false },
      { draft: false, files: 2, walking: false },
    ].map((facts) => sheetFoldsOpen(facts)),
  ).toEqual([
    { whatChanged: true, files: true },
    { whatChanged: false, files: false },
    { whatChanged: true, files: false },
    { whatChanged: true, files: false },
    { whatChanged: true, files: false },
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts |       .filter((file) => file.deletions > 0) →       .filter((file) => file.deletions >= 0)
it("RV43: A wide change sheet opens the first two files that change lines of their own on their diff, and beside the conversation only the first file, only when opened from its Description; breaks: wide, the sheet opens a long new file's all-green diff instead of the edits to existing code", () => {
  const files = [
    { path: "web/src/cart/GiftWrap.tsx", deletions: 0 },
    { path: "web/src/cart/Cart.tsx", deletions: 1 },
    { path: "api/src/orders/total.ts", deletions: 1 },
    { path: "api/src/orders/packingSlip.ts", deletions: 2 },
  ];
  expect([
    sheetFilesOpen({ wide: true, fromWhatChanged: false, files }),
    sheetFilesOpen({ wide: false, fromWhatChanged: true, files }),
    sheetFilesOpen({ wide: false, fromWhatChanged: false, files }),
  ]).toEqual([
    ["web/src/cart/Cart.tsx", "api/src/orders/total.ts"],
    ["web/src/cart/GiftWrap.tsx"],
    [],
  ]);
});

// witness: apps/web/src/zerops/useReleaseSheet.ts |   if (recorded === undefined) return input.offer; →   return input.offer;
it("RV-RECORDED: A release HQ recorded lists the changes HQ recorded for it, never what Work offers now, one the reader sent keeps the list it was sent with, and a release HQ has not recorded lists the offer; breaks: Release v0.1.0's sheet says What went out #8, #6 for a release that took #3, #4, #5, #7", () => {
  const offer = [
    {
      key: "c:8",
      title: "Gift cards",
      change: { number: 8 },
      mateProjectId: undefined,
      mergedAt: undefined,
      stage: "none" as const,
    },
    {
      key: "c:6",
      title: "Wishlist",
      change: { number: 6 },
      mateProjectId: undefined,
      mergedAt: undefined,
      stage: "none" as const,
    },
  ];
  const history = {
    ranges: [],
    changes: [3, 4, 5, 7].map((number) => ({ number, title: `Change ${String(number)}` })),
    commitCount: 4,
    outsideCommitCount: 0,
  };
  const releases = [{ tag: "v0.1.0", history }, { tag: "v0.0.9" }];
  const listed = (tag: string, submitted?: typeof offer) =>
    releaseSheetRows({
      tag,
      releases,
      known: [],
      repositories: undefined,
      submitted,
      offer,
    })?.map(({ change }) => change?.number);
  expect([
    listed("v0.1.0"),
    listed("v0.1.1"),
    listed("v0.0.9"),
    listed("v0.0.9", offer),
    listed("v0.1.0", offer),
  ]).toEqual([[3, 4, 5, 7], [8, 6], undefined, [8, 6], [8, 6]]);
});

// witness: apps/web/src/zerops/useReleaseSheet.ts | : (input.titles?.get(entry) ?? change.title), → : (input.titles?.get(entry) ?? `#${String(change.number)}`),
it("RV46: A roll back lists every change of the release Production goes back to by the Work title that release recorded, though no list of Work still holds it; breaks: an earlier release's changes come back as bare numbers", () => {
  const recorded = [
    { repo: "web", number: 4, title: "Bigger loaves" },
    { repo: "api", number: 2, title: "Faster checkout" },
  ];
  const rows = releaseChangeRows({
    moved: carriedMoved({
      changes: recorded,
      known: [],
      repositories: new Map([
        ["web", "web"],
        ["api", "api"],
      ]),
    }),
    marks: new Map(),
  });
  expect(rows.map(({ change, title }) => [change, title])).toEqual([
    [{ number: 4 }, "Bigger loaves"],
    [{ number: 2 }, "Faster checkout"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/actPresses.ts |       (facts.unmapped || (!PERSON_STEP_PRESSES.has(press) && !drawn.has(press))), →       (facts.unmapped || !PERSON_STEP_PRESSES.has(press)),
it("RV49: Under a change sheet's steps stands each of HQ's offers no step draws: no second Let it try again, and no Send back where a step asks the Draft's Mate, while a sheet that draws no steps keeps them all; breaks: the sheet offers one thing twice, Let it try again on its step and under it, or Ask Lark to fix it beside Send back", () => {
  const writes = ["accept", "try-again", "send-back", "rebuild", "drop"].map((press) => ({
    press,
  }));
  const step = (acts: ReadonlyArray<ProcessAct>): ProcessStepView => ({
    kind: "person",
    key: "accept",
    title: "Accept",
    act: "Accept",
    person: { id: "dana", name: "Dana" },
    tone: "attention",
    presses: [],
    quiet: acts.map((act) => ({ act, label: act, look: "quiet" as const })),
  });
  const foot = (steps: ReadonlyArray<ProcessStepView>, unmapped = false) =>
    sheetFootPresses(writes, { unmapped, steps }).map(({ press }) => press);
  expect([
    foot([step(["try-again", "ask-to-change"])]),
    foot([step(["try-again"])]),
    foot([], true),
  ]).toEqual([
    ["rebuild"],
    ["send-back", "rebuild"],
    ["accept", "try-again", "send-back", "rebuild"],
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts |   if (input.description !== undefined && input.description.trim() !== "") →   if (input.description !== undefined)
it("RV-UNDESCRIBED: A change whose Mate wrote no description, its body empty or blank in HQ's record, shows no Description section, and one it described shows its words; breaks: a merged setup change's sheet opens a Description with nothing under it", () => {
  expect([
    reviewDescription({ description: "", reading: false }),
    reviewDescription({ description: " \n", reading: false }),
    reviewDescription({ description: "Adds the mail key.", reading: false }),
  ]).toEqual([{ kind: "none" }, { kind: "none" }, { kind: "body", text: "Adds the mail key." }]);
});

// witness: apps/web/src/zerops/useCrewTaskSheet.ts | press.kind === "done" && task.accept !== undefined → press.kind === "done" && task.accept === undefined
it("RV-ACCEPTAGAIN: An index lock offers a fresh press", () => {
  const task = reviewCrewTask({
    version: 1,
    accept: { act: "land", version: 1, again: "index-lock" },
  });
  const verdict = crewTaskSheetVerdict({
    task,
    ownerName: task.owner,
    mateName: "the Mate",
    conflicts: [],
    press: { kind: "done" },
    pressedAt: { state: "ready", version: 1 },
    lock: null,
    acceptWaits: crewAcceptWaits(
      task,
      { crewmates: [], board: { tasks: [task] }, attention: [], run: null },
      new Set(),
      "the Mate",
    ),
  });
  expect(verdict.primary?.enabled).toBe(true);
  expect(verdict.waits).toBe("Another git step held the code. Press again.");
  expect(crewLandCommand(task, { kind: "failed", version: 0, words: "No answer." })).toEqual({
    _tag: "land",
    taskId: task.id,
    version: 0,
  });
});

// witness: apps/web/src/zerops/useCrewTaskSheet.ts | stage !== "blocked" ? model.verdict.why : null, → stage === "blocked" ? model.verdict.why : null,
it("RV-BRIEFFIRST: Only a piece nobody has begun is known by that alone, the word its sheet says beside its number while the brief stands open under it; one whose builder asks or builds says where it stands; breaks: a waiting piece opens on a box that says nothing is there, its brief folded under it", () => {
  const notBegun = (state: CrewTask["state"]) =>
    crewTaskSheetVerdict({
      task: reviewCrewTask({ state, accept: null, check: null, report: null, diffStat: null }),
      ownerName: "Juno",
      mateName: "Fen",
      conflicts: [],
      press: { kind: "idle" },
      pressedAt: undefined,
      lock: null,
      acceptWaits: null,
    }).notBegun;
  expect([notBegun("queued"), notBegun("blocked"), notBegun("working")]).toEqual([
    "Juno hasn't started it",
    null,
    null,
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | [...note].length → note.length
it("RV-NOTELENGTH: A Send back note is counted as HQ counts it, by characters and not by their halves, and a longer one says by how much; breaks: a pasted note loses its end without a word, or one HQ takes cannot be sent", () => {
  expect(sendBackNote("  Too dark. ")).toEqual({ note: "Too dark.", over: 0 });
  expect(sendBackNote("\u{1F600}".repeat(2000)).over).toBe(0);
  expect(sendBackNote("a".repeat(2003)).over).toBe(3);
  expect(sendBackNote("a".repeat(2003)).note).toHaveLength(2003);
});
