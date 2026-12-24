import type { ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { LineMark } from "../../chat/LineMark";
import { Text } from "~/components/ui/text";

/**
 * A crew seam (PRD §4.5, design-system *Seams*): one quiet line across the
 * conversation where something about the crewmate changed — "Started fresh
 * by you — previous conversation ↗". Drawn like a day's line, centred and grey with no rules; a
 * link in it acts in the action blue.
 */
export function CrewSeamLine({
  text,
  link,
}: {
  readonly text: string;
  readonly link?: { readonly label: string; readonly onOpen: () => void } | undefined;
}) {
  return (
    <Text
      className="flex min-w-0 justify-center"
      render={<div />}
      variant="voice"
      data-crew-seam
      {...(link === undefined ? { "aria-label": text, role: "separator" } : {})}
    >
      <span className="flex min-w-0 items-baseline gap-1">
        <span>{text}</span>
        {link === undefined ? null : (
          <>
            <span aria-hidden="true">—</span>
            <InlineButton onClick={link.onOpen}>{link.label} ↗</InlineButton>
          </>
        )}
      </span>
    </Text>
  );
}

/**
 * A crew seam among the conversation's rows (its work went into the Mate's code, closed, was
 * saved; its conversation went on in a new session): an event of the conversation, its kind's
 * mark on the text edge and its words after it, as a change landing is said in the Mate's own
 * conversation — not a centred line, which is a day's, so it never reads as a date. Its words
 * wrap: they are why it happened.
 */
export function CrewEventLine({
  text,
  link,
  mark,
}: {
  readonly text: ReactNode;
  readonly link?: { readonly label: string; readonly onOpen: () => void } | undefined;
  readonly mark: ReactNode;
}) {
  return (
    <Text
      className="flex min-w-0 items-start gap-2"
      render={<div />}
      variant="voice"
      data-crew-seam="event"
      role="note"
    >
      <LineMark>{mark}</LineMark>
      <span className="min-w-0">
        {text}
        {link === undefined ? null : (
          <>
            <span aria-hidden="true"> · </span>
            <InlineButton onClick={link.onOpen}>{link.label} ↗</InlineButton>
          </>
        )}
      </span>
    </Text>
  );
}
