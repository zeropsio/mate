import { COMPARE_COUNT_MAX } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  displayChangeTitle,
  type FlowVerb,
  flowVerbKey,
  releaseContentsSummary,
} from "./projectFlow.ts";
import type { Moved } from "./releaseCompare.ts";
import {
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "./standingLiterals.ts";
import { changeNoticeRows } from "./changeNotices.ts";
import { standingFacts } from "./standingTable.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { changeWorkStep } from "./work/workStep.ts";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | put("closed", change.closedAt, { phraseKey: "dropped" }); → undefined;
it("ZV368: An HQ-confirmed Drop keeps its Dropped notice and clears its offered presses", () => {
  const {
    acceptedVersion: _version,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const nav = {
    ...navigationStandingLiteral(1, "First page", standingLiterals.ready),
    updatedAt: "2026-01-15T08:15:00.000Z",
  };
  const now = "2026-01-15T08:15:01.000Z";
  const closed = {
    ...record,
    repo: nav.repo,
    number: nav.number,
    title: nav.title,
    mateProjectId: nav.mateProjectId,
    state: "closed",
    closedByMate: true,
    closedAt: now,
    updatedAt: now,
    standing: { draft: null, change: null },
    may: [],
    asks: false,
  } as const;
  expect(changeWorkStep(closed, {}, unnamedStandingReader).cell).toBe("C12");
  expect(standingFacts(closed)).toMatchObject({
    workKind: "draft",
    presses: [],
  });
  expect(changeNoticeRows([closed], nav.mateProjectId)).toEqual([
    expect.objectContaining({ phraseKey: "dropped", at: now }),
  ]);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const droppedDraft = item === null && value.state === "closed" && !accepted; → const droppedDraft = item === null && value.state === "closed" && value.closedByMate === true && !accepted;
it("ZV398: A Draft a person dropped reads Dropped, as one its Mate dropped; breaks: the sheet of a Draft the person just dropped reads Change", () => {
  const {
    acceptedVersion: _version,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const dropped = {
    ...record,
    state: "closed",
    closedAt: "2026-01-15T08:15:01.000Z",
    standing: { draft: null, change: null },
    may: [],
    asks: false,
  } as const;
  expect(changeWorkStep(dropped, {}, unnamedStandingReader).cell).toBe("C12");
  expect(standingFacts(dropped)).toMatchObject({
    workKind: "draft",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | return `${verb.kind} ${verb.groupId}/${verb.projectId}/${verb.service}`; → return `redeploy ${verb.groupId}/${verb.projectId}/${verb.service}`;
it("ZV142: An environment verb in flight is keyed by its own target, and a deploy asked again is keyed apart from a service added", () => {
  const verbs: ReadonlyArray<FlowVerb> = [
    { kind: "redeploy", groupId: "app", projectId: "p1", service: "api" },
    { kind: "redeploy", groupId: "app", projectId: "p2", service: "api" },
    { kind: "add-service", groupId: "app", projectId: "p1", service: "api" },
  ];
  expect(new Set(verbs.map(flowVerbKey)).size).toBe(verbs.length);
  expect(flowVerbKey(verbs[0]!)).toBe("redeploy app/p1/api");
});

const commit = (sha: string, subject: string) => ({
  sha,
  subject,
  authorName: "Nova",
  at: "2026-11-01T08:00:00Z",
  change: null,
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts |     atLeast, →     atLeast: false,
it("ZV143: A release's contents count each change once however many services take it, and say at least where HQ stopped counting", () => {
  const commits = [commit("1".repeat(40), "Add invoices"), commit("2".repeat(40), "Fix totals")];
  const shared: ReadonlyArray<Moved> = [
    { repository: "api", services: ["api"], commits, total: 2, truncated: false },
    { repository: "api", services: ["worker"], commits, total: 2, truncated: false },
  ];
  expect(releaseContentsSummary(shared)).toEqual({
    subjects: ["Add invoices", "Fix totals"],
    more: 0,
    total: 2,
    atLeast: false,
  });

  const counted = releaseContentsSummary([
    ...shared,
    {
      repository: "web",
      services: ["web"],
      commits: [],
      total: COMPARE_COUNT_MAX,
      truncated: true,
    },
  ]);
  expect([counted.total, counted.atLeast]).toEqual([COMPARE_COUNT_MAX + 2, true]);
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts |   if (change.task !== undefined) return change.task.title; →   void 0;
it("ZV536: A change reads as its Work's title: its linked task's title, else Setup files for the recipe's change, else its own; breaks: the Board names a work by its task while the pill, its card and its sheet name it by the change", () => {
  const task = { title: "Hide a guestbook entry" };
  expect({
    linked: displayChangeTitle({ kind: "code", title: "Store a hidden flag on each entry", task }),
    recipeLinked: displayChangeTitle({ kind: "recipe", title: "zcp recipe", task }),
    recipe: displayChangeTitle({ kind: "recipe", title: "zcp recipe" }),
    alone: displayChangeTitle({ repo: "shop", title: "Store a hidden flag on each entry" }),
  }).toEqual({
    linked: "Hide a guestbook entry",
    recipeLinked: "Hide a guestbook entry",
    recipe: "Setup files",
    alone: "Store a hidden flag on each entry",
  });
});
