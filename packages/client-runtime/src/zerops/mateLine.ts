import { displayChangeTitle } from "./projectFlow.ts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";
import type { HqMate } from "./hq/client.ts";
import { knownWorkState } from "./phaseWords.ts";
import { workStep, type WorkStep, type WorkStepReader, type WorkStepRow } from "./work/workStep.ts";

export type MateLineStanding = Pick<WorkStep, "word" | "tone"> & {
  readonly title: string;
  readonly repo?: string;
  readonly number?: number;
  readonly asks: boolean;
  readonly reportedFailure?: true;
};

function lineOf(
  row: WorkStepRow & { readonly title: string },
  reader: WorkStepReader,
): MateLineStanding {
  const { word, tone } = workStep(row, {}, reader);
  return {
    ...row.change,
    title: row.title,
    word,
    tone,
    asks: row.ask === undefined ? row.changeEvidence?.asks === true : row.ask !== null,
    ...(tone === "failed" && row.failed?.length ? { reportedFailure: true } : {}),
  };
}

/** The row and dot speak about the same Work key selected by HQ. */
export function currentWorkLine(
  mate: Pick<HqMate, "work" | "legacyWork"> | null | undefined,
  changes: ReadonlyArray<HqNavigationChange>,
  asks: Readonly<Record<string, HqWorkAsk>> | undefined,
  {
    mateName = "Its Mate",
    person = () => undefined,
    projectId,
  }: {
    readonly mateName?: string;
    readonly person?: WorkStepReader["person"];
    readonly projectId?: string;
  } = {},
): MateLineStanding | undefined {
  const work = mate?.work;
  const reader = { mateName, person };
  if (work === undefined) {
    const change = mate?.legacyWork;
    if (change === undefined) return undefined;
    return lineOf(
      {
        change,
        changeEvidence: change,
        title: displayChangeTitle(change),
      },
      reader,
    );
  }
  if (work === null) return undefined;
  const ref = workReference(work.key);
  const link = ref.change;
  const change =
    link === null
      ? undefined
      : changes.find(({ repo, number }) => repo === link.repo && number === link.number);
  const title = work.title ?? (change === undefined ? undefined : displayChangeTitle(change));
  if (title === undefined) return undefined;
  return lineOf(
    {
      ...ref,
      title,
      changeEvidence:
        link === null ? undefined : { ...change, ...link, standing: work.standing ?? undefined },
      state: knownWorkState(work.state) ?? "unknown",
      ask: asks?.[work.key] ?? null,
      busy: work.busy,
      failed: work.failed,
      liveTag: work.liveTag ?? undefined,
      mate: projectId,
    },
    reader,
  );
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
