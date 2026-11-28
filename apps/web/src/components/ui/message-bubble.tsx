"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

/**
 * The person's own words in a conversation: the one bubble a conversation draws, on the message
 * ground, on their side (the caller ends the row), at the prose size on the composer's round.
 * Everyone else's words stand as plain text on the conversation's text edge.
 *
 * `queued`: their words waiting for the running turn, with what it waits for under them: a dashed
 * hairline and no ground, their words a step quieter.
 */
const messageBubbleVariants = cva("min-w-0 rounded-sheet px-4 py-2.5 text-prose", {
  defaultVariants: { queued: false },
  variants: {
    queued: {
      false: "bg-message text-message-foreground",
      true: "border border-border border-dashed text-message-foreground/80",
    },
  },
});

type MessageBubbleProps = useRender.ComponentProps<"div"> &
  VariantProps<typeof messageBubbleVariants>;

function MessageBubble({ className, render, queued, ...props }: MessageBubbleProps) {
  const defaultProps = {
    className: cn(messageBubbleVariants({ queued }), className),
    "data-slot": "message-bubble",
  };
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export { MessageBubble };
