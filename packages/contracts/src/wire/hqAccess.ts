import * as Schema from "effect/Schema";

export const HqAccessOffers = Schema.Struct({
  projectId: Schema.optionalKey(Schema.String),
  may: Schema.Struct({ invite: Schema.Boolean, addMember: Schema.Boolean }),
  members: Schema.Record(
    Schema.String,
    Schema.Struct({ changeGrant: Schema.Boolean, addMember: Schema.Boolean }),
  ),
});
export type HqAccessOffers = typeof HqAccessOffers.Type;

export const HqGitStageAccess = Schema.Struct({
  repositories: Schema.Array(
    Schema.Struct({
      repo: Schema.String,
      access: Schema.Literals([
        "listed",
        "public",
        "internal",
        "unsupported",
        "unavailable",
        "too_many",
      ]),
      readers: Schema.Array(Schema.String),
    }),
  ),
});
export type HqGitStageAccess = typeof HqGitStageAccess.Type;

export const ReadAccessRequest = Schema.Struct({
  id: Schema.String,
  userId: Schema.String,
  projectId: Schema.String,
  askedAt: Schema.String,
});
export type ReadAccessRequest = typeof ReadAccessRequest.Type;

export const ReadAccessRequestRow = Schema.Struct({
  ...ReadAccessRequest.fields,
  may: Schema.Struct({ grant: Schema.Boolean, decline: Schema.Boolean }),
});
export type ReadAccessRequestRow = typeof ReadAccessRequestRow.Type;

export const ReadAccessRequests = Schema.Struct({ requests: Schema.Array(ReadAccessRequestRow) });
