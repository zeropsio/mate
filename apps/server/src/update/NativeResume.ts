import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { UpdateIdleFacts } from "./MateUpdateDrain.ts";

export interface ResumeBinding {
  readonly provider_name: string;
  readonly provider_instance_id: string | null;
  readonly resume_cursor_json: string | null;
}

/** Without `resume` Claude reported no session yet: the next open starts fresh and loses nothing. */
const claudeCursor = Schema.Struct({
  resume: Schema.optionalKey(Schema.String.check(Schema.isUUID())),
  resumeSessionAt: Schema.optionalKey(Schema.String),
  turnCount: Schema.optionalKey(Schema.Number),
  turnStartMessageIds: Schema.optionalKey(Schema.Array(Schema.NullOr(Schema.String))),
});
const codexCursor = Schema.Struct({ threadId: Schema.NonEmptyString });
/** OpenCode, Grok Build and Antigravity re-adopt the session their own store keeps under this id. */
const sessionIdCursor = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  sessionId: Schema.NonEmptyString,
});
const cursorSchemas: Record<string, Schema.Codec<unknown>> = {
  claudeAgent: claudeCursor,
  codex: codexCursor,
  opencode: sessionIdCursor,
  grok: sessionIdCursor,
  antigravity: sessionIdCursor,
};

const cursorMatches = <A>(schema: Schema.Codec<A>, persisted: string, live: unknown | null) =>
  Effect.gen(function* () {
    const stored = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(persisted);
    if (live === null) return true;
    const current = yield* Schema.decodeUnknownEffect(schema)(live);
    return Schema.toEquivalence(schema)(stored, current);
  }).pipe(Effect.orElseSucceed(() => false));

/**
 * Whether a native session would resume after a restart, read from its binding. `driver` is the
 * provider's own name, as the binding and the engine's agent spell it (`claudeAgent`, `opencode`).
 */
export const nativeResumeBlocker = Effect.fnUntraced(function* (input: {
  readonly driver: string | undefined;
  readonly liveCursor?: unknown;
  readonly instanceId: string | null | undefined;
  readonly binding: ResumeBinding | undefined;
}) {
  const { driver, instanceId, binding } = input;
  const schema = driver === undefined ? undefined : cursorSchemas[driver];
  if (schema === undefined) return "native resume is unsupported";
  if (
    binding === undefined ||
    binding.resume_cursor_json === null ||
    instanceId == null ||
    binding.provider_name !== driver ||
    binding.provider_instance_id !== instanceId
  )
    return "native resume binding is missing or disagrees";
  const live = Object.hasOwn(input, "liveCursor") ? input.liveCursor : null;
  const valid = yield* cursorMatches(schema, binding.resume_cursor_json, live);
  return valid ? undefined : "native resume cursor is missing or disagrees";
});

const NATIVE_RESUME_BLOCKER = "native resume ";
/** The blocker of a turn that stopped answering with no call open (`engineStateBlockers`). */
export const UNRESPONSIVE_RUN = "unresponsive run";

const overridableReason = (reason: string): boolean =>
  reason.startsWith(NATIVE_RESUME_BLOCKER) || reason === UNRESPONSIVE_RUN;

/**
 * Whether an operator's forced update may pass a blocker (zcp's `Overridable`, zcp `docs/mate-contract.md`, The updater seam):
 * a native resume blocker or an unresponsive run, bare or after its conversation's id. Forcing the
 * first starts that conversation's next session fresh; the restart cuts and continues the second.
 * Every other blocker, a turn at work among them, still holds.
 */
export function overridableBlocker(blocker: string): boolean {
  if (overridableReason(blocker)) return true;
  const at = blocker.indexOf(": ");
  return at >= 0 && overridableReason(blocker.slice(at + 2));
}

/** An idle proof as a forced update reads it: the overridable blockers pass. */
export function forcedUpdateFacts<F extends UpdateIdleFacts>(facts: F): F {
  const blockers = facts.blockers.filter((blocker) => !overridableBlocker(blocker));
  return {
    ...facts,
    idle: facts.idle || (facts.blockers.length > 0 && blockers.length === 0),
    blockers,
  };
}
