import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationJob } from "@t3tools/shared/hqStream";
import type { HqWorkRow } from "@t3tools/shared/hqWork";

import { previewBuildParts } from "../partLook.ts";
import {
  STOP_WORDS,
  WORK_ENDED_WORD,
  workStepWords,
  type WorkCellId,
  type WorkState,
} from "../phaseWords.ts";
import type { WorkStep } from "./workStep.ts";

const rungNames = {
  "not-started": STOP_WORDS[0],
  "working-on": STOP_WORDS[1],
  checked: STOP_WORDS[2],
  merged: STOP_WORDS[3],
  live: STOP_WORDS[4],
} as const;

export type WorkRungId = keyof typeof rungNames;
const rungOrder = Object.keys(rungNames) as WorkRungId[];

const currentRung = {
  unknown: null,
  T1: "not-started",
  T2: "not-started",
  T2b: "not-started",
  T4: "not-started",
  T5: "not-started",
  T6: "not-started",
  T7: "not-started",
  T8: "not-started",
  T9: "not-started",
  T10: "not-started",
  T11: "not-started",
  T12: "not-started",
  T13: "not-started",
  T14: "not-started",
  D1: "working-on",
  D2: "working-on",
  D3: "working-on",
  D4: "working-on",
  D5: "working-on",
  D6: "checked",
  D7: "working-on",
  D8: "working-on",
  D9: "working-on",
  D10: "working-on",
  C1: "checked",
  C2: "checked",
  C3: "checked",
  C4: "checked",
  C4b: "checked",
  C5: "checked",
  C6: "checked",
  C6b: "checked",
  C6c: "checked",
  C7: "checked",
  C8: "checked",
  C9: "checked",
  C10: "checked",
  "C10-unavailable": "checked",
  C11: "checked",
  C12: "checked",
  C13: "checked",
  M1: "merged",
  M1g: "merged",
  M2: "merged",
  M3: "merged",
  M4: "merged",
  M5: "merged",
  M6: "merged",
  M7: "merged",
  M8: "merged",
  M9: "merged",
  M10: "live",
  M11: "merged",
  M12: "live",
  M13: "live",
  M14: "live",
  M14b: "live",
  "M2+M14": "live",
  M15: "live",
  M16: "live",
  M17: "live",
  M18: "live",
  M19: "live",
  L1: "live",
  L2: "live",
  L3: "live",
  L4: "live",
  L5: "live",
} satisfies Record<WorkCellId, WorkRungId | null>;

interface WorkRecordEvidence {
  /** HQ's Work timestamp for this particular move, when it has one. */
  readonly work?: { readonly at?: string | null };
}

interface WorkProgressEvidence {
  /** The Preview build of this revision or accepted version. */
  readonly previewBuild?: HqChange["previewBuild"];
  /** Stage's deploy receipts attributed to this merge. */
  readonly stageBuilds?: ReadonlyArray<
    Pick<HqNavigationJob, "id" | "service" | "state" | "at" | "endedAt" | "reason">
  >;
}

export interface WorkLadderHistory extends WorkProgressEvidence {
  readonly request?: WorkRecordEvidence & {
    readonly source: "chat" | "board";
    readonly by?: string;
    readonly taken?: { readonly mate: string; readonly by?: string };
  };
  readonly draft?: WorkRecordEvidence & {
    readonly version: number;
    readonly mate?: string;
    readonly triedVersion?: number;
  };
  readonly check?: WorkRecordEvidence & {
    readonly acceptedBy?: string;
    readonly version?: number;
    readonly passed?: boolean;
  };
  readonly merge?: WorkRecordEvidence & {
    readonly by?: string;
    readonly release?: { readonly tag: string; readonly others: number };
  };
  readonly live?: WorkRecordEvidence & { readonly tag: string };
  readonly failed?: HqWorkRow["failed"];
  /** The last Work cell before a drop, when it is known. */
  readonly beforeDrop?: WorkCellId;
}

interface WorkRecordLine {
  readonly text: string;
  readonly at?: string;
}

function record(evidence: WorkRecordEvidence, words: string, detail?: string): WorkRecordLine {
  const text = detail === undefined ? words : `${words} · ${detail}`;
  const at = evidence.work?.at;
  return at == null ? { text } : { text, at };
}

function rungRecords({ request, draft, check, merge, live }: WorkLadderHistory) {
  const by = (name: string | undefined) => (name === undefined ? "" : ` by ${name}`);
  const taken = request?.taken;
  const checkedVersion = check?.version === undefined ? "" : ` · version ${check.version}`;
  const release = merge?.release;
  const others = release?.others ?? 0;
  const together = others === 0 ? "" : ` with ${others} ${others === 1 ? "other" : "others"}`;
  return {
    "not-started":
      request === undefined
        ? undefined
        : record(
            request,
            `${request.source === "chat" ? "asked in chat" : "put on the Board"}${by(request.by)}`,
            taken === undefined ? undefined : `taken into ${taken.mate}${by(taken.by)}`,
          ),
    "working-on":
      draft === undefined
        ? undefined
        : record(
            draft,
            `${draft.mate === undefined ? "" : `${draft.mate} made `}version ${draft.version}`,
            draft.triedVersion === draft.version ? "tried on its Draft address" : undefined,
          ),
    checked:
      check === undefined
        ? undefined
        : record(
            check,
            `accepted${by(check.acceptedBy)}${checkedVersion}`,
            check.passed ? "clean build passed" : undefined,
          ),
    merged:
      merge === undefined
        ? undefined
        : record(
            merge,
            `merged${by(merge.by)}`,
            release === undefined ? undefined : `in ${release.tag}${together}`,
          ),
    live: live === undefined ? undefined : record(live, `live in ${live.tag}`),
  } satisfies Record<WorkRungId, WorkRecordLine | undefined>;
}

