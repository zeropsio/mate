import { expect, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { automaticUpdateAllowed } from "./MateAutoUpdatePolicy.ts";

const policy = (enabled: boolean) => Option.some({ orgId: "owner-org", enabled, revision: 1 });

// witness: apps/server/src/zerops/MateAutoUpdatePolicy.ts | ): boolean => pooled || (Option.isSome(policy) && policy.value.enabled); → ): boolean => !pooled && Option.isSome(policy) && policy.value.enabled;
it("RH24: An automatic update goes without HQ's word only in an unclaimed Mate pool item, whose project is in Zerops' pool organisation; any other Mate, HQ silent or refusing it, waits for HQ's word that its organisation allows it; breaks: a pool item hands its first owner an old Mate that restarts to update in their first minute, or a person's Mate updates under them with no word from its organisation", () => {
  expect(automaticUpdateAllowed(true, Option.none())).toBe(true);
  expect(automaticUpdateAllowed(false, Option.none())).toBe(false);
  expect(automaticUpdateAllowed(false, policy(false))).toBe(false);
  expect(automaticUpdateAllowed(false, policy(true))).toBe(true);
});
