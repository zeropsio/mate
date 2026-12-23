/** How a subagent stands, drawn the same on its row and on its opened page. */
import { Spinner } from "~/components/ui/spinner";
import { StepGlyph } from "~/components/zerops/primitives";

import { ElapsedSince } from "./ConversationRows";
import { formatWorkDuration } from "./conversation.logic";
import type { SubagentSpan, SubagentStand } from "./subagentsPage.logic";

/** A step's mark, a spinner while its work goes on, as the conversation marks its subagents. */
export function StandMark({ mark }: Pick<SubagentStand, "mark">) {
  return mark === "running" ? (
    <Spinner role="presentation" size="sm" tone="busy" />
  ) : (
    <StepGlyph state={mark} />
  );
}

const INKS = {
  failed: "text-status-failed-text",
  attention: "text-status-attention-text",
} as const;

/** Its word, in the ink of what it says. */
export function StandWord({ word, ink }: Pick<SubagentStand, "word" | "ink">) {
  if (word === null) return null;
  return <span className={ink === null ? undefined : INKS[ink]}>{word}</span>;
}

/** Its clock: counting while it works, how long it ran once it ended. */
export function StandClock({ since, ranMs }: SubagentSpan) {
  if (since !== null) return <ElapsedSince since={since} />;
  return ranMs === null ? null : <span className="tabular-nums">{formatWorkDuration(ranMs)}</span>;
}
