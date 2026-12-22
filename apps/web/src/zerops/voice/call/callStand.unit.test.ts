import { expect, it } from "vite-plus/test";

import type { CallConversation } from "./callHands";
import { asItStands, type CallStand } from "./callStand";
import { NOT_BEGUN } from "./callWork";

const view = (name: string, did: string[]) => {
  const page: CallConversation = {
    now: () => ({ ...NOT_BEGUN, doing: name }),
    post: async () => did.push(`post ${name}`) > 0,
    withdraw: async () => false,
    stopWork: async () => false,
    answer: async () => false,
  };
  const held: { read: boolean } = { read: false };
  const stand: CallStand = {
    box: { read: () => name, write: () => undefined, send: () => null, stop: async () => true },
    conversation: () => (held.read ? page : null),
  };
  return { stand, held };
};

// witness: apps/web/src/zerops/voice/call/callStand.ts | (read = at().conversation() ?? read) → (read ??= at().conversation())
it("VCH-MOVES: A conversation whose first message moved it to another view is read and written there, under the hands the call began with", async () => {
  const did: string[] = [];
  const draft = view("draft", did);
  const server = view("server", did);
  let at = draft.stand;
  const { box, conversation } = asItStands(() => at);
  expect(conversation()).toBeNull();
  draft.held.read = true;
  const page = conversation()!;
  expect(page.now().doing).toBe("draft");

  at = server.stand;
  expect(box.read()).toBe("server");
  // Not read there yet: as it was read last.
  expect(page.now().doing).toBe("draft");
  server.held.read = true;
  expect(page.now().doing).toBe("server");
  await page.post("Zmenši nadpis.", "a");
  expect(did).toEqual(["post server"]);
});
