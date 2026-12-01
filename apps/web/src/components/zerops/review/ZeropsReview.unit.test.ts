import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CHANGE_KIT_STATES, ChangeKitState } from "~/design/reviewHarnessStates";
import { NOW } from "~/design/time.fixtures";
import { FixedNowContext } from "~/zerops/useNowMs";
import { keyRenewFailureWords, keyRenewOffer } from "../../../zerops/renewDeployKey.logic.ts";
import { operationFailureWords, type HqOperationStanding } from "@t3tools/client-runtime/data";
import {
  mateStandingRows,
  mateStandingStrip,
  stopPreviewSentence,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { previewBuildParts } from "@t3tools/client-runtime/zerops/partLook";
import {
  changeNoticeLiterals,
  failedDraftTold,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import type { MatePreview } from "../SidebarProjectSites.logic.ts";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
  reviewProduction,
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | if (!look.draft && look.version === undefined) return []; → if (look.version === undefined) return [];
it("RV28: Review opens the Preview of the draft or accepted version shown, including a build made while working", () => {
  const { accepted } = changeNoticeLiterals;
  const draft = {
    ...accepted,
    revision: { state: "ready", head: accepted.head, text: "described-draft" },
  } as const satisfies HqChange;
  const place = (observation: HqPreview, service: string, url?: string): MatePreview => ({
    kind: "preview",
    key: service,
    host: service,
    service,
    label: "Preview",
    why: undefined,
    observation,
    standing: { kind: "unknown" },
    url,
  });
  const work = { ...standingLiterals.previewWork, number: accepted.number };
  const version = {
    ...standingLiterals.previewVersion,
    number: accepted.number,
    version: accepted.acceptedVersion.number,
  };
  const workUrl = "https://work.example";
  const previewUrl = "https://preview.example";
  const sitesPreviews = [
    place(work, "work", workUrl),
    place(version, "preview", previewUrl),
    place({ ...work, repo: "other" }, "other-repo", "https://other.example"),
    place({ ...work, number: work.number + 1 }, "other-change", "https://other-change.example"),
    place({ ...version, version: version.version + 1 }, "newer", "https://newer.example"),
    place({ ...work, kind: "unpassed" }, "failed", "https://failed.example"),
    place(work, "private"),
  ];
  for (const standing of [
    standingLiterals.readyFirstVersion,
    standingLiterals.readyBuiltWhileWorking,
  ]) {
    const change = { ...draft, ...standing };
    const look = changeReviewLook(change, undefined);
    const early = changeSheetVerdict(change, look, reviewContext);
    const resolved = changeSheetVerdict(change, look, { ...reviewContext, sitesPreviews });
    expect(early.previewLinks).toEqual([]);
    expect(resolved.previewLinks).toEqual([{ service: "work", url: workUrl }]);
    expect(resolved.whySaid).toBe(true);
    expect(resolved.body).not.toBe(early.body);
  }
  const selected = changeReviewLook(draft, version.version);
  const resolved = changeSheetVerdict(draft, selected, { ...reviewContext, sitesPreviews });
  expect(resolved.previewLinks).toEqual([{ service: "preview", url: previewUrl }]);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const github = change.mergeRoute?.via === "github"; → const github = change.pullRequest !== undefined;
it("RV29: Review tells where each acceptance sends the offered revision before GitHub has a pull request", () => {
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
  expect(internal[0]?.summary).toContain(reviewContext.mateName);
  expect(github[0]?.summary).toBe(internal[0]?.summary);
  expect(internal[0]?.sentence).toContain(reviewContext.mateName);
  expect(github[0]?.sentence).not.toBe(internal[0]?.sentence);
  expect(github[0]?.write).toEqual(internal[0]?.write);
  expect(automatic.firstAccept).toBe("accept-merge");
  expect(automatic.writes.map(({ write }) => write)).toEqual([
    expect.objectContaining({ expectedHead: revision.head, wish: "merge" }),
    expect.objectContaining({ expectedHead: revision.head, wish: "change" }),
    expect.objectContaining({ kind: "close-reviewed-change" }),
  ]);
  expect(automatic.writes[1]?.summary).toBeUndefined();
  expect(automatic.writes[1]?.sentence).not.toBe(internal[0]?.sentence);
  expect(automatic.writes[0]?.sentence).toBe(internal[1]?.sentence);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | nameOf(action.write.userId) → nameOf(action.write.link.repo)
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
  const unread = { ...change, hasHead: true, mergeCandidates: ["unread-merger"] };
  const reader = {
    mateName: reviewContext.mateName,
    userId: reviewContext.viewerId,
    person: reviewContext.nameOf,
    clock: () => "08:15",
  };
  const strip = mateStandingStrip(mateStandingRows([unread], reader), reader.mateName);
  expect(strip?.consequence).toBeDefined();
  expect(sheet(unread).writes.find(({ press }) => press === "ask")).toMatchObject({
    label: strip?.button,
    sentence: strip?.consequence,
    write: { userId: "unread-merger", expectedVersion: accepted.acceptedVersion.number },
  });
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | change.authorUserId === null → change.authorUserId !== null
it("RV31: Review credits a person's setting to that person and attributes only an automated Mate's acceptance to a rule", () => {
  const value = changeNoticeLiterals.acceptedByRule;
  const { authorUserId: _unread, ...unknownAuthor } = value;
  const status = (change: HqChange, viewerId: string) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined), {
      ...reviewContext,
      viewerId,
    }).statusDetail;
  const automaton = status({ ...value, authorUserId: null }, "ada");
  expect(status(value, "dana")).toContain("your setting");
  expect(status(value, "ada")).toContain("Dana");
  expect(automaton).toContain("by rule");
  expect(status(unknownAuthor, "ada")).not.toBe(automaton);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | liveTags.has(release.tag) → liveTags.size > 0
it("RV27: Review names a live release only when its own recorded history contains the change; breaks: a merge already running in production reads as waiting, or a release still building reads as live", () => {
  const change = changeNoticeLiterals.merged;
  const history = {
    ranges: [],
    changes: [{ repo: change.repo, number: change.number, title: change.title }],
    commitCount: 1,
    outsideCommitCount: 0,
  };
  const releases = [
    { tag: "v0.1.1", history },
    { tag: "v0.1.0", history },
  ];
  const live = new Set(["v0.1.0"]);
  expect(reviewProduction(change, undefined, live, undefined, false)).toBeUndefined();
  expect(reviewProduction(change, undefined, live, "live", false)).toBe("live");
  expect(reviewProduction(change, undefined, live, "merged", false)).toBeUndefined();
  expect(reviewProduction(change, releases, live, "waiting", false)).toEqual({ liveTag: "v0.1.0" });
  expect(reviewProduction({ ...change, repo: "other" }, releases, live, "waiting", false)).toBe(
    "release",
  );
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
    canViewBase: false,
    conflictCount: 0,
    delivery: { production: { liveTag: "v0.1.0" } },
    mateName: "Wren",
    nameOf: () => undefined,
    now: Date.parse(change.updatedAt),
    parts: [],
  });
  expect(verdict.body).toContain("v0.1.0");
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
    receipt: null,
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | title: newerWorkTitle(change.next, reader), → title: newerWorkTitle(undefined, reader),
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
  expect(changeSheetVerdict(change, look, { ...context, viewerId: "ada" }).title).toContain("You");
  expect(changeSheetVerdict(change, look, { ...context, viewerId: "dana" }).title).toContain("Ada");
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | number > change.number, → number < change.number,
it("RV24: A rule-accepted change keeps its acceptance visible and says when HQ reports that a newer change has replaced it on the Preview", () => {
  const change = {
    ...changeNoticeLiterals.acceptedByRule,
    ...standingLiterals.mergeableOtherMerger,
  };
  const current = {
    ...standingLiterals.previewVersion,
    repo: change.repo,
    number: change.number,
    version: change.acceptedVersion.number,
  };
  const next = { ...current, number: change.number + 1, version: 1 };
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
  expect(sheet(change, [{ ...next, repo: "a-different-repo" }]).notes).toEqual([]);
  expect(sheet(change, [current, next]).notes).toEqual([]);
  expect(sheet(change, [next]).notes).toEqual([expect.stringContaining(`#${next.number}`)]);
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
    receipt: null,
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
      title: "Waiting for a merge",
      notes: [],
    },
  ];
  for (const { label, change, title, notes } of rows) {
    const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(at),
      parts: [],
      viewerId: "ada",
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
    receipt: null,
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
    receipt: null,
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | return accepting(waitingForPreviewStage(build, mateName, holder, reader.clock)); → return accepting(waitingForPreviewStage(build, mateName, undefined, reader.clock));
it("RV19: A Draft held by a stage lock says that another build has the Preview stage it waits to become free; breaks: two Drafts on one stage both read as moving", () => {
  const change: HqChange = {
    ...acceptingStageChange("stage_lock", "2026-11-30T08:21:00Z"),
    next: { move: "wait-stage", who: null, on: { repo: "web", number: 4 } },
  };
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
    canViewBase: false,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: () => undefined,
    now: Date.parse("2026-11-30T08:15:00Z"),
    parts: [],
    viewerId: "dana",
  });

  expect(verdict.body).toContain(`#${change.next?.on?.number}`);
  expect(verdict.whySaid).toBe(true);
  expect(verdict.previewProgress?.count).toBe("");
  expect(verdict.writes[0]).toMatchObject({
    press: "stop",
    sentence: expect.any(String),
    write: expect.objectContaining({
      kind: "stop-preview-build",
      buildId: change.previewBuild?.id,
    }),
  });
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | return accepting(waitingForPreviewStage(build, mateName, holder, reader.clock)); → return accepting(waitingForPreviewStage(build, mateName, holder, () => undefined));
it("RV20: A Draft whose Preview stage did not answer says so and names when its Mate tries again; breaks: a stage outage is mistaken for another build holding the stage", () => {
  const retryAt = new Date(2026, 10, 30, 8, 21).toISOString();
  const change = acceptingStageChange("stage_unavailable", retryAt);
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined), {
    canViewBase: false,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: () => undefined,
    now: Date.parse("2026-11-30T08:15:00Z"),
    parts: [],
    viewerId: "dana",
  });

  expect(verdict.body).toContain("08:21");
  expect(verdict.body).toContain("Wren");
  expect(verdict.whySaid).toBe(true);
  expect(verdict.previewProgress?.count).toBe("");
});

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

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const checksRunning = change.pullRequest?.checks === "pending"; → const checksRunning = (change.pullRequest?.checks ?? "pending") === "pending";
it("RV21: The strip and sheet share whether merge waits on checks still running or checks GitHub has not reported; breaks: the two surfaces contradict each other before the first checks read", () => {
  for (const [checks, expected] of [
    ["pending", "Checks running"],
    [undefined, "Waiting for GitHub checks"],
  ] as const) {
    const change = mergeWaitsChange(checks);
    const look = changeReviewLook(change, undefined);
    const reader = {
      mateName: "Wren",
      userId: "dana",
      person: () => undefined,
      clock: (iso: string) => iso.slice(11, 16),
    };
    const [line] = mateStandingRows([{ ...change, hasHead: true }], reader, "strip");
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
    expect(typeof line?.facts === "string" ? line.facts : line?.facts.after).toBe(` · ${expected}`);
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
  const branch = { ...pending, branch: "mate/web-7" };
  expect(reviewGithubRecovery(branch, "sending-pending", false)).toBeUndefined();
  expect(reviewGithubRecovery(branch, "sending-pending", true)).toMatchObject({ branch: "main" });
  expect(reviewGithubRecovery(branch, "sending-diverged", true)).toMatchObject({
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.tsx | <ProcessSteps aria-label="Preview steps" density="compact" steps={steps} /> → <ProcessSteps aria-label="Preview steps" density="compact" steps={[]} />
it("RV+1: Accept and Try show the running Preview part's phases, current step, elapsed time and what Stop keeps; breaks: a person cannot tell how far a running build has got or what Stop will keep", () => {
  for (const [id, current, total, keptVersion] of [
    ["B-accepting", 3, 3, undefined],
    ["B-rebuilding", 1, 3, 3],
    ["B-accepting-already-built", 1, 1, undefined],
  ] as const) {
    const markup = renderChangeState(id);
    const timeline = markup.match(/<ol\b[^>]*aria-label="Preview steps"[^>]*>[\s\S]*?<\/ol>/u)?.[0];
    const rows = timeline?.match(/<li\b[^>]*>[\s\S]*?<\/li>/gu) ?? [];
    expect(rows, id).toHaveLength(total);
    expect(
      rows.findIndex((row) => row.includes('aria-current="step"')),
      id,
    ).toBe(current - 1);
    expect(markup, id).toContain(`Step ${current} of ${total}`);
    expect(markup, id).toMatch(/data-clock=""[^>]*>1m 00s<\/span>/u);
    expect(markup, id).toContain(stopPreviewSentence(keptVersion));
  }
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const stage = changeOnStage(change, delivery?.environments); → const stage = changeOnStage(change, undefined);
it("RV+2: A merged sheet shows the matching Stage result and carries its refusal reason when reported; breaks: a merged change can look deployed when its Stage deploy failed", () => {
  const status = (id: string) =>
    renderChangeState(id).match(/<p\b[^>]*role="status"[^>]*>.*?<\/p>/gu) ?? [];
  expect(status("B-stage-failed-late")).toHaveLength(0);
  expect(status("B-merged-on-stage")).toHaveLength(1);
  expect(status("B-stage-failed")).toEqual([
    expect.stringContaining("The health check returned 503."),
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | ({ press }) => press !== "rebuild" || mainMoved || key === "rebuild-failed", → () => true,
it("RV+3: Try is offered only for an older main or a failed try and only when HQ offers it for the shown version; breaks: an unnecessary build can block Merge or a person cannot retry a failed build", () => {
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
  expect(offered(ordinary)).toBeUndefined();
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.tsx | {props.onOpenDraft === undefined ? null : ( → {props.onOpenDraft !== undefined ? null : (
it("RV13: A review offers an openable draft through a button inside Mate; breaks: a person opens a lease address or has no way into a draft.", () => {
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.tsx | render={<a href={part.url} rel="noreferrer" target="_blank" />} → render={<a rel="noreferrer" target="_blank" />}
it("RV15: The review names a running Preview as a link to its address and keeps the Draft press when no Preview is available", () => {
  expect(renderChangeState("B-first")).toMatch(
    /<a\b[^>]*href="https:\/\/preview\.sprig\.example"[^>]*>Open Preview<\/a>/u,
  );
  const draft = renderChangeState("B-ready");
  expect(draft).not.toContain(">Open Preview<");
  expect(draft).toContain("Open the Draft&#x27;s site</button>");
});
