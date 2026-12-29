/**
 * Recognising, on the provider runtime event bus, a turn that failed because
 * its login is not signed in — so the login is checked at once
 * (`turnAuthFailures` of `ZeropsAgentAuth` for an agent's own, of
 * `ZeropsLogins` for any other) instead of waiting for the next credential
 * event or periodic check.
 *
 * Read off the SPI events only: the ported drivers stay as they are, and this
 * decides nothing about the agent — the re-probe does, and the project's
 * sign-in flag still decides whether it is signed in
 * (`packages/shared/src/zeropsAgentAuth.ts`).
 *
 * - Claude says it in words: `claudeSignedOutMessage` opens with "Claude could
 *   not authenticate.", and a stream that died signed out (`claudeStreamFailure`)
 *   with "Claude's sign-in has expired." — the openings the client's
 *   `signedOutAgent` matches too; a Git refusal that says it "could not
 *   authenticate" is none.
 * - Codex says it in its typed error info: `unauthorized`, or a connection
 *   refused with HTTP 401.
 * - Antigravity and Grok Build run over ACP, whose adapters publish no
 *   runtime error: a turn they refuse fails its own request, and their
 *   credential watch and checks find them signed out.
 *
 * @module zeropsTurnAuthFailure
 */
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  type SpiEvent,
  type ZeropsAgentId,
} from "@t3tools/contracts";

/** Claude's own sentences for a refused sign-in, as they open: never a phrase anywhere. */
const CLAUDE_SIGNED_OUT_OPENINGS = [
  "Claude could not authenticate.",
  "Claude's sign-in has expired.",
];

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Codex's `codexErrorInfo`: a plain literal, or one member naming a failed connection's status. */
const isCodexUnauthorized = (info: unknown): boolean => {
  if (info === "unauthorized") return true;
  if (!isRecord(info)) return false;
  return Object.values(info).some(
    (failure) => isRecord(failure) && failure["httpStatusCode"] === 401,
  );
};

export interface TurnAuthFailure {
  readonly agentId: ZeropsAgentId;
  /** The provider instance the turn ran on. */
  readonly instanceId: string;
}

/** Whether the turn ran on the agent's own login, not on a further one. */
export const onAgentsOwnLogin = ({ agentId, instanceId }: TurnAuthFailure): boolean =>
  agentIdForProviderInstance(instanceId) === agentId;

const saysSignedOut = (
  event: Extract<SpiEvent, { type: "runtime.error" }>,
  agentId: ZeropsAgentId,
): boolean => {
  switch (agentId) {
    case "claude-code":
      return CLAUDE_SIGNED_OUT_OPENINGS.some((opening) =>
        event.payload.message.trimStart().startsWith(opening),
      );
    case "codex": {
      const detail = event.payload.detail;
      const error = isRecord(detail) ? detail["error"] : undefined;
      return isRecord(error) && isCodexUnauthorized(error["codexErrorInfo"]);
    }
    case "antigravity":
    case "grok":
      return false;
  }
};

/** The login whose turn this event failed for want of a sign-in, or `undefined`. */
export function turnAuthFailure(event: SpiEvent): TurnAuthFailure | undefined {
  if (event.type !== "runtime.error") return undefined;
  const agentId = agentIdForDriverKind(event.provider);
  if (agentId === undefined || !saysSignedOut(event, agentId)) return undefined;
  return { agentId, instanceId: event.providerInstanceId ?? event.provider };
}
