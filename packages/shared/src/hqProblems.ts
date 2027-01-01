/** HQ's structured finding and the refusal body that carries it, unchanged through their transports. */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { TierFacts } from "./hqTierFacts.ts";
import { HqZeropsAnswer } from "./hqOperationFailure.ts";

export const HqProblem = Schema.Struct({
  code: Schema.String,
  what: Schema.String,
  where: Schema.Struct({
    appId: Schema.String,
    projectId: Schema.optionalKey(Schema.String),
    environment: Schema.optionalKey(Schema.String),
    service: Schema.optionalKey(Schema.String),
    tier: Schema.optionalKey(Schema.String),
    file: Schema.optionalKey(Schema.String),
    repo: Schema.optionalKey(Schema.String),
    change: Schema.optionalKey(Schema.Number),
    head: Schema.optionalKey(Schema.String),
    releaseTag: Schema.optionalKey(Schema.String),
    operationId: Schema.optionalKey(Schema.String),
  }),
  rule: Schema.Struct({
    source: Schema.Literals(["zerops-schema", "zerops-api", "hq", "zcp"]),
    code: Schema.optionalKey(Schema.String),
    schemaUrl: Schema.optionalKey(Schema.String),
    schemaDigest: Schema.optionalKey(Schema.String),
    schemaPath: Schema.optionalKey(Schema.String),
    instancePath: Schema.optionalKey(Schema.String),
  }),
  next: Schema.Struct({
    actor: Schema.String,
    action: Schema.String,
    target: Schema.optionalKey(Schema.String),
  }),
  evidence: Schema.optionalKey(
    Schema.Struct({
      processId: Schema.optionalKey(Schema.String),
      appVersionId: Schema.optionalKey(Schema.String),
      logUrl: Schema.optionalKey(Schema.String),
      /** The settings of production services a release could not write, and the value it carries. */
      settings: Schema.optionalKey(
        Schema.Array(
          Schema.Struct({ service: Schema.String, field: Schema.String, to: Schema.Unknown }),
        ),
      ),
    }),
  ),
});
export type HqProblem = typeof HqProblem.Type;

/** An added field, absent where HQ sent something else there: what carries it still stands. */
export const added = <S extends Schema.Top>(field: S) =>
  Schema.optionalKey(field.pipe(Schema.catchDecoding(() => Effect.succeedNone)));

/**
 * A service the setup files declare and nobody can build: why (`foreign_build`, `no_setup`,
 * `no_code`) and its build address without a sign-in.
 */
export const HqUnbuildable = Schema.Struct({
  hostname: Schema.String,
  why: Schema.String,
  address: Schema.optionalKey(Schema.String),
});
export type HqUnbuildable = typeof HqUnbuildable.Type;

/**
 * The body of a request HQ refused (`4xx`/`5xx`): `{code}` or `{code,reason}`, with what some
 * refusals add (mate-hq spec/protocol.md). A body without a `code` is no refusal of HQ's.
 */
export const HqRefusal = Schema.Struct({
  line: added(Schema.String),
  code: Schema.String,
  reason: added(Schema.String),
  /** Who holds the task of a press on an earlier take, by user id (`take_over`). */
  taker: added(Schema.String),
  /** Where the task of a press on a take that is over went, as HQ stores it (`task_not_taken`). */
  state: added(Schema.String),
  /**
   * The closed code beside a release `409` whose `reason` is HQ's sentence (one of
   * `RELEASE_REFUSALS`; mate-hq spec/conventions.md): what the web words in place of the sentence.
   */
  reasonCode: added(Schema.String),
  /** The box refusal that withheld the repository (`repo_unavailable`). */
  box: added(Schema.String),
  /** A counterpart's own words (`git_probe_refused`, GitHub's refusal behind `github_unavailable`). */
  message: added(Schema.String),
  /** The link service's own sentence on what it does not take (`artifact_refused`). */
  words: added(Schema.String),
  problems: added(Schema.Array(HqProblem)),
  /**
   * A merge's file limit in bytes, with the largest file above it as `size` (`too_large`); or which
   * limit of OpenAI's a voice key reached, by name (`no-credit`).
   */
  limit: added(Schema.Union([Schema.Number, Schema.String])),
  size: added(Schema.Number),
  /**
   * A deploy's release and the services it could not create (`release_creation_unresolved`); the
   * services nobody can build, each with why (`service_not_buildable`).
   */
  tag: added(Schema.String),
  services: added(Schema.Array(Schema.Union([Schema.String, HqUnbuildable]))),
  /** The change that holds a Stage's Update, and the services and variables its open part adds (`change_half_merged`). */
  change: added(
    Schema.Union([Schema.Number, Schema.Struct({ number: Schema.Number, title: Schema.String })]),
  ),
  /** The commit a Stage would be made from now, and its tier's file (`group_moved`). */
  revision: added(Schema.String),
  importYaml: added(Schema.String),
  tierFacts: added(TierFacts),
  /** The repository an open `change` keeps from its deletion, and the one it touches that stays (`in_use:open_change`). */
  repo: added(Schema.String),
  stays: added(Schema.String),
  needs: added(Schema.Array(Schema.String)),
  /** Zerops' answer to the call it refused (`zerops_refused`; spec "Refusals and retries", Zerops' answer). */
  zerops: added(HqZeropsAnswer),
});
export type HqRefusal = typeof HqRefusal.Type;

/** Validation of the recipe at one exact group head. */
export const HqRecipeValidation = Schema.Struct({
  head: Schema.String,
  state: Schema.Literals(["valid", "invalid", "unavailable"]),
  schemaUrl: Schema.optionalKey(Schema.String),
  schemaDigest: Schema.optionalKey(Schema.String),
  problems: Schema.Array(HqProblem),
});
export type HqRecipeValidation = typeof HqRecipeValidation.Type;