/** Use the steps reported for the current rung by the operation's owner. */
export function workProgress(row: WorkStep, evidence: WorkProgressEvidence = {}) {
  if (row.cell === "C12") return [];
  switch (currentRung[row.cell]) {
    case "working-on":
    case "checked":
      return previewBuildParts(evidence.previewBuild).flatMap(({ steps }) =>
        steps.map((step) => ({ kind: "build" as const, ...step })),
      );
    case "merged":
      if (row.stage?.branch !== undefined) return [{ kind: "stage-ci" as const, ...row.stage }];
      return (evidence.stageBuilds ?? []).map((job) => ({ kind: "stage-build" as const, ...job }));
    case "live": {
      const progress = row.releaseProgress;
      return progress === undefined
        ? []
        : [
            {
              kind: "release" as const,
              ...progress,
              text: workStepWords(progress.step, progress.total),
            },
          ];
    }
    default:
      return [];
  }
}

type WorkRungState = "passed" | "failed" | "current" | "future";
export type WorkRungTone = WorkStep["tone"] | "your-turn" | "unknown";

/** The signal for Work's current position, also used in compact change summaries. */
export function workRungTone(row: WorkStep): WorkRungTone {
  if (row.cell === "unknown" || row.cell === "L3" || row.cell === "M10" || row.cell === "M16")
    return "unknown";
  if (row.tone !== "quiet") return row.tone;
  if (row.cell === "C8" || row.cell === "C13" || row.cell === "M14b") return "failed";
  return row.waits ? "your-turn" : "quiet";
}

/** The card's five rungs and Now, using Work's standing, offers and history. */
export function workLadder(row: WorkStep, history: WorkLadderHistory = {}) {
  const struck = row.cell === "C12";
  const beforeDrop =
    struck && history.beforeDrop !== undefined ? currentRung[history.beforeDrop] : null;
  const current = beforeDrop ?? currentRung[row.cell];
  const currentIndex = current === null ? -1 : rungOrder.indexOf(current);
  const stageFailed = row.cell === "M2+M14" || history.failed?.includes("stage") === true;
  const records = rungRecords(history);
  const tone = workRungTone(row);
  const rungs = rungOrder.map((id, index) => {
    const state: WorkRungState =
      id === current
        ? "current"
        : index >= currentIndex
          ? "future"
          : id === "merged" && stageFailed
            ? "failed"
            : "passed";
    const line = state === "future" ? undefined : records[id];
    return {
      id,
      name: rungNames[id],
      state,
      ...(state === "current" ? { tone } : {}),
      ...(line === undefined ? {} : { record: line }),
    };
  });
  return { rungs, current, struck, now: { step: row, tone, progress: workProgress(row, history) } };
}

/** A stop of a piece of work's line: a rung, or Done for work that ended without reaching main. */
export type WorkLineStop = WorkRungId | "ended";

const lineStop = {
  notStarted: "not-started",
  making: "working-on",
  checked: "checked",
  merged: "merged",
  live: "live",
  ended: "ended",
} as const satisfies Record<WorkState, WorkLineStop>;

/** Work that ended without its code reaching main: it never stood at Checked, Merged or Live. */
const endedLine: ReadonlyArray<WorkLineStop> = ["not-started", "working-on", "ended"];

/**
 * A piece of work's line in a list row: the rungs as its stops, each named as its Work section is
 * headed, lit at the section HQ stands it in (`state`). Code runs to Live; merged code nothing says
 * goes live (`goesLive` false) ends at Merged; work that ended without its code reaching main draws
 * the shorter line to Done, lit at its end.
 */
export function workLine(state: WorkState, goesLive: boolean) {
  const ids: ReadonlyArray<WorkLineStop> =
    state === "ended"
      ? endedLine
      : goesLive || state === "live"
        ? rungOrder
        : rungOrder.slice(0, 4);
  return {
    stops: ids.map((id) => ({ id, name: id === "ended" ? WORK_ENDED_WORD : rungNames[id] })),
    at: ids.indexOf(lineStop[state]),
  };
}

/**
 * The tone a work's five-stop line is lit in at its stop: the attention ink while it waits on the
 * reader, failed where it failed, quiet before anyone took it, done from Merged on, else busy.
 */
export function workLineTone(
  at: number,
  { waits, failed }: { readonly waits: boolean; readonly failed: boolean },
): "neutral" | "info" | "success" | "warning" | "danger" {
  if (failed) return "danger";
  if (waits) return "warning";
  if (at <= 0) return "neutral";
  return at >= 3 ? "success" : "info";
}
