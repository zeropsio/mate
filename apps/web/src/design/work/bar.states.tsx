import type { AppWorkRow, OperationProgress } from "@t3tools/client-runtime/data";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { ReactElement } from "react";

import { ChangeWorkBar, OfferedWorkBar } from "~/components/zerops/work/WorkBar";
import type {
  ChangeWorkBarInput,
  ChangeWrite,
  WorkBarInput,
} from "~/components/zerops/work/workBar.logic";
import type { WorkStates } from "../workHarness";
import { legacyStateElement } from "../mount";
import { checking } from "./activity.fixtures";

const names = new Map([
  ["dana", "Dana"],
  ["theo", "Theo"],
  ["rhea", "Rhea"],
  ["luis", "Luis"],
]);
const reader = {
  mateName: "Anya",
  userId: "dana",
  person: (id: string) => names.get(id),
};
const [draft, checked] = overviewStandingLiterals.author;
const revision = { head: "d".repeat(40), text: "described", state: "ready" } as const;
const ready = {
  ...draft,
  ...standingLiterals.readyAcceptFirst,
  head: revision.head,
  revision,
} satisfies HqChange;
const accepted = {
  ...checked,
  ...standingLiterals.mergeableAuthor,
  acceptedVersion: { ...checked.acceptedVersion, acceptedBy: "dana" },
} satisfies HqChange;
const disconnected = {
  ...accepted,
  ...standingLiterals.blockedGitHubDisconnected,
} satisfies HqChange;
const previewBuild = {
  id: "accept-build",
  repo: ready.repo,
  number: ready.number,
  head: revision.head,
  origin: "accept",
  state: "building",
  at: ready.updatedAt,
  steps: [{ part: "web", phase: "deploy", state: "started" }],
} satisfies NonNullable<HqChange["previewBuild"]>;
const candidates = { mergeCandidates: ["theo", "rhea", "luis"] };
const ask = { ...accepted, ...standingLiterals.mergeableAuthorMayAsk, ...candidates };
const closedAt = "2026-01-19T11:52:00.000Z";
const acceptPress = {
  press: "accept",
  write: {
    kind: "accept-revision",
    link: { appId: ready.appId, repo: ready.repo, number: ready.number },
    expectedHead: revision.head,
    expectedText: revision.text,
    wish: "change",
  },
} satisfies ChangeWrite;
const mergePress = {
  press: "merge",
  write: {
    kind: "merge-reviewed-change",
    link: { appId: accepted.appId, repo: accepted.repo, number: accepted.number },
    expectedVersion: accepted.acceptedVersion.number,
  },
} satisfies ChangeWrite;

const changeBar = (change: HqChange, request?: ChangeWorkBarInput["request"]) => ({
  change,
  reader,
  request,
});
const receipt = (action: ChangeWrite, progress: OperationProgress) => ({
  id: "bar-request",
  action,
  progress,
});

function failedBuild(change: HqChange, failure: "preview" | "stage") {
  const row: AppWorkRow = {
    key: `c:${change.repo}:${change.number}`,
    change: { repo: change.repo, number: change.number },
    task: null,
    title: change.title,
    mate: change.mateProjectId,
    state: failure === "preview" ? "making" : "merged",
    ask: failure === "preview" ? { kind: "accept", since: change.updatedAt } : null,
    mine: true,
    holder: { kind: "mate", id: change.mateProjectId },
    busy: [],
    failed: [failure],
    stands: null,
  };
  return { ...changeBar(change), row };
}

