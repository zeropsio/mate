import * as Effect from "effect/Effect";
import * as PlatformError from "effect/PlatformError";
import { GitCommandError, type GitCommandFailureReason } from "@t3tools/contracts";
import * as GitVcsDriver from "./GitVcsDriver.ts";

export function gitCommandContext(
  input: Pick<GitVcsDriver.ExecuteGitInput, "operation" | "cwd" | "args">,
) {
  return {
    operation: input.operation,
    command: "git",
    cwd: input.cwd,
    argumentCount: input.args.length,
  } as const;
}

/**
 * Git reads an argument that starts with a dash as an option (`--upload-pack=…` runs a command,
 * `--output=…` writes a file), and no ref or remote name starts with one. A caller's names are
 * refused before git runs, which also covers commands that can't take `--end-of-options`.
 */
export function refuseOptionLikeNames(
  operation: string,
  cwd: string,
  names: ReadonlyArray<string | null | undefined>,
): Effect.Effect<void, GitCommandError> {
  const optionLike = names.find((name) => name?.startsWith("-"));
  return optionLike === undefined
    ? Effect.void
    : Effect.fail(
        new GitCommandError({
          operation,
          command: "git",
          cwd,
          detail: `'${optionLike}' is not a ref or remote name.`,
        }),
      );
}

// Git states the actual cause on stderr, but stderr never leaves this module:
// it echoes argv and remote URLs, which can carry credentials. Matching it
// against fixed patterns yields a tag the caller can act on and a message that
// quotes none of the matched text. Patterns run in order, specific first.
const GIT_FAILURE_REASON_PATTERNS: ReadonlyArray<readonly [RegExp, GitCommandFailureReason]> = [
  [/would clobber existing tag/i, "tag_would_be_clobbered"],
  [/is already (?:used by worktree at|checked out at)/i, "branch_checked_out_in_worktree"],
  [/a branch named .+ already exists/i, "branch_already_exists"],
  // ssh names the methods it tried, so the parenthesized list varies:
  // `(publickey)`, `(publickey,password)`, `(keyboard-interactive)`.
  [
    /(?:authentication failed|could not read Username|could not read Password|permission denied \([a-z-]+(?:,[a-z-]+)*\)|permission denied, please try again)/i,
    "authentication_failed",
  ],
  // Distinct from a credential failure: the remote answered and the key it
  // presented is untrusted, so pointing the user at credentials would misdirect.
  [/host key verification failed/i, "host_key_unverified"],
  [
    /(?:could not read from remote repository|does not appear to be a git repository|repository .+ not found)/i,
    "remote_unreachable",
  ],
  // Quoted-path forms only: an unquoted `fatal: <thing> already exists` also
  // covers tag and ref collisions, which are not path collisions.
  [/fatal: '[^']+' already exists|destination path .+ already exists/i, "path_already_exists"],
];

// Hooks write to the same stream git does, and nothing distinguishes their
// text from git's: a pre-push hook echoing "authentication failed" would
// otherwise be read as a credential failure. Git prefixes its own diagnostics
// and states a push rejection on a `! [rejected]` line, so only those are
// classified. `remote:` is deliberately excluded — git prefixes every byte the
// server sends that way, remote hook output included, so trusting it would
// reintroduce the same false positive from the other end of the connection.
const GIT_DIAGNOSTIC_LINE_PATTERN = /^(?:fatal|error):|^!\s|^\s+!\s/;

// ssh reports the refusal itself, unprefixed, and git only adds a generic
// "Could not read from remote repository" after it. Dropping ssh's line would
// leave that generic one to be read as an unreachable remote when the real
// cause is credentials, so these specific refusals are classified too.
const SSH_TRANSPORT_REFUSAL_PATTERN =
  /Permission denied \((?:publickey|password|keyboard-interactive)|Permission denied, please try again|Host key verification failed/i;

export function classifyGitFailure(stderr: string): GitCommandFailureReason | null {
  const diagnostics = stderr
    .split(/\r?\n/)
    .filter(
      (line) =>
        GIT_DIAGNOSTIC_LINE_PATTERN.test(line) ||
        // A remote hook can echo ssh's wording; only the local ssh's line counts.
        (!line.startsWith("remote:") && SSH_TRANSPORT_REFUSAL_PATTERN.test(line)),
    )
    .join("\n");
  if (diagnostics.length === 0) return null;
  if (isNonRepositoryGitStderr(diagnostics)) return "not_a_repository";
  for (const [pattern, reason] of GIT_FAILURE_REASON_PATTERNS) {
    if (pattern.test(diagnostics)) return reason;
  }
  return null;
}

export function isMissingGitCwdError(error: GitCommandError): boolean {
  if (!(error.cause instanceof PlatformError.PlatformError)) {
    return false;
  }

  const reason = error.cause.reason;
  if (reason._tag === "NotFound") {
    return reason.pathOrDescriptor === error.cwd;
  }

  return (
    reason._tag === "BadResource" &&
    reason.pathOrDescriptor === error.cwd &&
    typeof reason.cause === "object" &&
    reason.cause !== null &&
    "code" in reason.cause &&
    reason.cause.code === "ENOTDIR"
  );
}

export function isNonRepositoryGitStderr(stderr: string): boolean {
  return stderr.toLowerCase().includes("not a git repository");
}

export function isUnbornHeadStderr(stderr: string): boolean {
  const normalized = stderr.toLowerCase();
  return (
    normalized.includes("bad revision 'head'") ||
    (normalized.includes("unknown revision") && normalized.includes("path not in the working tree"))
  );
}
