import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";
import type { HqMate } from "./hq/client.ts";
import { knownWorkState, WORK_PHASE, type WorkStop, workPhase } from "./phaseWords.ts";
import { workStep, type WorkStep, type WorkStepReader, type WorkStepRow } from "./work/workStep.ts";

export type MateLineStanding = Pick<WorkStep, "word" | "tone"> & {
  readonly title: string;
  readonly repo?: string;
  readonly number?: number;
  readonly stop?: WorkStop | null | undefined;
  readonly asks: boolean;
  readonly reportedFailure?: true;
  /** HQ's Work row says the release carrying it failed (its `failed` holds `release`). */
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
  }: {
    readonly mateName?: string;
    readonly person?: WorkStepReader["person"];
    readonly projectId?: string;
    readonly userId?: string | undefined;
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
    ...ref,
    title,
    changeEvidence: change,
    standing: work.standing,
    state: knownWorkState(work.state) ?? "unknown",
    ask: asks?.[work.key] ?? null,
    busy: work.busy,
    failed: work.failed,
    liveTag: work.liveTag ?? undefined,
    mate: projectId,
  } satisfies WorkStepRow;
  const { state, word, tone, summary, readyDraft } = workStep(row, reader);
  return {
    ...link,
    stop: state === undefined || state === "unknown" ? null : WORK_PHASE[state],
    title,
    word,
    phase: workPhase({ word, summary }),
    tone,
    readyDraft,
    asks: row.ask !== null,
    ...(tone === "failed" && work.failed.length > 0 ? { reportedFailure: true } : {}),
    ...(work.failed.includes("release") ? { releaseFailed: true } : {}),
  } satisfies MateLineStanding & { readonly phase: string; readonly readyDraft: true | undefined };
}

export function standingBroke(standing: Pick<MateLineStanding, "tone">): boolean {
  return standing.tone === "failed";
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
