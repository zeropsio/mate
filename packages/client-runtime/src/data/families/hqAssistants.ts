import { HqAssistant, HqAssistants } from "@t3tools/shared/hqAssistants";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { eachOf } from "../../zerops/hq/lists.ts";
import type { FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    /** The viewer's connected apps in one organization (mate-hq `spec/assistants.md`). */
    readonly hqAssistants: HqAssistants;
  }
}
const decodeAssistants = Schema.decodeUnknownOption(
  Schema.Struct({ ...HqAssistants.fields, mine: eachOf("connected apps", HqAssistant) }),
);

export const hqAssistantsFamily: FamilySpec<"hqAssistants"> = {
  family: "hqAssistants",
  authority: "hq",
  scope: { source: "hq", suffix: "assistants", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: (key, { orgId }) => (key === "assistants" ? orgId : null),
    keyOf: () => "assistants",
    decode: (raw) => Option.getOrNull(decodeAssistants(raw)),
  },
};
