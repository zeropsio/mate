import { HqMediaKeys } from "@t3tools/shared/hqMediaKeys";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    /** The viewer's media keys and asks in one organization (mate-hq `spec/media.md`, Keys). */
    readonly hqMediaKeys: HqMediaKeys;
  }
}
const decodeKeys = Schema.decodeUnknownOption(HqMediaKeys);

export const hqMediaKeysFamily: FamilySpec<"hqMediaKeys"> = {
  family: "hqMediaKeys",
  authority: "hq",
  scope: { source: "hq", suffix: "keys", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: (key, { orgId }) => (key === "keys" ? orgId : null),
    keyOf: () => "keys",
    decode: (raw) => Option.getOrNull(decodeKeys(raw)),
  },
};
