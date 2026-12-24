import { admissionRefusalWords, projectLimitError } from "@t3tools/client-runtime/data";
import { mateFailureWords } from "@t3tools/client-runtime/data/mateStatus";

/**
 * A failure no run of the conversation shows — a send the app refused, a Mate that cannot say its
 * run state — as the quiet row at the conversation's end (S6). A run's own failure is its card's.
 */
export interface ThreadEndNotice {
  readonly words: string;
  /** The failure as it was told, which the run that ended on it holds too; none for a Stop. */
  readonly error?: string;
  /** An expected refusal — a usage limit, a sign-in — said calmly, never as an alert. */
  readonly calm: boolean;
  /** The person's Stop ended everything: said here only when the stopped run's card does not. */
  readonly stop?: true;
}

export function threadErrorNotice(input: {
  readonly error: string | null;
  readonly mateName?: string | undefined;
  /** The conversation's agent driver (its session's `providerName`): only its own sign-in failure is one. */
  readonly driver?: string | null | undefined;
  /** The timeline already owns this expected pause; say it once. */
  readonly usageLimitShown?: boolean | undefined;
  /** The person dismissed these words on this conversation (`threadErrorDismissed`). */
  readonly dismissed?: boolean | undefined;
}): ThreadEndNotice | null {
  const { error, driver, mateName } = input;
  if (!error || input.dismissed === true) return null;
  const limit = projectLimitError(error);
  if (limit !== null && input.usageLimitShown === true) return null;
  return {
    words: mateFailureWords(error, driver, mateName),
    error,
    calm: limit !== null || admissionRefusalWords(error, driver) !== null,
  };
}

// Session-scoped, so a dismissal survives a switch between conversations: kept per conversation
// and words, so another failure on the same conversation shows, and one elsewhere is untouched.
// A server-held error (`session.lastError`) cannot be cleared from here, only masked.
const dismissedThreadErrors = new Set<string>();

export function threadErrorDismissalKey(threadKey: string, error: string): string {
  return `${threadKey}\u0000${error}`;
}

export function dismissThreadError(key: string): void {
  dismissedThreadErrors.add(key);
}

export function threadErrorDismissed(key: string): boolean {
  return dismissedThreadErrors.has(key);
}
