import { isActiveChange, type ChangeHeads, type HqChange } from "@t3tools/shared/hqChanges";
import { changeWorkTitle } from "./work/workTitle.ts";
import { changeRow } from "./standingTable.ts";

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

export function selectedChange(change: HqChange, version: number | undefined) {
  if (version === undefined) return change;
  const { said, previewBuild, acceptedVersion, ...record } = change;
  const draft = said?.facts.side === "draft" || said?.besideFacts?.side === "draft";
  const matches = acceptedVersion?.number === version;
  const selected =
    matches &&
    previewBuild &&
    (previewBuild.version === version ||
      (previewBuild.version === undefined && previewBuild.id === acceptedVersion.buildId));
  return {
    ...record,
    ...(matches && { acceptedVersion }),
    ...(matches && !draft && said && { said }),
    ...(selected && { previewBuild }),
  };
}

/**
 * The one HQ read a review draws, titled by the Work title on its own record. Its accepted
 * text stays with its version.
 */
export function changeReviewLook(
  change: HqChange,
  selectedVersion: number | undefined,
  mayAskMate = false,
) {
  const draft = selectedVersion === undefined && change.revision !== undefined;
  const version = draft ? undefined : change.acceptedVersion;
  return {
    mayAskMate,
    selectedVersion,
    row: changeRow(change),
    // GitHub merged each pull request and HQ has not landed them yet.
    open:
      isActiveChange(change.state) &&
      !change.repos.every(({ pullRequest }) => pullRequest?.state === "merged"),
    title: changeWorkTitle(change),
    body: version?.body ?? change.body,
    heads: version === undefined ? workingHeads(change) : versionHeads(version),
    draft,
    version,
    versions: change.versions ?? [],
    revision: draft ? change.revision : undefined,
  };
}

export type ChangeReviewLook = ReturnType<typeof changeReviewLook>;

/** The change's head in each repository whose branch holds one, as a revision's `heads` names them. */
export const workingHeads = (change: Pick<HqChange, "repos">): ChangeHeads =>
  Object.fromEntries(
    change.repos.flatMap(({ repo, head }) => (head === null ? [] : [[repo, head] as const])),
  );

/** The heads an Accepted version froze, by repository. */
export const versionHeads = (version: NonNullable<HqChange["acceptedVersion"]>): ChangeHeads =>
  Object.fromEntries(version.repos.map(({ repo, head }) => [repo, head] as const));
