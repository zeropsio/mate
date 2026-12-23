import { expect, it } from "vite-plus/test";

import { environmentOffersOf } from "./addEnvironment.ts";

// witness: packages/client-runtime/src/zerops/addEnvironment.ts | const offered = (verb: string) => hqOffer(can, verb).kind === "allowed"; → const offered = (verb: string) => hqOffer(can, verb).kind !== "refused";
it("ZV18: Adding a stage or a production is offered only on HQ's allowed decision for that tier; a refused or unsaid tier offers nothing, and an application HQ has not said of has no offers yet", () => {
  expect(
    environmentOffersOf({ add_stage: { allow: true }, add_production: { allow: true } }),
  ).toEqual({
    stage: true,
    production: true,
  });
  expect(
    environmentOffersOf({
      add_stage: { allow: false, reason: "slot_taken" },
      add_production: { allow: true },
    }),
  ).toEqual({ stage: false, production: true });
  expect(environmentOffersOf({})).toEqual({ stage: false, production: false });
  expect(environmentOffersOf(undefined)).toBeNull();
});

// witness: packages/client-runtime/src/zerops/addEnvironment.ts | return offered("add_git_environment") → return false
it("ZV19: HQ's offer of a Git environment offers both a stage and a production, its own Zerops offers kept beside it, a Zerops stage not decided yet said as no refusal", () => {
  const offered = environmentOffersOf({ add_git_environment: { allow: true } });
  expect(offered).toEqual({
    stage: true,
    production: true,
    git: true,
    zerops: { production: false },
  });
  expect(
    environmentOffersOf({
      add_git_environment: { allow: true },
      add_stage: { allow: false, reason: "slot_taken" },
    })?.zerops?.stage,
  ).toBe(false);
});
