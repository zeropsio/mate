/**
 * Where a message the person sent while the Mate worked stands, in words: the short line under its
 * bubble and, behind it (hover, or a tap on touch), why it stands there and who did what when. Each
 * reason is one the record holds (the engine's delivery, the driver's pickup time, the agent's
 * move); none is guessed.
 */
export type MessageDelivery =
  /** Steered into the run; the running step holds it. */
  | { readonly kind: "waiting" }
  /** Steered; the agent's model took it at `at` (Claude's pickup time). */
  | { readonly kind: "taken"; readonly at: string }
  /** Steered; no pickup time came: nothing says whether the agent read it. */
  | { readonly kind: "sent" }
  /** Its steer did not reach the agent (refused) or may not have (unknown), with the driver's reason. */
  | { readonly kind: "refused" | "unknown"; readonly why?: string }
  /**
   * Steered into a run stopped before its agent read it: never read (b80 R3). `mine`: the viewer
   * wrote it and pressed that Stop; `waits`: its author may still send it again or take it back.
   */
  | { readonly kind: "stopped"; readonly mine: boolean; readonly waits: boolean }
  /** The agent moved it behind the run as another task (`queue_after_this`). */
  | { readonly kind: "moved" }
  /** Waiting in the engine's queue behind the run at work: sent so, or moved there by the agent. */
  | { readonly kind: "queued"; readonly by: "person" | "agent" };

export interface DeliveryWords {
  readonly line: string;
  readonly why: string;
}

export function deliveryWords(
  delivery: MessageDelivery,
  speaker: string,
  time: (iso: string) => string,
): DeliveryWords {
  const separate = `${speaker} judged it a separate task and runs it after the current one.`;
  switch (delivery.kind) {
    case "waiting":
      return {
        line: `${speaker} reads it after this step`,
        why: `${speaker} is in the middle of a step and gets your message when that step ends.`,
      };
    case "taken":
      return {
        line: `Read ${time(delivery.at)}`,
        why: `${speaker} read it at ${time(delivery.at)}, after the step it was working on.`,
      };
    case "sent":
      return {
        line: "Sent during work",
        why: `${speaker}'s agent did not report reading it, so this does not say whether ${speaker} read it.`,
      };
    case "refused":
      return {
        line:
          delivery.why === undefined
            ? `Not delivered to ${speaker}`
            : `Not delivered: ${delivery.why}`,
        why: [
          `${speaker} did not get this message.`,
          delivery.why,
          "Send it again if you still want it.",
        ]
          .filter((part) => part !== undefined)
          .join(" "),
      };
    case "unknown":
      return {
        line: `May not have reached ${speaker}`,
        why: [
          `Sending it broke off, so ${speaker} may or may not have it.`,
          delivery.why,
          "Send it again if the answer does not take it up.",
        ]
          .filter((part) => part !== undefined)
          .join(" "),
      };
    case "stopped":
      if (!delivery.mine)
        return {
          line: `Not read: ${speaker} was stopped`,
          why: `${speaker} was stopped before it read this message, so ${speaker} never got it.`,
        };
      return {
        line: `Not read: you stopped ${speaker}`,
        why: delivery.waits
          ? `You stopped ${speaker} before it read this message, so ${speaker} never got it, and nothing runs after a Stop by itself. Send it again, or take it back to change it. Sent again, it goes as a new message with what ${speaker} should know now, not what went with it first.`
          : `You stopped ${speaker} before it read this message, so ${speaker} never got it. You sent more since; it stays here as it was.`,
      };
    case "moved":
      return { line: "Moved to its own task", why: separate };
    case "queued":
      return {
        line: "Queued",
        why:
          delivery.by === "agent"
            ? separate
            : `Sent while ${speaker} was working: ${speaker} starts it after the current work.`,
      };
  }
}
