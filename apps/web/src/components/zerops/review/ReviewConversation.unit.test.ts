import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { ReviewConversation } from "./ReviewConversation";

// witness: apps/web/src/components/zerops/review/ReviewConversation.tsx | if (rows.length === 0 && unread === undefined) return null; → if (rows.length === 0) return null;
it("RV-UNREADCOMMENT: A change whose only comment this build cannot read says so under Conversation, and one with no comment draws nothing; breaks: a person merges past a remark nobody told them was there", () => {
  const drawn = (unread?: number) =>
    renderToStaticMarkup(
      createElement(ReviewConversation, {
        comments: {
          state: { kind: "read", comments: [], ...(unread === undefined ? {} : { unread }) },
        },
        fold: { open: true, onToggle: () => {} },
        now: 0,
        reader: { nameOf: () => undefined, mateNameOf: () => undefined },
      }),
    );
  expect(drawn(1)).toContain("1 comment could not be read.");
  expect(drawn()).toBe("");
});
