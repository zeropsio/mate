import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { AvailabilityDot, availabilityName } from "./AgentAvailability";
import { ComposerFoldedAim, foldedAimName } from "./ComposerAim";
import { COMPOSER_PROMPT_TYPE_CLASS_NAME } from "./composerTypography";
import type { ProviderAvailability } from "./providerAvailability.logic";

export function ComposerFoldedPromptRow({
  words,
  placeholder,
  aim,
  availability,
  onExpand,
  tasksBadge,
  stashBadge,
  call,
  contextMeter,
  workActions = null,
  sendDisabled,
  sending = false,
  onSend,
}: {
  readonly words: string;
  readonly placeholder: string;
  /** The Draft the next message goes about (the draft store's aim): its number stands first. */
  readonly aim?: TurnDraft | undefined;
  readonly availability: ProviderAvailability | null;
  readonly onExpand: () => void;
  readonly tasksBadge: ReactNode;
  readonly stashBadge: ReactNode;
  /** The press that begins a call. */
  readonly call: ReactNode;
  readonly contextMeter: ReactNode;
  /** While work runs, the open composer's own Stop (and Send, with words to send) in Send's place. */
  readonly workActions?: ReactNode;
  readonly sendDisabled: boolean;
  /** Its press is on its way, or waits for the Mate. */
  readonly sending?: boolean;
  readonly onSend: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      {/* It reaches the pill's top, bottom and left edge, so a finger anywhere on the words'
          side opens it. */}
      <Button
        variant="bare"
        className="-my-2 -ms-3 min-w-0 flex-1 self-stretch"
        onPointerDown={(event) => event.preventDefault()}
        onClick={onExpand}
        aria-label={foldedAimName(availabilityName("Expand composer", availability), aim)}
      >
        {/* The editor's own type (16 px under a finger): opening it changes no letter's size. */}
        <span
          className={cn(
            "block truncate py-2 ps-3 text-left",
            COMPOSER_PROMPT_TYPE_CLASS_NAME,
            words ? "text-foreground" : "text-placeholder",
          )}
        >
          {availability === null ? null : <AvailabilityDot availability={availability} />}
          {aim === undefined ? null : <ComposerFoldedAim draft={aim} />}
          {words || placeholder}
        </span>
      </Button>
      {tasksBadge}
      {stashBadge}
      <span className="contents" data-chat-composer-collapsed-controls="true">
        {call}
        {contextMeter}
        {workActions}
      </span>
      {workActions !== null ? null : (
        <Button
          variant="send"
          shape="round"
          size="icon-md"
          disabled={sendDisabled || sending}
          aria-label={sending ? "Sending" : "Send message"}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onSend();
          }}
        >
          {sending ? (
            <Spinner size="sm" aria-hidden="true" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 3L8 13M8 3L4 7M8 3L12 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </Button>
      )}
    </div>
  );
}
