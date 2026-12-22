/** A crew's small parts: a press with its line on hover, a blue word, a tooltip. */
import type { ReactElement, ReactNode } from "react";

import { Button, InlineButton } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";

/**
 * A tooltip naming a press, or (`rich`) a sentence on what it does; nothing around it while there
 * is nothing to say.
 */
export function CrewTip({
  tip,
  side = "top",
  variant = "default",
  children,
}: {
  readonly tip: string | null;
  readonly side?: "top" | "bottom" | "left" | "right";
  readonly variant?: "default" | "rich";
  /** The element the tip is about, rendered as it is. */
  readonly children: ReactElement;
}) {
  if (tip === null) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side={side} variant={variant}>
        {tip}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * One press with its line on hover: the system's Button, `primary` for a row's first, the rest
 * `secondary`, Cancel `ghost`, and `destructive` for what takes a crewmate off. `sm` in a row,
 * `md` in a view.
 */
export function CrewPress({
  label,
  line,
  variant = "primary",
  size = "sm",
  disabled = false,
  onPress,
  type = "button",
}: {
  /** Its words, or under way its working word (`useCrewAct`). */
  readonly label: ReactNode;
  /** What it does, on hover. */
  readonly line?: string | null | undefined;
  readonly variant?: "primary" | "secondary" | "ghost" | "destructive";
  readonly size?: "sm" | "md";
  readonly disabled?: boolean;
  readonly onPress?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  readonly type?: "button" | "submit";
}) {
  return (
    <CrewTip tip={line ?? null} variant="rich">
      <Button
        className="relative z-1"
        disabled={disabled}
        onClick={onPress}
        size={size}
        type={type}
        variant={variant}
      >
        {label}
      </Button>
    </CrewTip>
  );
}

/** A blue word in a line of words. */
export function CrewTextButton({
  label,
  line,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly line?: string | null | undefined;
  readonly disabled?: boolean;
  readonly onPress: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <CrewTip tip={line ?? null} variant="rich">
      <InlineButton tone="act" className="relative z-1" disabled={disabled} onClick={onPress}>
        {label}
      </InlineButton>
    </CrewTip>
  );
}
