/**
 * The most and the least a service of one Zerops type may be set to in this organization
 * (`GET /client/{id}/settings/stack-type/{type}`, each version's `config.verticalAutoscaling`
 * `minResource`/`maxResource` and `horizontalAutoscaling`): Zerops answers each organization its
 * own, a free-tier one 3 cores, 6 GB and 3 containers where a paid one has 8, 48 and 10 (read
 * 2026-12-21; docs billing/overview, Limits), and the scaling form of Zerops' own GUI bounds its
 * fields by the same answer. A type's versions are taken together, the narrowest of their bounds.
 * Read once while a dialog sets a new service, and again when the balance moves: the first top-up is
 * what takes an organization off the free tier.
 *
 * @module data/families/serviceTypeLimits
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { withoutOsPrefix } from "../../zerops/infrastructureType.ts";
import type { ScopeKey } from "../model.ts";
import { balanceMoved } from "./clientStatus.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

export interface ServiceTypeLimits {
  readonly cores: { readonly least: number; readonly most: number };
  /** GB a container may hold. */
  readonly memory: { readonly least: number; readonly most: number };
  /** Containers a runtime may run on; `undefined` for a type Zerops does not scale out. */
  readonly containers: { readonly most: number } | undefined;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly serviceTypeLimits: ServiceTypeLimits;
  }
}

const Resource = Schema.Struct({ cpuCoreCount: Schema.Number, memoryGBytes: Schema.Number });
const Version = Schema.Struct({
  status: Schema.String,
  config: Schema.Struct({
    verticalAutoscaling: Schema.Struct({ minResource: Resource, maxResource: Resource }),
    horizontalAutoscaling: Schema.NullOr(Schema.Struct({ maxContainerCount: Schema.Number })),
  }),
});
const Answer = Schema.Struct({ serviceStackTypeVersionList: Schema.Array(Schema.Unknown) });
const decodeAnswer = Schema.decodeUnknownOption(Answer);
const decodeVersion = Schema.decodeUnknownOption(Version);

/** The narrowest bounds of a type's active versions; `null` where none reads. */
export function limitsOfVersions(raw: ReadonlyArray<unknown>): ServiceTypeLimits | null {
  const versions = raw.flatMap((each) =>
    Option.match(decodeVersion(each), {
      onNone: () => [],
      onSome: (version) => (version.status === "ACTIVE" ? [version.config] : []),
    }),
  );
  if (versions.length === 0) return null;
  const most = (pick: (config: (typeof versions)[number]) => number) =>
    Math.min(...versions.map(pick));
  const least = (pick: (config: (typeof versions)[number]) => number) =>
    Math.max(...versions.map(pick));
  const scaled = versions.flatMap(({ horizontalAutoscaling }) =>
    horizontalAutoscaling === null || horizontalAutoscaling.maxContainerCount <= 0
      ? []
      : [horizontalAutoscaling.maxContainerCount],
  );
  return {
    cores: {
      least: least((c) => c.verticalAutoscaling.minResource.cpuCoreCount),
      most: most((c) => c.verticalAutoscaling.maxResource.cpuCoreCount),
    },
    memory: {
      least: least((c) => c.verticalAutoscaling.minResource.memoryGBytes),
      most: most((c) => c.verticalAutoscaling.maxResource.memoryGBytes),
    },
    containers: scaled.length === 0 ? undefined : { most: Math.min(...scaled) },
  };
}

/**
 * The type Zerops' settings name for an import type: `nodejs@22` → `nodejs`,
 * `php-nginx@8.4` → `php_nginx`, `go@1` → `golang`, `ubuntu/bun@1` → `bun`.
 */
export function serviceTypeOf(importType: string): string {
  const base = (withoutOsPrefix(importType).split("@")[0] ?? "")
    .replace(/:.*$/u, "")
    .replaceAll("-", "_");
  return base === "go" ? "golang" : base;
}

export const serviceTypeLimitsFamily: FamilySpec<"serviceTypeLimits"> = {
  family: "serviceTypeLimits",
  authority: "zerops",
  scope: { source: "zerops", suffix: "type-limits", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ orgId, ownerId }) =>
      `/client/${encodeURIComponent(orgId)}/settings/stack-type/${encodeURIComponent(ownerId)}`,
    decode: (answer) =>
      Option.match(decodeAnswer(answer), {
        onNone: () => null,
        onSome: ({ serviceStackTypeVersionList }) => limitsOfVersions(serviceStackTypeVersionList),
      }),
    freshMs: null,
    refreshOn: ({ orgId }, row) => balanceMoved(orgId, row),
  },
};

export const typeLimitsScope = (orgId: string, type: string): ScopeKey =>
  scopeOf(serviceTypeLimitsFamily, orgId, type);
