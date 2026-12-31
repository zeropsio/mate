import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import type { MessageWaitsFor } from "@t3tools/client-runtime/data";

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
  /**
   * Its steer did not reach the agent (refused) or may not have (unknown), with the driver's reason.
   * `again`: whether a Send again stands beside it.
   */
  | { readonly kind: "refused" | "unknown"; readonly why?: string; readonly again?: boolean }
  /** Its agent did not read it, and its crew sends it again: its author has nothing to do. */
  | { readonly kind: "crew" }
  /** It waited as a piece of its own, taken off before its crewmate began it: nobody reads it. */
  | { readonly kind: "dropped" }
  /**
   * Steered into a run stopped before its agent read it: never read (b80 R3). `mine`: the viewer
   * wrote it and pressed that Stop; `waits`: its author may still send it again or take it back.
   * `by`: who else pressed it, said to its author while they may still act.
   */
  | {
      readonly kind: "stopped";
      readonly mine: boolean;
      readonly waits: boolean;
      readonly by?: string;
      readonly again?: boolean;
    }
  /** The agent moved it behind the run as another task (`queue_after_this`). */
  | { readonly kind: "moved" }
  /**
   * No agent has it yet: sent so, or moved into the queue by the agent. `wait`: what the engine
   * says it waits for; absent, only that it waits. `agent`: the agent's name, where it is known.
   */
  | {
      readonly kind: "queued";
      readonly by: "person" | "agent";
      readonly wait?: MessageWaitsFor | undefined;
      readonly agent?: string | null;
    }
  /** A usage limit holds it: until `resets` (said as a time), or with no reset known. */
  | { readonly kind: "held"; readonly resets: string | null; readonly agent: string | null };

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
          delivery.again === false ? undefined : "Send it again if you still want it.",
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
          delivery.again === false ? undefined : "Send it again if the answer does not take it up.",
        ]
          .filter((part) => part !== undefined)
          .join(" "),
      };
    case "crew":
      return {
        line: "Not read here: left to its crew",
        why: `This turn ended before ${speaker} read your message. Its crew sends it with ${speaker}'s next turn, unless the piece it is about is dropped or ${speaker} is removed.`,
      };
    case "dropped":
      return {
        line: `Not read: ${speaker} never started it`,
        why: `This message waited as a piece of its own. The piece was dropped, or its run stopped, before ${speaker} started it, and nothing starts it now. Send it again if you still want it.`,
      };
    case "stopped":
      if (!delivery.mine && delivery.waits && delivery.by !== undefined)
        return {
          line: `Not read: ${delivery.by} stopped ${speaker}`,
          why: `${delivery.by} stopped ${speaker} before it read this message, so ${speaker} never got it, and nothing runs after a Stop by itself. Send it again, or take it back to change it.`,
        };
      if (!delivery.mine)
        return {
          line: `Not read: ${speaker} was stopped`,
          why: `${speaker} was stopped before it read this message, so ${speaker} never got it.`,
        };
      return {
        line: `Not read: you stopped ${speaker}`,
        why: delivery.waits
          ? `You stopped ${speaker} before it read this message, so ${speaker} never got it, and nothing runs after a Stop by itself.${delivery.again === false ? "" : ` Send it again, or take it back to change it. Sent again, it goes as a new message with what ${speaker} should know now, not what went with it first.`}`
          : `You stopped ${speaker} before it read this message, so ${speaker} never got it. You sent more since; it stays here as it was.`,
      };
    case "moved":
      return { line: "Moved to its own task", why: separate };
    case "queued": {
      const said = waitWords(delivery.wait, speaker, delivery.agent ?? null);
      const moved = delivery.by === "agent" && (delivery.wait?.on ?? "work") === "work";
      return moved ? { line: said.line, why: separate } : said;
    }
    case "held":
      return delivery.resets === null
        ? {
            line: `Sends when ${delivery.agent ?? "the agent"} takes work again, or with your next message`,
            why: `${delivery.agent ?? "The agent"} is at its usage limit and did not say when it resets.`,
          }
        : {
            line: `Sends when the limit resets ${delivery.resets}`,
            why: `${delivery.agent ?? "The agent"} is at its usage limit.`,
          };
  }
}

/** What a message waits for. One the engine gives no reason for says only that it waits. */
function waitWords(
  wait: MessageWaitsFor | undefined,
  speaker: string,
  agent: string | null,
): DeliveryWords {
  switch (wait?.on) {
    case "work":
      return {
        line: `Queued · ${speaker} starts it after the current work`,
        why: `Sent while ${speaker} was working: ${speaker} starts it after the current work.`,
      };
    case "messages": {
      const ahead = wait.ahead ?? 0;
      if (ahead < 1) return QUEUED(speaker);
      return {
        line: `Queued · after ${countWords(ahead, "other message")}`,
        why: `${speaker} takes messages in the order they came, and ${oneOrMany(ahead, "one waits", `${ahead} wait`)} before this one.`,
      };
    }
    case "crew":
      return {
        line: `Queued · ${speaker} starts it once the crew is ready`,
        why: `${speaker}'s crew is being set up, and ${speaker} starts nothing new until it is ready.`,
      };
    case "restore":
      return {
        line: "Waits until this conversation is restored",
        why: "This conversation is archived, and nothing in it runs until it is restored.",
      };
    case "agent":
      return {
        line: `${speaker} is starting ${agent ?? "its agent"}`,
        why: `${agent ?? "The agent"} gets your message as soon as it is ready.`,
      };
    case "restart":
      return {
        line: `Goes again: ${speaker} restarted`,
        why: `${speaker} restarted before its agent read this message, so it goes again by itself.`,
      };
    default:
      return QUEUED(speaker);
  }
}

const QUEUED = (speaker: string): DeliveryWords => ({
  line: "Queued",
  why: `${speaker} starts it as soon as it can.`,
});
