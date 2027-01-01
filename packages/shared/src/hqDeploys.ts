/**
 * What an event that asks for deploys is answered with (the deploy-jobs design,
 * `mate-hq spec/protocol.md` § Structure, lifecycle, deploys, recipes and Mate observation): HQ submits each
 * of its environments' jobs in the request that asked — a merge, a release, a Run again, an Add service, an
 * environment attached, a deploy key kept — and answers where each stands once it did. A deploy that did not
 * go through never undoes the event: the merge stays merged, the release made.
 *
 * @module hqDeploys
 */
import { forwardCompatibleLiterals } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { Says } from "./says.ts";
import { HqGitBranch, HqTargetTimestamp } from "./hqEnvironment.ts";
import { HqPushCi, HqRemoteIdentity, RepoName, Sha } from "./hqChanges.ts";

/** The retained owner facts and the next actor/action of one deploy operation. */
export const HqDeployEvidence = Schema.Struct({
  phase: Schema.optionalKey(Schema.String),
  processes: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        status: Schema.String,
        _version: Schema.optionalKey(Schema.Number),
        error: Schema.optionalKey(Schema.Unknown),
      }),
    ),
  ),
  version: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        id: Schema.String,
        status: Schema.String,
        _version: Schema.optionalKey(Schema.Number),
      }),
    ),
  ),
  nextActor: forwardCompatibleLiterals(["hq", "person", "none"]),
  nextAction: Schema.String,
});
export type HqDeployEvidence = typeof HqDeployEvidence.Type;

const verdictField = <S extends Schema.Top>(field: S) =>
  Schema.optional(Schema.NullOr(field).pipe(Schema.catchDecoding(() => Effect.succeedSome(null))));

const May = Schema.Struct({
  act: Schema.String,
  basis: Schema.optionalKey(Schema.String),
  not: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.String),
});

const remedies = Schema.Array(Schema.Unknown).pipe(
  Schema.decodeTo(
    Schema.Array(May),
    SchemaTransformation.transform<ReadonlyArray<typeof May.Type>, readonly unknown[]>({
      decode: (entries) => entries.filter(Schema.is(May)),
      encode: (entries) => entries,
    }),
  ),
);

/**
 * One job the event asked for, in one environment, as it stands once HQ submitted what it could:
 * `building` (its build's process), `submitting` (Zerops' answer lost: HQ reads the version it
 * made), `queued` behind the job its environment builds (`behind`), or ended — `live` (the service
 * runs it already), `failed`, `refused` or `skipped`, HQ's words why. A service HQ asked nothing
 * for is `skipped` too: it runs the commit, or a job of it is under way (`job`, else none). A state
 * newer than this build reads `unknown`: no reader takes it for running, ended or live.
 */
