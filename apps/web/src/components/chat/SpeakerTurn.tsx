/**
 * A speaker who is not the person, as the conversation draws every one: its face in the gutter,
 * its name line (who, to whom when it is not the person, and a quiet fact), its words under the
 * name on the speaker's edge (`SPEAKER_EDGE`) at the reading measure. The run card's head draws
 * the conversation's own Mate the same way, so every voice shares one text edge.
 */
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import { LEAD_ROW } from "./runTray";

export function SpeakerTurn({
  face,
  name,
  to,
  meta,
  toggle,
  children,
  surface,
}: {
  /** The speaker's mark, at the name line's 20 px. */
  readonly face: ReactNode;
  readonly name: string;
  /** Whom it spoke to, where that is not the person reading: "Opal → Fia". */
  readonly to?: string | undefined;
  /** A quiet fact after the name: "answered", "approved by you to send", where it was said. */
  readonly meta?: ReactNode;
  /** Its words fold under the name line: the line is their press. */
  readonly toggle?: { readonly open: boolean; readonly onToggle: () => void } | undefined;
  readonly children?: ReactNode;
  readonly surface?: string;
}) {
  const line = (
    <>
      <span className="font-medium text-foreground">{name}</span>
      {to === undefined ? null : (
        <>
          <span className="mx-1 text-muted-foreground" aria-label="to">
            →
          </span>
          <span className="text-foreground">{to}</span>
        </>
      )}
      {meta == null ? null : <span className="ms-1.5 text-muted-foreground">{meta}</span>}
    </>
  );
  const open = toggle === undefined || toggle.open;
  return (
    <article className={LEAD_ROW} data-zerops-surface={surface} data-speaker-turn="">
      <span className="flex h-5 items-center justify-center" aria-hidden="true">
        {face}
      </span>
      {/* The name line is meta, at its 13 px: the words under it, at 14 px, are what is said. */}
      <div className="relative w-fit max-w-full min-w-0 text-line leading-5">
        {/* Its words folded, the whole name line is their press; its words stand over it. */}
        {toggle === undefined ? null : (
          <Button
            aria-expanded={toggle.open}
            className="group/speaker absolute -inset-x-1.5 -inset-y-0.5"
            onClick={toggle.onToggle}
            variant="bare"
          >
            <span className="sr-only">{toggle.open ? "Hide" : "Show"}</span>
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-control transition-colors duration-150 ease-out-strong group-hover/speaker:bg-item-hover"
            />
          </Button>
        )}
        {/* Under a press the line lets it through; with none, a link in it is its own press. */}
        <p
          className={cn(
            "relative flex min-w-0 items-center gap-0.5",
            toggle !== undefined && "pointer-events-none",
          )}
        >
          <span className="min-w-0 truncate">{line}</span>
          {toggle === undefined ? null : (
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-[rotate] duration-150 ease-out-strong motion-reduce:transition-none",
                toggle.open && "rotate-180",
              )}
            />
          )}
        </p>
      </div>
      {children === undefined || !open ? null : (
        <div className="col-start-2 min-w-0 pt-2.5">{children}</div>
      )}
    </article>
  );
}