export const changeBarFixtures = {
  "bar-making": changeBar({
    ...ready,
    ...standingLiterals.working,
    revision: { ...revision, state: "working" },
  }),
  "bar-ready": changeBar(ready),
  "bar-merge-first": changeBar({ ...ready, ...standingLiterals.readyMergeFirst }),
  "bar-pending": changeBar(ready, receipt(acceptPress, { stage: "submitting" })),
  "bar-checking": {
    ...changeBar({ ...ready, ...standingLiterals.acceptingBuilding, previewBuild }),
    activity: checking,
  },
  "bar-checking-merge": {
    ...changeBar({ ...ready, ...standingLiterals.acceptingThenMerges, previewBuild }),
    activity: checking,
  },
  "bar-did-not-pass": changeBar({
    ...ready,
    ...standingLiterals.failed,
    may: ["try-again", "drop"],
    previewBuild: {
      ...previewBuild,
      state: "failed",
      steps: [{ part: "web", phase: "deploy", state: "failed" }],
    },
  }),
  "bar-check-needs-fix": failedBuild(ready, "preview"),
  "bar-stage-needs-fix": failedBuild(
    { ...accepted, ...standingLiterals.mergedInMate, state: "merged" },
    "stage",
  ),
  "bar-github-reconnect": changeBar({ ...disconnected, asks: true }),
  "bar-github-wait": changeBar({ ...disconnected, asks: false }),
  "bar-accepted": changeBar(accepted),
  "bar-colleague": changeBar({
    ...accepted,
    ...standingLiterals.mergeableOtherMerger,
    authorUserId: "rhea",
    acceptedVersion: { ...accepted.acceptedVersion, acceptedBy: "theo" },
  }),
  "bar-ask-merge": changeBar(ask),
  "bar-asked": changeBar({
    ...ask,
    ...standingLiterals.mergeableAuthorHasAsked,
    asked: { userId: "theo", at: accepted.updatedAt },
  }),
  "bar-merging": changeBar({ ...accepted, ...standingLiterals.mergingClaimed }),
  "bar-conflict": changeBar({
    ...accepted,
    ...standingLiterals.conflictAuthor,
    mergeability: "conflict",
  }),
  "bar-refused": changeBar(
    accepted,
    receipt(mergePress, { stage: "refused", reason: "The merge was refused." }),
  ),
  "bar-dropped": changeBar({
    ...draft,
    ...standingLiterals.droppedInMate,
    state: "closed",
    closedAt,
    closedByMate: true,
  }),
  "bar-menu": changeBar({ ...accepted, ...standingLiterals.mergeableMainMoved }),
  "bar-not-now": changeBar({ ...accepted, ...standingLiterals.mergeWaitsChecks }),
  "bar-tooltip": changeBar(ready),
  "bar-unsent": changeBar(ready, receipt(acceptPress, { stage: "unsent", next: "send-again" })),
  "bar-unresolved": changeBar(
    ready,
    receipt(acceptPress, { stage: "unresolved", operationId: null, nextActor: "HQ" }),
  ),
  "bar-revision-moved": changeBar(
    ready,
    receipt(acceptPress, { stage: "refused", reason: "revision moved", code: "revision_moved" }),
  ),
};

// Task and Stage owners supply their own offers to the same bar.
export const offeredBarFixtures = {
  "bar-asks": {
    state: "Asks you",
    tone: "quiet",
    presses: [],
  },
  "bar-not-started": {
    state: "Not started · 1st in line",
    tone: "quiet",
    presses: [{ id: "take", label: "Take it", action: "take" }],
  },
  "bar-task-menu": {
    state: "In progress",
    tone: "quiet",
    presses: [
      { id: "done", label: "Mark done", action: "done", inMenu: true },
      { id: "release", label: "Put back", action: "release", inMenu: true },
      { id: "stop", label: "Stop this task", action: "stop", inMenu: true, destructive: true },
    ],
  },
  "bar-task-stopped": {
    state: "Stopped on an error",
    tone: "failed",
    presses: [{ id: "recover", label: "Let Auto try again", action: "retry" }],
  },
  "bar-add-stage": {
    state: "Not live yet",
    tone: "quiet",
    presses: [{ id: "add-stage", label: "Add stage", action: "add-stage", inMenu: true }],
  },
} satisfies Record<string, WorkBarInput<string>>;

function frame(id: string, bar: ReactElement) {
  return (
    <main className="flex h-dvh justify-end bg-background text-foreground" data-kit-state={id}>
      <div className="flex w-[435px] max-w-full flex-col justify-end border-s border-rule">
        {bar}
      </div>
    </main>
  );
}

export default {
  ...Object.fromEntries(
    Object.entries(changeBarFixtures).map(([id, input]) => [
      id,
      legacyStateElement(
        frame(id, <ChangeWorkBar {...input} onPress={() => {}} onRecover={() => {}} />),
        { viewer: { user: null, activeOrganization: null } },
      ),
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(offeredBarFixtures).map(([id, input]) => [
      id,
      frame(id, <OfferedWorkBar {...input} onPress={() => {}} />),
    ]),
  ),
} satisfies WorkStates;
