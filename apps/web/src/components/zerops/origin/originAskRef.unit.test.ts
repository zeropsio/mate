import { describe, expect, it } from "vite-plus/test";

import {
  ORIGIN_ASK_ACTIVITY_KIND,
  type OriginAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";

import {
  originAskGroup,
  originAskOf,
  originAskPlaces,
  originAskPlacesKey,
  originAsksFromKey,
  originAsksKey,
} from "./originAsk.logic";

const URL_ = "https://github.com/acme/shop";
const ask = (requestId: string, ref?: string): OriginAskActivityPayload => ({
  requestId,
  url: URL_,
  repo: "shop",
  reason: null,
  ...(ref === undefined ? {} : { ref }),
  state: "open",
  answer: null,
});
const activityOf = (payload: OriginAskActivityPayload, at: string) =>
  ({
    id: `${payload.requestId}#origin`,
    kind: ORIGIN_ASK_ACTIVITY_KIND,
    turnId: "turn-1",
    createdAt: at,
    payload,
  }) as unknown as OrchestrationThreadActivity;

describe("origin ask, a named branch", () => {
  // witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | ...(first?.ref === undefined ? {} : { ref: first.ref }), → ...({}),
  it("OASK-REF-CARD: The card of an ask naming a branch reads that branch from the engine's record through to its ask, so its question names it and Keep the code in Mate sends it to HQ; breaks: the card asks about the repository alone and HQ makes GitHub's default branch the repository's main", () => {
    const activities = [activityOf(ask("r1", "release/2.1"), "2026-12-20T10:00:00.000Z")];
    const group = originAskGroup(originAsksFromKey(originAsksKey([originAskOf(activities, "r1")])));
    expect(group.ask.ref).toBe("release/2.1");
    const plain = originAskGroup(originAsksFromKey(originAsksKey([ask("r2")])));
    expect("ref" in plain.ask).toBe(false);
  });

  // witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | return ref === undefined ? address : → return true ? address :
  it("OASK-REF-PLACES: Asks of one repository naming different branches, or one a branch and one none, are separate questions while open, and asks naming the same branch are one; breaks: a second branch's ask is answered by the first one's card and its branch is never asked about", () => {
    const at = (minute: number) => `2026-12-20T10:0${minute}:00.000Z`;
    const activities = [
      activityOf(ask("a", "release/2.1"), at(0)),
      activityOf(ask("b", "release/3.0"), at(1)),
      activityOf(ask("c"), at(2)),
      activityOf(ask("d", "release/2.1"), at(3)),
    ];
    expect(
      originAskPlaces(originAskPlacesKey(activities)).map((place) => place.requestIds),
    ).toEqual([["a", "d"], ["b"], ["c"]]);
  });
});
