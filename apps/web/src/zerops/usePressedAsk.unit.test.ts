import { expect, it } from "vite-plus/test";

import { pressedAskPlace } from "./usePressedAsk";

// witness: apps/web/src/zerops/usePressedAsk.ts | if (input.heard === "answered" && input.wait !== "unread") → if (input.wait !== "unread")
it("CDS-PRESSEDASK: A pressed release request opens Needs you while HQ says it waits and the Task Board once it does not, only on a read begun after the press, and Needs you when HQ gives none in time; breaks: a phone woken with an old page opens the Task Board for a request that still waits.", () => {
  const land = (input: Partial<Parameters<typeof pressedAskPlace>[0]>) =>
    pressedAskPlace({ heard: "answered", wait: "waits", overdue: false, ...input });
  expect(land({})).toBe("needs-you");
  expect(land({ wait: "none" })).toBe("board");
  expect(land({ heard: null, wait: "none" })).toBeNull();
  expect(land({ wait: "unread" })).toBeNull();
  expect(land({ wait: "unread", overdue: true })).toBe("needs-you");
  expect(land({ heard: "unanswered", wait: "none" })).toBe("needs-you");
  expect(land({ heard: "refused", wait: "unread" })).toBe("board");
});
