import type { ComponentProps } from "react";

import { CheckedTabView } from "~/components/zerops/work/CheckedTab";
import type { MergeAllState } from "~/components/zerops/work/mergeAll.logic";
import type { WorkPhase, WorkRow } from "~/components/zerops/work/work.logic";
import { WorkFilter } from "~/components/zerops/work/WorkFilter";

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
): WorkRow {
  const words = waits ? "Accepted by you" : "Accepted by Theo";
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
      numberLabel: `#${number}`,
      who,
      status: { phase: "checked", kind: "open", short: words, sentence: words, accepted: words },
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
const empty: WorkPhase = { count: 0, waits: 0, items: [] };

function shown(
  mergeAll: MergeAllState,
  rows: ReadonlyArray<WorkRow>,
  waits: number,
  merged: ReadonlyArray<WorkRow> = [],
) {
  const props: ComponentProps<typeof CheckedTabView> = {
    faceOf: undefined,
    mateOf: (id) => mates[id as keyof typeof mates],
    onOpen: noAction,
    onMergeAll: noAction,
    onStop: noAction,
    tabs: {
      active: "preview",
      phases: {
        draft: empty,
        preview: { count: rows.length, waits, items: rows },
        stage: { count: merged.length, waits: 0, items: merged },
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
            { link: link(2), outcome: { kind: "merged" } },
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

export default {
  "mergeall-idle": stateElement(sequenceFlow, "mergeall-idle"),
  "mergeall-running": stateElement(sequenceFlow, "mergeall-running"),
  "mergeall-done": stateElement(sequenceFlow, "mergeall-done"),
  "mergeall-unsent": stateElement(sequenceFlow, "mergeall-unsent"),
} satisfies WorkStates;
