import { expect, it } from "vite-plus/test";

import { accountMemory } from "./accountMemory";
import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";

// witness: apps/web/src/zerops/accountMemory.ts |   onAccountLifetimeClose(() => held.clear()); →   onAccountLifetimeClose(() => undefined);
it("CDS-ACCOUNTMEMORY: What the server said is kept for the open account only, newest first up to its bound: another person signing in finds none of it, and past the bound the oldest goes; breaks: the next account sees the last one's facts", async () => {
  openAccountLifetime("person-a");
  const memory = accountMemory<string, boolean>(2);
  memory.set("one", true);
  memory.set("two", false);
  memory.set("one", true);
  memory.set("three", true);
  const kept = [memory.get("one"), memory.get("two"), memory.get("three")];
  await closeAccountLifetime();
  openAccountLifetime("person-b");
  expect({ kept, next: memory.get("one") }).toEqual({
    kept: [true, undefined, true],
    next: undefined,
  });
  await closeAccountLifetime();
});
