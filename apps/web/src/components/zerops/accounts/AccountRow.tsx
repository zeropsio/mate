/**
 * One account, wherever it stands: whose it is and its plan, then what is left of it and when it is
 * back, or why there is nothing to say. Its end says it is the one in use, or what it needs. Plain
 * props, so the model selector and a Mate's Agents page draw the same row; on the page it leads
 * with its agent's tile and ends with its presses.
 */
import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { PLAN_LOW_LEFT } from "~/components/chat/agentUsageLimit";
import { Meter } from "~/components/ui/meter";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

/** What is left of an account, by the window that runs out first (`agentPlanLeft`). */
export interface AccountLeft {
  readonly left: number;
  readonly words: string;
  /** When that same window is back. */
  readonly resets: string | null;
  /** Every window, for its tooltip. */
  readonly every: ReadonlyArray<{ readonly id: string; readonly words: string }>;
}

export interface AccountRowProps {
  /** Its address, a key's name, or whose it is. */
  readonly address: string;
  readonly plan?: string | undefined;
  /** What is left; absent where its agent says none. */
  readonly left?: AccountLeft | null | undefined;
  /** Said in place of what is left: a key's "Paid by use", why it cannot be picked. */
  readonly line?: string | undefined;
  readonly lineTone?: "attention" | "failed" | undefined;
  /** The one in use: its end carries the check. */
  readonly on?: boolean;
  /** Somebody else's: it stands off. */
  readonly theirs?: boolean;
  /** What its press does instead of picking it ("Sign in", "Sign in here"). */
  readonly press?: string | undefined;
  /** Absent: it is not pressed (the only account, or not the reader's). */
  readonly onPress?: (() => void) | undefined;
  readonly id: string;
  /** On a page: its agent's tile before it, as every row of the page leads. */
  readonly lead?: ReactNode;
  /** Beside its address: the face of the Mate that runs on it. */
  readonly badges?: ReactNode;
  /** On a page: its presses at its end, in place of the check. */
  readonly control?: ReactNode;
}

const INK = { attention: "text-status-attention-text", failed: "text-status-failed-text" } as const;

const inkOf = (left: number) =>
  left === 0 ? INK.failed : left <= PLAN_LOW_LEFT ? INK.attention : undefined;

function Left({ left }: { readonly left: AccountLeft }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex h-4 max-w-full min-w-0 items-center gap-2" />}>
        <span className="block w-12 shrink-0">
          <Meter
            label="Plan left"
            tone={left.left === 0 ? "danger" : left.left <= PLAN_LOW_LEFT ? "warning" : "neutral"}
            value={left.left / 100}
          />
        </span>
        <span className={cn("min-w-0 truncate", inkOf(left.left))}>
          {[left.words, left.resets].filter((part) => part !== null).join(", ")}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top" variant="rich">
        {left.every.map((window) => (
          <span className="block" key={window.id}>
            {window.words}
          </span>
        ))}
      </TooltipPopup>
    </Tooltip>
  );
}

export function AccountRow(props: AccountRowProps) {
  let said: ReactNode = null;
  if (props.left != null) said = <Left left={props.left} />;
  else if (props.line !== undefined)
    said = (
      <span className={props.lineTone === undefined ? undefined : INK[props.lineTone]}>
        {props.line}
      </span>
    );
  const address = (
    <span className="flex w-full min-w-0 items-baseline gap-1.5">
      <span className="min-w-0 truncate">{props.address}</span>
      {props.plan === undefined ? null : (
        <Text className="shrink-0" render={<span />} variant="meta">
          {props.plan}
        </Text>
      )}
    </span>
  );
  const end =
    props.control !== undefined ? (
      props.control
    ) : props.press !== undefined ? (
      <Text variant="label">{props.press}</Text>
    ) : props.on ? (
      <CheckIcon aria-hidden="true" className="size-4" />
    ) : null;
  const title = props.theirs ? <Text variant="description">{props.address}</Text> : address;
  if (props.onPress === undefined)
    return (
      <Row
        badges={props.badges}
        control={end}
        controlStays
        data-account={props.id}
        lead={props.lead}
        line={said}
        picked={props.on === true}
        size={props.lead === undefined ? "sm" : "md"}
        title={title}
      />
    );
  return (
    <Row
      aria-pressed={props.press === undefined ? props.on === true : undefined}
      control={end}
      controlStays
      data-account={props.id}
      line={said}
      onClick={props.onPress}
      picked={props.on === true}
      pressable
      render={<button type="button" />}
      size="sm"
      title={title}
    />
  );
}
