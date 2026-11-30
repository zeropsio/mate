import { COMPARE_COUNT_MAX } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  type FlowVerb,
  flowVerbKey,
  releaseContentsSummary,
  flowMateChanges,
} from "./projectFlow.ts";
import type { Moved } from "./releaseCompare.ts";
import { mateStandingRows, mateStandingStrip } from "./mateNextStep.ts";
import {
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "./standingLiterals.ts";
import { changeNoticeRows } from "./changeNotices.ts";
import { standingRow } from "./standingTable.ts";

// witness: packages/client-runtime/src/zerops/projectFlow.ts | .filter((change) => change.mateProjectId === mateProjectId && change.repo !== RECIPE_REPO) → .filter((change) => change.mateProjectId === mateProjectId && change.repo !== RECIPE_REPO && !changes?.some((row) => row.mateProjectId === mateProjectId && row.standing?.draft?.kind === "working"))
it("ZV234: A ready draft keeps its Review while the same Mate writes another branch; breaks: the ready draft vanishes until its Mate rests", () => {
  const changes = [
    navigationStandingLiteral(2, "Second draft", standingLiterals.working),
    navigationStandingLiteral(1, "First draft", standingLiterals.ready),
    {
      ...navigationStandingLiteral(3, "Another Mate", standingLiterals.ready),
      mateProjectId: "other",
    },
  ];
  const rows = mateStandingRows(flowMateChanges(changes, "mate", undefined), {
    mateName: "Wren",
    person: () => undefined,
    clock: () => "",
  });
  const strip = mateStandingStrip(rows, "Wren");
  expect(strip?.rows.map((row) => [row.number, row.kind, row.button])).toEqual([
    [1, "draft", "Review"],
    [2, "draft", "View"],
  ]);
  expect(strip?.asking.map((row) => row.number)).toEqual([1]);
  expect(strip?.reviewAll).toBe(false);
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | Date.parse(record.updatedAt) >= Date.parse(change.updatedAt) → Date.parse(record.updatedAt) < Date.parse(change.updatedAt)
it("ZV368: An HQ-confirmed Drop removes a Draft from review and records its Dropped notice while navigation still lists it", () => {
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
  expect(flowMateChanges([nav], nav.mateProjectId, [closed])).toEqual([]);
  expect(
    flowMateChanges([nav], nav.mateProjectId, [{ ...closed, updatedAt: "2026-01-01T00:00:00Z" }]),
  ).toEqual([nav]);
  expect(standingRow(closed)).toMatchObject({
    phraseKey: "dropped-in-mate",
    workKind: "draft",
    presses: [],
  });
  expect(changeNoticeRows([closed], nav.mateProjectId, "dana")).toEqual([
    expect.objectContaining({ phraseKey: "dropped-in-mate", at: now }),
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
  expect(standingRow(dropped)).toMatchObject({
    phraseKey: "dropped-in-mate",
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
