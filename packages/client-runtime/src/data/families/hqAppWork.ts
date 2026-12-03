import { HqLatestWork, HqWork, HqWorkRow } from "@t3tools/shared/hqWork";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { scopeOf, type FamilySpec } from "./spec.ts";

type HqAppWorkValue =
  | { readonly kind: "summary"; readonly value: HqWork }
  | { readonly kind: "row"; readonly value: HqWorkRow | null };

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqAppWork: HqAppWorkValue;
  }
}

const history = Schema.decodeUnknownOption(HqWork);
const latest = Schema.decodeUnknownOption(HqLatestWork);
const row = Schema.decodeUnknownOption(HqWorkRow);

function summary(raw: unknown): Option.Option<HqWork> {
  const value = Option.getOrUndefined(latest(raw));
  if (value === undefined) return history(raw);
  const { phases, live } = value;
  return Option.some({
    ...value,
    phases: {
      ...phases,
      live: live === null ? (phases.live === null ? null : []) : [{ ...live, keys: phases.live }],
    },
  });
}

export const hqAppWorkFamily: FamilySpec<"hqAppWork"> = {
  family: "hqAppWork",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-app-work",
    leaving: "removed",
    demand: "detail",
    released: "kept",
  },
  hq: {
    scope: "app-work",
    wireScope: (appId) => ({ kind: "app-work", appId }),
    idOf: (key, owner) =>
      owner.ownerId !== null && (key === "work" || key.startsWith("work:"))
        ? appWorkRecordId(owner.ownerId, key)
        : null,
    keyOf: (id, owner) => id.slice((owner.ownerId ?? "").length + 1),
    decode: (raw, key) =>
      key === "work"
        ? Option.getOrNull(
            Option.map(summary(raw), (value) => ({ kind: "summary" as const, value })),
          )
        : { kind: "row", value: Option.getOrNull(row(raw)) },
  },
};

export const appWorkRecordId = (appId: string, key: string) => `${appId}/${key}`;
export const hqAppWorkScope = (orgId: string, appId: string) =>
  scopeOf(hqAppWorkFamily, orgId, appId);
