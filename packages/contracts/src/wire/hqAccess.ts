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

/** Whether a person may delete a service HQ stopped, as HQ reads its setup now; `reason` says why not. */
export const HqServiceDeletion = Schema.Struct({
  deletable: Schema.Boolean,
  reason: Schema.NullOr(Schema.String),
});
export type HqServiceDeletion = typeof HqServiceDeletion.Type;

/** What a project about to be made is to its app. */
export type HqNewProjectKind = "mate" | "stage" | "production";

/**
 * Who would reach a new project of an app, by the rule HQ creates it by: only the people whose role
 * on it differs from their organization role, everyone else holding that one.
 */
export const HqNewProjectAccess = Schema.Struct({
  access: Schema.Array(Schema.Struct({ clientUserId: Schema.String, roleCode: Schema.String })),
});
export type HqNewProjectAccess = typeof HqNewProjectAccess.Type;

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

export const ReadAccessAnswer = Schema.Struct({
  ...ReadAccessRequest.fields,
  notNow: Schema.Struct({ by: Schema.String, at: Schema.String }),
});
export type ReadAccessAnswer = typeof ReadAccessAnswer.Type;

export const ReadAccessRequests = Schema.Struct({
  requests: Schema.Array(ReadAccessRequestRow),
  answered: Schema.optionalKey(Schema.Array(ReadAccessAnswer)),
});
export type ReadAccessRequests = typeof ReadAccessRequests.Type;
