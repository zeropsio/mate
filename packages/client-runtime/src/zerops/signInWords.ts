/**
 * The one vocabulary for a coding agent that cannot run until a person signs it in, whatever made
 * it so (never signed in, its sign-in ran out, its container lost the login): every surface says
 * the state in `SIGN_IN_WORDS.needs`, offers `SIGN_IN_WORDS.press`, and names whose it is with
 * `needsSignIn`. The cause is never the person's subject: the press is the same for all.
 *
 * @module zerops/signInWords
 */

export const SIGN_IN_WORDS = {
  /** The state, on a badge, a row's line, a picker's agent: "Needs sign-in". */
  needs: "Needs sign-in",
  /** The one press that signs it in. */
  press: "Sign in",
  /** A sign-in on its way. */
  signingIn: "Signing in",
} as const;

/** "Lark needs a sign-in to Claude Code": the Mate, and its agent where one is named; no stop. */
export function needsSignIn(mate: string, agent?: string): string {
  return agent === undefined ? `${mate} needs a sign-in` : `${mate} needs a sign-in to ${agent}`;
}
