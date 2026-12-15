import { expect, it } from "vite-plus/test";

import { mateMainConversationOf } from "./mateMainConversation.ts";

// witness: packages/client-runtime/src/zerops/mateMainConversation.ts | if (!read.listed) return undefined; → if (read.conversations.length === 0 && !read.listed) return undefined;
it("ZV371: The Mate's main conversation is known only after its whole list arrives. A complete empty list names no conversation; breaks: a Crew run links to a partially read conversation list", () => {
  const spoken = {
    id: "c-main",
    archivedAt: null,
    createdAt: "2026-11-01T08:00:00.000Z",
    updatedAt: "2026-11-29T23:12:00.000Z",
    latestUserMessageAt: "2026-11-29T23:12:00.000Z",
  };
  expect({
    unlisted: mateMainConversationOf({ listed: false, conversations: [spoken] }),
    read: mateMainConversationOf({ listed: true, conversations: [spoken] }),
    none: mateMainConversationOf({ listed: true, conversations: [] }),
  }).toEqual({
    unlisted: undefined,
    read: { main: spoken },
    none: { main: undefined },
  });
});
