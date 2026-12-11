import { expect, it } from "vite-plus/test";

import { resolveThreadRouteStage } from "./threadRoutes";

// witness: apps/web/src/threadRoutes.ts | if (input.renderState === "ready") return "conversation"; → if (input.renderState === "ready") return input.conversationShown ? "conversation" : "opening";
it("RP-PAINTREAD: An arriving conversation is drawn the moment its messages are read, without waiting for anything else", () => {
  expect(
    resolveThreadRouteStage({
      renderState: "ready",
      serverThreadShellExists: true,
      conversationShown: false,
      nobodyLivesHere: false,
      readFailed: false,
      findGivenUp: false,
      shellLive: false,
    }),
  ).toBe("conversation");
});
