import { expect, it } from "vite-plus/test";

import { mateCommandIdFor } from "./mateAct.logic";

const mint = () => "new-id";
const sentA = { commandId: "id-a", intent: JSON.stringify(["send", "Deploy it"]) };

// witness: apps/web/src/zerops/mateAct.logic.ts |   return unconfirmed && held !== null && held.intent === intent ? held.commandId : mint(); →   return unconfirmed && held !== null ? held.commandId : mint();
it("CDS-MATE-COMMAND-ID: A press after a lost answer goes under that press's id only when it sends the same thing, and an edited message is a new command; breaks: message B after A's lost confirmation is answered with A's stored success, said Sent and never lands", () => {
  // The same message pressed again after its answer was lost: the engine applies it once.
  expect(mateCommandIdFor(sentA, true, sentA.intent, mint)).toBe("id-a");
  // An edited message after A's lost answer is its own command.
  expect(mateCommandIdFor(sentA, true, JSON.stringify(["send", "Deploy it to stage"]), mint)).toBe(
    "new-id",
  );
  // A press whose answer came is never reused, even for the same words.
  expect(mateCommandIdFor(sentA, false, sentA.intent, mint)).toBe("new-id");
  expect(mateCommandIdFor(null, true, sentA.intent, mint)).toBe("new-id");
});
