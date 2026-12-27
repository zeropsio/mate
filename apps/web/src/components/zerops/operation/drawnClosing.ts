/**
 * What an operation's card says under its body once it settled: what it came to, only where that
 * adds to what its head and its body already say. Read by the card that draws it. Pure (R2).
 */
import type {
  ZeropsOperationKind,
  ZeropsOperationPhase,
} from "@t3tools/client-runtime/zerops/model";

/** What the card's closing is weighed against: how it ended, its head's word and its reason. */
interface SettledOperation {
  readonly kind: ZeropsOperationKind;
  readonly phase: ZeropsOperationPhase;
  readonly statusWord: string;
  readonly closing?: string | undefined;
  readonly explanation?: { readonly reason: string } | undefined;
}

/** A closing that is only a state's word: the head's status word already says it. */
const STATE_ONLY: ReadonlySet<string> = new Set([
  "declined",
  "disabled",
  "enabled",
  "failed",
  "finished",
  "proposed",
  "pushed",
  "reset",
  "stopped",
  "the deploy was cancelled",
]);

function said(words: string): string {
  return words.trim().replace(/\.$/u, "").toLowerCase();
}

/**
 * None while it runs, and none for a passed check, whose checks each say they passed. None where
 * it is its state's word alone ("Failed.", "Finished.") or its head's own status word, and none
 * where it is the reason its explanation already draws.
 */
export function drawnClosing(operation: SettledOperation): string | undefined {
  const { closing } = operation;
  if (closing === undefined || operation.phase === "running") return undefined;
  if (operation.kind === "verify" && operation.phase === "done") return undefined;
  const words = said(closing);
  if (STATE_ONLY.has(words) || words === said(operation.statusWord)) return undefined;
  const reason = operation.explanation?.reason;
  return reason !== undefined && said(reason.split("\n")[0] ?? "") === words ? undefined : closing;
}
