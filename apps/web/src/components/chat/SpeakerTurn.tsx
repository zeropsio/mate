/**
 * Someone who is not this conversation's Mate, as the conversation draws every one: one line on
 * the text edge with their mark, their name, whom they spoke to and a quiet fact, then their
 * words under it on the same edge. The conversation's own Mate has no such line: its words stand
 * alone, and a run that is over is the grey line (`NowLine`).
 */
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { TEXT_EDGE } from "./runTray";

export function SpeakerTurn({
  face,
  name,
  to,
  verb = "asked",
  quiet = false,
  meta,
  toggle,
  children,
  surface,
}: {
  /** The speaker's mark, before the name; none for a line that names no one. */
  readonly face?: ReactNode;
  readonly name: string;
  /** Whom it spoke to, where that is not the person reading, after `verb`: "Fia asked Opal". */
  readonly to?: string | undefined;
  readonly verb?: "asked" | "answered" | "to";
  /**
   * A line of what happened that names no speaker (a failure, a notice): all of it grey at the
   * line's 13 px, as every line that is not words is.
   */
  readonly quiet?: boolean;
  /** A quiet fact after the name: "answered", "approved by you to send", where it was said. */
  readonly meta?: ReactNode;
  /** Its words fold under the name line: the line is their press. */
  readonly toggle?: { readonly open: boolean; readonly onToggle: () => void } | undefined;
  readonly children?: ReactNode;
  readonly surface?: string;
}) {
  const open = toggle === undefined || toggle.open;
  return (
    <article
      className={cn(TEXT_EDGE, "grid min-w-0")}
      data-zerops-surface={surface}
      data-speaker-turn=""
    >
      <div className={cn("relative w-fit max-w-full min-w-0", quiet ? "text-line" : "text-body")}>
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
            "relative flex min-w-0 gap-2",
            quiet ? "items-start" : "items-center",
            toggle !== undefined && "pointer-events-none",
          )}
        >
          {face == null ? null : (
            <span aria-hidden="true" className="flex h-5 shrink-0 items-center">
              {face}
            </span>
          )}
          <span className={cn("min-w-0", quiet ? "text-pretty" : "truncate")}>
            <Text render={<span />} variant={quiet ? "remark" : "heading"}>
              {name}
            </Text>
            {to === undefined ? null : (
              <Text className="ms-1.5" render={<span />} variant="remark">
                {verb} {to}
              </Text>
            )}
            {meta == null ? null : (
              <Text className="ms-1.5" render={<span />} variant="remark">
                {to === undefined ? null : "· "}
                {meta}
              </Text>
            )}
          </span>
          {toggle === undefined ? null : (
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "-ms-1 size-3.5 shrink-0 text-muted-foreground transition-[rotate] duration-150 ease-out-strong motion-reduce:transition-none",
                toggle.open && "rotate-180",
              )}
            />
          )}
        </p>
      </div>
      {children === undefined || !open ? null : <div className="min-w-0 pt-2">{children}</div>}
    </article>
  );
}
