import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { Says } from "@t3tools/shared/says";
import { changeWorkKey, workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";
import type { HqMate } from "./hq/client.ts";
import { changeListTone, listChangeWords } from "./changeWords.ts";
import { knownWorkState, WORK_PHASE, type WorkStop } from "./phaseWords.ts";
import { changeGithubFree } from "./standingTable.ts";
import { workStep, type WorkStep, type WorkStepReader, type WorkStepRow } from "./work/workStep.ts";

/** What its Mate's menu row counts, as its app bar does: its works Drafts and Pull requests. */
export interface MateRowCount {
  readonly count: number;
  /** One of them asks the reader (HQ's ask of its key). */
  readonly waits: boolean;
}

export type MateLineStanding = Pick<WorkStep, "word" | "tone"> & {
  readonly title: string;
  readonly display?: Says;
  readonly number?: number;
  readonly stop?: WorkStop | null | undefined;
  /**
   * The one count its Mate's menu row draws: the Mate's open Work HQ holds Drafts and Pull
   * review (`HqMate.open`); none while it holds none, or until HQ answers.
   */
  readonly count?: MateRowCount | undefined;
  readonly asks: boolean;
  /** It failed, as its Mate's mark says (`mateWorkMarks`); before that is read, as its step does. */
  readonly failed: boolean;
  /** The release carrying it failed, as its step says (M14b). */
  readonly releaseFailed?: true;
};

/** The row and dot speak about the same Work key selected by HQ. */
export function currentWorkLine(
  mate: Pick<HqMate, "work" | "open"> | null | undefined,
  changes: ReadonlyArray<HqNavigationChange> | undefined,
  asks: Readonly<Record<string, HqWorkAsk>> | undefined,
  {
    mateName = "Its Mate",
    person = () => undefined,
    projectId,
    userId,
    now,
    mark,
  }: {
    readonly mateName?: string;
    readonly person?: WorkStepReader["person"];
    readonly projectId?: string;
    readonly now?: number;
    readonly userId?: string | undefined;
    /** How the selected Work's card stands, as the Mate's mark says it (`mateWorkMarks`); none before. */
    readonly mark?: { readonly failed: boolean; readonly motion?: string | null } | undefined;
  } = {},
) {
  const work = mate?.work;
  if (work == null) return undefined;
  const { title } = work;
  // Needs you counts a connection's repair once for the organization; each change it holds still asks.
  const repairs = (changes ?? []).flatMap((change) => {
    const free = changeGithubFree(change);
    return free?.mine === true
      ? [[changeWorkKey(change.number), { kind: free.move, since: change.updatedAt }] as const]
      : [];
  });
  const asked = { ...asks, ...Object.fromEntries(repairs) };
  const reader = { mateName, person, userId };
  const ref = workReference(work.key);
  const link = ref.change;
  const change = link === null ? undefined : changes?.find(({ number }) => number === link);
  const row = {
    ...work,
    ...ref,
    changeEvidence: change,
    state: knownWorkState(work.state) ?? "unknown",
    ask: asked[work.key] ?? null,
    liveTag: work.liveTag ?? undefined,
    mate: projectId,
  } satisfies WorkStepRow;
  const reading =
    link !== null && (row.state === "making" || row.state === "checked")
      ? listChangeWords(work.said ? work : (change ?? work), {
          ...reader,
          ...(now !== undefined && { now }),
        })
      : undefined;
  if (reading && link !== null) {
    const tone = changeListTone(reading.now);
    return {
      number: link,
      title,
      word: reading.now.label,
      tone,
      display: reading.now,
      stop: row.state === "making" ? 1 : 2,
      count: rowCount(mate?.open, asked),
      asks: row.ask !== null,
      failed: tone === "failed",
    } as const satisfies MateLineStanding;
  }
  const { state, cell, ...step } = workStep(row, reader);
  // An open change moves only where its card says it does, in the card's word.
  const motion = mark?.motion;
  const word = motion ?? step.word;
  const tone =
    typeof motion === "string"
      ? "busy"
      : motion === null && step.tone === "busy"
        ? "quiet"
        : step.tone;
  const stop = state === undefined || state === "unknown" ? null : WORK_PHASE[state];
  return {
    ...(link === null ? {} : { number: link }),
    stop,
    count: rowCount(mate?.open, asked),
    title,
    word,
    tone,
    asks: row.ask !== null,
    failed: mark === undefined ? step.tone === "failed" : mark.failed,
    ...(cell === "M14b" ? { releaseFailed: true } : {}),
  } satisfies MateLineStanding;
}

function rowCount(
  open: HqMate["open"],
  asks: Readonly<Record<string, HqWorkAsk>> | undefined,
): MateRowCount | undefined {
  if (open === undefined) return undefined;
  const keys = [...open.making, ...open.checked];
  if (keys.length === 0) return undefined;
  return {
    count: keys.length,
    waits: keys.some((key) => asks?.[key] !== undefined),
  };
}

export function standingBroke(standing: Pick<MateLineStanding, "failed">): boolean {
  return standing.failed;
}

/** Ink for the selected Work, or an unread dot. */
export function mateDot(line: MateLineStanding | undefined, unseen: boolean) {
  if (line !== undefined && standingBroke(line)) return "failed";
  if (line?.asks === true) return "attention";
  return unseen ? "unread" : undefined;
}
