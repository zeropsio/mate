import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";
import { mateConversationOffers } from "./mateAccess.ts";

// witness: packages/client-runtime/src/zerops/mateAccess.ts | return WATCHING_CONVERSATION; → return OPERATING_CONVERSATION;
it("ZV358: Mate entry offers operators reading live work and writing, watchers reading and live work, and no offers when entry is refused or unknown", () => {
  const cases = [
    ["operates", { read: true, live: true, write: true }],
    ["watches", { read: true, live: true, write: false }],
    ["none", { read: false, live: false, write: false }],
    ["read_only", { read: false, live: false, write: false }],
    [undefined, { read: false, live: false, write: false }],
  ] as const satisfies ReadonlyArray<
    readonly [HqMateEntry | undefined, ReturnType<typeof mateConversationOffers>]
  >;
  for (const [entry, offers] of cases) expect(mateConversationOffers(entry), entry).toEqual(offers);
});
