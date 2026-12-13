import type { ChangeLink, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import { buildProgress } from "./buildProgress.ts";
import { isRecipeChange } from "./projectFlow.ts";
import type { BuildState, PreviewBuildOrigin } from "./buildWords.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { changeWorkStep } from "./work/workStep.ts";

type FailedBuild = Extract<BuildState, { kind: "failed" }>;

interface PreviewFailure {
  readonly origin: PreviewBuildOrigin;
  readonly state: FailedBuild;
}

/** A list of files after a colon, the change card's line to show: "apps/web/a.tsx, b.tsx". */
const FILE_LIST = /^[^\s,]+[./][^\s,]*(?:, [^\s,]+[./][^\s,]*)*$/u;

/**
 * A failure's reason as a short word says it (a quote, a row's words): without a list of files
 * that follows its first colon, any other reason whole, so a shell's own colons ("sh: line 1:
 * exec: gunicorn: not found") stay in it.
 */
export function reasonLead(reason: string | null | undefined): string | undefined {
  if (reason == null) return undefined;
  const colon = reason.indexOf(": ");
  const lead =
    colon !== -1 && FILE_LIST.test(reason.slice(colon + 2).trim())
      ? reason.slice(0, colon)
      : reason;
  return lead.replace(/\.$/u, "");
}

/** The failure evidence of a Preview build, as the repair notice that tells it reads it. */
export function previewBuildFailure(build: NonNullable<HqChange["previewBuild"]>): PreviewFailure {
  const part = build.parts?.find((result) => result.outcome === "failed");
  const step = part ?? buildProgress(build.steps).find((result) => result.state === "failed");
  const reason = part?.reason ?? build.reason;
  return {
    origin: build.origin,
    state: {
      kind: "failed",
      ...(step === undefined
        ? {}
        : {
            step: { part: step.part, ...(step.phase === undefined ? {} : { phase: step.phase }) },
          }),
      ...(reason === undefined ? {} : { reason }),
    },
  };
}

type NoticePhrase =
  | { readonly phraseKey: "merged" | "dropped" }
  | {
      readonly phraseKey: "commented";
      readonly personId: string | null;
      readonly toldMateProjectId: string;
    };

/**
 * A fact about one of the Mate's changes, at the time HQ recorded it: its Merge, its end without
 * one (dropped in Mate or closed on GitHub), and a comment HQ told the Mate of. A conversation
 * keeps the Merge and the end as what its turn reads, and draws a line only for the comment
 * (`drawsNotice`): how a change stands is said by its box.
 */
export type ChangeNoticeRow = NoticePhrase & {
  readonly key: string;
  readonly changeRef: ChangeLink & { readonly title: string };
  readonly at: string;
};

/** The facts HQ showed this reader, keyed by their identity in the change. */
export function changeNoticeRows(
  changes: ReadonlyArray<HqChange> | undefined,
  mateProjectId: string,
  commentsOf?: (link: ChangeLink) => ReadonlyArray<HqChangeComment> | undefined,
): ReadonlyArray<ChangeNoticeRow> {
  const rows = new Map<string, ChangeNoticeRow>();
  for (const change of changes ?? []) {
    if (change.mateProjectId !== mateProjectId || isRecipeChange(change)) continue;
    const { standing, appId, number, title } = change;
    const changeRef = { appId, number, title };
    const put = (fact: string, at: string, phrase: NoticePhrase) => {
      const key = `${appId}#${number}:${fact}`;
      rows.set(key, { ...phrase, key, at, changeRef });
    };

    for (const comment of commentsOf?.(changeRef) ?? []) {
      if (comment.told === undefined) continue;
      put(`comment:${comment.id}`, comment.told.at, {
        phraseKey: "commented",
        personId: comment.authorUserId,
        toldMateProjectId: comment.told.mateProjectId,
      });
    }

    if (!standing || standing.draft?.kind === "unknown" || standing.change?.kind === "unknown")
      continue;
    const mergedAt = change.mergedAt ?? change.closedAt;
    if (standing.change?.kind === "merged" && mergedAt !== null) {
      put("merged", mergedAt, { phraseKey: "merged" });
    }
    if (changeWorkStep(change, unnamedStandingReader).cell === "C12" && change.closedAt !== null) {
      put("closed", change.closedAt, { phraseKey: "dropped" });
    }
  }
  return [...rows.values()].sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
}
