/**
 * The sign-in, as one module everywhere a coding agent is signed in (the approved "Arrival" board,
 * S1): a tile per agent with its own logo, each saying whose account it needs — the project's
 * usual agent first — and the chosen one's two numbered steps in the tiles' place: open the
 * provider's page, then finish there the way that agent does (`AGENT_SIGN_IN_CARDS[…].flow`).
 * Claude Code and Antigravity: paste the code the page shows, which signs in on paste. Codex and
 * Grok: confirm the short code shown here, which finishes by itself. Cursor: approve on its page,
 * which finishes by itself too. The login itself runs in the Mate
 * (`zerops.agentLogin.start`, walked by `ZeropsAgentLogin`), started as the card opens so its page
 * is ready by the time the person reaches for it; what it prints stays behind *Show what's
 * happening*.
 *
 * Pure: which agents are offered and in what order, which card stands open, and what each step
 * says for where the login stands.
 */
import {
  agentSignInStanding,
  loginFor,
  loginInFlight,
} from "@t3tools/client-runtime/zerops/agentLogin";
import {
  AGENT_SIGN_IN_CARDS,
  ZEROPS_AGENT_NAMES,
} from "@t3tools/client-runtime/zerops/agentSignIn";
import type {
  ZeropsAgentAuth,
  ZeropsAgentId,
  ZeropsAgentLoginState,
  ZeropsUserId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

/** A login still running, whoever started it and wherever. */
export const loginRunning = (login: ZeropsAgentLoginState | undefined): boolean =>
  loginInFlight(login?.phase);

/** The logins being stopped from the card, each until its Mate answers whether it stopped. */
export type CancellingLogins = ReadonlyMap<ZeropsAgentId, Promise<boolean>>;

/** The logins put away on the card, by when each started: a later one of that agent shows. */
export type LeftLogins = Partial<Record<ZeropsAgentId, ZeropsAgentLoginState["startedAt"]>>;

export function cardLogin(
  login: ZeropsAgentLoginState | undefined,
  viewer: ZeropsUserId | undefined,
  left?: ZeropsAgentLoginState["startedAt"],
) {
  const visible = loginFor(login, viewer);
  return {
    anotherRunning: login !== undefined && visible === undefined,
    login:
      visible !== undefined && left !== undefined && DateTime.Equivalence(visible.startedAt, left)
        ? undefined
        : visible,
  };
}

/** The order the sign-in offers them in: by rough global popularity (the owner, 2026-12-22). */
const OFFERED_ORDER = { "claude-code": 0, codex: 1, antigravity: 2, grok: 3 } as const;

/**
 * The agents a sign-in offers, the usual one first: those that need a sign-in, and one whose login
 * is under way or was accepted. The Mate says an agent is signed in before HQ says the Mate is,
 * and the sign-in stands until HQ does: the accepted card stays, signed in, never the other agents
 * offered alone, as if the sign-in had failed. Where every agent is signed in by someone else, all of them — signing one in with
 * the person's own account is what makes it theirs.
 */
export function signInAgents(
  agents: ReadonlyArray<ZeropsAgentAuth>,
  usual: ZeropsAgentId | null,
): ReadonlyArray<ZeropsAgentAuth> {
  const needing = agents.filter(
    (agent) =>
      needsSignIn(agent) || loginRunning(agent.login) || agent.login?.phase === "succeeded",
  );
  const offered = needing.length > 0 ? needing : agents;
  const place = ({ agentId }: (typeof offered)[number]) =>
    agentId === usual ? -1 : OFFERED_ORDER[agentId];
  return [...offered].sort((left, right) => place(left) - place(right));
}

/** The agent's own standing asks for a sign-in, first or again. */
function needsSignIn(agent: ZeropsAgentAuth): boolean {
  const { action } = agentSignInStanding(agent);
  return action === "sign-in" || action === "sign-in-again";
}

/**
 * Whether a dialog opened on an agent starts its login at once: only where the agent holds no
 * credential. A login started drops the one the agent holds (Toby, 2026-10-02: the dialog opened
 * over a working Codex sign-in, and the probe read it signed out two seconds later), so where one
 * stands the person presses first.
 */
export const startsAtOnce = (agent: Partial<Pick<ZeropsAgentAuth, "credPresent">>): boolean =>
  agent.credPresent !== true;

/** The press that starts a login over a sign-in the agent holds. */
export const REPLACE_SIGN_IN_PRESS = "Sign in with your account";

/**
 * What signing in replaces, said before the press: whose sign-in it is where the Mate recorded it,
 * and never an accusation where it did not (`ZeropsAgentAuth.authorizedBy`: absent is unknown).
 */
export function replacedSignInLine(input: {
  readonly agentId: ZeropsAgentId;
  readonly authorizedBy: { readonly subject: ZeropsUserId } | undefined;
  readonly viewerSubject: ZeropsUserId | undefined;
  /** A member's name by their user id. */
  readonly nameOf: (subject: string) => string | undefined;
}): string {
  const { authorizedBy } = input;
  if (authorizedBy === undefined) {
    return `Signing in replaces the sign-in ${ZEROPS_AGENT_NAMES[input.agentId]} has now.`;
  }
  if (authorizedBy.subject === input.viewerSubject) return "Signing in replaces your own sign-in.";
  const name = input.nameOf(authorizedBy.subject)?.trim();
  return `This replaces ${name || "another project member"}'s sign-in for this agent on this Mate.`;
}

/**
 * The attempt a card shows: a login still running, however old; a finished one, a stopped one too,
 * unless it is from before the card opened (`before`: the login as it stood then). An outcome left
 * from an earlier attempt is not this one's, and the card starts afresh. Both starts are by the
 * Mate's clock, never compared with this browser's.
 */
export function currentAttempt(
  login: ZeropsAgentLoginState | undefined,
  opening: { readonly before: ZeropsAgentLoginState | undefined } | null,
): ZeropsAgentLoginState | undefined {
  if (login === undefined || loginRunning(login)) return login;
  if (opening === null) return undefined;
  const { before } = opening;
  if (before === undefined || DateTime.isGreaterThan(login.startedAt, before.startedAt))
    return login;
  const ended = loginRunning(before) && DateTime.Equivalence(before.startedAt, login.startedAt);
  return ended ? login : undefined;
}

/**
 * Step one: the provider's page — its address not printed yet, ready, or opened. It opens only
 * once ready: until then the card says it is getting the page ready; then it opens by itself while
 * the browser still allows it after the person's press, else on their press. Never an empty tab
 * that waits for its address.
 */
type SignInPageStep =
  | { readonly state: "preparing" }
  | {
      readonly state: "ready";
      readonly url: string;
      /**
       * It opens by itself while the person's press still lets the browser open a tab: not where
       * they type the card's code into it (OpenAI's device page), which a page opened at once would
       * cover before they could copy the code.
       */
      readonly opensByItself: boolean;
    }
  | { readonly state: "opened"; readonly url: string };

/**
 * Step two: a code to paste, the code being checked, a code to confirm on the page, an approval the
 * agent waits for, or the terminal.
 */
type SignInSecondStep =
  | { readonly kind: "paste" }
  | { readonly kind: "checking"; readonly code: string | undefined }
  | { readonly kind: "type"; readonly code: string | undefined }
  | { readonly kind: "approve" }
  | { readonly kind: "terminal" };

export type AgentSignInSteps =
  | {
      readonly kind: "steps";
      readonly page: SignInPageStep;
      /**
       * What the person does on the provider's page is done: only the code they bring back says so,
       * never the page having opened.
       */
      readonly pageDone: boolean;
      readonly second: SignInSecondStep;
    }
  | {
      readonly kind: "failed";
      readonly why: string;
      /** The code this card sent before the sign-in failed: the failure is said under it. */
      readonly code?: string;
    }
  | { readonly kind: "signed-in" };

/** What a sign-in says where its login stopped without a reason. */
const SIGN_IN_FAILED_LINE = "The sign-in didn't finish.";
const SIGN_IN_STOPPED_LINE = "This sign-in was stopped.";

/**
 * The open card's steps for where its login stands: the page is ready once the login printed its
 * address, and opened once the person pressed *Open*. A pasted code's second step takes it in a
 * field (or, where the Mate cannot take one, in its terminal) until it is being checked; a code to
 * confirm shows that code; an approval waits for the agent to see it.
 */
export function agentSignInSteps(input: {
  readonly agentId: ZeropsAgentId;
  /** The attempt the card shows (`currentAttempt`). */
  readonly login: ZeropsAgentLoginState | undefined;
  /**
   * The card's press has no attempt to show and none is coming: the Mate refused the start, with
   * its reason, or holds the attempt no longer (it restarted), without one.
   */
  readonly over?: { readonly why: string | undefined; readonly replaced?: boolean } | undefined;
  /** Why the attempt, accepted, still signs nobody in (`acceptedSignInStopped`). */
  readonly stopped?: string | undefined;
  /** The person pressed *Open* on this attempt. */
  readonly opened: boolean;
  /** The Mate takes a pasted code in a field (`agentLoginCode`). */
  readonly codeField: boolean;
  /**
   * The code this card sent and the attempt it went to (its start, in ms): checked, then refused
   * under it, while that attempt is the one shown. A new attempt, started here or in another tab,
   * takes a code again.
   */
  readonly sent: { readonly code: string; readonly attempt: number } | undefined;
}): AgentSignInSteps {
  const { agentId, login, opened, codeField } = input;
  const sent =
    input.sent !== undefined &&
    login !== undefined &&
    input.sent.attempt === DateTime.toEpochMillis(login.startedAt)
      ? input.sent.code
      : undefined;
  if (login?.phase === "succeeded")
    return input.stopped === undefined
      ? { kind: "signed-in" }
      : { kind: "failed", why: sentence(input.stopped) };
  if (login?.phase === "cancelled") return { kind: "failed", why: SIGN_IN_STOPPED_LINE };
  if (login === undefined && input.over !== undefined) {
    if (input.over.replaced)
      return { kind: "failed", why: "Another member replaced your sign-in." };
    const why = input.over.why?.trim() ?? "";
    return { kind: "failed", why: why.length > 0 ? sentence(why) : SIGN_IN_FAILED_LINE };
  }
  if (login?.phase === "failed") {
    const why = login.message?.trim() ?? "";
    const said = why.length > 0 ? sentence(why) : SIGN_IN_FAILED_LINE;
    return sent === undefined
      ? { kind: "failed", why: said }
      : { kind: "failed", why: said, code: sent };
  }
  const url = login?.url;
  const { flow } = AGENT_SIGN_IN_CARDS[agentId];
  const page: SignInPageStep =
    url === undefined
      ? { state: "preparing" }
      : opened
        ? { state: "opened", url }
        : { state: "ready", url, opensByItself: flow !== "type" };
  if (flow === "type")
    return { kind: "steps", page, pageDone: false, second: { kind: "type", code: login?.code } };
  if (flow === "approve")
    return { kind: "steps", page, pageDone: false, second: { kind: "approve" } };
  const second: SignInSecondStep =
    login?.phase === "verifying-code" || sent !== undefined
      ? { kind: "checking", code: sent }
      : codeField
        ? { kind: "paste" }
        : { kind: "terminal" };
  return { kind: "steps", page, pageDone: second.kind === "checking", second };
}

/** Shorter than any code a provider's page shows, longer than anything typed at once. */
const INSERTED_AT_ONCE = 12;

/** The code went into the field in one piece: a phone's keyboard inserts one without a paste. */
export const insertedAtOnce = (before: string, after: string): boolean =>
  after.trim().length - before.length >= INSERTED_AT_ONCE;

function sentence(words: string): string {
  const capital = words.charAt(0).toUpperCase() + words.slice(1);
  return /[.!?]$/u.test(capital) ? capital : `${capital}.`;
}

/** A pasted code as it reads while it is checked: its ends, never the whole of it. */
export function abbreviatedCode(code: string): string {
  const trimmed = code.trim();
  return trimmed.length <= 12 ? trimmed : `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}`;
}

/** The words of an open card's steps, the Mate's name in them where it has one. */
export function agentSignInWords(agentId: ZeropsAgentId, mateName: string | null) {
  const { site, brand, name } = AGENT_SIGN_IN_CARDS[agentId];
  const it = mateName ?? "It";
  const them = mateName ?? "the sign-in";
  // What it signs in with: Claude and ChatGPT are subscriptions, the rest accounts.
  const account = `${brand} ${agentId === "claude-code" || agentId === "codex" ? "subscription" : "account"}`;
  return {
    // The open card's title. Grok Build signs in to itself; Cursor's page is only where it happens.
    connect: agentId === "grok" ? `Sign in to ${name}` : `Connect your ${account}`,
    // The account is named only where the site's name does not already say it (OpenAI, xAI).
    open:
      agentId === "claude-code"
        ? `Open Claude and approve ${them}.`
        : site === brand
          ? `Open ${site} and sign in.`
          : `Open ${site} and sign in with your ${brand} account.`,
    openPress: "Open authorization page",
    // While the login on the Mate's computer has not printed the page's address yet.
    preparing:
      mateName === null
        ? `Starting ${agentId === "grok" ? name : site}'s sign-in…`
        : `Starting ${agentId === "grok" ? name : site}'s sign-in on ${mateName}'s computer…`,
    opened: `${site} is open in a new tab.`,
    // Antigravity's code shows on the page Google sends the person to once they agree.
    paste:
      agentId === "claude-code"
        ? "Paste the code Claude shows you."
        : "Paste the code the page shows you.",
    pastePlaceholder: "Paste the code",
    pasteHint: `${it} signs in as soon as you paste it.`,
    checking: "Checking the code…",
    terminal: "Paste the code into the terminal below.",
    type: `Type this code on ${site}'s page.`,
    typeHint: `${it} signs in by itself once you do.`,
    approve: `Approve ${them} on ${site}'s page.`,
    approveHint: `${it} signs in by itself once you do.`,
    tryAgain: "Try again",
    signedIn: `Signed in with ${name}.`,
  };
}

/** The open card's foot: whose account the Mate runs on, and who may give it tasks. */
export const signInFoot = (mateName: string | null): string =>
  `${mateName ?? "It"} runs on your account. Only you can give it tasks.`;

export const SHOW_WHATS_HAPPENING = "Show what's happening";
export const HIDE_WHATS_HAPPENING = "Hide what's happening";

/** How long a sign-in's press waits on HQ's claim of the Mate before the sign-in starts anyway. */
export const CLAIM_WAIT_MS = 10_000;

/**
 * The press that starts signing in a Mate's agent: on a Mate whose state names no owner (`claim`,
 * `useMateClaim`), the person claims it at HQ first (`claim-mate`), then the sign-in starts
 * whatever HQ answered — another owner, a Read-only role, no answer within {@link CLAIM_WAIT_MS} —
 * since the signer is kept either way and HQ alone names an owner (zeropsio/mate-hq
 * `spec/sign-in.md`, Claiming a Mate). An owned Mate (`claim` `null`) starts at once. A card
 * closed while the claim was asked (`wanted` false) starts nothing.
 */
export async function claimThenSignIn(input: {
  readonly claim: (() => Promise<unknown>) | null;
  readonly start: () => void;
  readonly wanted?: () => boolean;
  readonly cancelling?: Promise<boolean> | undefined;
  readonly onCancelFailure?: () => void;
  readonly waitMs?: number;
}): Promise<void> {
  if (input.claim !== null) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled([input.claim()]),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, input.waitMs ?? CLAIM_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
  }
  const stopped = input.cancelling === undefined || (await input.cancelling);
  if (input.wanted?.() === false) return;
  if (stopped) input.start();
  else input.onCancelFailure?.();
}
