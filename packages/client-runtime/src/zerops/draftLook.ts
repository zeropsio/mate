import { isActiveChange, type HqChange } from "@t3tools/shared/hqChanges";
import { workTitleOf } from "./work/workTitle.ts";
import { standingFacts } from "./standingTable.ts";

type DraftDisposition = "open" | "accepted" | "dropped" | "unread";

export function draftDisposition(change: {
  readonly standing?: HqChange["standing"] | undefined;
  readonly acceptedVersion?: { readonly number: number } | undefined;
  readonly state?: string | undefined;
}): DraftDisposition {
  const draft = change.standing?.draft;
  if (draft?.kind === "unknown") return "unread";
  if (draft != null) return "open";
  if (change.standing?.change?.kind === "dropped" || change.state === "closed") return "dropped";
  return change.acceptedVersion === undefined ? "unread" : "accepted";
}

/** The one HQ read a review draws. Its accepted text stays with its version. */
export function changeReviewLook(
  change: HqChange,
  selectedVersion: number | undefined,
  mayAskMate = false,
) {
  const draft = selectedVersion === undefined && change.revision !== undefined;
  const version = draft ? undefined : change.acceptedVersion;
  return {
    row: standingFacts(change, mayAskMate),
    open: isActiveChange(change.state) && change.pullRequest?.state !== "merged",
    title: workTitleOf({
      repo: change.repo,
      title: version?.title ?? change.title,
      task: change.task,
    }),
    body: version?.body ?? change.body,
    head: version?.head ?? change.head,
    draft,
    version,
    versions: change.versions ?? [],
    revision: draft ? change.revision : undefined,
  };
}

export type ChangeReviewLook = ReturnType<typeof changeReviewLook>;
