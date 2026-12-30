/**
 * One account of an agent, wherever it stands (a Mate's Agents page, the model selector): whose it
 * is (its address and plan), then one line under it, what is left of it with a small meter and when
 * that is back, or why there is nothing to say. Plain props, so every place says an account alike.
 */
import type { ServerProvider } from "@t3tools/contracts";
import { formatResetsIn, remainingPercent } from "@t3tools/shared/usageLimits";

import { agentPlanLeft, type AgentLimitClock } from "~/components/chat/agentUsageLimit";
import { Meter } from "~/components/ui/meter";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

/** What is left of an account, by the window that runs out first. */
export interface AccountLeft {
  /** Percent left of that window. */
  readonly left: number;
  /** "38% left this week", or "Used up until 4:00 PM". */
  readonly words: string;
  /** When that same window is back ("resets in 2d 13h"); none while it is used up or unknown. */
  readonly resets: string | null;
  /** Every window in words, for the line's tooltip. */
  readonly every: ReadonlyArray<string>;
}

/**
 * What is left of an account as its provider reports it, its reset read from the same window the
 * words come from; none where it reports no windows.
 */
export function accountLeft(
  usageLimits: ServerProvider["usageLimits"],
  clock: AgentLimitClock,
): AccountLeft | null {
  const plan = agentPlanLeft({ usageLimits }, clock);
  if (plan === null) return null;
  const tightest = (usageLimits?.windows ?? [])
    .filter((window) => !window.id.startsWith("seven_day_"))
    .toSorted((a, b) => remainingPercent(a) - remainingPercent(b))[0];
  return {
    left: plan.left,
    words: plan.words,
    resets: tightest === undefined || plan.left === 0 ? null : formatResetsIn(tightest, clock.now),
    every: plan.every.map(({ words }) => words),
  };
}

const ink = (left: number) =>
  left === 0 ? "text-status-failed-text" : left <= 15 ? "text-status-attention-text" : undefined;

/** Whose an account is: its address, its plan after it; a colleague's stands off. */
export function AccountWho({
  address,
  plan,
  theirs = false,
}: {
  readonly address: string;
  readonly plan?: string | undefined;
  readonly theirs?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className={cn("min-w-0 truncate font-medium", theirs && "text-muted-foreground")}>
        {address}
      </span>
      {plan === undefined ? null : (
        <Text render={<span className="shrink-0" />} variant="meta">
          {plan}
        </Text>
      )}
    </span>
  );
}

/**
 * The one line under an account: its meter and what is left with its reset, or `line` where there is
 * nothing left to say (a sign-in under way, a key paid by use, a quota not read). `attention` inks a
 * line that asks something of the person.
 */
export function AccountQuota({
  left,
  line,
  attention = false,
  meter = true,
  also = [],
}: {
  readonly left: AccountLeft | null;
  readonly line?: string | undefined;
  readonly attention?: boolean;
  readonly meter?: boolean;
  /** More words for the tooltip: who runs on it. */
  readonly also?: ReadonlyArray<string>;
}) {
  if (left === null)
    return line === undefined ? null : (
      <span className={attention ? "text-status-attention-text" : undefined}>{line}</span>
    );
  const words = [left.words, left.resets].filter(Boolean).join(", ");
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex h-5 max-w-full min-w-0 items-center gap-2" />}>
        {meter ? (
          <span className="block w-12 shrink-0 max-sm:hidden">
            <Meter
              label="Plan left"
              tone={left.left === 0 ? "danger" : left.left <= 15 ? "warning" : "neutral"}
              value={left.left / 100}
            />
          </span>
        ) : null}
        <span className={cn("min-w-0 truncate", ink(left.left))}>{words}</span>
      </TooltipTrigger>
      <TooltipPopup side="top" variant="rich">
        {[...left.every, ...also].map((said) => (
          <span className="block" key={said}>
            {said}
          </span>
        ))}
      </TooltipPopup>
    </Tooltip>
  );
}
