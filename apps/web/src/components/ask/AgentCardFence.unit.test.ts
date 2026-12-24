import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { AgentCardFence } from "./AgentCardFence";

const threadRef = {
  environmentId: EnvironmentId.make("env"),
  threadId: ThreadId.make("thread"),
};

// witness: apps/web/src/components/ask/AgentCardFence.tsx | if (card === null) return null; → if (card === null) return code;
it("AK-UNREADCARD: A card of any kind whose JSON does not read draws nothing in the answer; breaks: the person sees raw JSON where the Mate promised a card", () => {
  for (const kind of ["crew-ask", "crew-run", "schedule-ask", "picture-ask"] as const)
    expect(
      renderToStaticMarkup(
        createElement(AgentCardFence, { kind, code: '{"title":"Say "hi""}', threadRef }),
      ),
    ).toBe("");
});
