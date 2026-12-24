/** The source's state in the account foot line; no grant, interest latch or expiry clock. */
export const UNANSWERED = "Zerops isn't answering. Trying again…";
const STILL_UNANSWERED = "Still not answering. Trying again…";
export interface AccountTrouble {
  /** Zerops answers this page nothing it asks (`zeropsSilent`). */
  readonly unanswered: boolean;
  /** What isn't answering, named under the sentence. */
  readonly subject: string;
  readonly retry: () => void;
}

/** What the account line says about the inventory and what it can try again. */
export const accountTroubleOf = (
  unanswered: boolean,
  organizationName: string | undefined,
  retry: () => void,
): AccountTrouble => ({
  unanswered,
  subject: `${organizationName ?? "Zerops"}'s projects and services`,
  retry,
});
type AccountFootAction = "try-now" | "trying";
interface AccountFootLine {
  readonly sentence: string;
  readonly action: AccountFootAction;
}
export type TryNowAttempt = "idle" | "trying" | "still";
/** Presentation feedback after the person's press; it does not change source or operation state. */
export const TRY_NOW_SETTLE_MS = 8_000;
export function accountFootLine(input: {
  readonly unanswered: boolean;
  readonly attempt: TryNowAttempt;
}): AccountFootLine | null {
  if (!input.unanswered) return null;
  return {
    sentence: input.attempt === "still" ? STILL_UNANSWERED : UNANSWERED,
    action: input.attempt === "trying" ? "trying" : "try-now",
  };
}
