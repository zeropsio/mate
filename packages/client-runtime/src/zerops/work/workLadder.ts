import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationJob } from "@t3tools/shared/hqStream";
import type { HqWorkReach, HqWorkRow } from "@t3tools/shared/hqWork";

import { previewBuildParts } from "../partLook.ts";
import {
  STOP_WORDS,
  WORK_PHASE,
  workStepWords,
  type WorkCellId,
  type WorkState,
} from "../phaseWords.ts";
import type { WorkStep } from "./workStep.ts";

const rungNames = {
  "working-on": STOP_WORDS[0],
  checked: STOP_WORDS[1],
  merged: STOP_WORDS[2],
  live: STOP_WORDS[3],
} as const;

export type WorkRungId = keyof typeof rungNames;
const rungOrder = Object.keys(rungNames) as WorkRungId[];

const currentRung = {
  unknown: null,
  T1: null,
  T2: null,
  T2b: null,
  T4: "working-on",
  T5: "working-on",
  T6: "working-on",
  T7: "working-on",
  T8: "working-on",
  T9: "working-on",
  T10: null,
  T11: null,
  T12: null,
  T13: "working-on",
  T14: "working-on",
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
  "C10-not-yet": "checked",
  "C10-unavailable": "checked",
  C11: "checked",
  C12: null,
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
  M10: "merged",
  M11: "merged",
  M12: "merged",
  M13: "merged",
  M14: "merged",
  M14b: "merged",
  "M2+M14": "merged",
  M15: "merged",
  M16: "merged",
  M17: "merged",
  M18: "merged",
  M19: "merged",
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
    "working-on":
      draft === undefined
        ? request === undefined || taken === undefined
          ? undefined
          : record(request, `taken into ${taken.mate}${by(taken.by)}`)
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
  const progress = row.releaseProgress;
  if (progress !== undefined)
    return [
      {
        kind: "release" as const,
        ...progress,
        text: workStepWords(progress.step, progress.total),
      },
    ];
  switch (currentRung[row.cell]) {
    case "working-on":
    case "checked":
      return previewBuildParts(evidence.previewBuild).flatMap(({ steps }) =>
        steps.map((step) => ({ kind: "build" as const, ...step })),
      );
    case "merged":
      if (row.stage?.branch !== undefined) return [{ kind: "stage-ci" as const, ...row.stage }];
      return (evidence.stageBuilds ?? []).map((job) => ({ kind: "stage-build" as const, ...job }));
    default:
      return [];
  }
}

type WorkRungState = "passed" | "failed" | "current" | "future";
export type WorkRungTone = WorkStep["tone"] | "your-turn" | "unknown";

/**
 * The signal for Work's current position, also used in compact change summaries. A change GitHub's
 * lost connection blocks (C13) failed nothing: it waits on whoever HQ asks to reconnect, as the
 * menu and the pill read the same step.
 */
export function workRungTone(row: WorkStep): WorkRungTone {
  if (row.cell === "unknown" || row.cell === "L3" || row.cell === "M10" || row.cell === "M16")
    return "unknown";
  if (row.tone !== "quiet") return row.tone;
  if (row.cell === "C8" || row.cell === "M14b") return "failed";
  return row.waits ? "your-turn" : "quiet";
}

/** The card's rungs and Now, using Work's standing, offers and history. */
export function workLadder(row: WorkStep, history: WorkLadderHistory = {}) {
  const struck = row.cell === "C12" || (row.state === "ended" && row.cell !== "T7");
  const current = struck ? null : currentRung[row.cell];
  const currentIndex = current === null ? -1 : rungOrder.indexOf(current);
  const stageFailed = row.cell === "M2+M14" || history.failed?.includes("stage") === true;
  const records = rungRecords(history);
  const tone = workRungTone(row);
  const rungs = (struck ? [] : rungOrder).map((id, index) => {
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

/**
 * Whether a work's line has a Live stop: only where HQ says this work can reach Production
 * (`reach`), or it is live. Where HQ has not said, it has none.
 */
export function workLiveStop(
  state: WorkState | "unknown" | undefined,
  reach: HqWorkReach | undefined,
): boolean {
  return state === "live" || reach?.production === true;
}

/**
 * The line on a work card, lit at the recorded phase. Backlog leaves it unlit. Only work HQ says
 * can reach Production has a Live stop (`workLiveStop`), and ended work has an outcome instead of
 * a line.
 */
export function workLine(state: WorkState, reach: HqWorkReach | undefined) {
  const phase = WORK_PHASE[state];
  const ids = phase === null ? [] : workLiveStop(state, reach) ? rungOrder : rungOrder.slice(0, 3);
  return {
    stops: ids.map((id) => ({ id, name: rungNames[id] })),
    at: (phase ?? 0) - 1,
  };
}
