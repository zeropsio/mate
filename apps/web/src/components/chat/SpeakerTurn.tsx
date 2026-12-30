/**
 * A voice in the conversation, as it draws every one: one line on the text edge with their mark,
 * their name, whom they spoke to and a quiet fact, then their words under it on the same edge.
 * The conversation's own Mate leads its turns the same way, on its run's line (`NowLine`).
 */
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { MateTintId } from "@t3tools/shared/brand";

import { mateTintStyle } from "../zerops/mateTint";

import { TEXT_EDGE } from "./runTray";

export function SpeakerTurn({
  face,
  name,
  to,
  verb = "asked",
  quiet = false,
  meta,
  time,
  toggle,
  other,
  children,
  surface,
}: {
  /** The speaker's mark, before the name; none for a line that names no one. */
  readonly face?: ReactNode;
  readonly name: string;
  /** Whom it spoke to, where that is not the person reading, after `verb`: "Fia asked Opal". */
  readonly to?: string | undefined;
  readonly verb?: "asked" | "told" | "answered" | "did not answer" | "followed up" | "to";
  /**
   * A line of what happened that names no speaker (a failure, a notice): what happened in the
   * weight of a name, whole and wrapped, the rest of the line quiet.
   */
  readonly quiet?: boolean;
  /** A quiet fact after the name: "answered", "approved by you to send", where it was said. */
  readonly meta?: ReactNode;
  /** How long it took, after the line's words: it stays whole where they are cut short. */
  readonly time?: ReactNode;
  /**
   * Its words are another voice's than the conversation's own Mate (another Mate, a colleague, a
   * request sent in): they hang on the name's edge under a rule running down from its mark, in the
   * speaker's hue where it has one, so they never read as the Mate's answer to the person.
   */
  readonly other?: { readonly tint?: MateTintId | undefined } | undefined;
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
      <div className="relative w-fit max-w-full min-w-0 text-prose">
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
            // Every mark in the faces' 20 px column, centred: one axis down the conversation.
            <span aria-hidden="true" className="flex h-lh w-5 shrink-0 items-center justify-center">
              {face}
            </span>
          )}
          <span className={cn("min-w-0", quiet ? "text-pretty" : "truncate")}>
            <span className="font-medium text-foreground">{name}</span>
            {to === undefined ? null : (
              <Text className="ms-1.5" render={<span />} variant="voice">
                {verb} {to}
              </Text>
            )}
            {meta == null ? null : (
              <Text className="ms-1.5" render={<span />} variant="voice">
                {to === undefined ? null : "· "}
                {meta}
              </Text>
            )}
          </span>
          {time == null ? null : (
            <Text className="shrink-0" render={<span />} variant="voice">
              {time}
            </Text>
          )}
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
      {children === undefined || !open ? null : (
        <div className="min-w-0 pt-2">
          {other === undefined ? (
            children
          ) : (
            <div
              className={cn(
                "relative min-w-0 ps-7 before:absolute before:inset-y-0 before:start-2.5 before:w-0.5 before:-translate-x-1/2 before:rounded-full",
                // As strong as a hue's, so words of nobody by name read as said too.
                other.tint === undefined ? "before:bg-muted-foreground/30" : "before:bg-mate-edge",
              )}
              data-speaker-words=""
              style={other.tint === undefined ? undefined : mateTintStyle(other.tint)}
            >
              {children}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
