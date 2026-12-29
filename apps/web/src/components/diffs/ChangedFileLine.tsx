/**
 * One changed file as every list of them draws it, the Code page's and a change's sheet's: what
 * happened to it as a letter, its path with the folder dimmed, how much, and what a press on it
 * does. The press is the caller's, which carries `aria-expanded` for the unfolding mark to turn by.
 */
import { changeFileParts } from "@t3tools/client-runtime/zerops";
import { ArrowRightIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { DiffStat } from "~/components/ui/diff-stat";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

/** The row's height: the diff viewer lays its virtual list out by it. */
export const CHANGED_FILE_LINE_HEIGHT = 36;

export type ChangedFileLetter = "A" | "M" | "D" | "R" | "C";

const LETTER_INK: Readonly<Partial<Record<ChangedFileLetter, string>>> = {
  A: "text-diff-addition-foreground inset-ring-diff-addition-foreground/40",
  D: "text-diff-deletion-foreground inset-ring-diff-deletion-foreground/40",
};

export function ChangedFileLine({
  path,
  prevName,
  letter,
  additions,
  deletions,
  note,
  does = "unfolds",
}: {
  readonly path: string;
  /** The path it had before a rename, said before the one it has now. */
  readonly prevName?: string | undefined;
  /** What happened to it; none where that is not known. */
  readonly letter: ChangedFileLetter | undefined;
  readonly additions: number;
  readonly deletions: number;
  /** A fact of the file its letter does not say ("Not committed"). */
  readonly note?: string | undefined;
  /** `unfolds` its lines under it, `opens` the file itself where it has none, or neither. */
  readonly does?: "unfolds" | "opens" | "none";
}) {
  const { dir, name } = changeFileParts(path);
  return (
    <span className="grid h-9 w-full min-w-0 grid-cols-[16px_minmax(0,1fr)_auto_16px] items-center gap-x-2.5 px-(--file-edge,--spacing(3)) text-start font-mono text-line leading-none text-foreground transition-colors duration-150 in-[button]:hover:bg-item-hover">
      <span
        className={cn(
          "flex size-4 items-center justify-center rounded-mark font-sans text-caption font-medium inset-ring-1",
          (letter === undefined ? undefined : LETTER_INK[letter]) ??
            "text-muted-foreground inset-ring-foreground/12",
        )}
      >
        {letter}
      </span>
      {/* The folder gives way first: a deep path keeps its file's name. */}
      <span className="flex min-w-0 leading-5">
        {prevName === undefined ? null : (
          <>
            <span className="min-w-0 truncate text-muted-foreground">{prevName}</span>
            <ArrowRightIcon
              aria-hidden="true"
              className="mx-1 size-3.5 shrink-0 self-center text-muted-foreground"
            />
          </>
        )}
        <span className="min-w-0 truncate text-muted-foreground">{dir}</span>
        <span className="max-w-full shrink-0 truncate">{name}</span>
      </span>
      <span className="flex items-center gap-2 font-sans text-body/none">
        {note === undefined ? null : (
          <Text render={<span />} variant="note">
            {note}
          </Text>
        )}
        <DiffStat additions={additions} deletions={deletions} />
      </span>
      <span
        className={cn(
          "flex text-muted-foreground",
          does === "unfolds" &&
            "transition-[rotate] duration-200 ease-out-strong in-aria-expanded:rotate-180 motion-reduce:transition-none",
        )}
      >
        {does === "none" ? null : does === "opens" ? (
          <ChevronRightIcon aria-hidden="true" className="size-3.5" />
        ) : (
          <ChevronDownIcon aria-hidden="true" className="size-3.5" />
        )}
      </span>
    </span>
  );
}
