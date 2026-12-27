import {
  admissionRefusalWords,
  engineCardsShowError,
  projectLimitError,
  type EngineRunCard,
} from "@t3tools/client-runtime/data";
import { mateFailureWords } from "@t3tools/client-runtime/data/mateStatus";
import type { OrchestrationSession } from "@t3tools/contracts";

const dismissalKey = Symbol("dismissalKey");

/**
 * A failure that no run of the conversation shows, as the quiet row at its end (S6): a send that the
 * app refused, a Mate that cannot say its run state, a run whose records are still to come.
 */
interface FailureNotice {
  readonly [dismissalKey]: string | null;
  readonly words: string;
  /** An expected refusal, such as a usage limit or a sign-in, is said calmly, never as an alert. */
  readonly calm: boolean;
  readonly stop?: never;
}

/** The conversation's last row; `stop`: the person's Stop, said here only when no card says it. */
export type ThreadEndNotice =
  | FailureNotice
  | { readonly words: string; readonly calm: true; readonly stop: true };

/** A local refusal has no run. A session failure belongs to the card whose last run ended on it. */
export function threadErrorNotice(input: {
  readonly threadKey: string;
  readonly session: OrchestrationSession | null | undefined;
  readonly localError: string | null;
  readonly cards: Readonly<Record<string, EngineRunCard>>;
  readonly mateName?: string | undefined;
  /** The timeline already owns this expected pause; say it once. */
  readonly usageLimitShown?: boolean | undefined;
}): FailureNotice | null {
  const { localError, session, mateName } = input;
  const error = localError ?? session?.lastError;
  if (!error) return null;
  const failure = localError === null ? engineCardsShowError(input.cards, session) : null;
  if (failure?.word === "shown") return null;
  const limit = projectLimitError(error);
  if (limit !== null && input.usageLimitShown === true) return null;
  const driver = session?.providerName;
  return {
    [dismissalKey]:
      failure === null
        ? null
        : `${input.threadKey}\u0000${failure.word === "not-known" ? error : failure.run}`,
    words: mateFailureWords(error, driver, mateName),
    calm: limit !== null || admissionRefusalWords(error, driver) !== null,
  };
}

// A local error clears on dismissal. A session's error cannot be cleared from here, only masked: by
// its run, or by its words where no run is known, for as long as the page is open.
const dismissedThreadErrors = new Set<string>();

export function dismissThreadError(notice: FailureNotice): void {
  const key = notice[dismissalKey];
  if (key !== null) dismissedThreadErrors.add(key);
}

export function threadErrorDismissed(notice: FailureNotice): boolean {
  const key = notice[dismissalKey];
  return key !== null && dismissedThreadErrors.has(key);
}
