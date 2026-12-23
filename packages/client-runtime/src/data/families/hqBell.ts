import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import type { FamilySpec } from "./spec.ts";

/** The viewer's own word on each Mate they gave one on: whether it rings them (mate-hq `spec/bell.md`). */
const HqBellWords = Schema.Struct({ mates: Schema.Record(Schema.String, Schema.Boolean) });

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqBell: typeof HqBellWords.Type;
  }
}
const decodeWords = Schema.decodeUnknownOption(HqBellWords);

export const hqBellFamily: FamilySpec<"hqBell"> = {
  family: "hqBell",
  authority: "hq",
  scope: { source: "hq", suffix: "bell", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: (key, { orgId }) => (key === "bell" ? orgId : null),
    keyOf: () => "bell",
    decode: (raw) => Option.getOrNull(decodeWords(raw)),
  },
};
