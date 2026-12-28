import { expect, it } from "vite-plus/test";

import { jumpedAway } from "./timelineFollow.ts";

// witness: packages/client-runtime/src/zerops/timelineFollow.ts | const viewportGrew = Math.max(0, current.clientHeight - previous.clientHeight); → const viewportGrew = 0;
it("ZV154: A list at its end that the browser clamps up because its viewport grew taller is no jump away; breaks: a person who maximises the window stops following the conversation until the next turn.", () => {
  expect(
    jumpedAway({
      previous: { scrollTop: 5834, contentHeight: 6594, clientHeight: 760 },
      current: { scrollTop: 5594, contentHeight: 6594, clientHeight: 1000 },
    }),
  ).toBe(false);
  // Find in page or a fragment link moving the list as far with the viewport unchanged still leaves the end.
  expect(
    jumpedAway({
      previous: { scrollTop: 5834, contentHeight: 6594, clientHeight: 1000 },
      current: { scrollTop: 5594, contentHeight: 6594, clientHeight: 1000 },
    }),
  ).toBe(true);
});

// witness: packages/client-runtime/src/zerops/timelineFollow.ts | return moved < -(shrank + viewportGrew + 1); → return moved < -(Math.max(shrank, viewportGrew) + 1);
it("ZV-PHONESEND: A message sent on a phone folds the keyboard and the message box in one move, and the list clamped by both still follows its end; breaks: the answer to a message sent from an iPhone comes in under the message box, unseen.", () => {
  // As an iPhone's list read it: the box gave back 86 px of the content, the keyboard 413 of the viewport.
  expect(
    jumpedAway({
      previous: { scrollTop: 2154, contentHeight: 2589, clientHeight: 379 },
      current: { scrollTop: 1711, contentHeight: 2503, clientHeight: 792 },
    }),
  ).toBe(false);
  // Further up than both explain, it left the end.
  expect(
    jumpedAway({
      previous: { scrollTop: 2154, contentHeight: 2589, clientHeight: 379 },
      current: { scrollTop: 1600, contentHeight: 2503, clientHeight: 792 },
    }),
  ).toBe(true);
});
