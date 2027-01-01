import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vite-plus/test";

import type { MergedGateState } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { ReleaseCardFor } from "./AppReleaseCard";

const NOW = Date.UTC(2027, 0, 1, 12);
const headline = { label: "Release", line: "", tone: "neutral", moving: false } as const;
/** What HQ says of the next release while v2 runs and no release is offered. */
const NO_OFFER: ReadonlyArray<MergedGateState> = [
  { headline, g: "nothing", runs: "v2", says: "Nothing new to release." },
  { headline, g: "held", runs: "v2", count: 1, says: "The setup can't be read." },
  { headline, g: "reading", runs: "v2", yours: true },
];

const card = (gate: MergedGateState, tag: string | undefined): string =>
  renderToStaticMarkup(
    createElement(ReleaseCardFor, {
      gate,
      tag,
      nowMs: NOW,
      clock: "24-hour",
      onAll: undefined,
      first: undefined,
      seat: () => null,
      release: createElement("p", null, "the release itself"),
    }),
  );

describe("the release card", () => {
  // witness: apps/web/src/components/chat/appBar/AppReleaseCard.tsx | (tag === undefined && NOTHING_NEXT.has(gate.g)) → NOTHING_NEXT.has(gate.g)
  it("ARC-PICKED: A release picked from the list opens as itself, also while nothing waits to go live after it, what waits is held or HQ still reads it; breaks: while Production runs all that is merged or the merge is none of its services, every release in the list opens Nothing new to release and none can be read or rolled back to", () => {
    for (const gate of NO_OFFER) {
      expect(card(gate, "v1")).toContain("the release itself");
      expect(card(gate, undefined)).not.toContain("the release itself");
    }
  });
});
