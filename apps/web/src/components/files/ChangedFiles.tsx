/**
 * What the Draft heading the panel changed, over the Files tree: the change's own file list as HQ
 * recorded it (the one the Changes count reads). A few files stand as Changes lists them, in its
 * groups and its rows, each opening the file; more are one row that opens Changes, which groups
 * and folds them far better. A file the change deleted opens nothing.
 */
import type { GitStatusEntry } from "@pierre/trees";
import { ChevronRightIcon, FileDiffIcon } from "lucide-react";

import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { ChangeFileRow } from "~/components/zerops/review/ChangeFileRow";
import { FILE_GROUP_WORDS, changeFileGroups } from "~/components/zerops/review/changeFiles.logic";

const TREE_STATUS = { A: "added", M: "modified", D: "deleted", T: "modified" } as const;

/** Up to this many changed files stand in the list; past it, one row opens Changes. */
const LISTED_AT_MOST = 8;

/** One file of the change as HQ recorded it: its path, its lines added and deleted, its status. */
export interface ChangedFile {
  readonly path: string;
  readonly added: number | null;
  readonly deleted: number | null;
  readonly status?: keyof typeof TREE_STATUS;
}

/** The tree's marks for a change's files; a file HQ names no status of reads as modified. */
export const changedFileMarks = (
  files: ReadonlyArray<ChangedFile>,
): ReadonlyArray<GitStatusEntry> =>
  files.map((file) => ({ path: file.path, status: TREE_STATUS[file.status ?? "M"] }));

export function ChangedFiles({
  files,
  number,
  onOpenFile,
  onOpenChanges,
}: {
  readonly files: ReadonlyArray<ChangedFile>;
  /** The Draft's number, which a long list's row names. */
  readonly number: number;
  readonly onOpenFile: (relativePath: string) => void;
  /** Opens the Draft's Changes, where a long list is read. */
  readonly onOpenChanges: () => void;
}) {
  if (files.length > LISTED_AT_MOST)
    return (
      <Card className="shrink-0" size="rows" variant="flat">
        <Row
          data-changed-files="many"
          lead={<FileDiffIcon />}
          meta={<ChevronRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
          onClick={onOpenChanges}
          pressable
          render={<button type="button" />}
          size="sm"
          title={`${String(files.length)} files changed in #${String(number)}`}
        />
      </Card>
    );
  const groups = changeFileGroups(
    files.map((file) => ({
      ...file,
      additions: file.added ?? 0,
      deletions: file.deleted ?? 0,
    })),
  );
  return (
    <div className="grid shrink-0 gap-6" data-changed-files="listed">
      {groups.map((group) => (
        <section className="grid min-w-0 gap-2" key={group.kind}>
          <div className="flex min-w-0 items-baseline gap-2">
            <Text render={<h3 />} variant="label">
              {FILE_GROUP_WORDS[group.kind]}
            </Text>
            <Text className="ms-auto" variant="meta">
              {String(group.files.length)}
            </Text>
          </div>
          <Card size="rows" variant="flat">
            {group.files.map((file) => {
              const gone = file.status === "D";
              return (
                <ChangeFileRow
                  additions={file.additions}
                  data-changed-file={file.path}
                  deletions={file.deletions}
                  disabled={gone}
                  key={file.path}
                  onClick={gone ? undefined : () => onOpenFile(file.path)}
                  path={file.path}
                  type="button"
                />
              );
            })}
          </Card>
        </section>
      ))}
    </div>
  );
}
