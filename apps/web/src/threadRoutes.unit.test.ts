import { expect, it } from "vite-plus/test";

import { resolveThreadRouteStage } from "./threadRoutes";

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
