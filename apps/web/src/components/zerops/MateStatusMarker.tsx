import type { TimestampFormat } from "@t3tools/contracts/settings";
import { CircleAlertIcon, CircleHelpIcon, LogInIcon, PauseIcon } from "lucide-react";
import {
  mateStatusWords,
  type MateStatus,
  type MateStatusAsk,
} from "../../zerops/mateStatus.logic";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import type { AskRevealStanding } from "../ask/askReveal";
import { cn } from "../../lib/utils";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";

/** What the press says in its words' place while it has not reached the ask (`AskRevealStanding`). */
const FINDING_WORDS: Readonly<Record<AskRevealStanding, string>> = {
  finding: "Finding the ask…",
  gone: "The ask is no longer in this conversation",
  unread: "Couldn't load the conversation back to the ask",
};

/**
 * The same short status beside the menu preview and the conversation name. With `onOpen` it is a
 * button that leads to what the status waits on (a waiting Mate's ask); without, words alone.
 * `ask` is what the open conversation knows of that ask, for the hover (`MateStatusAsk`), and
 * `finding` how its press stands while it reads the conversation back to the ask, said in place.
 */
export function MateStatusMarker({
  status,
  onOpen,
  ask,
  finding = null,
  timestampFormat,
  mateName = "The Mate",
}: {
  readonly mateName?: string | undefined;
  readonly onOpen?: (() => void) | undefined;
  readonly ask?: MateStatusAsk | undefined;
  readonly finding?: AskRevealStanding | null | undefined;
  readonly status: MateStatus;
  readonly timestampFormat: TimestampFormat;
}) {
  const Icon =
    status.kind === "broken" || status.kind === "interrupted"
      ? CircleAlertIcon
      : status.kind === "sign-in"
        ? LogInIcon
        : status.kind === "answer"
          ? CircleHelpIcon
          : PauseIcon;
  const { label, cause } = mateStatusWords(status, mateName, timestampFormat, ask);
  const marks = {
    className: cn(
      "inline-flex min-w-0 items-center gap-1.5 text-caption font-medium",
      status.severity === "danger" ? "text-status-failed-text" : "text-status-attention-text",
      onOpen !== undefined &&
        "cursor-pointer rounded-mark underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
    ),
    "data-agent-admission-summary": status.admission?.key,
    "data-mate-status": status.kind,
    "aria-label": cause,
  };
  const words = (
    <>
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {/* On a phone's header its words would draw over the Mate's name (390 px): the icon stays,
            and its name and tooltip say the rest. */}
      <span className="truncate @max-md/header-actions:hidden">
        {finding === null ? label : FINDING_WORDS[finding]}
        {finding !== null || status.until === undefined
          ? null
          : ` · until ${formatUpcomingTimestamp(status.until, timestampFormat)}`}
      </span>
    </>
  );
  return (
    <Tooltip>
      {onOpen === undefined ? (
        <TooltipTrigger render={<span {...marks} role="status" />}>{words}</TooltipTrigger>
      ) : (
        <TooltipTrigger
          render={
            <button {...marks} aria-busy={finding === "finding"} onClick={onOpen} type="button" />
          }
        >
          {words}
        </TooltipTrigger>
      )}
      <TooltipPopup variant="rich">{cause}</TooltipPopup>
    </Tooltip>
  );
}
