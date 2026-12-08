import { mateStandingRows } from "../SidebarProjectReview.logic";
import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CHANGE_KIT_STATES, ChangeKitState } from "~/design/reviewHarnessStates";
import { NOW } from "~/design/time.fixtures";
import { FixedNowContext } from "~/zerops/useNowMs";
import { keyRenewFailureWords, keyRenewOffer } from "../../../zerops/renewDeployKey.logic.ts";
import { operationFailureWords, type HqOperationStanding } from "@t3tools/client-runtime/data";
import { applicationLadder, carriedMoved, changePressWords } from "@t3tools/client-runtime/zerops";
import { draftSiteAct } from "@t3tools/client-runtime/zerops/work/processSteps";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { previewBuildParts } from "@t3tools/client-runtime/zerops/partLook";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";
import { changeWorkProcess } from "@t3tools/client-runtime/zerops/work/workCard";
import {
  changeNoticeLiterals,
  failedDraftTold,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
  reviewProduction,
  sheetFilesOpen,
  sheetFoldsOpen,
  stepAheadOfRead,
  stepPressWrite,
} from "./ZeropsChangeReview.logic.ts";
import { crewLandCommand, descriptionPicture, releaseChangeRows } from "./ZeropsReview.logic.ts";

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
  parts: [],
  viewerId: "dana",
};

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | mergeRoute: change.mergeRoute, → mergeRoute: undefined,
it("RV29: Review describes HQ T4 and T7 with the GitHub destination before there is a pull request", () => {
  const { accepted } = changeNoticeLiterals;
  const revision = { state: "ready", head: accepted.head, text: "described-draft" } as const;
  const draft = { ...accepted, ...standingLiterals.readyAcceptFirst, revision };
  const sheet = (change: HqChange) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), reviewContext);
  const internal = sheet(draft).writes;
  const github = sheet({ ...draft, mergeRoute: { via: "github" } }).writes;
  const automatic = sheet({ ...draft, ...standingLiterals.readyMergeFirst });
  expect(internal.map(({ press }) => press)).toEqual(["accept", "accept-merge", "drop"]);
  expect(internal.every(({ sentence }) => sentence !== undefined)).toBe(true);
  expect(github[0]?.sentence).toContain("GitHub");
  expect(github[0]?.sentence).not.toBe(internal[0]?.sentence);
  expect(github[0]?.write).toEqual(internal[0]?.write);
  expect(automatic.firstAccept).toBe("accept-merge");
  expect(automatic.writes.map(({ write }) => write)).toEqual([
    expect.objectContaining({ expectedHead: revision.head, wish: "merge" }),
    expect.objectContaining({ expectedHead: revision.head, wish: "change" }),
    expect.objectContaining({ kind: "close-reviewed-change" }),
  ]);
  expect(automatic.writes[1]?.sentence).not.toBe(internal[0]?.sentence);
  expect(automatic.writes[0]?.sentence).toBe(internal[1]?.sentence);
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | nameOf(action.write.userId) → nameOf(action.write.link.repo)
it("RV30: Review names the recipient of each merge ask, including when another person has already been asked", () => {
  const { accepted } = changeNoticeLiterals;
  const sheet = (change: HqChange) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), reviewContext);
  const change = {
    ...accepted,
    ...standingLiterals.mergeableAuthorMayAsk,
    mergeCandidates: ["ada", "sam"],
  };
  const asked = {
    ...change,
    ...standingLiterals.mergeableAuthorHasAsked,
    asked: { userId: "ada", at: accepted.updatedAt },
  };
  for (const [value, recipients] of [
    [change, ["ada", "sam"]],
    [asked, ["sam"]],
  ] as const) {
    const asks = sheet(value).writes.filter(({ press }) => press === "ask");
    expect(asks.map(({ write }) => write)).toEqual(
      recipients.map((userId) =>
        expect.objectContaining({ userId, expectedVersion: accepted.acceptedVersion.number }),
      ),
    );
    for (const [index, userId] of recipients.entries()) {
      expect(asks[index]?.label).toContain(reviewNames.get(userId)!);
      expect(asks[index]?.sentence).toContain(reviewNames.get(userId)!);
    }
  }
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | note === "accepted-by-rule" ? ACCEPTANCE_MODE_WORDS["accepted-by-rule"] : undefined → note === "accepted-by-rule" && change.authorUserId === null ? ACCEPTANCE_MODE_WORDS["accepted-by-rule"] : undefined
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | if (work?.state === "live") return → if (work?.state === "merged") return
it("RV27: Review names the live release HQ proves for the selected Work, and shows a pending release separately", () => {
  const change = changeNoticeLiterals.merged;
  const stands = { stage: true, release: null, reason: null, liveIn: null, since: null };
  const key = `c:${change.repo}:${change.number}`;
  expect(reviewProduction(undefined)).toBeUndefined();
  expect(reviewProduction({ key, title: "Work title", state: "merged", stands })).toBeUndefined();
  expect(
    reviewProduction({
      key,
      title: "Work title",
      state: "merged",
      stands: { ...stands, release: "pending" },
    }),
  ).toBe("release");
  expect(reviewProduction({ key, title: "Work title", state: "live", stands })).toBe("live");
  const previous = reviewProduction({
    key,
    title: "Work title",
    state: "live",
    stands: { ...stands, liveIn: "v0.1.0" },
  });
  expect(previous).toEqual({ liveTag: "v0.1.0" });
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
    canViewBase: false,
    conflictCount: 0,
    delivery: { production: previous },
    mateName: "Wren",
    nameOf: () => undefined,
    now: Date.parse(change.updatedAt),
    parts: [],
  });
  expect(verdict.body).toContain("v0.1.0");
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | return change.merge?.state === "merged" ? changePastActor(change.merge.by, reader) : undefined; → return change.merge?.state === "merged" ? undefined : undefined;
it("RV37: A merged change's sheet names the person HQ recorded merging it, as you for that person; breaks: a colleague's merge reads as anonymous once the conversation no longer has a line for it", () => {
  const change = changeNoticeLiterals.merged;
  const body = (viewerId: string) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), { ...reviewContext, viewerId })
      .body;
  expect(body("dana")).toContain("Ada K.");
  expect(body("ada")).toContain("you");
  expect(body("ada")).not.toContain("Ada K.");
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const canMerge = readerWords.isAuthor && mayMerge === true; → const canMerge = readerWords.isAuthor && mayMerge === false;
it("RV16: The sheet's body names who can merge a ready draft and whether the Mate was told of a failure", () => {
  const at = "2026-11-29T08:15:00Z";
  const head = "a".repeat(40);
  const base = {
    appId: "app",
    repo: "web",
    number: 7,
    branch: "colours",
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Colours",
    body: "Use the same palette in the web app and in email.",
    state: "open",
    head,
    mergedSha: null,
    landedHead: null,
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    mergeability: "clean",
    behind: false,
    comments: 0,
  } as const;
  const failed = {
    ...base,
    ...standingLiterals.failed,
    previewBuild: {
      id: "preview-3",
      repo: "web",
      number: 7,
      head,
      state: "failed",
      origin: "accept",
      at,
      parts: [
        {
          part: "web",
          setup: "web",
          stage: "web-wren.example.com",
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
    readonly mayMerge?: boolean;
    readonly body: string;
  }> = [
    {
      label: "ready, may merge",
      change: { ...base, ...standingLiterals.ready },
      mayMerge: true,
      body: "You can merge it once it passes.",
    },
    {
      label: "ready, limited to two named mergers",
      change: { ...base, ...standingLiterals.ready, mergeCandidates: ["ada", "sam"] },
      mayMerge: false,
      body: "Ada K. or Sam R. can merge it once it passes.",
    },
    {
      label: "ready, merger unnamed",
      change: { ...base, ...standingLiterals.ready },
      mayMerge: false,
      body: "A merger can merge it once it passes.",
    },
    {
      label: "ready on GitHub",
      change: { ...base, ...standingLiterals.readyAcceptFirst, mergeRoute: { via: "github" } },
      mayMerge: true,
      body: "",
    },
    {
      label: "failed, Mate told",
      change: { ...failed, ...failedDraftTold },
      body: "web · build failed: The colour check failed. This version did not become a change. Wren was told.",
    },
    {
      label: "failed, Mate not told",
      change: failed,
      body: "web · build failed: The colour check failed. This version did not become a change.",
    },
  ];
  const names = new Map([
    ["dana", "Dana"],
    ["ada", "Ada K."],
    ["sam", "Sam R."],
  ]);
  for (const { label, change, mayMerge, body } of rows) {
    const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      conflictCount: 2,
      mateName: "Wren",
      mayMerge,
      nameOf: (id) => names.get(id),
      now: Date.parse(at),
      parts: previewBuildParts(change.previewBuild),
      viewerId: "dana",
    });
    expect(verdict.body, label).toBe(body);
  }
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | body: `${newerWorkTitle(change.next, reader)}. You see → body: `${newerWorkTitle(undefined, reader)}. You see
it("RV25: An older Preview of newer work addresses the person HQ names as you when they read it", () => {
  const change = {
    ...changeNoticeLiterals.accepted,
    standing: standingLiterals.newerWorkReader.standing,
    next: { who: ["ada"], move: "review" },
  } as const satisfies HqChange;
  const look = changeReviewLook(change, change.acceptedVersion.number);
  const context = {
    canViewBase: false,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: (id: string) => (id === "ada" ? "Ada" : "Dana"),
    now: Date.parse(change.updatedAt),
    parts: [],
  };
  expect(changeSheetVerdict(change, look, { ...context, viewerId: "ada" }).body).toContain(
    "You have newer work",
  );
  expect(changeSheetVerdict(change, look, { ...context, viewerId: "dana" }).body).toContain(
    "Ada has newer work",
  );
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const notice = changeNoticeWords(look.row?.notice, mateName); → const notice = changeNoticeWords(undefined, mateName);
it("RV22: A conflict sheet shows HQ's waiting or taken notice and resumes offering Ask when the notice is released", () => {
  const mateName = "Wren";
  const { accepted } = changeNoticeLiterals;
  const verdicts = [
    standingLiterals.conflictWaiting,
    standingLiterals.conflictTold,
    standingLiterals.conflictAuthor,
    standingLiterals.conflictReader,
  ].map((answer) => {
    const change = { ...accepted, ...answer };
    return changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      conflictCount: 2,
      mateName,
      nameOf: () => undefined,
      now: Date.parse(accepted.updatedAt),
      parts: [],
      viewerId: "dana",
    });
  });
  const [waiting, taken, released, reader] = verdicts;
  expect(waiting?.body).toContain(mateName);
  expect(taken?.body).toContain(mateName);
  expect(waiting?.body).not.toBe(taken?.body);
  expect(released?.body).not.toContain(mateName);
  expect(reader?.body).not.toContain(mateName);
  expect(
    verdicts.map((verdict) => verdict.writes.some(({ press }) => press === "ask-mate")),
  ).toEqual([false, false, true, false]);
  expect(released?.writes.find(({ press }) => press === "ask-mate")).toMatchObject({
    label: expect.stringContaining(mateName),
    sentence: expect.stringContaining(mateName),
    write: {
      kind: "ask-mate",
      link: { appId: accepted.appId, repo: accepted.repo, number: accepted.number },
    },
  });
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | part.version !== undefined, → part.version !== undefined && part.number > change.number,
it("RV24: A rule-accepted change keeps its acceptance visible and names the replacement HQ observes even when its change number is lower", () => {
  const change = {
    ...changeNoticeLiterals.acceptedByRule,
    ...standingLiterals.mergeableOtherMerger,
    number: 2,
  };
  const current = {
    ...standingLiterals.previewVersion,
    repo: change.repo,
    number: change.number,
    version: change.acceptedVersion.number,
  };
  const next = { ...current, number: change.number - 1, version: 1 };
  const sheet = (value: HqChange, previews?: ReadonlyArray<HqPreview>) =>
    changeSheetVerdict(value, changeReviewLook(value, undefined), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(value.updatedAt),
      parts: [],
      previews,
    });
  expect(sheet(change).statusDetail).toBeDefined();
  expect(sheet(changeNoticeLiterals.accepted).statusDetail).toBeUndefined();
  expect(sheet(change).notes).toEqual([]);
  expect(sheet(change, [{ ...next, repo: "a-different-repo" }]).notes).toEqual([
    "This version is not on the Preview now.",
  ]);
  expect(sheet(change, [current, next]).notes).toEqual([]);
  expect(sheet(change, [next]).notes).toEqual([
    `This version is no longer on the Preview. Change #${next.number} is there now.`,
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | return [MAIN_MOVED_NOTE]; → return [];
it("RV17: A change ready to merge says each note HQ gives it on its own line; breaks: a merger merges a build made on an older main without being told", () => {
  const at = "2026-11-29T08:15:00Z";
  const head = "a".repeat(40);
  const base = {
    appId: "app",
    repo: "web",
    number: 7,
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Colours",
    body: "Use the same palette in the web app and in email.",
    state: "open",
    head,
    mergedSha: null,
    landedHead: null,
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    mergeability: "clean",
    behind: false,
    comments: 0,
  } as const;
  const pullRequest = (checks: "pending" | "failing" | "passing") =>
    ({ number: 358, url: "https://github.com/acme/web/pull/358", state: "open", checks }) as const;
  const main = "Main has changed since this was built.";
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
      label: "main moved, a merger",
      change: { ...base, ...standingLiterals.mergeableMainMoved },
      title: "Ready to merge",
      notes: [main],
    },
    {
      label: "every note, checks running",
      change: {
        ...base,
        ...standingLiterals.mergeableWithRule,
        pullRequest: pullRequest("pending"),
      },
      title: "Ready to merge",
      notes: [main, "GitHub's checks are running."],
    },
    {
      label: "every note, checks failed",
      change: {
        ...base,
        ...standingLiterals.mergeableWithRule,
        pullRequest: pullRequest("failing"),
      },
      title: "Ready to merge",
      notes: [main, "GitHub's checks failed."],
    },
    {
      label: "every note, checks passed",
      change: {
        ...base,
        ...standingLiterals.mergeableWithRule,
        pullRequest: pullRequest("passing"),
      },
      title: "Ready to merge",
      notes: [main],
    },
    {
      label: "main moved, a reader without merge",
      change: {
        ...base,
        ...standingLiterals.mergeableReader,
        standing: standingLiterals.mergeableMainMoved.standing,
      },
      title: "Checked",
      notes: [],
    },
  ];
  for (const { label, change: row, title, notes } of rows) {
    const change = {
      ...row,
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
      parts: [],
      viewerId: "ada",
      previews: [
        { kind: "version", repo: base.repo, part: "web", number: base.number, version: 1 },
      ],
    });
    expect({ title: verdict.title, notes: verdict.notes }, label).toEqual({ title, notes });
  }
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | chatWorking: firstAccept === undefined ? undefined : readerWords.chatWorking, → chatWorking: firstAccept !== "accept" ? undefined : readerWords.chatWorking,
it("RV18: Wherever the sheet offers an Accept press on a Draft whose chat works it says so once beside the press and changes nothing else it says or offers; breaks: a person accepts a Draft without being told its Mate is still working in its chat", () => {
  const at = "2026-11-29T08:15:00Z";
  const head = "a".repeat(40);
  const base = {
    appId: "app",
    repo: "web",
    number: 7,
    branch: "colours",
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Colours",
    body: "Use the same palette in the web app and in email.",
    state: "open",
    head,
    revision: { head, text: "draft-text", state: "ready" },
    mergedSha: null,
    landedHead: null,
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    mergeability: "clean",
    behind: false,
    comments: 0,
  } as const;
  const sentence =
    "Wren is still working in this draft's chat. Accept takes the version shown here; what it pushes later becomes the next version.";
  const verdictOf = (change: HqChange, viewerId: string, chatWorking: true | undefined) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      chatWorking,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(at),
      parts: [],
      viewerId,
    });
  const colleague = { ...standingLiterals.ready, asks: false, may: [] } as const;
  const rows = [
    ["ready", standingLiterals.ready, "dana", "accept", sentence],
    ["first version", standingLiterals.readyFirstVersion, "dana", "accept", sentence],
    ["built while working", standingLiterals.readyBuiltWhileWorking, "dana", "accept", sentence],
    ["after a failure", standingLiterals.readyAfterFailure, "dana", "accept", sentence],
    ["could not build", standingLiterals.readyCouldNotBuild, "dana", "accept", sentence],
    ["failed", standingLiterals.failed, "dana", "accept", sentence],
    ["newer work described", standingLiterals.newerWorkAuthor, "dana", "accept", sentence],
    ["rule stopped", standingLiterals.ruleStopped, "dana", "accept", sentence],
    ["accept and merge first", standingLiterals.readyMergeFirst, "dana", "accept-merge", sentence],
    ["a merger who may Accept", standingLiterals.ready, "ada", "accept", sentence],
    ["a colleague with no Accept", colleague, "ada", undefined, undefined],
    ["undescribed", standingLiterals.working, "dana", undefined, undefined],
  ] as const;
  for (const [label, answer, viewerId, press, expected] of rows) {
    const change: HqChange = { ...base, ...answer };
    const { chatWorking, ...withIt } = verdictOf(change, viewerId, true);
    const { chatWorking: resting, ...without } = verdictOf(change, viewerId, undefined);
    expect(withIt.firstAccept, label).toBe(press);
    expect(chatWorking, label).toBe(expected);
    expect(resting, label).toBeUndefined();
    expect(withIt, label).toEqual(without);
  }
});

const acceptingStageChange = (
  reason: "stage_lock" | "stage_unavailable",
  retryAt?: string,
): HqChange => {
  const at = "2026-11-30T08:15:00Z";
  return {
    appId: "app",
    repo: "web",
    number: 8,
    branch: "footer",
    mateProjectId: "p-wren",
    authorUserId: "dana",
    title: "Footer",
    body: "Use the shared footer.",
    state: "open",
    head: "a".repeat(40),
    revision: { head: "a".repeat(40), text: "draft-text", state: "ready" },
    mergedSha: null,
    landedHead: null,
    openedAt: at,
    updatedAt: at,
    mergedAt: null,
    closedAt: null,
    mergeability: "clean",
    behind: false,
    comments: 0,
    ...standingLiterals.acceptingStage,
    previewBuild: {
      id: "build-stage",
      repo: "web",
      number: 8,
      head: "a".repeat(40),
      origin: "accept",
      state: "queued",
      wait: "stage",
      reason,
      ...(retryAt === undefined ? {} : { retryAt }),
      at,
    },
  };
};

const mergeWaitsChange = (checks?: "pending"): HqChange => {
  const { previewBuild: _previewBuild, ...base } = acceptingStageChange("stage_lock");
  return {
    ...base,
    ...standingLiterals.mergeWaitsChecks,
    pullRequest: {
      number: 358,
      url: "https://github.com/example/site/pull/358",
      state: "open",
      ...(checks === undefined ? {} : { checks }),
    },
    mergeRoute: { via: "github" },
  };
};

// witness: packages/client-runtime/src/zerops/work/workStep.ts | taken: checks === "pending" → taken: true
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
    const [line] = mateStandingRows([{ ...change, hasHead: true }], reader);
    const verdict = changeSheetVerdict(change, look, {
      canViewBase: false,
      conflictCount: 0,
      mateName: reader.mateName,
      nameOf: reader.person,
      now: Date.parse("2026-11-30T08:15:00Z"),
      parts: [],
      viewerId: reader.userId,
    });

    expect([line?.words.statusDetail, verdict.statusDetail]).toEqual([expected, expected]);
    expect(line?.status.word.toLowerCase()).toBe(expected.toLowerCase());
  }
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | branch: change.branch, → branch: "main",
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
    branch: "mate/web-7",
    standing: { draft: null, change: { kind: "sending" as const, reason } },
  });
  expect(reviewGithubRecovery(sending("pending"), false)).toBeUndefined();
  expect(reviewGithubRecovery(sending("pending"), true)).toMatchObject({ branch: "main" });
  expect(reviewGithubRecovery(sending("diverged"), true)).toMatchObject({
    branch: "mate/web-7",
    prompt: expect.stringContaining(`change #${pending.number} in ${pending.repo}`),
  });
});

