/**
 * One-draft mode's author Draft: a quiet note in the flow, like an autosave notice ("Saved to
 * #N"). Hovering or focusing it, or a click on it, shows its quiet presses: Merge (Accept and
 * merge) and Release (Accept, merge and put live) for who may merge, else Accept, and Open, which
 * unfolds today's change card.
 */
import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

export interface QuietDraftNoteProps {
  readonly number: number;
  readonly title: string;
  /** The reader may merge: Merge and Release, else Accept. */
  readonly mayMerge: boolean;
  /** Its presses shown from the start (a look's state). */
  readonly shown?: boolean;
  readonly onMerge: () => void;
  readonly onRelease: () => void;
  readonly onAccept: () => void;
  readonly onOpen: () => void;
}

const PRESS =
  "rounded-sm px-0.5 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline focus-visible:outline-none";

export function QuietDraftNote({
  number,
  title,
  mayMerge,
  shown = false,
  onMerge,
  onRelease,
  onAccept,
  onOpen,
}: QuietDraftNoteProps) {
  const [open, setOpen] = useState(shown);
  return (
    <div
      className="group/quiet flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-1 text-caption text-muted-foreground/80"
      data-quiet-draft={number}
    >
      <button
        aria-expanded={open}
        className="inline-flex min-w-0 items-center gap-1.5 rounded-sm hover:text-muted-foreground focus-visible:outline-none"
        onClick={() => setOpen((was) => !was)}
        title={title}
        type="button"
      >
        <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
        <span className="truncate">Saved to #{number}</span>
      </button>
      <span
        className={cn(
          "inline-flex items-center gap-1 transition-opacity duration-150",
          open
            ? "opacity-100"
            : "pointer-events-none opacity-0 group-focus-within/quiet:pointer-events-auto group-focus-within/quiet:opacity-100 group-hover/quiet:pointer-events-auto group-hover/quiet:opacity-100",
        )}
      >
        <span aria-hidden="true">·</span>
        {mayMerge ? (
          <>
            <button className={PRESS} onClick={onMerge} type="button">
              Merge
            </button>
            <button className={PRESS} onClick={onRelease} type="button">
              Release
            </button>
          </>
        ) : (
          <button className={PRESS} onClick={onAccept} type="button">
            Accept
          </button>
        )}
        <button className={PRESS} onClick={onOpen} type="button">
          Open
        </button>
      </span>
    </div>
  );
}
