import type { ComponentProps } from "react";

import { CheckedTabView } from "~/components/zerops/work/CheckedTab";
import type { WorkBatchState } from "~/components/zerops/work/workBatch.logic";
import type { WorkRow } from "~/components/zerops/work/work.logic";
import { WorkFilter } from "~/components/zerops/work/WorkFilter";
import { WorkingOnTabView } from "~/components/zerops/work/WorkingOnTab";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import type { WorkStates } from "../workHarness";

const repo = "web";
const appId = "delete-me";
const link = (number: number) => ({ appId, repo, number });
const noAction = () => {};

function row(
  number: number,
  title: string,
  mateProjectId: string,
  who: string,
  waits: boolean,
  phase: "checked" | "making" = "checked",
): WorkRow {
  const words =
    phase === "checked"
      ? waits
        ? "Accepted by you"
        : "Accepted by Theo"
      : waits
        ? "Draft ready"
        : "In progress";
  return {
    kind: "change",
    key: `${repo}#${number}`,
    task: null,
    waits,
    mine: waits,
    change: {
      pull: {
        repository: repo,
        number,
        title,
        kind: "code",
        mateProjectId,
        url: undefined,
        merged: false,
        mergedAt: undefined,
        headSha: undefined,
        baseBranch: "main",
        line: `${repo} #${number}`,
        updatedAt: undefined,
      },
      holder: waits ? { kind: "person", userId: "u-harness", name: "you" } : { kind: "mate" },
      endsMerged: false,
      numberLabel: `#${number}`,
      who,
      status: {
        phase,
        kind: "open",
        short: words,
        sentence: words,
        ...(phase === "checked" ? { accepted: words } : {}),
      },
      asks: waits,
      next: undefined,
      button: undefined,
      stuck: false,
    },
  };
}

const undo = row(2, "Undo for deleted items", "anya", "You", true);
const restore = row(8, "Bulk restore", "lark", "You", true);
const search = row(10, "Deleted items in search", "vira", "Theo", false);
const mates = {
  anya: { name: "Anya", tint: "sky" },
  lark: { name: "Lark", tint: "olive" },
  vira: { name: "Vira", tint: "violet" },
} as const;
const empty = { count: 0, waits: 0 };

function shown(
  mergeAll: WorkBatchState,
  rows: ReadonlyArray<WorkRow>,
  waits: number,
  merged: ReadonlyArray<WorkRow> = [],
) {
  const props: ComponentProps<typeof CheckedTabView> = {
    faceOf: undefined,
    mateOf: (id) => mates[id as keyof typeof mates],
    onOpen: noAction,
    onBatchPress: noAction,
    tabs: {
      active: "preview",
      phases: {
        draft: empty,
        preview: { count: rows.length, waits },
        stage: { count: merged.length, waits: 0 },
        production: empty,
      },
      notLiveYet: true,
      onSelect: noAction,
    },
    rows,
    count: waits,
    mergeAll,
    children: <WorkFilter groupId={appId} hasOthers mine={false} />,
  };
  return {
    kind: "arrival" as const,
    initial: {
      ...props,
      rows: [],
      count: 0,
      reading: true,
      mergeAll: { kind: "idle" } as const,
      children: undefined,
      tabs: { ...props.tabs, phases: { ...props.tabs.phases, preview: empty, stage: empty } },
    },
    props,
  };
}

const sequenceFlow = defineFlow(
  {
    ...workStates,
    states: [
      { id: "mergeall-idle", label: "mergeall-idle" },
      { id: "mergeall-running", label: "mergeall-running" },
      { id: "mergeall-done", label: "mergeall-done" },
      { id: "mergeall-unsent", label: "mergeall-unsent" },
    ],
  },
  {
    view: CheckedTabView,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: {
      "mergeall-idle": shown({ kind: "idle" }, [undo, restore, search], 2),
      "mergeall-running": shown(
        { kind: "running", current: link(2), position: 1, total: 2, results: [] },
        [restore, undo, search],
        2,
      ),
      "mergeall-done": shown(
        {
          kind: "done",
          results: [
            { link: link(2), outcome: { kind: "succeeded" } },
            {
              link: link(8),
              outcome: { kind: "conflict", reason: "It no longer merges cleanly into main." },
            },
          ],
        },
        [restore, search],
        1,
        [{ ...undo, waits: false }],
      ),
      "mergeall-unsent": shown(
        {
          kind: "done",
          results: [
            {
              link: link(2),
              outcome: { kind: "unsent", reason: "HQ is restarting. Try again shortly." },
            },
          ],
        },
        [undo, restore, search],
        2,
      ),
    },
  },
);

const drafts = [
  row(12, "Bulk restore", "lark", "You", true, "making"),
  row(10, "Deleted items in search", "anya", "You", true, "making"),
  row(8, "Restore from a saved list", "lark", "You", true, "making"),
  row(4, "Sort deleted items by date", "anya", "You", true, "making"),
];
const making = row(13, "Restore to another list", "vira", "Theo", false, "making");
const inFlight = {
  current: link(4),
  position: 2,
  total: 5,
  results: [{ link: link(2), outcome: { kind: "succeeded" } }],
} as const;

function working(
  acceptAll: WorkBatchState,
  waiting: ReadonlyArray<WorkRow>,
): ComponentProps<typeof WorkingOnTabView> {
  const rows = [...waiting, making];
  return {
    tabs: {
      active: "draft",
      phases: {
        draft: { count: rows.length, waits: waiting.length },
        preview: { count: 1, waits: 0 },
        stage: empty,
        production: empty,
      },
      notLiveYet: true,
      onSelect: noAction,
    },
    faceOf: undefined,
    mateOf: (id) => mates[id as keyof typeof mates],
    notStarted: [],
    onOpen: noAction,
    reading: false,
    readFailed: false,
    rows,
    count: waiting.length,
    acceptAll,
    onBatchPress: noAction,
  };
}

const acceptFlow = defineFlow(
  {
    ...workStates,
    states: [
      { id: "acceptall-running", label: "acceptall-running" },
      { id: "acceptall-stopping", label: "acceptall-stopping" },
      { id: "acceptall-done", label: "acceptall-done" },
    ],
  },
  {
    view: WorkingOnTabView,
    frame: "panel",
    sheetWidth: 435,
    panel: { kind: "work", mate: undefined },
    states: {
      "acceptall-running": working({ kind: "running", ...inFlight }, drafts),
      "acceptall-stopping": working({ kind: "stopping", ...inFlight }, drafts),
      "acceptall-done": working(
        {
          kind: "done",
          results: [
            ...inFlight.results,
            {
              link: link(4),
              outcome: { kind: "refused", reason: "The Draft has changed. Open the newer work." },
            },
          ],
        },
        [drafts[0]!, drafts[3]!],
      ),
    },
  },
);

export default {
  "acceptall-running": stateElement(acceptFlow, "acceptall-running"),
  "acceptall-stopping": stateElement(acceptFlow, "acceptall-stopping"),
  "acceptall-done": stateElement(acceptFlow, "acceptall-done"),
  "mergeall-idle": stateElement(sequenceFlow, "mergeall-idle"),
  "mergeall-running": stateElement(sequenceFlow, "mergeall-running"),
  "mergeall-done": stateElement(sequenceFlow, "mergeall-done"),
  "mergeall-unsent": stateElement(sequenceFlow, "mergeall-unsent"),
} satisfies WorkStates;
