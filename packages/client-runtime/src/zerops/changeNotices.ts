import type { ChangeLink, HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { buildProgress } from "./buildProgress.ts";
import type { BuildState } from "./buildWords.ts";
import {
  acceptedVersionLine,
  changeStageDeployment,
  type ChangePlacement,
} from "./changeStatus.ts";
import { acceptanceMode, standingRow } from "./standingTable.ts";

type MergeHint =
  | { readonly kind: "ready" }
  | { readonly kind: "candidates"; readonly userIds: ReadonlyArray<string> };

const mergeEndReasons = {
  conflict: "conflict",
  refused: "refused",
  "check failed": "check-failed",
  "no right": "no-right",
  "turned off": "turned-off",
  "not now": "not-now",
} as const;
type MergeEndReason = (typeof mergeEndReasons)[keyof typeof mergeEndReasons];
const mergeEndReasonKeys: ReadonlyMap<string, MergeEndReason> = new Map(
  Object.entries(mergeEndReasons),
);

type MergedPhrase =
  | { readonly phraseKey: "merged-by-you" | "merged-by-rule" | "merged-in-mate" }
  | { readonly phraseKey: "merged-on-github"; readonly personId?: string | undefined }
  | { readonly phraseKey: "merged-by-person"; readonly personId: string }
  | {
      readonly phraseKey: "merged-as-part-of";
      readonly landing?:
        | { readonly number: number; readonly title: string | undefined }
        | undefined;
    };

type FailedBuild = Extract<BuildState, { kind: "failed" }>;

interface PreviewFailure {
  readonly origin: "accept" | "rebuild";
  readonly state: FailedBuild;
}

/** The failure evidence used by a chat fact or the repair notice that takes its place. */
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

type AcceptancePhrase =
  | { readonly phraseKey: "accepted"; readonly mergeHint?: MergeHint | undefined }
  | { readonly phraseKey: "version-accepted"; readonly version: number }
  | {
      readonly phraseKey: "accepted-by-your-setting" | "accepted-by-rule";
      readonly version: number;
    };

type NoticePhrase =
  | (AcceptancePhrase & { readonly line: string })
  | ({ readonly phraseKey: "preview-failed"; readonly buildId: string } & PreviewFailure)
  | { readonly phraseKey: "on-stage" }
  | { readonly phraseKey: "stage-failed"; readonly state: FailedBuild }
  | {
      readonly phraseKey: "asked-by-you" | "asks-you" | "asked-by-person";
      readonly authorId: string | null;
      readonly recipientId: string;
    }
  | {
      readonly phraseKey: "pr-opened" | "pr-updated-for-author" | "pr-updated";
      readonly pullNumber: number;
    }
  | (MergedPhrase & { readonly stageBuilding?: true })
  | { readonly phraseKey: "dropped-in-mate" }
  | { readonly phraseKey: "closed-on-github"; readonly authorId: string | null }
  | { readonly phraseKey: "your-change-closed-on-github" }
  | {
      readonly phraseKey: "commented";
      readonly personId: string | null;
      readonly toldMateProjectId: string;
    }
  | {
      readonly phraseKey: "not-merged" | "automatic-merge-ended";
      readonly reasonKey?: MergeEndReason | undefined;
    };

export type ChangeNoticeRow = NoticePhrase & {
  readonly key: string;
  readonly changeRef: ChangeLink & { readonly title: string };
  readonly at: string;
};

function mergeHintFor(change: HqChange): MergeHint | undefined {
  if (change.standing?.change?.kind !== "mergeable") return undefined;
  if (change.may?.includes("merge")) return { kind: "ready" };
  if (change.mergeCandidates?.length) {
    return { kind: "candidates", userIds: change.mergeCandidates };
  }
  return undefined;
}

/** The facts HQ showed this reader, keyed by their identity in the change. */
export function changeNoticeRows(
  changes: ReadonlyArray<HqChange> | undefined,
  mateProjectId: string,
  readerId: string,
  commentsOf?: (link: ChangeLink) => ReadonlyArray<HqChangeComment> | undefined,
  placement: ChangePlacement = {},
): ReadonlyArray<ChangeNoticeRow> {
  const rows = new Map<string, ChangeNoticeRow>();
  for (const change of changes ?? []) {
    if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue;
    const { standing, appId, repo, number, title, merge, acceptedVersion, asked, pullRequest } =
      change;
    const changeRef = { appId, repo, number };
    const prefix = `${appId}:${repo}#${number}`;
    const authorId = change.authorUserId ?? null;
    const author = authorId === readerId;
    const put = (fact: string, at: string, phrase: NoticePhrase, factTitle = title) => {
      const key = `${prefix}:${fact}`;
      // A replay without the rule note cannot replace explicit evidence of who merged.
      const previous = rows.get(key)?.phraseKey;
      if (previous === "merged-by-rule") return;
      if (previous !== undefined && phrase.phraseKey === "merged-in-mate") return;
      rows.set(key, { ...phrase, key, at, changeRef: { ...changeRef, title: factTitle } });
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
    const accepted = standing.change;
    const build = change.previewBuild;
    if (build?.state === "failed") {
      put(`preview-failed:${build.id}`, build.at, {
        phraseKey: "preview-failed",
        buildId: build.id,
        ...previewBuildFailure(build),
      });
    }

    const versions = [...(change.versions ?? []), ...(acceptedVersion ? [acceptedVersion] : [])];
    for (const version of versions) {
      const current = acceptedVersion?.number === version.number;
      let phrase: AcceptancePhrase = { phraseKey: "version-accepted", version: version.number };
      const mode =
        version.byRule === true ? acceptanceMode(change.authorUserId, readerId) : undefined;
      if (mode !== undefined) {
        phrase = { phraseKey: mode, version: version.number };
      } else if (version.number === 1) {
        phrase = { phraseKey: "accepted", mergeHint: current ? mergeHintFor(change) : undefined };
      }
      put(
        `accepted:${version.number}`,
        version.acceptedAt,
        { ...phrase, line: acceptedVersionLine(change, version, placement.previews) },
        version.title,
      );
    }

    if (pullRequest) {
      // HQ gives the PR identity and the Acceptance time, but no PR event time.
      const first = versions.find((version) => version.number === 1) ?? acceptedVersion;
      if (first) {
        put(
          `pr:${pullRequest.number}:opened`,
          first.acceptedAt,
          { phraseKey: "pr-opened", pullNumber: pullRequest.number },
          first.title,
        );
      }
      // An open GitHub route reports sending until the accepted head is in step.
      const inStep =
        pullRequest.state === "open" &&
        change.state === "open" &&
        change.mergeRoute?.via === "github" &&
        change.mergeRoute.awaits === undefined &&
        accepted !== null &&
        accepted.kind !== "sending";
      const mergedThatVersion =
        merge?.state === "merged" &&
        merge.via === "github" &&
        merge.version === acceptedVersion?.number;
      if (acceptedVersion && acceptedVersion.number > 1 && (inStep || mergedThatVersion)) {
        put(
          `pr:${pullRequest.number}:updated:${acceptedVersion.number}`,
          acceptedVersion.acceptedAt,
          {
            phraseKey: author ? "pr-updated-for-author" : "pr-updated",
            pullNumber: pullRequest.number,
          },
          acceptedVersion.title,
        );
      }
    }

    if (asked) {
      const recipient = asked.userId === readerId;
      put(
        `ask:${asked.at}`,
        asked.at,
        {
          phraseKey: author ? "asked-by-you" : recipient ? "asks-you" : "asked-by-person",
          authorId,
          recipientId: asked.userId,
        },
        acceptedVersion?.title,
      );
    }

    const mergedAt = change.mergedAt ?? change.closedAt;
    if (accepted?.kind === "merged" && mergedAt !== null) {
      const stage = changeStageDeployment(change, placement);
      let phrase: MergedPhrase;
      if (accepted.reason === "on GitHub") {
        phrase = {
          phraseKey: "merged-on-github",
          ...(merge?.state === "merged" ? { personId: merge.by } : {}),
        };
      } else if (accepted.reason === "as part of") {
        const number = change.landedWith;
        const landing =
          number === undefined
            ? undefined
            : {
                number,
                title: changes?.find(
                  (other) =>
                    other.appId === appId && other.repo === repo && other.number === number,
                )?.title,
              };
        phrase = { phraseKey: "merged-as-part-of", landing };
      } else if (accepted.note === "by rule") {
        phrase = { phraseKey: "merged-by-rule" };
      } else if (merge?.state === "merged") {
        const { by } = merge;
        phrase =
          by === readerId
            ? { phraseKey: "merged-by-you" }
            : { phraseKey: "merged-by-person", personId: by };
      } else {
        phrase = { phraseKey: "merged-in-mate" };
      }
      put(
        "merged",
        mergedAt,
        stage?.kind === "building" ? { ...phrase, stageBuilding: true } : phrase,
      );

      if (stage?.kind === "live" || stage?.kind === "failed") {
        const { job, ...state } = stage;
        put(
          `stage:${job.id}`,
          job.endedAt ?? job.at,
          state.kind === "live" ? { phraseKey: "on-stage" } : { phraseKey: "stage-failed", state },
        );
      }
    }
    const dropped = standingRow(change)?.phraseKey;
    if (
      (dropped === "dropped-in-mate" || dropped === "dropped-on-github") &&
      change.closedAt !== null
    ) {
      put(
        "closed",
        change.closedAt,
        dropped === "dropped-in-mate"
          ? { phraseKey: "dropped-in-mate" }
          : author
            ? { phraseKey: "your-change-closed-on-github" }
            : { phraseKey: "closed-on-github", authorId },
      );
    }
    if (accepted?.kind === "not-merged" && merge?.state === "refused") {
      put(
        `not-merged:${merge.id}`,
        change.updatedAt,
        {
          phraseKey: change.asks ? "not-merged" : "automatic-merge-ended",
          reasonKey: mergeEndReasonKeys.get(accepted.reason),
        },
        acceptedVersion?.title,
      );
    }
  }
  return [...rows.values()].sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
}
