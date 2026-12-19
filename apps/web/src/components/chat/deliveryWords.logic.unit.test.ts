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
      { kind: "queued", by: "agent" },
      "Queued",
      "Ellis judged it a separate task and runs it after the current one.",
    ],
    [
      { kind: "queued", by: "person" },
      "Queued",
      "Sent while Ellis was working: Ellis starts it after the current work.",
    ],
  ];
  for (const [delivery, line, why] of rows)
    expect(deliveryWords(delivery, "Ellis", time), JSON.stringify(delivery)).toEqual({ line, why });
});