const renderChangeState = (id: string) =>
  renderToStaticMarkup(
    createElement(
      FixedNowContext,
      { value: NOW },
      createElement(ChangeKitState, { state: CHANGE_KIT_STATES.find((state) => state.id === id)! }),
    ),
  );

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const ladder = delivery?.ladder; → const ladder = undefined;
it("RV36: Merge describes HQ T9 and T10 including the rollout only when a Stage follows main", () => {
  const { accepted } = changeNoticeLiterals;
  const change = { ...accepted, ...standingLiterals.mergeableOtherMerger };
  const merge = (environments: ReadonlyArray<{ id: string; tier: "stage"; sources: string[] }>) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), {
      ...reviewContext,
      delivery: { production: undefined, ladder: applicationLadder({ environments }) },
    }).writes.find(({ press }) => press === "merge")?.sentence;
  const sentence = "Adds this change to main; Stage then builds it by itself.";
  expect(merge([{ id: "stage", tier: "stage", sources: ["main", "beta"] }])).toBe(sentence);
  expect(merge([{ id: "stage", tier: "stage", sources: ["beta"] }])).toBe(
    "Adds this change to main.",
  );
  expect(merge([])).toBe("Adds this change to main.");
  const markup = renderChangeState("B-mergeable");
  const descriptionId = markup.match(
    /<button\b[^>]*aria-describedby="([^"]+)"[^>]*>Merge<\/button>/u,
  )?.[1];
  expect(descriptionId).toBeDefined();
  expect(markup).toContain(`<span hidden="" id="${descriptionId}">${sentence}</span>`);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | return change.standing.draft?.kind === "accepting" && build?.origin === "accept" → return change.standing.draft?.kind === "ready" && build?.origin === "accept"
