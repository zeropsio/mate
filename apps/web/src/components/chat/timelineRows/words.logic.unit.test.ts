import { expect, it } from "vite-plus/test";
import { mayTakeBack, messageAuthorWords } from "./words.logic";

// witness: apps/web/src/components/chat/timelineRows/words.logic.ts | if (input.recorded) return → if (!input.recorded) return
it("WR-AUTHOR: A message is headed with whoever wrote it, also after its Mate was handed over; breaks: a screen reader reads the earlier owner's messages as the new owner's.", () => {
  const heading = (author: string | null, asker?: string) =>
    messageAuthorWords({ recorded: true, author, asker });
  // The new owner reads the earlier owner's message, and so does somebody else.
  expect(heading("Ana")).toBe("Ana");
  expect(heading("Ana", "Ben")).toBe("Ana");
  // The earlier owner reads their own under the new owner's Mate.
  expect(heading("you", "Ben")).toBe("You");
  // Somebody who left the organization is nobody else.
  expect(heading(null, "Ben")).toBe("A colleague");
  expect(messageAuthorWords({ recorded: false, author: null, asker: "Ben" })).toBe("Ben");
});

// witness: apps/web/src/components/chat/timelineRows/words.logic.ts | return !input.recorded || input.author === "you"; → return true;
it("WR-OWNTAKEBACK: Only its author is offered to take a waiting message back or send it again, never a colleague; breaks: a colleague's press puts another person's words into the colleague's composer", () => {
  expect(mayTakeBack({ recorded: true, author: "you" })).toBe(true);
  expect(mayTakeBack({ recorded: true, author: "Ben" })).toBe(false);
  expect(mayTakeBack({ recorded: true, author: null })).toBe(false);
  // No person recorded: its Mate's owner's, as its heading says.
  expect(mayTakeBack({ recorded: false, author: null })).toBe(true);
});
