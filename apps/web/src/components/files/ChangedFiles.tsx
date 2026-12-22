/**
 * What the Draft heading the panel changed, over the Files tree: the change's own file list as HQ
 * recorded it (the one the Changes count reads), so a person finds the version's files without
 * opening a folder. A file it deleted is listed and opens nothing.
 */
import type { GitStatusEntry } from "@pierre/trees";
import { FileIcon, FileMinusIcon, FilePlusIcon } from "lucide-react";

import { Card } from "~/components/ui/card";
import { DiffStat } from "~/components/ui/diff-stat";
import { List } from "~/components/ui/list";
import { MiddleTruncate } from "~/components/ui/middle-truncate";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";

const TREE_STATUS = { A: "added", M: "modified", D: "deleted", T: "modified" } as const;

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
}: {
  readonly files: ReadonlyArray<ChangedFile>;
  /** The Draft's number, which the list's heading names. */
  readonly number: number;
  readonly onOpenFile: (relativePath: string) => void;
}) {
  return (
    <section aria-labelledby="files-changed" className="flex shrink-0 flex-col gap-1.5 pb-4">
      <SectionHeader
        count={files.length}
        id="files-changed"
        level={3}
        size="panel"
        title={`Changed in #${String(number)}`}
      />
      <Card className="max-h-44 overflow-y-auto" size="rows" variant="flat">
        <List>
          {files.map((file) => {
            const gone = file.status === "D";
            return (
              <Row
                aria-disabled={gone || undefined}
                data-changed-file={file.path}
                key={file.path}
                lead={
                  file.status === "A" ? <FilePlusIcon /> : gone ? <FileMinusIcon /> : <FileIcon />
                }
                meta={
                  file.added === null || file.deleted === null ? null : (
                    <DiffStat additions={file.added} deletions={file.deleted} />
                  )
                }
                onClick={gone ? undefined : () => onOpenFile(file.path)}
                pressable
                render={<button disabled={gone} type="button" />}
                size="xs"
                title={<MiddleTruncate value={file.path} />}
              />
            );
          })}
        </List>
      </Card>
    </section>
  );
}
