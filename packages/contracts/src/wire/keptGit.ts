/** The question whether to keep a removed project's Git, and its answer (`spec/protocol.md`, S25). */
import * as Schema from "effect/Schema";

/** An Owner's or Admin's answer: keep the application's Git, or delete the application with it. */
export const KeptGitAnswer = Schema.Struct({ answer: Schema.Literals(["keep", "delete"]) });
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
   * them, and the environments. Each is absent from an HQ older than the field.
   */
  repos: Schema.optionalKey(Schema.Array(Schema.String)),
  setup: Schema.optionalKey(Schema.Boolean),
  environments: Schema.optionalKey(Schema.Array(KeptGitEnvironment)),
});
export type KeptGitQuestion = typeof KeptGitQuestion.Type;
