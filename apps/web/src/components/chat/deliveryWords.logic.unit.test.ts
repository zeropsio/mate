import { expect, it } from "vite-plus/test";

import { deliveryWords, type MessageDelivery } from "./deliveryWords.logic.ts";

const time = (iso: string) => (iso === "2026-12-18T20:32:00.000Z" ? "9:32 PM" : iso);

// witness: apps/web/src/components/chat/deliveryWords.logic.ts | delivery.by === "agent" → delivery.by === "person"
it("CS-DELIVERY-WHY: A message sent while the Mate worked says under it where it stands, and behind that line why and who: held by the step, read by the Mate at its pickup time, sent where the agent reports none, moved by the Mate as a separate task, or queued as sent; a queued message the Mate moved gives the Mate's reason, never the person's; breaks: a moved task reads as if the person queued it, or a read time names no reader", () => {
  const rows: ReadonlyArray<readonly [MessageDelivery, string, string]> = [
    [
      { kind: "waiting" },
      "Ellis reads it after this step",
      "Ellis is in the middle of a step and gets your message when that step ends.",
    ],
    [
      { kind: "taken", at: "2026-12-18T20:32:00.000Z" },
      "Read 9:32 PM",
      "Ellis read it at 9:32 PM, after the step it was working on.",
    ],
    [
      { kind: "sent" },
      "Sent during work",
      "Ellis's agent did not report reading it, so this does not say whether Ellis read it.",
    ],
    [
      { kind: "moved" },
      "Moved to its own task",
      "Ellis judged it a separate task and runs it after the current one.",
    ],
    [
      { kind: "queued", by: "agent", wait: { on: "work" } },
      "Queued · Ellis starts it after the current work",
      "Ellis judged it a separate task and runs it after the current one.",
    ],
    [
      { kind: "queued", by: "agent" },
      "Queued",
      "Ellis judged it a separate task and runs it after the current one.",
    ],
    [{ kind: "queued", by: "person" }, "Queued", "Ellis starts it as soon as it can."],
    // No Send again beside it (another composer has the words, or archived): none is advised.
    [
      { kind: "refused", again: false },
      "Not delivered to Ellis",
      "Ellis did not get this message.",
    ],
    [
      { kind: "unknown", again: false },
      "May not have reached Ellis",
      "Sending it broke off, so Ellis may or may not have it.",
    ],
    [
      { kind: "stopped", mine: true, waits: true, again: false },
      "Not read: you stopped Ellis",
      "You stopped Ellis before it read this message, so Ellis never got it, and nothing runs after a Stop by itself.",
    ],
    [
      { kind: "refused", again: true },
      "Not delivered to Ellis",
      "Ellis did not get this message. Send it again if you still want it.",
    ],
  ];
  for (const [delivery, line, why] of rows)
    expect(deliveryWords(delivery, "Ellis", time), JSON.stringify(delivery)).toEqual({ line, why });
});

// witness: apps/web/src/components/chat/deliveryWords.logic.ts |       if (!delivery.mine && delivery.waits && delivery.by !== undefined) →       if (!delivery.mine && delivery.by !== undefined)
it("CS-LINE-STATES: Every state of a message a page's delivery line says (the message table's rows 9 to 30, 36 and 37) has its own sentence: what a waiting one waits for as its engine says it, one message ahead or more, an engine that gives no reason only Queued; a limit with and without a known reset; one not delivered with its reason or without; and another person's Stop named to the author only while they may act; breaks: every waiting message says the same Queued, or a colleague is named to a reader who can do nothing", () => {
  const queued = (on: string, more: object = {}): MessageDelivery => ({
    kind: "queued",
    by: "person",
    wait: { on, ...more } as never,
    agent: "Claude",
  });
  const lines: ReadonlyArray<readonly [number, MessageDelivery, string]> = [
    [9, queued("work"), "Queued · Ellis starts it after the current work"],
    [10, queued("messages", { ahead: 1 }), "Queued · after 1 other message"],
    [10, queued("messages", { ahead: 3 }), "Queued · after 3 other messages"],
    [
      11,
      { kind: "held", resets: "at 9:32 PM", agent: "Claude" },
      "Sends when the limit resets at 9:32 PM",
    ],
    [
      12,
      { kind: "held", resets: null, agent: "Claude" },
      "Sends when Claude takes work again, or with your next message",
    ],
    [13, queued("crew"), "Queued · Ellis starts it once the crew is ready"],
    [14, queued("restore"), "Waits until this conversation is restored"],
    [15, queued("agent"), "Ellis is starting Claude"],
    [16, queued("unsaid"), "Queued"],
    [18, { kind: "waiting" }, "Ellis reads it after this step"],
    [20, { kind: "taken", at: "2026-12-18T20:32:00.000Z" }, "Read 9:32 PM"],
    [21, { kind: "sent" }, "Sent during work"],
    [23, { kind: "refused", why: "The session ended." }, "Not delivered: The session ended."],
    [24, { kind: "refused" }, "Not delivered to Ellis"],
    [25, { kind: "unknown" }, "May not have reached Ellis"],
    [25, { kind: "crew" }, "Not read here: left to its crew"],
    [25, { kind: "dropped" }, "Not read: Ellis never started it"],
    [26, { kind: "stopped", mine: true, waits: true }, "Not read: you stopped Ellis"],
    [27, { kind: "stopped", mine: false, waits: true, by: "Dana" }, "Not read: Dana stopped Ellis"],
    [28, { kind: "stopped", mine: false, waits: true }, "Not read: Ellis was stopped"],
    [29, { kind: "stopped", mine: false, waits: false, by: "Dana" }, "Not read: Ellis was stopped"],
    [29, { kind: "stopped", mine: true, waits: false }, "Not read: you stopped Ellis"],
    [30, { kind: "moved" }, "Moved to its own task"],
    [36, queued("restart"), "Goes again: Ellis restarted"],
  ];
  for (const [row, delivery, line] of lines)
    expect(deliveryWords(delivery, "Ellis", time).line, `row ${row}`).toBe(line);
  // A reason a newer engine adds says no more than that it waits.
  expect(deliveryWords(queued("unknown"), "Ellis", time).line).toBe("Queued");
});
