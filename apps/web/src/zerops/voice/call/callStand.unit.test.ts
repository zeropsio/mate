import { expect, it } from "vite-plus/test";

import type { CallConversation } from "./callHands";
import { asItStands, type CallStand } from "./callStand";
import { NOT_BEGUN } from "./callWork";

const view = (name: string) => {
  const page: CallConversation = {
    now: () => ({ ...NOT_BEGUN, waits: { kind: "press", id: name, words: "" } }),
    unseenSince: () => null,
  };
  const held: { read: boolean } = { read: false };
  const stand: CallStand = {
    box: {
      read: () => name,
      write: () => undefined,
      send: () => null,
      sendPast: (_text, id) => ({ id, outcome: Promise.resolve({ kind: "sent" }) }),
      holds: () => false,
      waits: () => false,
      taken: () => false,
      bare: () => true,
      stuck: () => false,
      stop: async () => true,
      answer: async () => false,
    },
    conversation: () => (held.read ? page : null),
  };
  return { stand, held };
};

// witness: apps/web/src/zerops/voice/call/callStand.ts | (read = at().conversation() ?? read) → (read ??= at().conversation())
it("VCH-MOVES: A conversation whose first message moved it to another view is read and written there, under the hands the call began with", async () => {
  const draft = view("draft");
  const server = view("server");
  let at = draft.stand;
  const { box, conversation } = asItStands(() => at);
  expect(conversation()).toBeNull();
  draft.held.read = true;
  const page = conversation()!;
  expect(page.now().waits?.id).toBe("draft");

  at = server.stand;
  expect(box.read()).toBe("server");
  // Not read there yet: as it was read last.
  expect(page.now().waits?.id).toBe("draft");
  server.held.read = true;
  expect(page.now().waits?.id).toBe("server");
});
