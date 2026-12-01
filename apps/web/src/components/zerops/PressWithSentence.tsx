import { stopPreviewSentence } from "@t3tools/client-runtime/zerops";
import type { StopBuildPin } from "@t3tools/shared/hqChanges";
import { useId, useState, type MouseEventHandler } from "react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

export function PressWithSentence({
  label,
  ariaLabel,
  sentence,
  disabled,
  onClick,
  size = "md",
  variant = "secondary",
}: {
  readonly label: string;
  readonly ariaLabel?: string | undefined;
  readonly sentence?: string | undefined;
  readonly disabled?: boolean;
  readonly onClick: MouseEventHandler<HTMLButtonElement>;
  readonly size?: "xs" | "sm" | "md";
  readonly variant?: "ghost" | "primary" | "secondary";
}) {
  const descriptionId = useId();
  const button = (
    <Button
      aria-describedby={sentence === undefined ? undefined : descriptionId}
      aria-label={ariaLabel}
      className={size === "md" ? "max-w-full whitespace-normal text-end" : undefined}
      disabled={disabled}
      onClick={onClick}
      size={size}
      variant={variant}
    >
      {label}
    </Button>
  );
  if (sentence === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className={cn("inline-flex max-w-full", variant === "ghost" && "me-auto")} />}
      >
        {button}
      </TooltipTrigger>
      <span hidden id={descriptionId}>
        {sentence}
      </span>
      <TooltipPopup>{sentence}</TooltipPopup>
    </Tooltip>
  );
}

export function StopPreviewBuildPress({
  pin,
  send,
}: {
  readonly pin: StopBuildPin;
  readonly send: (() => Promise<void>) | undefined;
}) {
  const [stopping, setStopping] = useState(false);
  return (
    <PressWithSentence
      disabled={send === undefined || stopping}
      label="Stop"
      onClick={() => {
        if (send === undefined) return;
        setStopping(true);
        void send().finally(() => setStopping(false));
      }}
      sentence={stopPreviewSentence("expectedVersion" in pin ? pin.expectedVersion : undefined)}
      size="sm"
    />
  );
}
