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
  /** Steered into a run whose agent reports no pickup time. */
  | { readonly kind: "sent" }
  /** Its steer did not reach the agent (refused) or may not have (unknown), with the driver's reason. */
  | { readonly kind: "refused" | "unknown"; readonly why?: string }
  /** Steered into a run the person stopped before its agent read it: never read (b80 R3). */
  | { readonly kind: "stopped" }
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
        why: `${speaker}'s agent does not report when it reads a message sent during work.`,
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
      return {
        line: `Not read: you stopped ${speaker}`,
        why: `You stopped ${speaker} before it read this message, and nothing runs after a Stop by itself, so ${speaker} never got it. Send it again, or take it back to change it.`,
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
