import { RecipeTier } from "@t3tools/shared/hqRecipe";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { AccessChange } from "./projectAccess.ts";

/** The agents HQ accepts in a birth intent, in the container's presentation order. */
export const BirthAgent = Schema.Literals([
  "claude-code",
  "codex",
  "antigravity",
  "grok",
  "cursor",
]);
export type BirthAgent = typeof BirthAgent.Type;

/** The non-secret inputs HQ retains so another device can continue this birth. */
const BirthIntentSchema = Schema.Struct({
  projectName: Schema.String,
  recipe: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("none") }),
    Schema.Struct({
      kind: Schema.Literal("tier"),
      id: Schema.Literal("group"),
      revision: Schema.String,
      tier: RecipeTier,
    }),
  ]),
  agents: Schema.Array(BirthAgent),
  standUp: Schema.Boolean,
  automated: Schema.Boolean,
  placement: Schema.Struct({
    role: Schema.Literals(["dev", "devstage", "stage", "prod"]),
    name: Schema.String,
    chief: Schema.Boolean,
    /** A Stage born with its own Mate: its source (`{}` main, or a branch) and its rule. */
    source: Schema.optionalKey(Schema.Struct({ branch: Schema.optionalKey(Schema.String) })),
    afterMerge: Schema.optionalKey(Schema.String),
  }),
  location: Schema.NullOr(Schema.String),
  /** Who its maker gave or took access by hand. A birth recorded before HQ decided who reaches a new
   * project holds `userRoles`, the whole list, in its place: read by nobody. */
  access: Schema.optionalKey(
    Schema.Struct({
      changes: Schema.Array(
        Schema.Struct({ clientUserId: Schema.String, roleCode: Schema.NullOr(Schema.String) }),
      ),
    }),
  ),
});

export type BirthIntent = typeof BirthIntentSchema.Type;

/** The plan a Create sends: one that always says what its maker changed of who reaches it. */
export type AskedBirthIntent = BirthIntent & {
  readonly access: { readonly changes: ReadonlyArray<AccessChange> };
};

const decode = Schema.decodeUnknownOption(BirthIntentSchema);

/** An unreadable plan cannot authorize a continuation using guessed creation inputs. */
export function readBirthIntent(value: unknown): BirthIntent | undefined {
  return Option.getOrUndefined(decode(value));
}
