import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { HqChange } from "@t3tools/shared/hqChanges";
import { changeNoticeRows } from "./changeNotices.ts";
import {
  failedTryOnMain,
  stageNoticeEvidence,
  stageNoticePlacement,
} from "./__fixtures__/changeNotices.ts";
import {
  changeNoticeLiterals as N,
  discussionLiterals as D,
  standingLiterals as L,
  stoppedWorkBuild,
} from "./standingLiterals.ts";

const acceptance = { key: "app:web#1:accepted:1", phraseKey: "accepted" } as const;

// witness: packages/client-runtime/src/zerops/changeNotices.ts | phraseKey: "version-accepted", version: version.number → phraseKey: "version-accepted", version: 1
it("ZV383: A later Acceptance names its version number once, also after a Rebuild of that version stops", () => {
  const before = N.laterVersion;
  const after = {
    ...before,
    previewBuild: {
      ...stoppedWorkBuild,
      repo: before.repo,
      number: before.number,
      head: before.acceptedVersion.head,
      origin: "rebuild",
      version: before.acceptedVersion.number,
    },
  } satisfies HqChange;
  expect(changeNoticeRows([before, after], "mate", "dana")).toMatchObject([
    acceptance,
    { key: "app:web#1:accepted:2", phraseKey: "version-accepted", version: 2 },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (accepted.reason === "on GitHub") { → if (accepted.reason === "on GitHub" && author) {
it("ZV280: Every reader sees Acceptance, Merge and GitHub close facts for an admitted change; breaks: a teammate misses a landing or the chat credits someone else's Merge to them.", () => {
  for (const [reader, merged, closed] of [
    [
      "dana",
      { phraseKey: "merged-by-person", personId: "ada" },
      { phraseKey: "your-change-closed-on-github" },
    ],
    ["ada", { phraseKey: "merged-by-you" }, { phraseKey: "closed-on-github", authorId: "dana" }],
    [
      "sam",
      { phraseKey: "merged-by-person", personId: "ada" },
      { phraseKey: "closed-on-github", authorId: "dana" },
    ],
    [
      "lee",
      { phraseKey: "merged-by-person", personId: "ada" },
      { phraseKey: "closed-on-github", authorId: "dana" },
    ],
  ] as const) {
    expect(changeNoticeRows([N.merged], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:merged", ...merged },
    ]);
    expect(changeNoticeRows([N.mergedOnGitHub], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:merged", phraseKey: "merged-on-github" },
    ]);
    expect(changeNoticeRows([N.closedOnGitHub], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:closed", ...closed },
    ]);
  }
  expect(changeNoticeRows([N.accepted], "mate", "dana")).toMatchObject([
    { ...acceptance, mergeHint: { kind: "ready" } },
  ]);
  expect(
    changeNoticeRows(
      [{ ...N.accepted, ...L.mergeableAuthorMayAsk, mergeCandidates: ["ada", "sam"] }],
      "mate",
      "dana",
    ),
  ).toMatchObject([{ ...acceptance, mergeHint: { kind: "candidates", userIds: ["ada", "sam"] } }]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const key = `${prefix}:${fact}`; → const key = `${prefix}:${fact}:${rows.size}`;
it("ZV281: A replay keeps the same notice keys after more facts arrive; breaks: the chat says the same Acceptance or Merge again on reconnect.", () => {
  const one = changeNoticeRows([N.merged], "mate", "dana");
  expect(one.map((row) => row.key)).toEqual(["app:web#1:accepted:1", "app:web#1:merged"]);
  expect(changeNoticeRows([N.merged, N.merged], "mate", "dana")).toEqual(one);
  expect(
    changeNoticeRows([N.accepted, N.merged, N.accepted], "mate", "dana").map((row) => row.key),
  ).toEqual(one.map((row) => row.key));
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue; → if (change.repo === RECIPE_REPO) continue;
it("ZV282: A conversation can only show notices from its own reader-visible HQ changes; breaks: another Mate's change or a change the reader no longer sees appears in the chat.", () => {
  const anotherMate = { ...N.merged, mateProjectId: "another-mate" };
  const visible = changeNoticeRows([N.merged, anotherMate], "mate", "dana");
  expect(visible.map((row) => row.changeRef.number)).toEqual([1, 1]);
  expect(changeNoticeRows([anotherMate], "mate", "dana")).toEqual([]);
  expect(changeNoticeRows([], "mate", "dana")).toEqual([]);
  expect(changeNoticeRows(undefined, "mate", "dana")).toEqual([]);
  expect(changeNoticeRows([{ ...N.merged, ...L.unknownChange }], "mate", "dana")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const recipient = asked.userId === readerId; → const recipient = change.may?.includes("merge");
it("ZV283: A named ask has one shared key and wording for its author, its recipient and other readers; breaks: a teammate misses an ask or is told to merge work assigned to someone else.", () => {
  for (const [reader, standing, phraseKey, mergeHint] of [
    ["dana", L.mergeableAuthorHasAsked, "asked-by-you", undefined],
    ["ada", L.mergeableMergerAsked, "asks-you", { kind: "ready" }],
    ["sam", L.mergeableOtherMerger, "asked-by-person", { kind: "ready" }],
    ["lee", L.mergeableReader, "asked-by-person", undefined],
  ] as const) {
    expect(changeNoticeRows([{ ...N.asked, ...standing }], "mate", reader)).toMatchObject([
      { ...acceptance, mergeHint },
      {
        key: "app:web#1:ask:2026-01-15T08:14:00.000Z",
        phraseKey,
        authorId: "dana",
        recipientId: "ada",
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | `not-merged:${merge.id}`, → `not-merged:${merge.version}`,
it("ZV284: A later Acceptance, a replaced ask and a second refused Merge each introduce one fact key; breaks: another action on the same change is swallowed or a replay makes another row.", () => {
  const keys = (values: ReadonlyArray<HqChange>) =>
    changeNoticeRows(values, "mate", "dana").map((row) => row.key);
  for (const [earlier, later, nextKey] of [
    [N.accepted, N.laterVersion, "app:web#1:accepted:2"],
    [N.asked, N.askedAgain, "app:web#1:ask:2026-01-15T08:15:00.000Z"],
    [N.refused, N.refusedAgain, "app:web#1:not-merged:merge-refused-2"],
  ] as const) {
    const firstKeys = keys([earlier]);
    expect(firstKeys).not.toContain(nextKey);
    expect(keys([later]).filter((key) => !firstKeys.includes(key))).toEqual([nextKey]);
    expect(keys([earlier, later, earlier, later])).toEqual([...firstKeys, nextKey]);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (authorId === null) return "accepted-by-rule"; → if (authorId === null || authorId !== viewerId) return "accepted-by-rule";
it("ZV285: Personal automatic Accept names the setting for its author and rule attribution belongs to an automated Mate; an automatic Merge keeps its own key after replay.", () => {
  const decode = Schema.decodeSync(HqChange);
  const merged = { key: "app:web#1:merged", phraseKey: "merged-by-rule" } as const;
  for (const [reader, authorUserId, phraseKey, laterPhrase] of [
    ["dana", "dana", "accepted-by-your-setting", "accepted-by-your-setting"],
    ["ada", "dana", "accepted", "version-accepted"],
    ["ada", null, "accepted-by-rule", "accepted-by-rule"],
  ] as const) {
    const rule = { ...acceptance, phraseKey };
    for (const [change, rows] of [
      [N.acceptedByRule, [rule]],
      [N.mergedByRule, [rule, merged]],
      [
        N.laterVersionMergedByRule,
        [acceptance, { key: "app:web#1:accepted:2", phraseKey: laterPhrase, version: 2 }, merged],
      ],
      [N.accepted, [acceptance]],
    ] as const) {
      expect(changeNoticeRows([decode({ ...change, authorUserId })], "mate", reader)).toMatchObject(
        rows,
      );
    }
    const automatic = { ...N.mergedByRule, authorUserId };
    const replay = { ...automatic, ...L.mergedInMate };
    expect(changeNoticeRows([automatic, replay], "mate", reader)).toMatchObject([rule, merged]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (build?.state === "failed") { → if (build?.state === "building") {
it("ZV410: A failed Preview build leaves one chat fact at its recorded time when HQ replays the build.", () => {
  const at = "2026-01-15T08:09:00.000Z";
  const failed = {
    ...N.accepted,
    previewBuild: { ...stoppedWorkBuild, state: "failed", at },
  } satisfies HqChange;
  expect(changeNoticeRows([failed, failed], "mate", "dana")).toMatchObject([
    {
      key: `app:web#1:preview-failed:${failed.previewBuild.id}`,
      at,
      phraseKey: "preview-failed",
      buildId: failed.previewBuild.id,
    },
    acceptance,
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | stage?.kind === "building" ? → stage?.kind === "waiting" ?
it("ZV426: The Merge fact keeps its key and gains Stage progress when matching build evidence arrives.", () => {
  const { building: change } = stageNoticeEvidence.changes;
  const { building: job } = stageNoticeEvidence.jobs;
  const read = (state?: "queued" | "building" | "live") =>
    changeNoticeRows(
      [change],
      change.mateProjectId,
      "ada",
      undefined,
      state === undefined ? undefined : stageNoticePlacement([{ ...job, state }]),
    ).find((row) => row.phraseKey === "merged-by-you");
  const merged = read();
  expect(merged).toMatchObject({
    key: `app:web#${change.number}:merged`,
    at: change.mergedAt,
  });
  expect(read("queued")).toEqual(merged);
  expect(read("building")).toEqual({ ...merged, stageBuilding: true });
  expect(read("live")).toEqual(merged);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | job.endedAt ?? job.at, → job.at,
it("ZV427: A Stage success enters chat once per change and job at its completion time.", () => {
  const { live: change } = stageNoticeEvidence.changes;
  const { live: job } = stageNoticeEvidence.jobs;
  const bundled = { ...change, number: 12, title: "Search filters" };
  const replaced = { ...change, mergedSha: "b".repeat(40), number: 15, title: "Search bar" };
  const superseded = {
    ...job,
    id: "stage-search-bar",
    sha: replaced.mergedSha,
    ref: replaced.mergedSha,
    state: "superseded",
    supersededBy: job.id,
    endedAt: job.at,
  } as const;
  const rows = changeNoticeRows(
    [change, bundled, replaced, change, bundled, replaced],
    change.mateProjectId,
    "ada",
    undefined,
    stageNoticePlacement([job, superseded]),
  );
  expect(rows.filter((row) => row.phraseKey === "on-stage")).toMatchObject(
    [bundled, replaced, change].map(({ number, title }) => ({
      key: `app:web#${number}:stage:${job.id}`,
      at: job.endedAt,
      phraseKey: "on-stage",
      changeRef: { number, title },
    })),
  );
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | { phraseKey: "stage-failed", state } → { phraseKey: "stage-failed", state: { ...state, reason: job.state } }
it("ZV428: A Stage failure leaves one chat fact with the failed part and the matching job's reason.", () => {
  const { failed: change } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  const rows = changeNoticeRows(
    [change, change],
    change.mateProjectId,
    "ada",
    undefined,
    stageNoticePlacement([job]),
  );
  expect(rows.filter((row) => row.phraseKey === "stage-failed")).toMatchObject([
    {
      key: `app:web#${change.number}:stage:${job.id}`,
      changeRef: { number: change.number, title: change.title },
      state: { kind: "failed", step: { part: job.service, phase: "build" }, reason: job.reason },
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | return { kind: "failed", step: { part }, reason: job.reason, job }; → return { kind: "failed", step: { part }, reason: job.state === "unresolved" ? null : job.reason, job };
it("ZV474: Stage jobs that HQ skips or leaves unresolved report their own reason in chat.", () => {
  const { failed: change } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  for (const [state, reason] of [
    ["skipped", "its deploy failed at 2026-12-01T21:14:00Z; Run again to retry"],
    ["unresolved", "A person must inspect the original handle in Zerops"],
  ] as const) {
    const rows = changeNoticeRows(
      [change],
      change.mateProjectId,
      "ada",
      undefined,
      stageNoticePlacement([{ ...job, state, reason }]),
    );
    expect(rows.filter((row) => row.phraseKey === "stage-failed")).toMatchObject([
      { key: `app:web#${change.number}:stage:${job.id}`, state: { kind: "failed", reason } },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | origin: build.origin === "rebuild" ? "rebuild" : "accept", → origin: build.origin === "work" ? "rebuild" : "accept",
it("ZV429: A failed build points chat to the current main only when it was a try on today's main.", () => {
  const { previewBuild } = failedTryOnMain;
  for (const [origin, expected] of [
    ["accept", "accept"],
    ["work", "accept"],
    ["rebuild", "rebuild"],
  ] as const) {
    const change = { ...failedTryOnMain, previewBuild: { ...previewBuild, origin } };
    const rows = changeNoticeRows([change], change.mateProjectId, "dana");
    expect(rows.find((row) => row.phraseKey === "preview-failed")).toMatchObject({
      key: `app:web#${change.number}:preview-failed:${previewBuild.id}`,
      origin: expected,
      state: {
        kind: "failed",
        step: { part: "web", phase: "build" },
        reason: previewBuild.reason,
      },
    });
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | phraseKey: change.asks ? "not-merged" : "automatic-merge-ended", → phraseKey: change.may?.includes("merge") ? "not-merged" : "automatic-merge-ended",
it("ZV286: A refused automatic Merge has a shared key and reason while HQ names who it waits on; breaks: another eligible merger is addressed or an unknown reason loses the notice.", () => {
  for (const [reason, reasonKey] of [
    ["conflict", "conflict"],
    ["refused", "refused"],
    ["check failed", "check-failed"],
    ["no right", "no-right"],
    ["turned off", "turned-off"],
    ["not now", "not-now"],
    ["future reason", undefined],
  ] as const) {
    for (const [reader, { may, asks }, phraseKey] of [
      ["dana", L.notMergedAuthor, "not-merged"],
      ["ada", L.notMergedRefusedMerger, "not-merged"],
      ["sam", L.notMergedOtherMerger, "automatic-merge-ended"],
      ["lee", L.mergeableReader, "automatic-merge-ended"],
    ] as const) {
      const value = {
        ...N.refused,
        may,
        asks,
        standing: { draft: null, change: { kind: "not-merged", reason } },
      } satisfies HqChange;
      expect(changeNoticeRows([value], "mate", reader)).toMatchObject([
        acceptance,
        { key: "app:web#1:not-merged:merge-refused-1", phraseKey, reasonKey },
      ]);
    }
  }
  const withoutReceipt = { ...N.accepted, standing: N.refused.standing, asks: true };
  expect(changeNoticeRows([withoutReceipt], "mate", "dana")).toMatchObject([acceptance]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | accepted.kind !== "sending"; → accepted.kind !== "conflict";
it("ZV287: Every reader sees a pull request open and update for published Accepted versions; breaks: the chat claims GitHub has code that was accepted on the Preview but is still sending.", () => {
  const opened = { key: "app:web#1:pr:358:opened", phraseKey: "pr-opened", pullNumber: 358 };
  const later = { key: "app:web#1:accepted:2", phraseKey: "version-accepted" };
  for (const [reader, phraseKey] of [
    ["dana", "pr-updated-for-author"],
    ["ada", "pr-updated"],
    ["sam", "pr-updated"],
    ["lee", "pr-updated"],
  ] as const) {
    expect(changeNoticeRows([N.pullOpened], "mate", reader)).toMatchObject([acceptance, opened]);
    expect(changeNoticeRows([N.pullUpdated], "mate", reader)).toMatchObject([
      acceptance,
      opened,
      later,
      { key: "app:web#1:pr:358:updated:2", phraseKey, pullNumber: 358 },
    ]);
    expect(
      changeNoticeRows([{ ...N.pullUpdated, ...L.sendingPending }], "mate", reader),
    ).toMatchObject([acceptance, opened, later]);
  }
});

const isCommented = (row: ReturnType<typeof changeNoticeRows>[number]) =>
  row.phraseKey === "commented";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (comment.told === undefined) continue; → if (comment.told === undefined || readerId === comment.authorUserId) continue;
it("ZV356: The comment notice appears for the author, the commenter and other readers once HQ tells the Mate; breaks: a teammate misses the handoff or sees it before it happens.", () => {
  for (const reader of ["dana", "sam", "ada"]) {
    expect(
      changeNoticeRows([D.change], "wren", reader, () => [D.pendingComment, D.mateReply]).filter(
        isCommented,
      ),
    ).toEqual([]);
    expect(
      changeNoticeRows([D.change], "wren", reader, () => D.comments).filter(isCommented),
    ).toMatchObject([
      {
        phraseKey: "commented",
        at: D.toldComment.told.at,
        personId: "sam",
        toldMateProjectId: "wren",
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | `comment:${comment.id}` → `comment:${comment.told.mateProjectId}`
it("ZV357: Each delivered comment introduces one shared notice key across replays; breaks: a second comment is swallowed or every replay repeats the first.", () => {
  const next = {
    ...D.toldComment,
    id: "another-comment",
    told: { ...D.toldComment.told, at: "2026-01-15T08:15:00.000Z" },
  };
  const first = changeNoticeRows([D.change], "wren", "dana", () => D.comments).filter(isCommented);
  const replay = changeNoticeRows([D.change, D.change], "wren", "dana", () => [
    ...D.comments,
    next,
  ]).filter(isCommented);
  expect(replay.map((row) => row.key)).toEqual([
    first[0]?.key,
    "app:web#1:comment:another-comment",
  ]);
});
