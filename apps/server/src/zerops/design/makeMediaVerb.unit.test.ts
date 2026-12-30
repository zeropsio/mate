import { assert, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import type { DesignMakesShape } from "./designMakes.ts";
import { makeMediaTool } from "./makeMediaVerb.ts";

/** HQ's own figures for a video model, as its offer gives them. */
const OMNI = {
  id: "omni",
  name: "Omni",
  kind: "video",
  acts: ["video"],
  ratios: ["16:9"],
  seconds: [4, 6, 8],
  perSecondUsd: 0.069504,
} as const;

// witness: apps/server/src/zerops/design/makeMediaVerb.ts | ? videoPrice(model.perSecondUsd ?? 0, seconds) → ? Math.round((model.perSecondUsd ?? 0) * seconds * 100) / 100
it.effect(
  "DG-MADE-PRICE: A video's price is told and asked unrounded, seconds times HQ's price a second, so HQ takes the make it was told; breaks: every video is refused as price-changed",
  () =>
    Effect.gen(function* () {
      const asked: Array<number | undefined> = [];
      const makes = {
        offer: () => Effect.succeed({ payer: "organisation", models: [OMNI] }),
        agentMake: (input: { readonly price?: number | undefined }) =>
          Effect.sync(() => {
            asked.push(input.price);
            return { accepted: { id: "make-1", price: 0.417024 }, made: Effect.never };
          }),
      } as unknown as DesignMakesShape;
      const tool = makeMediaTool({
        makes,
        askerOf: () => Effect.succeed(null),
        newId: Effect.succeed("00000000-0000-4000-8000-000000000000"),
        threadId: ThreadId.make("thread-1"),
      });
      const told = yield* tool.run({
        kind: "video",
        words: "Leaves move in a breeze",
        design: "fernwood",
        seconds: 6,
      });
      const price = Number(/price ([0-9.]+)/u.exec(told.text)?.[1]);
      assert.approximately(price, 0.417024, 1e-6);
      yield* tool.run({
        kind: "video",
        words: "Leaves move in a breeze",
        design: "fernwood",
        seconds: 6,
        price,
      });
      assert.approximately(asked[0] ?? 0, 0.417024, 1e-6);
    }),
);
