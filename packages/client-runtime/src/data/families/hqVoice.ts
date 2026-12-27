import { HqVoice } from "@t3tools/shared/hqVoice";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    /** Voice as the viewer may know it in one organization (mate-hq `spec/voice.md`). */
    readonly hqVoice: HqVoice;
  }
}
const decodeVoice = Schema.decodeUnknownOption(HqVoice);

export const hqVoiceFamily: FamilySpec<"hqVoice"> = {
  family: "hqVoice",
  authority: "hq",
  scope: { source: "hq", suffix: "voice", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: (key, { orgId }) => (key === "voice" ? orgId : null),
    keyOf: () => "voice",
    decode: (raw) => Option.getOrNull(decodeVoice(raw)),
  },
};
