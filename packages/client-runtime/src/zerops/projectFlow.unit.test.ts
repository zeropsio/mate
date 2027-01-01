import { COMPARE_COUNT_MAX } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  type FlowVerb,
  agentLastHeardAt,
  agentTurnNotes,
  flowAppChanges,
  flowVerbKey,
  isRecipeChange,
  releaseContentsSummary,
} from "./projectFlow.ts";
import type { Moved } from "./releaseCompare.ts";
import {
  changeDetailLiteral,
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "./standingLiterals.ts";
import { changeNoticeRows } from "./changeNotices.ts";
import { changeRow } from "./standingTable.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { namedWorkRow, workStep } from "./work/workStep.ts";
import { changeWorkTitle } from "./work/workTitle.ts";

// witness: packages/client-runtime/src/zerops/projectFlow.ts | ...detail, → ...detail, work: undefined,
it("ZV574: An open change navigation lists keeps the Work verdict of the application's detail; breaks: the Code tab names it Change #4 while Overview names its Work", () => {
  const { work: _work, ...open } = navigationStandingLiteral(
    4,
    "weather redesign",
    standingLiterals.mergeableOtherMerger,
  );
  const named = {
    key: "c:4",
    title: "Redesign Weather Wizard as the Hillside Almanac",
    state: "checked",
    stands: null,
    ask: null,
  } as const;
  const { pullRequests } = flowAppChanges({
    appId: "app",
    open: [open],
    detail: [changeDetailLiteral({ ...open, work: named })],
    hqAddress: "https://hq.example",
  });
  expect(
    pullRequests.map((pull) => [pull.number, changeWorkTitle(pull), pull.work?.state]),
  ).toEqual([[4, "Redesign Weather Wizard as the Hillside Almanac", "checked"]]);
});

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
    repos: record.repos,
    number: nav.number,
    title: nav.title,
    mateProjectId: nav.mateProjectId,
    state: "closed",
    closedByMate: true,
    closedAt: now,
    updatedAt: now,
    standing: { draft: null, change: null },
    said: {
      ...record.said!,
      facts: { side: "draft" },
      now: { ...record.said!.now, word: "dropped" },
      may: [],
      seat: null,
    },
    may: [],
    asks: false,
  } as const;
  expect(workStep(namedWorkRow(closed), unnamedStandingReader).cell).toBe("dropped");
  expect(changeRow(closed)).toMatchObject({
    workKind: "draft",
    presses: [],
  });
  expect(changeNoticeRows([closed], nav.mateProjectId)).toEqual([
    expect.objectContaining({ phraseKey: "dropped", at: now }),
  ]);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | draft && !value.acceptedVersion → false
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
    said: {
      ...record.said!,
      facts: { side: "draft" },
      now: { ...record.said!.now, word: "dropped" },
      may: [],
      seat: null,
    },
    may: [],
    asks: false,
  } as const;
  expect(workStep(namedWorkRow(dropped), unnamedStandingReader).cell).toBe("dropped");
  expect(changeRow(dropped)).toMatchObject({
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

// witness: packages/client-runtime/src/zerops/projectFlow.ts | change.repos.every((entry) => entry.repo === RECIPE_REPO) → change.repos.some((entry) => entry.repo === RECIPE_REPO)
it("ZV-RECIPEKIND: A change is a recipe change only where the recipe repository is all it touches; a code change that adds a part touches it too and stays a code change; breaks: a code Draft that adds a part reads as a setup change and loses its addresses", () => {
  expect(
    [[{ repo: "group" }], [{ repo: "app" }, { repo: "group" }], [{ repo: "app" }], []].map(
      (repos) => isRecipeChange({ repos }),
    ),
  ).toEqual([true, false, false, false]);
});

const said = (
  role: "user" | "assistant",
  at: string,
  patch: Readonly<Record<string, unknown>> = {},
) => ({
  role,
  text: "Go on",
  createdAt: `2026-12-30T01:${at}Z`,
  ...patch,
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | heardAt = told ?? heardAt; → heardAt = message.createdAt;
it("ZV-HEARDAT: What happened while the agent worked is news for its next message: the bound is when the last message it read was sent, not when it last spoke; breaks: a change merged or a value saved during a turn is never told to a Mate reloaded since", () => {
  const messages = [
    said("user", "10:00"),
    said("assistant", "11:00"),
    said("user", "40:00"),
    said("assistant", "42:54"),
  ];
  const heardAt = agentLastHeardAt(messages);
  expect(heardAt).toBe("2026-12-30T01:40:00Z");
  const landed = { landedAt: "2026-12-30T01:41:00Z", number: 7, title: "Add invoices" };
  expect(agentTurnNotes([landed as never], heardAt)).toEqual(["#7 landed: Add invoices"]);
  // Sent, not answered yet: the turn before still bounds it.
  expect(agentLastHeardAt([...messages, said("user", "45:00")])).toBe("2026-12-30T01:40:00Z");
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | message.queued === undefined && → true &&
it("ZV-HEARDBY: Only a message that carries notes and reached the agent moves the bound, by when it was sent: a command, another Mate's or a task's message, one still waiting or left unread does not; breaks: what happened before such a message is never told", () => {
  const before = [said("user", "10:00"), said("assistant", "11:00")];
  const bound = (patch: Readonly<Record<string, unknown>>) =>
    agentLastHeardAt([...before, said("user", "40:00", patch), said("assistant", "42:00")]);
  const kept = "2026-12-30T01:10:00Z";
  for (const patch of [
    { text: "/compact" },
    { queued: true },
    { notDelivered: { state: "refused" } },
    { stoppedUnread: { runId: "r" } },
    { crewCard: {} },
    { task: {} },
    { taskMessage: {} },
    { mateMessage: {} },
  ])
    expect(bound(patch), JSON.stringify(patch)).toBe(kept);
  // It waited behind a turn: what was saved meanwhile came after it.
  expect(bound({ sentAt: "2026-12-30T01:30:00Z" })).toBe("2026-12-30T01:30:00Z");
  // Only commands were answered: the first reply bounds the notes.
  expect(
    agentLastHeardAt([said("user", "10:00", { text: "/compact" }), said("assistant", "11:00")]),
  ).toBe("2026-12-30T01:11:00Z");
  expect(agentLastHeardAt([said("user", "10:00")])).toBeUndefined();
});
