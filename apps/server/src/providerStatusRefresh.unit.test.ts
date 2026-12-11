import type { ServerProvider } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { refreshAnswerOf } from "./providerStatusRefresh.ts";

const providers = [
  { instanceId: "claudeAgent", status: "ready" },
  { instanceId: "codex", status: "ready" },
] as unknown as ReadonlyArray<ServerProvider>;

// witness: apps/server/src/providerStatusRefresh.ts | if (input.providersOnFeed === true) return []; → if (input.providersOnFeed === false) return [];
it("AW-ANSWER: A refresh answers with every provider, a targeted one with the provider it looked at, and one whose caller reads the config feed with none", () => {
  expect(refreshAnswerOf({}, providers)).toEqual(providers);
  expect(refreshAnswerOf({ instanceId: "codex" } as never, providers)).toEqual([providers[1]]);
  expect(
    refreshAnswerOf(
      { instanceId: "claudeAgent", cwd: "/var/www", providersOnFeed: true } as never,
      providers,
    ),
  ).toEqual([]);
});
