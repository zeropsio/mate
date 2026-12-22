/**
 * What a Mate's copy holds that HQ does not: its commits since the ref HQ holds of it and its edits
 * not committed, read from the Mate's computer (`reviewPreview`, the Code page's source), once as
 * the page that shows it opens and on Read again, never on a cadence. A stopped or silent Mate
 * answers nothing, and nothing is said.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { parseChangeDiff, type ChangeDiffFile } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { reviewEnvironment } from "~/state/review";
import { useEnvironmentQuery } from "~/state/query";

/** One file of the copy's own work, as a change's file row draws it. */
export interface CopyWorkFile {
  readonly path: string;
  readonly status: string;
  readonly additions: number;
  readonly deletions: number;
  readonly previousPath?: string | undefined;
}

/** The copy's work beyond the ref: its files, each one's lines, and the branch it is on. */
export interface CopyWork {
  /** The branch the copy is on (`branch-range`'s head); none for a detached copy. */
  readonly branch: string | undefined;
  readonly files: ReadonlyArray<CopyWorkFile>;
  readonly diffOf: (path: string) => ChangeDiffFile | undefined;
  readonly readAgain: () => void;
}

/** The working tree's and the branch's patches joined per file: the branch's hunks, then the edits'. */
function joined(
  sources: ReadonlyArray<{
    readonly diff: string;
    readonly files?: ReadonlyArray<{
      readonly path: string;
      readonly previousPath: string | null;
      readonly additions: number;
      readonly deletions: number;
    }>;
  }>,
): {
  readonly files: ReadonlyArray<CopyWorkFile>;
  readonly diffs: ReadonlyMap<string, ChangeDiffFile>;
} {
  const files = new Map<string, CopyWorkFile>();
  const diffs = new Map<string, ChangeDiffFile>();
  for (const source of sources) {
    const parsed = parseChangeDiff(source.diff);
    for (const stat of source.files ?? []) {
      const held = files.get(stat.path);
      files.set(stat.path, {
        path: stat.path,
        status: "unknown",
        additions: (held?.additions ?? 0) + stat.additions,
        deletions: (held?.deletions ?? 0) + stat.deletions,
        ...(stat.previousPath === null ? {} : { previousPath: stat.previousPath }),
      });
    }
    for (const [path, diff] of parsed) {
      const held = diffs.get(path);
      diffs.set(
        path,
        held === undefined ? diff : { ...held, hunks: [...held.hunks, ...diff.hunks] },
      );
    }
  }
  return { files: [...files.values()], diffs };
}

/**
 * The copy at `cwd`'s work beyond `baseRef` (a change's pushed head; none: the branch's own base),
 * on the Mate's computer `environmentId`; none while it is read, where the Mate does not answer,
 * or where it holds nothing more.
 */
export function useCopyWork(
  target: {
    readonly environmentId: EnvironmentId;
    readonly cwd: string;
    readonly baseRef?: string | undefined;
  } | null,
): CopyWork | undefined {
  const query = useEnvironmentQuery(
    target === null
      ? null
      : reviewEnvironment.diffPreview({
          environmentId: target.environmentId,
          input: {
            cwd: target.cwd,
            ...(target.baseRef === undefined ? {} : { baseRef: target.baseRef }),
          },
        }),
  );
  const { data, refresh } = query;
  return useMemo(() => {
    if (data === null) return undefined;
    const range = data.sources.find((source) => source.kind === "branch-range");
    const { files, diffs } = joined(
      data.sources.filter(
        (source) => source.kind === "working-tree" || source.kind === "branch-range",
      ),
    );
    if (files.length === 0) return undefined;
    const branch = range?.headRef ?? undefined;
    return {
      branch: branch === "HEAD" ? undefined : branch,
      files,
      diffOf: (path: string) => diffs.get(path),
      readAgain: refresh,
    };
  }, [data, refresh]);
}