export const HqDeployOutcome = Schema.Struct({
  /** The environment's name. */
  environment: Schema.String,
  kind: Schema.Literals(["deploy", "delta"]),
  service: Schema.NullOr(Schema.String),
  sha: Schema.NullOr(Schema.String),
  job: Schema.NullOr(Schema.String),
  state: forwardCompatibleLiterals([
    "queued",
    "submitting",
    "building",
    "live",
    "failed",
    "refused",
    "unresolved",
    "skipped",
    "superseded",
  ]),
  processId: Schema.NullOr(Schema.String),
  /** The job it waits behind, while queued. */
  behind: Schema.NullOr(Schema.String),
  reason: Schema.NullOr(Schema.String),
  /** Compressed source bytes HQ measured for this job; unknown before measurement. */
  sourceArchiveBytes: Schema.optionalKey(
    Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  ),
  says: verdictField(Says),
  turn: verdictField(Schema.String),
  may: verdictField(remedies),
  evidence: Schema.optionalKey(Schema.NullOr(HqDeployEvidence)),
  appVersionId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  verifiedVersionId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  steps: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  /** A delta's: the services it creates, by hostname, once HQ's navigation names them. */
  services: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type HqDeployOutcome = typeof HqDeployOutcome.Type;

/** A written branch's full ref, distinct from a release's tag. */
export const HqPushRef = Schema.String.check(
  Schema.makeFilter((ref: string) =>
    ref.startsWith("refs/heads/") && Schema.is(HqGitBranch)(ref.slice("refs/heads/".length))
      ? undefined
      : "Expected a direct branch ref",
  ),
);

/** Persisted before remote I/O; later observations never replace this attempted destination. */
export const HqPushAttempt = Schema.Struct({
  remote: HqRemoteIdentity,
  ref: HqPushRef,
  sha: Sha,
  credentialKeptAt: HqTargetTimestamp,
  before: Schema.NullOr(Sha),
  phase: Schema.Literals(["submitting", "recovering"]),
});
export type HqPushAttempt = typeof HqPushAttempt.Type;

/** A confirmed hand-over says nothing about what the receiver runs. */
export const HqPushReceipt = Schema.Struct({
  remote: HqRemoteIdentity,
  ref: HqPushRef,
  before: Schema.NullOr(Sha),
  after: Sha,
  at: HqTargetTimestamp,
  via: Schema.Literals(["found", "answer", "resolve"]),
});
export type HqPushReceipt = typeof HqPushReceipt.Type;

// HqPushCi is HQ's change record's too (a forced merge's main), so it lives with the change.
export { HqPushCi, HqPushCiFailure } from "./hqChanges.ts";

export const HqPushEvidence = Schema.Struct({
  attempt: Schema.optionalKey(HqPushAttempt),
  confirmed: Schema.optionalKey(HqPushReceipt),
  observed: Schema.optionalKey(Schema.NullOr(Sha)),
  ci: Schema.optionalKey(HqPushCi),
  /**
   * A release to an origin's main that has a stage: stage's CI on the attempted commit, counted as
   * main's rules require it, as stage's push ran it and HQ read it before pushing.
   */
  gate: Schema.optionalKey(HqPushCi),
  nextActor: HqDeployEvidence.fields.nextActor,
  nextAction: HqDeployEvidence.fields.nextAction,
}).check(
  Schema.makeFilter((value) => {
    const a = value.attempt;
    const c = value.confirmed;
    if (value.ci !== undefined && value.ci.sha !== c?.after)
      return "Expected CI of the confirmed commit";
    if (value.gate !== undefined && value.gate.sha !== a?.sha)
      return "Expected stage's check of the attempted commit";
    return c === undefined ||
      (a !== undefined &&
        a.remote.url === c.remote.url &&
        a.remote.repositoryId === c.remote.repositoryId &&
        a.ref === c.ref &&
        a.sha === c.after &&
        a.before === c.before)
      ? undefined
      : "Expected confirmation of the retained attempt";
  }),
);
export type HqPushEvidence = typeof HqPushEvidence.Type;

const HqPushState = forwardCompatibleLiterals([
  "queued",
  "submitting",
  "pushed",
  "refused",
  "unresolved",
  "superseded",
]);

/** Additive push export: existing deploy readers retain their Zerops state contract. */
export const HqPushOutcome = Schema.Struct({
  ...HqDeployOutcome.fields,
  kind: Schema.Literal("push"),
  service: RepoName,
  sha: Sha,
  state: HqPushState,
  processId: Schema.Null,
  appVersionId: Schema.optionalKey(Schema.Null),
  verifiedVersionId: Schema.optionalKey(Schema.Null),
  steps: Schema.optionalKey(Schema.Array(HqPushEvidence)),
  evidence: Schema.optionalKey(Schema.NullOr(HqPushEvidence)),
}).check(
  Schema.makeFilter((value) => {
    const evidence = value.evidence;
    if (value.state === "pushed" && evidence?.confirmed?.after !== value.sha)
      return "Expected a confirmed hand-over of this sha";
    if (
      (value.state === "submitting" || value.state === "unresolved") &&
      evidence?.attempt?.sha !== value.sha
    )
      return "Expected the retained attempt for this sha";
    return undefined;
  }),
);
export type HqPushOutcome = typeof HqPushOutcome.Type;
export const HqDeliveryOutcome = Schema.Union([HqDeployOutcome, HqPushOutcome]);
export type HqDeliveryOutcome = typeof HqDeliveryOutcome.Type;
export const HqDeliveryAnswer = Schema.Struct({
  jobs: Schema.Array(HqDeliveryOutcome),
  note: Schema.NullOr(Schema.String),
  planned: Schema.optionalKey(Schema.Boolean),
  rollout: Schema.optionalKey(Schema.String),
});
export type HqDeliveryAnswer = typeof HqDeliveryAnswer.Type;

/**
 * Every job an event asked for, and what HQ left out of it, in its words: what the event's own
 * answer carries as `deploys`. `planned: false` when HQ answered before the event's rollout was
 * planned — another rollout of the organisation held planning, or HQ could not plan it now — and
 * the leading HQ plans it later: its jobs come down HQ's navigation by the event (`cause`, `ref`).
 * Otherwise the rollout was planned and `jobs` are all it asked for. `rollout` names the rollout
 * a handed-over answer waits on by its ID in `HqNavigationRollout`. Once that rollout reads planned
 * with no jobs for the event, HQ's `note` there is the answer. Without an ID, follow jobs by event.
 */
export const HqDeployAnswer = Schema.Struct({
  jobs: Schema.Array(HqDeployOutcome),
  note: Schema.NullOr(Schema.String),
  planned: Schema.optionalKey(Schema.Boolean),
  rollout: Schema.optionalKey(Schema.String),
});
export type HqDeployAnswer = typeof HqDeployAnswer.Type;

/**
 * What every answer of an event that asks for deploys carries beside its own — a change merged, a
 * release made, an environment attached, a key kept — and all a Run again or an Add service
 * answers.
 */
export const WithDeploys = Schema.Struct({ deploys: HqDeployAnswer });
export type WithDeploys = typeof WithDeploys.Type;

/**
 * Whether an environment HQ brought up is up as far as HQ takes it, as its structure streams it
 * beside the environment (`mate-hq spec/protocol.md` § Structure, lifecycle, deploys, recipes and Mate
 * observation), never stored: from the rollout its attach asked for (`env_added`) to its first deploy that
 * ran, with every deploy key kept and Run again between. Ended once those rollouts were planned and their
 * jobs ended — a first deploy HQ makes ends live only after its subdomain, where one was intended, came on or
 * said why not — and a deploy ran, or the environment holds a working key. An environment HQ did not bring up
 * has none.
 */
export const EnvironmentBirth = Schema.Struct({ ended: Schema.Boolean });
export type EnvironmentBirth = typeof EnvironmentBirth.Type;
