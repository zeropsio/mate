import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { baseNote } from "./baseNote.ts";
import { standingRow } from "./standingTable.ts";

export interface YourAppHas {
  readonly phraseKey: "preview-version";
  readonly title?: string;
  readonly at?: string;
  readonly version: number;
}

interface PlacedVersion extends YourAppHas {
  readonly change: {
    readonly repo: string;
    readonly number: number;
    readonly disposition: "not-merged" | "merged" | "dropped" | undefined;
    readonly mainMoved: boolean;
    readonly earlierVersions: boolean;
    readonly build: HqChange["previewBuild"];
    readonly notes?: ReturnType<typeof baseNote>;
  };
}

export type PreviewAtAddress =
  | { readonly kind: "version"; readonly has: PlacedVersion | undefined }
  | { readonly kind: "work"; readonly title: string | undefined }
  | { readonly kind: "unpassed"; readonly failed?: true; readonly at?: string }
  | { readonly kind: "birth" | "unknown" };

export interface YourAppRead {
  readonly preview: ReadonlyArray<HqPreview> | undefined;
  readonly changes: ReadonlyArray<HqNavigationChange> | undefined;
  readonly history: ReadonlyArray<HqChange> | undefined;
}

const matchesPreview =
  (preview: HqPreview, projectId: string) =>
  (change: Pick<HqChange, "repo" | "number" | "mateProjectId">) =>
    change.repo === preview.repo &&
    change.number === preview.number &&
    change.mateProjectId === projectId;

/** The title and time enrich the exact Accepted version HQ reports on this Preview part. */
export function yourAppHas(
  input: YourAppRead & {
    readonly mateProjectId: string;
    readonly part: string;
  },
): PlacedVersion | undefined {
  const preview = input.preview?.find((answer) => answer.part === input.part);
  const row = standingRow(preview);
  if (
    row?.phraseKey !== "preview-version" ||
    preview?.number === undefined ||
    preview.version === undefined
  ) {
    return undefined;
  }
  const matches = matchesPreview(preview, input.mateProjectId);
  const listed = input.changes?.find(matches);
  const held = input.history?.find(matches);
  const record = listed ?? held;
  const current = listed?.acceptedVersion;
  const latest = held?.acceptedVersion;
  const version =
    current?.number === preview.version
      ? current
      : latest?.number === preview.version
        ? latest
        : held?.versions?.find((candidate) => candidate.number === preview.version);
  const standing = record?.standing?.change;
  const disposition =
    record?.state === "merged"
      ? "merged"
      : record?.state === "closed"
        ? "dropped"
        : record?.state === "open"
          ? "not-merged"
          : undefined;
  const build = record?.previewBuild;
  const notes = record === undefined ? [] : baseNote(record);
  return {
    phraseKey: row.phraseKey,
    version: preview.version,
    ...(version === undefined ? {} : { title: version.title, at: version.acceptedAt }),
    change: {
      repo: preview.repo,
      number: preview.number,
      disposition,
      mainMoved:
        record?.acceptedVersion?.number === preview.version &&
        standing?.kind === "mergeable" &&
        standing.notes?.includes("main moved") === true,
      earlierVersions:
        record?.may?.includes("review") === true &&
        Math.max(preview.version, record.acceptedVersion?.number ?? 0) > 1,
      build: build?.version === preview.version ? build : undefined,
      ...(notes.length === 0 ? {} : { notes }),
    },
  };
}

/** The placement for this part. Only the active deploy can prove a failed build is serving. */
export function previewAtAddress(input: {
  readonly read: YourAppRead | undefined;
  readonly preview: HqPreview | undefined;
  readonly projectId: string;
  readonly activeVersion?:
    | { readonly id?: string; readonly activationDate?: string | null }
    | undefined;
}): {
  readonly standing: PreviewAtAddress;
  readonly failedBuild?: NonNullable<HqChange["previewBuild"]>;
} {
  const { read, preview, projectId, activeVersion } = input;
  if (preview?.kind === "version") {
    const has =
      read === undefined
        ? undefined
        : yourAppHas({ ...read, mateProjectId: projectId, part: preview.part });
    return { standing: { kind: "version", has } };
  }
  if (preview?.kind === "work") {
    const matches = matchesPreview(preview, projectId);
    const change = read?.changes?.find(matches) ?? read?.history?.find(matches);
    return { standing: { kind: "work", title: change?.title } };
  }
  if (preview?.kind === "unpassed") {
    const activeVersionId = activeVersion?.id;
    if (activeVersionId !== undefined) {
      for (const change of [...(read?.changes ?? []), ...(read?.history ?? [])]) {
        const build = change.previewBuild;
        if (
          change.mateProjectId !== projectId ||
          build?.repo !== preview.repo ||
          build.state !== "failed"
        )
          continue;
        const part = build.parts?.find(
          (part) => part.part === preview.part && part.appVersionId === activeVersionId,
        );
        if (part === undefined) continue;
        const at = part.probe?.at ?? activeVersion?.activationDate;
        return {
          standing: { kind: "unpassed", failed: true, ...(at == null ? {} : { at }) },
          failedBuild: build,
        };
      }
    }
    return { standing: { kind: "unpassed" } };
  }
  return { standing: { kind: preview?.kind ?? "unknown" } };
}
