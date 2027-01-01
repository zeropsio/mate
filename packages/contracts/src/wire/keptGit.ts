/** The question whether to keep a removed project's Git, and its answer (`spec/protocol.md`, S25). */
import * as Schema from "effect/Schema";

/** What the page of `delete` named to its person, environments by id: HQ deletes nothing it does not name. */
export const KeptGitNamed = Schema.Struct({
  repos: Schema.Array(Schema.String),
  setup: Schema.Boolean,
  environments: Schema.Array(Schema.String),
});
export type KeptGitNamed = typeof KeptGitNamed.Type;

/** An Owner's or Admin's answer: keep the application's Git, or delete the application with it. */
export const KeptGitAnswer = Schema.Struct({
  answer: Schema.Literals(["keep", "delete"]),
  deletes: Schema.optionalKey(KeptGitNamed),
});
export type KeptGitAnswer = typeof KeptGitAnswer.Type;

export const KeptGitEnvironment = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  tier: Schema.Literals(["stage", "production"]),
  target: Schema.Literals(["git", "outside", "zerops"]),
});
export type KeptGitEnvironment = typeof KeptGitEnvironment.Type;

/** Navigation's `keptGit:<appId>` value: one open question about one application. */
export const KeptGitQuestion = Schema.Struct({
  appId: Schema.String,
  appName: Schema.String,
  projectId: Schema.String,
  projectName: Schema.NullOr(Schema.String),
  askedAt: Schema.String,
  /**
   * What `delete` takes: the repositories by name, whether the setup files' own repository goes with
   * them, and the environments.
   */
  repos: Schema.Array(Schema.String),
  setup: Schema.Boolean,
  environments: Schema.Array(KeptGitEnvironment),
});
export type KeptGitQuestion = typeof KeptGitQuestion.Type;
