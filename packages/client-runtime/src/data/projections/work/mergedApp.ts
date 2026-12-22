import type { AppWorkRead, AppWorkRow } from "../appWork.ts";

/** One change on the merged app's list: its number, its Work title, and when it got there. */
export interface MergedAppChange {
  readonly number: number;
  readonly title: string;
  /** When it moved where it stands (merged, or went live); none where HQ does not say. */
  readonly at: string | undefined;
}

/**
 * What a Mate's merged app holds beyond Production: the changes merged and not released yet (HQ's
 * Work `release.carries`), then what the release Production runs brought (`phases.live`, with its
 * version and when it went live). `reading` while HQ's Work on the application is not held,
 * `unavailable` where HQ cannot answer it.
 */
export type MergedAppChanges =
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable" }
  | {
      readonly kind: "read";
      readonly merged: ReadonlyArray<MergedAppChange>;
      readonly live:
        | {
            readonly tag: string;
            readonly at: string | undefined;
            readonly changes: ReadonlyArray<MergedAppChange>;
          }
        | undefined;
    };

const changesOf = (
  keys: ReadonlyArray<string> | null | undefined,
  rows: ReadonlyMap<string, AppWorkRow>,
  at: (row: AppWorkRow) => string | undefined,
): ReadonlyArray<MergedAppChange> =>
  (keys ?? []).flatMap((key) => {
    const row = rows.get(key);
    return row?.change == null ? [] : [{ number: row.change, title: row.title, at: at(row) }];
  });

/** The merged app's changes from HQ's Work on its application (`appWork`). */
export function mergedAppChangesOf(work: AppWorkRead): MergedAppChanges {
  const { answer } = work;
  if (answer === undefined) return { kind: work.unavailable ? "unavailable" : "reading" };
  return {
    kind: "read",
    merged: changesOf(answer.release.carries, work.rows, (row) => row.at),
    live:
      answer.live === null
        ? undefined
        : {
            tag: answer.live.tag,
            at: answer.live.at ?? undefined,
            changes: changesOf(answer.phases.live, work.rows, (row) => row.liveAt ?? row.at),
          },
  };
}
