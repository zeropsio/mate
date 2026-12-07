import type { ChangeLink, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { buildProgress } from "./buildProgress.ts";
import type { BuildState } from "./buildWords.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { changeWorkStep } from "./work/workStep.ts";

type FailedBuild = Extract<BuildState, { kind: "failed" }>;

interface PreviewFailure {
  readonly origin: "accept" | "rebuild";
  readonly state: FailedBuild;
}

/** The failure evidence of a Preview build, as the repair notice that tells it reads it. */
export function previewBuildFailure(build: NonNullable<HqChange["previewBuild"]>): PreviewFailure {
  const part = build.parts?.find((result) => result.outcome === "failed");
  const step = part ?? buildProgress(build.steps).find((result) => result.state === "failed");
  const reason = part?.reason ?? build.reason;
  return {
    origin: build.origin === "rebuild" ? "rebuild" : "accept",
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
    if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue;
    const { standing, appId, repo, number, title } = change;
    const changeRef = { appId, repo, number, title };
    const put = (fact: string, at: string, phrase: NoticePhrase) => {
      const key = `${appId}:${repo}#${number}:${fact}`;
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
    if (
      changeWorkStep(change, {}, unnamedStandingReader).cell === "C12" &&
      change.closedAt !== null
    ) {
      put("closed", change.closedAt, { phraseKey: "dropped" });
    }
  }
  return [...rows.values()].sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
}
