import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** Where in the Git page a person stands: the overview's filter, a repository and its view. */
const GitSearch = Schema.Struct({
  tab: Schema.optionalKey(Schema.Literals(["open", "kept"])),
  filter: Schema.optionalKey(Schema.String),
  appId: Schema.optionalKey(Schema.String),
  repo: Schema.optionalKey(Schema.String),
  rev: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
  kind: Schema.optionalKey(Schema.Literals(["tree", "file"])),
  /** The repository's page; absent, home, or code when `path` or `kind` is there. */
  view: Schema.optionalKey(
    Schema.Literals(["home", "code", "changes", "commits", "commit", "blame", "compare", "search"]),
  ),
  /** A line `L10` or a range `L10-L20` of a file. */
  lines: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^L\d+(-L\d+)?$/u))),
  base: Schema.optionalKey(Schema.String),
  head: Schema.optionalKey(Schema.String),
  q: Schema.optionalKey(Schema.String),
  scope: Schema.optionalKey(Schema.Literals(["name", "content"])),
  mode: Schema.optionalKey(Schema.Literals(["fixed", "regex"])),
  /** A repository's upkeep opened on arrival: Disconnect, where a GitHub hold sends a person. */
  upkeep: Schema.optionalKey(Schema.Literals(["disconnect"])),
});
export type GitSearch = typeof GitSearch.Type;

const decodeGitSearch = Schema.decodeUnknownOption(GitSearch);

export function validateGitSearch(search: Record<string, unknown>): GitSearch {
  return Option.getOrElse(decodeGitSearch(search), () => ({}));
}
