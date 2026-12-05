import { expect, it } from "vite-plus/test";

import { mateMainConversationOf } from "./mateMainConversation.ts";

// witness: packages/client-runtime/src/zerops/mateMainConversation.ts | if (!read.listed || !read.shellArrived) return undefined; → if (!read.listed) return undefined;
it("ZV371: The Mate's main conversation is known only after its whole list and shell arrive. A complete empty list names no conversation; breaks: a Crew run links to a partially read conversation list", () => {
  const spoken = {
    id: "c-main",
    archivedAt: null,
    createdAt: "2026-11-01T08:00:00.000Z",
    updatedAt: "2026-11-29T23:12:00.000Z",
    latestUserMessageAt: "2026-11-29T23:12:00.000Z",
  };
  expect({
    unlisted: mateMainConversationOf({
      listed: false,
      shellArrived: true,
      conversations: [spoken],
    }),
    arriving: mateMainConversationOf({ listed: true, shellArrived: false, conversations: [] }),
    read: mateMainConversationOf({ listed: true, shellArrived: true, conversations: [spoken] }),
    none: mateMainConversationOf({ listed: true, shellArrived: true, conversations: [] }),
  }).toEqual({
    unlisted: undefined,
    arriving: undefined,
    read: { main: spoken },
    none: { main: undefined },
  });
});
