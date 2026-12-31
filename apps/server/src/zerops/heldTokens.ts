/**
 * heldTokens — the AI tokens of an organization this project left, which nothing here runs on again.
 *
 * A token is the project's own variable, so it moves with the project and the former organization
 * would go on paying. The variable stays; this server leaves its value out of the environment every
 * agent and terminal inherits, now and at each later start (`leaveOutHeldTokens`). A new value, or
 * any value typed into the agent's settings, the same one too, is the new organization's and works
 * at once. The limit: a new token set in Zerops before the first welcome there is held too.
 *
 * Only a fingerprint is kept.
 *
 * @module heldTokens
 */
// @effect-diagnostics nodeBuiltinImport:off -- the fingerprint is a SHA-256 digest.
import * as NodeCrypto from "node:crypto";

import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { writeFileStringAtomically } from "../atomicWrite.ts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { CLAUDE_TOKEN_VARIABLES } from "../spi/agentProjectToken.ts";
import { readKept } from "./keptFile.ts";

type Environment = Record<string, string | undefined>;

/** Every variable of the project's an agent here signs in with. */
const AI_TOKEN_VARIABLES: ReadonlyArray<string> = [
  ...CLAUDE_TOKEN_VARIABLES,
  ...OPENCODE_KEY_PROVIDERS.map(({ variable }) => variable),
];

const Held = Schema.fromJsonString(Schema.Array(Schema.String));

const encodeHeld = Schema.encodeSync(Held);

const heldTokensFile = (stateDir: string) =>
  Effect.map(Path.Path, (path) => path.join(stateDir, "held-tokens.json"));

/** Whether a token was ever held here: with it, a token the project sets and no run carries is one. */
export const tokensAreHeld = Effect.fnUntraced(function* (stateDir: string) {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.exists(yield* heldTokensFile(stateDir)).pipe(Effect.orElseSucceed(() => false));
});

const fingerprint = (value: string) =>
  NodeCrypto.createHash("sha256").update(value.trim()).digest("hex");

const tokensIn = (environment: Environment) =>
  AI_TOKEN_VARIABLES.flatMap((name) => {
    const value = environment[name] ?? "";
    return value.trim() === "" ? [] : [{ name, print: fingerprint(value) }];
  });

/** Leaves the held tokens out of `environment`; every token, where the list cannot be read. */
export const leaveOutHeldTokens = Effect.fnUntraced(function* (
  stateDir: string,
  environment: Environment,
) {
  const kept = yield* readKept(yield* heldTokensFile(stateDir), Schema.decodeUnknownOption(Held));
  if (kept.kind === "absent") return;
  if (kept.kind === "unreadable")
    yield* Effect.logWarning("zerops held tokens: unreadable, so no AI token is used", {
      reason: kept.reason,
    });
  for (const { name, print } of tokensIn(environment))
    if (kept.kind === "unreadable" || kept.value.includes(print)) delete environment[name];
});

/**
 * Holds every AI token in `environment` and leaves it out. Answers whether the hold is kept: while
 * it is not, the tokens stay and the caller tries again.
 */
export const holdTokens = Effect.fnUntraced(function* (stateDir: string, environment: Environment) {
  const tokens = tokensIn(environment);
  if (tokens.length === 0) return true;
  const filePath = yield* heldTokensFile(stateDir);
  const kept = yield* readKept(filePath, Schema.decodeUnknownOption(Held));
  const before = kept.kind === "read" ? kept.value : [];
  const written = yield* writeFileStringAtomically({
    filePath,
    contents: encodeHeld([...new Set([...before, ...tokens.map(({ print }) => print)])]),
    replaceSymlink: true,
  }).pipe(
    Effect.as(true),
    Effect.catch((error) =>
      Effect.as(Effect.logWarning("zerops held tokens: not kept", { reason: error._tag }), false),
    ),
  );
  if (!written) return false;
  for (const { name } of tokens) delete environment[name];
  yield* Effect.logInfo("zerops held tokens: another organization's tokens are used no more", {
    variables: tokens.map(({ name }) => name),
  });
  return true;
});
