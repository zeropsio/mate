import { checkWords } from "./work/checkWords.ts";
import { failedTryOnMain } from "./__fixtures__/changeNotices.ts";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";
import { changeNoticeRows } from "./changeNotices.ts";
import {
  changeNoticeLiterals as N,
  discussionLiterals as D,
  standingLiterals as L,
} from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | changeOutcome(change) === "ended" && → change.standing?.change?.kind === "dropped" && change.standing.change.reason === "in Mate" &&
it("ZV280: A conversation keeps an admitted change's Merge and its Drop or GitHub close as facts; breaks: a turn misses what landed while it ran, or a repair notice stays after its change was closed on GitHub.", () => {
  const { acceptedVersion: _accepted, versions: _versions, ...record } = N.closedOnGitHub;
  const dropped = { ...record, ...L.droppedInMate, number: 2 };
  for (const merged of [N.merged, N.mergedOnGitHub, N.mergedByRule])
    expect(changeNoticeRows([merged], "mate")).toMatchObject([
      { key: "app#1:merged", phraseKey: "merged", at: merged.mergedAt },
    ]);
  expect(changeNoticeRows([N.closedOnGitHub, dropped], "mate")).toMatchObject([
    { key: "app#1:closed", phraseKey: "dropped", at: N.closedOnGitHub.closedAt },
    { key: "app#2:closed", phraseKey: "dropped", at: dropped.closedAt },
  ]);
  expect(changeNoticeRows([N.accepted], "mate")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (change.mateProjectId !== mateProjectId) continue; → if (change.mateProjectId !== mateProjectId || change.repos.some(({ repo }) => repo === "group")) continue;
it("ZV-SETUPMERGED: A conversation keeps its Mate's setup change's Merge as a fact, as it keeps a code change's; breaks: a turn that left a setup change misses that it merged while it ran", () => {
  const setup = {
    ...N.merged,
    repos: N.merged.repos.map((repo) => ({ ...repo, repo: RECIPE_REPO })),
  };
  expect(changeNoticeRows([setup], "mate")).toMatchObject([
    { key: "app#1:merged", phraseKey: "merged", at: setup.mergedAt },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const key = `${appId}#${number}:${fact}`; → const key = `${appId}#${number}:${fact}:${rows.size}`;
it("ZV281: A replay keeps the same notice keys after more facts arrive; breaks: the chat counts the same Merge again on reconnect.", () => {
  const one = changeNoticeRows([N.merged], "mate");
  expect(one.map((row) => row.key)).toEqual(["app#1:merged"]);
  expect(changeNoticeRows([N.merged, N.merged], "mate")).toEqual(one);
  expect(
    changeNoticeRows([N.accepted, N.merged, N.accepted], "mate").map((row) => row.key),
  ).toEqual(one.map((row) => row.key));
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (change.mateProjectId !== mateProjectId) continue; → if (change.mateProjectId === "") continue;
it("ZV282: A conversation can only show notices from its own reader-visible HQ changes; breaks: another Mate's change or a change the reader no longer sees appears in the chat.", () => {
  const anotherMate = { ...N.merged, mateProjectId: "another-mate" };
  const visible = changeNoticeRows([N.merged, anotherMate], "mate");
  expect(visible.map((row) => row.changeRef.number)).toEqual([1]);
  expect(changeNoticeRows([anotherMate], "mate")).toEqual([]);
  expect(changeNoticeRows([], "mate")).toEqual([]);
  expect(changeNoticeRows(undefined, "mate")).toEqual([]);
  const { said: _said, ...unknown } = { ...N.merged, ...L.unknownChange };
  expect(changeNoticeRows([unknown], "mate")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | first ?? build.steps?.find((step) => step.state === "failed") → first
it("ZV429: A failed check keeps its origin, phase and reason when only the step reports the failure.", () => {
  const { previewBuild } = failedTryOnMain;
  for (const origin of ["accept", "rebuild"] as const) {
    expect(checkWords({ ...previewBuild, origin })).toMatchObject({
      origin,
      progress: {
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
  expect(replay.map((row) => row.key)).toEqual([first[0]?.key, "app#1:comment:another-comment"]);
});
