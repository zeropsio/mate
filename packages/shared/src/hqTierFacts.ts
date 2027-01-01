import * as Schema from "effect/Schema";

const Count = Schema.Int.check(Schema.isGreaterThan(0));
const Minimum = Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThan(0)));
const omitted = Schema.optionalKey(Schema.Never);
const service = {
  hostname: Schema.String,
  type: Schema.String,
  available: Schema.Boolean,
  copies: Count,
  most: Schema.optionalKey(Count),
  minCpu: Minimum,
  minRam: Minimum,
  minDisk: Minimum,
};
const ServiceFact = Schema.Union([
  Schema.Struct({
    ...service,
    role: Schema.Literal("app"),
    repo: Schema.NonEmptyString,
    setup: Schema.NonEmptyString,
  }),
  Schema.Struct({
    ...service,
    role: Schema.Literals(["public", "managed", "empty", "unbuildable"]),
    repo: omitted,
    setup: omitted,
  }),
]);

export const TierFacts = Schema.Union([
  Schema.Struct({
    services: Schema.Array(ServiceFact).check(
      Schema.makeFilter(
        (services) => new Set(services.map(({ hostname }) => hostname)).size === services.length,
      ),
    ),
    corePackage: Schema.Literals(["LIGHT", "SERIOUS"]),
    servicesUnread: omitted,
  }),
  Schema.Struct({
    servicesUnread: Schema.Literals(["not_yaml", "invalid", "hostname_twice"]),
    services: omitted,
    corePackage: omitted,
  }),
]);
export type TierFacts = typeof TierFacts.Type;
