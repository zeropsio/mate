import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { standingRow } from "./standingTable.ts";

/** A merged change as the legacy application flow lists it. */
export interface YourAppChange {
  readonly kind: string;
  readonly mateProjectId: string;
  readonly repository: string;
  readonly title: string;
  readonly mergedAt: string | undefined;
  readonly landedOutside?: boolean | undefined;
  readonly headSha?: string | undefined;
  readonly mergeCommitSha?: string | undefined;
}

/** The version a stage runs, as its Mate's last envelope read it. */
export interface YourAppVersion {
  readonly commit: string | undefined;
  readonly at: string;
}

export interface YourAppHas {
  readonly phraseKey: "preview-version";
  readonly title?: string;
  readonly at?: string;
  readonly version: number;
}

export interface YourAppRead {
  readonly preview: ReadonlyArray<HqPreview> | undefined;
  readonly changes: ReadonlyArray<HqNavigationChange> | undefined;
  readonly history: ReadonlyArray<HqChange> | undefined;
}

/** The title and time enrich the exact Accepted version HQ reports on this Preview part. */
export function yourAppHas(
  input: YourAppRead & {
    readonly mateProjectId: string;
    readonly part: string;
  },
): YourAppHas | undefined {
  const preview = input.preview?.find((answer) => answer.part === input.part);
  const row = standingRow(preview);
  if (
    row?.phraseKey !== "preview-version" ||
    preview?.number === undefined ||
    preview.version === undefined
  ) {
    return undefined;
  }
  const matches = (change: Pick<HqChange, "repo" | "number" | "mateProjectId">) =>
    change.repo === preview.repo &&
    change.number === preview.number &&
    change.mateProjectId === input.mateProjectId;
  const listed = input.changes?.find(matches)?.acceptedVersion;
  const held = input.history?.find(matches);
  const latest = held?.acceptedVersion;
  const version =
    listed?.number === preview.version
      ? listed
      : latest?.number === preview.version
        ? latest
        : held?.versions?.find((candidate) => candidate.number === preview.version);
  return {
    phraseKey: row.phraseKey,
    version: preview.version,
    ...(version === undefined ? {} : { title: version.title, at: version.acceptedAt }),
  };
}
