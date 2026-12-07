import { expect, it } from "vite-plus/test";
import { changeNoticeRows, previewBuildFailure } from "./changeNotices.ts";
import { failedTryOnMain } from "./__fixtures__/changeNotices.ts";
import {
  changeNoticeLiterals as N,
  discussionLiterals as D,
  standingLiterals as L,
} from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | changeWorkStep(change, {}, unnamedStandingReader).cell === "C12" && → change.standing?.change?.kind === "dropped" && change.standing.change.reason === "in Mate" &&
it("ZV280: A conversation keeps an admitted change's Merge and its Drop or GitHub close as facts; breaks: a turn misses what landed while it ran, or a repair notice stays after its change was closed on GitHub.", () => {
  const { acceptedVersion: _accepted, versions: _versions, ...record } = N.closedOnGitHub;
  const dropped = { ...record, ...L.droppedInMate, number: 2 };
  for (const merged of [N.merged, N.mergedOnGitHub, N.mergedByRule])
    expect(changeNoticeRows([merged], "mate")).toMatchObject([
      { key: "app:web#1:merged", phraseKey: "merged", at: merged.mergedAt },
    ]);
  expect(changeNoticeRows([N.closedOnGitHub, dropped], "mate")).toMatchObject([
    { key: "app:web#1:closed", phraseKey: "dropped", at: N.closedOnGitHub.closedAt },
    { key: "app:web#2:closed", phraseKey: "dropped", at: dropped.closedAt },
  ]);
  expect(changeNoticeRows([N.accepted], "mate")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const key = `${appId}:${repo}#${number}:${fact}`; → const key = `${appId}:${repo}#${number}:${fact}:${rows.size}`;
it("ZV281: A replay keeps the same notice keys after more facts arrive; breaks: the chat counts the same Merge again on reconnect.", () => {
  const one = changeNoticeRows([N.merged], "mate");
  expect(one.map((row) => row.key)).toEqual(["app:web#1:merged"]);
  expect(changeNoticeRows([N.merged, N.merged], "mate")).toEqual(one);
  expect(
    changeNoticeRows([N.accepted, N.merged, N.accepted], "mate").map((row) => row.key),
  ).toEqual(one.map((row) => row.key));
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue; → if (change.repo === RECIPE_REPO) continue;
it("ZV282: A conversation can only show notices from its own reader-visible HQ changes; breaks: another Mate's change or a change the reader no longer sees appears in the chat.", () => {
  const anotherMate = { ...N.merged, mateProjectId: "another-mate" };
  const visible = changeNoticeRows([N.merged, anotherMate], "mate");
  expect(visible.map((row) => row.changeRef.number)).toEqual([1]);
  expect(changeNoticeRows([anotherMate], "mate")).toEqual([]);
  expect(changeNoticeRows([], "mate")).toEqual([]);
  expect(changeNoticeRows(undefined, "mate")).toEqual([]);
  expect(changeNoticeRows([{ ...N.merged, ...L.unknownChange }], "mate")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | origin: build.origin === "rebuild" ? "rebuild" : "accept", → origin: build.origin === "work" ? "rebuild" : "accept",
it("ZV429: A failed build points chat to the current main only when it was a try on today's main.", () => {
  const { previewBuild } = failedTryOnMain;
  for (const [origin, expected] of [
    ["accept", "accept"],
    ["work", "accept"],
    ["rebuild", "rebuild"],
  ] as const) {
    expect(previewBuildFailure({ ...previewBuild, origin })).toMatchObject({
      origin: expected,
      state: {
        kind: "failed",
        step: { part: "web", phase: "build" },
        reason: previewBuild.reason,
      },
    });
  }
});

const isCommented = (row: ReturnType<typeof changeNoticeRows>[number]) =>
  row.phraseKey === "commented";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | put(`comment:${comment.id}`, comment.told.at, { → put(`comment:${comment.id}`, comment.createdAt, {
it("ZV356: The comment notice appears once HQ tells the Mate; breaks: a teammate misses the handoff or sees it before it happens.", () => {
  expect(
    changeNoticeRows([D.change], "wren", () => [D.pendingComment, D.mateReply]).filter(isCommented),
  ).toEqual([]);
  expect(changeNoticeRows([D.change], "wren", () => D.comments).filter(isCommented)).toMatchObject([
    {
      phraseKey: "commented",
      at: D.toldComment.told.at,
      personId: "sam",
      toldMateProjectId: "wren",
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | `comment:${comment.id}` → `comment:${comment.told.mateProjectId}`
it("ZV357: Each delivered comment introduces one shared notice key across replays; breaks: a second comment is swallowed or every replay repeats the first.", () => {
  const next = {
    ...D.toldComment,
    id: "another-comment",
    told: { ...D.toldComment.told, at: "2026-01-15T08:15:00.000Z" },
  };
  const first = changeNoticeRows([D.change], "wren", () => D.comments).filter(isCommented);
  const replay = changeNoticeRows([D.change, D.change], "wren", () => [...D.comments, next]).filter(
    isCommented,
  );
  expect(replay.map((row) => row.key)).toEqual([
    first[0]?.key,
    "app:web#1:comment:another-comment",
  ]);
});
