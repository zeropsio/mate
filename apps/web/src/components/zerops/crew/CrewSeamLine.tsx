import { InlineButton } from "~/components/ui/button";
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
      variant="remark"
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
 * Where a crewmate's conversation went on in a new session, among the conversation's rows: an
 * event of the conversation, a grey line on the text edge, as a condensed context is said — not a
 * centred line, which is a day's, so a restart never reads as a date. Its words wrap: they are why
 * it happened.
 */
export function CrewRestartLine({
  text,
  link,
}: {
  readonly text: string;
  readonly link?: { readonly label: string; readonly onOpen: () => void } | undefined;
}) {
  return (
    <Text
      className="flex min-w-0"
      render={<div />}
      variant="remark"
      data-crew-seam="stint"
      role="note"
    >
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
