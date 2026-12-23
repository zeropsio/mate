/**
 * A row of a list under a status bar — a helper, a background task, a
 * service a stand-up builds: its state's dot, its name, its state in a word
 * where the dot does not say it all, and its time. A helper's row opens
 * its own card.
 */
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Row } from "../ui/row";
import { formatWorkDuration } from "./conversation.logic";
import { ElapsedSince } from "./ConversationRows";
import { Badge } from "~/components/ui/badge";
import { STATUS_BADGE_TONE } from "~/components/zerops/primitives/statusBadgeTone";

/** A mark's state in a word, for a row that shows only the mark. */
const TONE_SAID: Record<ServiceStatusToneId, string> = {
  ok: "Done",
  busy: "Working",
  attention: NEEDS_YOU_WORD,
  failed: "Failed",
  off: "Stopped",
};

/** A state's mark: Badge's dot, named by its state's word. */
export function ToneDot({ tone }: { readonly tone: ServiceStatusToneId }) {
  return <Badge aria-label={TONE_SAID[tone]} dot tone={STATUS_BADGE_TONE[tone]} />;
}

/** How long it ran: counting while it runs, its length once it ended. */
export function spanOf(startedAt: string, endedAt: string | null): ReactNode {
  return endedAt === null ? (
    <ElapsedSince since={startedAt} />
  ) : (
    formatWorkDuration(Date.parse(endedAt) - Date.parse(startedAt))
  );
}

export function DetailRow({
  tone,
  title,
  word,
  time,
  long = "title",
  onOpen,
}: {
  readonly tone: ServiceStatusToneId;
  readonly title: string;
  /** Its state in a word, where the mark does not say it all; none, the mark alone. */
  readonly word?: string | undefined;
  readonly time: ReactNode;
  /**
   * Which of the two runs long: a helper's title, which is cut (its row opens
   * its card), or — a failed service — the reason its word says, whole on as
   * many lines as it takes, since nothing here opens the rest.
   */
  readonly long?: "title" | "word";
  /** It opens onto its own work elsewhere (a helper's card): the row is its button. */
  readonly onOpen?: (() => void) | undefined;
}) {
  const line = (
    <span className="flex min-w-0 items-baseline gap-2">
      <span
        className={cn(
          "text-foreground",
          long === "title" || word === undefined ? "min-w-0 truncate" : "shrink-0",
        )}
      >
        {title}
      </span>
      {word === undefined ? null : long === "word" ? (
        <span className="min-w-0 text-muted-foreground wrap-anywhere">{word}</span>
      ) : (
        <span className="shrink-0 text-muted-foreground">{word}</span>
      )}
    </span>
  );
  const lead = <ToneDot tone={tone} />;
  const whole = long === "word" && word !== undefined;
  return onOpen === undefined ? (
    <Row
      className={whole ? "items-start py-1.5" : undefined}
      lead={lead}
      meta={time}
      render={<li />}
      size="bar"
      title={line}
      titleWraps={whole}
    />
  ) : (
    <li>
      <Row
        aria-label={`${title}: ${word ?? TONE_SAID[tone]}. Open its work`}
        lead={lead}
        meta={time}
        onClick={onOpen}
        pressable
        render={<button type="button" />}
        size="bar"
        title={line}
      />
    </li>
  );
}
