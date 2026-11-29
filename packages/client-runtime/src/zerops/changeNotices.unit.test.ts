import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { HqChange } from "@t3tools/shared/hqChanges";
import { changeNoticeRows } from "./changeNotices.ts";
import { changeNoticeLiterals as N, standingLiterals as L } from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | by === readerId → by === change.authorUserId
it("ZV+45: Change notices retain the shared Acceptance and attribute a landing from the Merge receipt; breaks: the chat credits someone else's Merge to this reader.", () => {
  for (const [reader, expected] of [
    ["dana", ["accepted", "merged-by-person"]],
    ["ada", ["accepted", "merged-by-you"]],
    ["sam", ["accepted", "merged-by-person"]],
    ["lee", ["accepted", "merged-by-person"]],
  ] as const) {
    expect(changeNoticeRows([N.merged], "mate", reader).map((row) => row.phraseKey)).toEqual(
      expected,
    );
  }
  expect(changeNoticeRows([N.mergedOnGitHub], "mate", "dana").map((row) => row.phraseKey)).toEqual([
    "accepted",
    "merged-on-github",
  ]);
  expect(changeNoticeRows([N.mergedOnGitHub], "mate", "ada").map((row) => row.phraseKey)).toEqual([
    "accepted",
    "merged-on-github",
  ]);
  expect(changeNoticeRows([N.closedOnGitHub], "mate", "lee")).toMatchObject([
    { phraseKey: "accepted" },
    { phraseKey: "closed-on-github", keepsWork: false },
  ]);
  expect(changeNoticeRows([N.closedOnGitHub], "mate", "dana")).toMatchObject([
    { phraseKey: "accepted" },
    { phraseKey: "closed-on-github", keepsWork: true },
  ]);
  expect(changeNoticeRows([N.accepted], "mate", "dana")).toMatchObject([
    { phraseKey: "accepted", mergeHint: { kind: "ready" } },
  ]);
  expect(
    changeNoticeRows(
      [{ ...N.accepted, ...L.mergeableAuthorMayAsk, mergeCandidates: ["ada", "sam"] }],
      "mate",
      "dana",
    ),
  ).toMatchObject([
    { phraseKey: "accepted", mergeHint: { kind: "candidates", userIds: ["ada", "sam"] } },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const key = `${prefix}:${fact}`; → const key = `${prefix}:${fact}:${rows.size}`;
it("ZV+46: A replay keeps the same notice keys after more facts arrive; breaks: the chat says the same Acceptance or Merge again on reconnect.", () => {
  const one = changeNoticeRows([N.merged], "mate", "dana");
  expect(one.map((row) => row.key)).toEqual(["app:web#1:accepted:1", "app:web#1:merged"]);
  expect(changeNoticeRows([N.merged, N.merged], "mate", "dana")).toEqual(one);
  expect(
    changeNoticeRows([N.accepted, N.merged, N.accepted], "mate", "dana").map((row) => row.key),
  ).toEqual(one.map((row) => row.key));
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue; → if (change.repo === RECIPE_REPO) continue;
it("ZV+47: A conversation can only show notices from its own reader-visible HQ changes; breaks: another Mate's change or a change the reader no longer sees appears in the chat.", () => {
  const anotherMate = { ...N.merged, mateProjectId: "another-mate" };
  const visible = changeNoticeRows([N.merged, anotherMate], "mate", "dana");
  expect(visible.map((row) => row.changeRef.number)).toEqual([1, 1]);
  expect(changeNoticeRows([anotherMate], "mate", "dana")).toEqual([]);
  expect(changeNoticeRows([], "mate", "dana")).toEqual([]);
  expect(changeNoticeRows(undefined, "mate", "dana")).toEqual([]);
  expect(changeNoticeRows([{ ...N.merged, ...L.unknownChange }], "mate", "dana")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (asked && (author || asked.userId === readerId)) { → if (asked && (author || change.may?.includes("merge"))) {
it("ZV+48: A named ask appears only to its author and recipient with the other person identified; breaks: another eligible merger is told to merge work that waits on somebody else.", () => {
  for (const [reader, standing, expected] of [
    [
      "dana",
      L.mergeableAuthorHasAsked,
      [
        { phraseKey: "accepted" },
        {
          phraseKey: "asked-by-you",
          personId: "ada",
          key: "app:web#1:ask:2026-01-15T08:14:00.000Z",
        },
      ],
    ],
    [
      "ada",
      L.mergeableMergerAsked,
      [
        { phraseKey: "accepted" },
        { phraseKey: "asks-you", personId: "dana", key: "app:web#1:ask:2026-01-15T08:14:00.000Z" },
      ],
    ],
    ["sam", L.mergeableOtherMerger, [{ phraseKey: "accepted" }]],
    ["lee", L.mergeableReader, [{ phraseKey: "accepted" }]],
  ] as const) {
    expect(changeNoticeRows([{ ...N.asked, ...standing }], "mate", reader)).toMatchObject(expected);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | `not-merged:${merge.id}`, → `not-merged:${merge.version}`,
it("ZV+49: A later Acceptance, a replaced ask and a second refused Merge each introduce one fact key; breaks: another action on the same change is swallowed or a replay makes another row.", () => {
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

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (previous === "accepted-by-rule" || previous === "merged-by-rule") return; → if (previous === "accepted" || previous === "merged-by-you") return;
it("ZV+50: An explicit automatic Acceptance or Merge uses its rule phrase on the same fact key as a person's action; breaks: one action appears with two wordings or loses its rule attribution on replay.", () => {
  expect(changeNoticeRows([N.acceptedByRule, N.accepted], "mate", "dana")).toMatchObject([
    { key: "app:web#1:accepted:1", phraseKey: "accepted-by-rule" },
  ]);
  expect(changeNoticeRows([N.acceptedByRule], "mate", "lee")).toMatchObject([
    { phraseKey: "accepted" },
  ]);

  const automaticMerge = Schema.decodeUnknownSync(HqChange)(N.mergedByRule);
  expect(changeNoticeRows([automaticMerge, N.merged], "mate", "ada")).toMatchObject([
    { key: "app:web#1:accepted:1", phraseKey: "accepted" },
    { key: "app:web#1:merged", phraseKey: "merged-by-rule" },
  ]);
  expect(changeNoticeRows([automaticMerge], "mate", "lee")).toMatchObject([
    { key: "app:web#1:accepted:1", phraseKey: "accepted" },
    { key: "app:web#1:merged", phraseKey: "merged-by-rule" },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (accepted?.kind === "not-merged" && merge?.state === "refused" && (author || change.asks)) { → if (accepted?.kind === "not-merged" && merge?.state === "refused") {
it("ZV+51: Each refused Merge reaches the readers HQ names with a reason key when known; breaks: the wrong merger sees a refusal or a future reason loses the notice.", () => {
  for (const [reason, reasonKey] of [
    ["conflict", "conflict"],
    ["refused", "refused"],
    ["check failed", "check-failed"],
    ["no right", "no-right"],
    ["turned off", "turned-off"],
    ["not now", "not-now"],
    ["future reason", undefined],
  ] as const) {
    const value = {
      ...N.refused,
      standing: { draft: null, change: { kind: "not-merged", reason } },
    } satisfies HqChange;
    const ended = {
      key: "app:web#1:not-merged:merge-refused-1",
      phraseKey: "not-merged",
      reasonKey,
    };
    expect(changeNoticeRows([value], "mate", "dana")).toMatchObject([
      { phraseKey: "accepted" },
      ended,
    ]);
    expect(changeNoticeRows([value], "mate", "ada")).toMatchObject([
      { phraseKey: "accepted" },
      ended,
    ]);
    expect(changeNoticeRows([{ ...value, asks: false }], "mate", "sam")).toMatchObject([
      { phraseKey: "accepted" },
    ]);
    expect(
      changeNoticeRows([{ ...value, may: ["review"], asks: false }], "mate", "lee"),
    ).toMatchObject([{ phraseKey: "accepted" }]);
  }
  const withoutReceipt = { ...N.accepted, standing: N.refused.standing, asks: true };
  expect(changeNoticeRows([withoutReceipt], "mate", "dana")).toMatchObject([
    { phraseKey: "accepted" },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | accepted.kind !== "sending"; → accepted.kind !== "conflict";
it("ZV+52: A pull request opens one author notice and updates only for a published Accepted version; breaks: the chat claims GitHub has code that was accepted on the Preview but is still sending.", () => {
  expect(changeNoticeRows([N.pullOpened], "mate", "dana")).toMatchObject([
    { key: "app:web#1:accepted:1", phraseKey: "accepted" },
    { key: "app:web#1:pr:358:opened", phraseKey: "pr-opened", pullNumber: 358 },
  ]);
  expect(changeNoticeRows([N.pullUpdated], "mate", "dana")).toMatchObject([
    { key: "app:web#1:accepted:1", phraseKey: "accepted" },
    { key: "app:web#1:pr:358:opened", phraseKey: "pr-opened", pullNumber: 358 },
    { key: "app:web#1:accepted:2", phraseKey: "version-accepted" },
    { key: "app:web#1:pr:358:updated:2", phraseKey: "pr-updated", pullNumber: 358 },
  ]);
  expect(
    changeNoticeRows([{ ...N.pullUpdated, ...L.sendingPending }], "mate", "dana"),
  ).toMatchObject([
    { phraseKey: "accepted" },
    { phraseKey: "pr-opened" },
    { phraseKey: "version-accepted" },
  ]);
  for (const reader of ["ada", "sam", "lee"]) {
    expect(changeNoticeRows([N.pullUpdated], "mate", reader).map((row) => row.phraseKey)).toEqual([
      "accepted",
      "version-accepted",
    ]);
  }
});
