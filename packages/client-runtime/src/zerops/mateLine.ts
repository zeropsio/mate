import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";
import type { HqMate } from "./hq/client.ts";
import { knownWorkState, WORK_PHASE, type WorkStop } from "./phaseWords.ts";
import { workStep, type WorkStep, type WorkStepReader, type WorkStepRow } from "./work/workStep.ts";

export type MateLineStanding = Pick<WorkStep, "word" | "tone"> & {
  readonly title: string;
  readonly repo?: string;
  readonly number?: number;
  readonly stop?: WorkStop | null | undefined;
  /**
   * The stop its Mate's menu row marks: In progress and In review only, the stops its app bar
   * counts. A Work merged, live or not yet started is no mark on the row; a failed one keeps its
   * dot (`mateDot`).
   */
  readonly rowStop?: WorkStop | null;
  readonly asks: boolean;
  /** It failed, as its Mate's mark says (`mateWorkMarks`); before that is read, as its step does. */
  readonly failed: boolean;
  /** The release carrying it failed, as its step says (M14b). */
  readonly releaseFailed?: true;
};

/** The row and dot speak about the same Work key selected by HQ. */
export function currentWorkLine(
  mate: Pick<HqMate, "work"> | null | undefined,
  changes: ReadonlyArray<HqNavigationChange> | undefined,
  asks: Readonly<Record<string, HqWorkAsk>> | undefined,
  {
    mateName = "Its Mate",
    person = () => undefined,
    projectId,
    userId,
    mark,
  }: {
    readonly mateName?: string;
    readonly person?: WorkStepReader["person"];
    readonly projectId?: string;
    readonly userId?: string | undefined;
    /** Whether the selected Work failed, as the Mate's mark says it (`mateWorkMarks`); none before. */
    readonly mark?: { readonly failed: boolean } | undefined;
  } = {},
) {
  const work = mate?.work;
  if (work == null) return undefined;
  const { title } = work;
  const reader = { mateName, person, userId };
  const ref = workReference(work.key);
  const link = ref.change;
  const change =
    link === null
      ? undefined
      : changes?.find(({ repo, number }) => repo === link.repo && number === link.number);
  const row = {
    ...work,
    ...ref,
    changeEvidence: change,
    state: knownWorkState(work.state) ?? "unknown",
    ask: asks?.[work.key] ?? null,
    liveTag: work.liveTag ?? undefined,
    mate: projectId,
  } satisfies WorkStepRow;
  const { state, word, tone, cell } = workStep(row, reader);
  const stop = state === undefined || state === "unknown" ? null : WORK_PHASE[state];
  return {
    ...link,
    stop,
    rowStop: stop === WORK_PHASE.making || stop === WORK_PHASE.checked ? stop : null,
    title,
    word,
    tone,
    asks: row.ask !== null,
    failed: mark === undefined ? tone === "failed" : mark.failed,
    ...(cell === "M14b" ? { releaseFailed: true } : {}),
  } satisfies MateLineStanding;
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

/** The menu and application overview pair the same Work wording with its title. */
export function mateLineWords({ word, title }: MateLineStanding): string {
  return word === "" ? title : `${word} · ${title}`;
}
