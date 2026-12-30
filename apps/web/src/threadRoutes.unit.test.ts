import { expect, it } from "vite-plus/test";

import { resolveThreadRouteStage, retainedSpentKey } from "./threadRoutes";

// witness: apps/web/src/threadRoutes.ts | return spent === key ? spent : null; → return spent;
it("RP-REOPEN: A conversation that timed out gets a fresh wait after recovery or a switch away", () => {
  const thread = "env/thread";
  for (const interruption of [null, "env/other"]) {
    let spent = retainedSpentKey(thread, thread);
    expect(spent).toBe(thread);
    spent = retainedSpentKey(spent, interruption);
    expect(retainedSpentKey(spent, thread)).toBeNull();
  }
});

// witness: apps/web/src/threadRoutes.ts | if (input.serverThreadShellExists) return "conversation"; → if (input.serverThreadShellExists && input.shellLive) return "conversation";
it("RP-PAINTREAD: A conversation is drawn as soon as a row names it, without waiting for its messages", () => {
  const named = {
    renderState: "loading",
    serverThreadShellExists: true,
    nobodyLivesHere: false,
    findGivenUp: false,
    shellLive: false,
  } as const;
  expect(resolveThreadRouteStage(named)).toBe("conversation");
  expect(resolveThreadRouteStage({ ...named, serverThreadShellExists: false })).toBe("opening");
  expect(resolveThreadRouteStage({ ...named, renderState: "missing" })).toBe("missing");
});