it("RV32: Accept and Try show their running check under Now, part by part, with Stop described by HQ T8; breaks: a person who pressed Accept is offered Accept again, or cannot tell what Stop will do", () => {
  for (const id of ["B-accepting", "B-rebuilding", "B-accepting-already-built"]) {
    const markup = renderChangeState(id);
    const stopId = markup.match(
      /<button\b[^>]*aria-describedby="([^"]+)"[^>]*>Stop<\/button>/u,
    )?.[1];
    expect(stopId, id).toBeDefined();
    expect(markup, id).toContain(
      `<span hidden="" id="${stopId}">${changePressWords("stop").sentence}</span>`,
    );
    expect(markup, id).not.toMatch(/<button\b[^>]*>Accept<\/button>/u);
  }
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const stage = changeStageDeployment(change, placement); → const stage = changeStageDeployment(change, {});
it("RV33: A merged sheet shows the matching Stage result and carries its refusal reason when reported; breaks: a merged change can look deployed when its Stage deploy failed", () => {
  const status = (id: string) =>
    renderChangeState(id).match(/<p\b[^>]*role="status"[^>]*>.*?<\/p>/gu) ?? [];
  expect(status("B-stage-failed-late")).toHaveLength(0);
  expect(status("B-merged-on-stage")).toHaveLength(1);
  expect(status("B-stage-failed")).toEqual([
    expect.stringContaining("The health check returned 503."),
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | .filter((action) => action.press !== "review") → .filter((action) => action.press !== "review" && action.press !== "rebuild")
it("RV34: Try is offered for the shown version whenever HQ offers it", () => {
  const { accepted } = changeNoticeLiterals;
  const mainMoved = { ...accepted, ...standingLiterals.mergeableMainMoved };
  const verdict = (change: HqChange) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), reviewContext);
  const offered = (change: HqChange) =>
    verdict(change).writes.find(({ press }) => press === "rebuild");
  const ordinary: HqChange = {
    ...accepted,
    ...standingLiterals.mergeableAuthor,
    may: mainMoved.may,
  };
  expect(offered(ordinary)?.press).toBe("rebuild");
  expect(offered({ ...mainMoved, may: ["review", "merge"] })).toBeUndefined();
  const [rebuild, merge] = verdict(mainMoved).writes;
  expect(rebuild).toMatchObject({
    press: "rebuild",
    sentence: expect.any(String),
    write: { kind: "rebuild-version", expectedVersion: accepted.acceptedVersion.number },
  });
  expect(merge).toMatchObject({
    press: "merge",
    sentence: expect.any(String),
    write: { kind: "merge-reviewed-change", expectedVersion: accepted.acceptedVersion.number },
  });
  expect(rebuild?.sentence).not.toBe(merge?.sentence);
  const waitingForMerge = { ...mainMoved, may: ["review", "rebuild"] } satisfies HqChange;
  expect(offered(waitingForMerge)).toBeDefined();
  expect(verdict(waitingForMerge).notes).toEqual(verdict(mainMoved).notes);
  expect(verdict(waitingForMerge).notes).toHaveLength(1);
  expect(offered({ ...accepted, ...standingLiterals.rebuildFailedAuthor })).toBeDefined();
  expect(offered({ ...accepted, ...standingLiterals.rebuildFailedReader })).toBeUndefined();
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.tsx | site: draftSiteAct(draftPress !== undefined, previewLinks.length > 0), → site: draftSiteAct(false, previewLinks.length > 0),
it("RV13: A review offers its Draft's site through a button inside Mate when the Draft serves; breaks: an openable Draft shows no site button or a dropped Draft still offers one.", () => {
  const draftPresses = (markup: string) =>
    markup.match(
      /<(?:a|button)\b[^>]*>(?:(?!<\/(?:a|button)>)[\s\S])*?Open the Draft&#x27;s site<\/(?:a|button)>/gu,
    ) ?? [];
  expect(draftPresses(renderChangeState("B-ready"))).toEqual([
    expect.stringMatching(/^<button\b/u),
  ]);
  expect(draftPresses(renderChangeState("B-dropped-draft"))).toEqual([]);
});

const hq = "https://hq.bakery.test";
const picturePath = "/api/apps/app-bakery/changes/web/12/attachments/pic-7";

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | return hqAddress !== undefined && parseAttachmentUrl(url.href, hqAddress) !== null → return parseAttachmentUrl(url.href, hqAddress ?? url.origin) !== null
it("RV2: A description picture is read as the person's only when it is a change's picture at the official HQ's own origin, and none is while the official HQ is unknown", () => {
  expect(descriptionPicture(picturePath, hq)).toEqual({ kind: "hq", url: `${hq}${picturePath}` });
  expect(descriptionPicture(`https://hq.bakery.test.evil.example${picturePath}`, hq).kind).toBe(
    "elsewhere",
  );
  expect(descriptionPicture(`${hq}/files/loaf.png`, hq).kind).toBe("elsewhere");

  expect(descriptionPicture(`${hq}${picturePath}`, undefined).kind).not.toBe("hq");
  expect(descriptionPicture(picturePath, undefined).kind).toBe("none");
});

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | const entry = change === null ? key : `${repository}#${String(change.number)}`; → const entry = change === null ? key : `#${String(change.number)}`;
it("RV3: A release's rows open each change in the repository it was compared in, change numbers being per repository", () => {
  const landed = (sha: string, number: number, title: string) => ({
    sha,
    subject: `${title} (#${String(number)})`,
    authorName: "Rye",
    at: "2026-11-19T10:00:00Z",
    change: { number, title, mateProjectId: "Z_RYE" },
  });
  const rows = releaseChangeRows({
    moved: [
      {
        repository: "web",
        services: ["web"],
        commits: [landed("a".repeat(40), 3, "Bigger loaves")],
        total: 1,
        truncated: false,
      },
      {
        repository: "api",
        services: ["api"],
        commits: [landed("b".repeat(40), 3, "Faster checkout")],
        total: 1,
        truncated: false,
      },
    ],
    marks: new Map(),
  });
  expect(rows.map((row) => row.change)).toEqual([
    { repository: "web", number: 3 },
    { repository: "api", number: 3 },
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | _tag: task.state === "working" || task.state === "rework" ? "landNow" : "land", → _tag: task.state === "working" ? "landNow" : "land",
it("RV4: Land now is pressed only for a crew task still working or sent back for rework; ready, in-review and waiting-on-you tasks are landed with land", () => {
  const tagOf = (state: string) => crewLandCommand({ id: `task-${state}`, state })._tag;
  expect(tagOf("working")).toBe("landNow");
  expect(tagOf("rework")).toBe("landNow");
  expect(tagOf("ready")).toBe("land");
  expect(tagOf("review")).toBe("land");
  expect(tagOf("waiting-on-you")).toBe("land");
  expect(crewLandCommand({ id: "task-7", state: "rework" }).taskId).toBe("task-7");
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

// witness: apps/web/src/zerops/renewDeployKey.logic.ts | if (failure.step !== "retire") return operationFailureWords(failure); → if (failure.step === "retire") return operationFailureWords(failure);
it("RV7: A renewal HQ ended at its retire step is told as a kept key whose previous token stays, with who deletes it by Zerops' code, and a stop at any other step in the operation's own words; breaks: a person whose renewal worked reads that it failed.", () => {
  const owner = { step: "retire", code: "ownerRoleRequired", at: "now", origin: "zerops" };
  const other = { ...owner, code: "other" };
  const key = { ...other, step: "key" };
  expect(keyRenewFailureWords(owner)).not.toBe(keyRenewFailureWords(other));
  expect(keyRenewFailureWords(owner)).not.toBe(operationFailureWords(owner));
  expect(keyRenewFailureWords(other)).not.toBe(operationFailureWords(other));
  expect(keyRenewFailureWords(key)).toBe(operationFailureWords(key));
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | if (hasDraft) return "open-draft-site"; → if (hasDraft || hasPreview) return "open-draft-site";
it("RV35: The Draft's site press is offered only for its own serving address, and work served only by Preview offers its site press; breaks: the Draft's site press names a Preview as a Draft.", () => {
  expect(draftSiteAct(true, true)).toBe("open-draft-site");
  expect(draftSiteAct(false, true)).toBe("open-site");
  expect(draftSiteAct(false, false)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | return { whatChanged: !facts.walking, files: facts.draft && !facts.walking }; → return { whatChanged: !facts.walking, files: facts.draft };
it("RV42: A lone Draft's sheet opens What changed and its Files, and while the sheet walks several Drafts both start closed; breaks: walking two Drafts buries each one's Now under its files", () => {
  expect(sheetFoldsOpen({ draft: true, walking: false })).toEqual({
    whatChanged: true,
    files: true,
  });
  expect(sheetFoldsOpen({ draft: true, walking: true })).toEqual({
    whatChanged: false,
    files: false,
  });
  expect(sheetFoldsOpen({ draft: false, walking: false })).toEqual({
    whatChanged: true,
    files: false,
  });
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts |       .filter((file) => file.deletions > 0) →       .filter((file) => file.deletions >= 0)
it("RV43: A wide change sheet opens the first two files that change lines of their own on their diff, and beside the conversation only the first file, only when opened from What changed; breaks: wide, the sheet opens a long new file's all-green diff instead of the edits to existing code", () => {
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts |   merge: "merge", →   merge: "rebuild",
it("RV44: A press of a change's steps runs HQ's pinned offer for its act, Merge its Merge, and a step of the reader's that HQ's Work gave before the sheet's read holds its offer waits while the change is read again; breaks: Merge pressed in the sheet does nothing", () => {
  const dana = { id: "u-dana", name: "Dana" };
  const checked = changeWorkProcess(
    { mate: { id: "m", name: "Wren", tint: "violet" }, owner: dana },
    {
      number: 7,
      work: "checked",
      accepted: { by: dana, at: "2026-11-29T08:15:00Z" },
      check: [{ name: "Preview", state: "done" }],
      merger: { kind: "person", person: dana },
    },
  );
  if (checked === null) throw new Error("no moment");
  const steps = processSteps(checked, { person: dana, now: 0, clock: (iso) => iso }).steps;
  const merge = { press: "merge", label: "Merge" } as const;
  const stop = { press: "stop", label: "Stop" } as const;
  expect(stepPressWrite("merge", [stop, merge], undefined)).toBe(merge);
  expect(stepPressWrite("open-site", [stop, merge], undefined)).toBeUndefined();
  // Read before the Accept: no Merge to run yet, so the step waits for the change read again.
  expect(stepPressWrite("merge", [stop], undefined)).toBeUndefined();
  expect([
    stepAheadOfRead(steps, [stop], undefined),
    stepAheadOfRead(steps, [merge], undefined),
  ]).toEqual([true, false]);
});

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | : (input.titles?.get(entry) ?? change.title), → : (input.titles?.get(entry) ?? `#${String(change.number)}`),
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
    [{ repository: "web", number: 4 }, "Bigger loaves"],
    [{ repository: "api", number: 2 }, "Faster checkout"],
  ]);
});
