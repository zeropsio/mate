import { DatabaseIcon, TerminalIcon } from "lucide-react";

import type { KeyboardEvent } from "react";

import { DesignIcon } from "~/components/Icons";
import { cn } from "~/lib/utils";
import type { TerminalContextKind } from "~/lib/terminalContext";
import {
  COMPOSER_INLINE_CHIP_CLASS_NAME,
  COMPOSER_INLINE_CHIP_ICON_CLASS_NAME,
  COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME,
} from "../composerInlineChip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

interface TerminalContextInlineChipProps {
  label: string;
  tooltipText: string;
  expired?: boolean;
  kind?: TerminalContextKind;
  /** A sent chip that shows what it names (a design's place) when pressed. */
  onPress?: () => void;
}

export function TerminalContextInlineChip(props: TerminalContextInlineChipProps) {
  const { label, tooltipText, expired = false, kind = "terminal", onPress } = props;
  const Icon = kind === "data" ? DatabaseIcon : kind === "design" ? DesignIcon : TerminalIcon;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              COMPOSER_INLINE_CHIP_CLASS_NAME,
              expired && "border-border bg-muted/35 text-muted-foreground",
              onPress !== undefined && "cursor-pointer",
            )}
            data-terminal-context-expired={expired ? "true" : undefined}
            {...(onPress === undefined
              ? {}
              : {
                  role: "button",
                  tabIndex: 0,
                  onClick: onPress,
                  onKeyDown: (event: KeyboardEvent<HTMLSpanElement>) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onPress();
                  },
                })}
          >
            <Icon
              className={cn(
                COMPOSER_INLINE_CHIP_ICON_CLASS_NAME,
                "size-3.5",
                expired && "opacity-100",
              )}
            />
            <span className={cn(COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME, expired && "line-through")}>
              {label}
            </span>
            {/* Struck, it is not sent; how to add it again is the tooltip's. */}
            {expired ? <span className="shrink-0">expired</span> : null}
          </span>
        }
      />
      <TooltipPopup variant="rich" side="top">
        <span className="whitespace-pre-wrap">{tooltipText}</span>
      </TooltipPopup>
    </Tooltip>
  );
}
