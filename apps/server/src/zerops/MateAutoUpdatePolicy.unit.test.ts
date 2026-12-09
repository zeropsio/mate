import { expect, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { automaticUpdateAllowed, MATE_POOL_ORGANISATION } from "./MateAutoUpdatePolicy.ts";

const own = (clientId: string) => Option.some({ clientId, name: "Fast pool - Yan" });
const policy = (enabled: boolean) => Option.some({ orgId: "owner-org", enabled, revision: 1 });

// witness: apps/server/src/zerops/MateAutoUpdatePolicy.ts | (Option.isSome(own) && own.value.clientId === MATE_POOL_ORGANISATION) || → (Option.isSome(own) && own.value.clientId !== MATE_POOL_ORGANISATION) ||
it("RH24: An automatic update goes without HQ's word only in an unclaimed Mate pool item, whose project is in Zerops' pool organisation; any other Mate, HQ silent or refusing it, waits for HQ's word that its organisation allows it; breaks: a pool item hands its first owner an old Mate that restarts to update in their first minute, or a person's Mate updates under them with no word from its organisation", () => {
  expect(automaticUpdateAllowed(own(MATE_POOL_ORGANISATION), Option.none())).toBe(true);
  expect(automaticUpdateAllowed(own("owner-org"), Option.none())).toBe(false);
  expect(automaticUpdateAllowed(Option.none(), Option.none())).toBe(false);
  expect(automaticUpdateAllowed(own("owner-org"), policy(false))).toBe(false);
  expect(automaticUpdateAllowed(own("owner-org"), policy(true))).toBe(true);
});
