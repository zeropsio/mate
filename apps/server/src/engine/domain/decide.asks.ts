/**
 * The asks answered on a card (a vault value, a secret, an origin, a mirror, a send to GitHub, work for the Board): their outcomes, their words and what settles them.
 *
 * @module engine/domain/decide.asks
 */
import * as Schema from "effect/Schema";
import {
  type EffectOutcome,
  type Request,
  type RequestId,
  ProviderUserInputAnswers,
  startAnswerChange,
  startAnswerInto,
  wakeId as deriveWakeId,
} from "@t3tools/contracts";
import { HqRemoteUrl } from "@t3tools/shared/hqChanges";

import type { Command } from "./command.ts";
import type {
  ConversationState,
  GithubSendAsk,
  HeldWake,
  OpenRequest,
  MirrorAsk,
  OriginAsk,
  SecretAsk,
  VaultAsk,
} from "./state.ts";
import { Rejected, type StepBuilder } from "./decide.step.ts";

/**
 * How a value asked of the person ended: put in the vault, or not given. `leftEmpty`: declined for
 * good; the person had the value written empty, and the code works without it.
 */
export type VaultOutcome = "saved" | "declined" | "leftEmpty";
/**
 * Where the person keeps an origin's code: `connected`, on GitHub — HQ mounts it through the
 * organization's GitHub app; `declined`, in Mate — GitHub is not connected, only followed.
 */
type OriginOutcome = "connected" | "declined";
/**
 * How a repository asked to be connected to GitHub ended: `connected`, at the GitHub address HQ
 * shows as its remote — the person's client set it itself; `declined`, not now.
 */
type MirrorOutcome =
  | { readonly kind: "connected"; readonly url: string }
  | {
      readonly kind: "declined";
    };

/**
 * How a change asked to be sent to GitHub ended: `sent`, with the address of the pull request
 * HQ's send opened or kept and the change's commit it sent (`null` where the answer named none);
 * `declined`, not now.
 */
type GithubSendOutcome =
  | { readonly kind: "sent"; readonly url: string; readonly head: string | null }
  | { readonly kind: "declined" };

/**
 * How work proposed for the Board ended: `put`, with HQ's id of the task the person's client put
 * there as them (the title and brief as they last edited them); `declined`, not put.
 */
type BoardOutcome =
  | { readonly kind: "put"; readonly taskId: string }
  | { readonly kind: "declined" };

/**
 * How a plan proposed for the Board ended: `put`, with HQ's ids of its tasks in the plan's order,
 * one per task; `declined`, not put.
 */
type BoardPlanOutcome =
  | { readonly kind: "put"; readonly taskIds: ReadonlyArray<string> }
  | { readonly kind: "declined" };

/** The record of a value left empty begins so, which its card reads (`mateEngine.ts`). */
const LEFT_EMPTY = "Left empty in ";
/** The record of an ask closed because main's recipe gives the value; its card is read by it. */
const RECIPE_GIVES = "Given by the recipe in ";

/** An answer that says only how it ended (`{ outcome }`), as one of `outcomes`; anything more is none. */
const cardOutcome = <Outcome extends string>(
  answer: unknown,
  outcomes: ReadonlyArray<Outcome>,
): Outcome | null => {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const keys = Object.keys(answer);
  const outcome = (answer as { readonly outcome?: unknown }).outcome;
  return keys.length === 1 && outcomes.some((known) => known === outcome)
    ? (outcome as Outcome)
    : null;
};

/** One repository's address however written: `https://github.com/A/b.git/` is `github.com/a/b`. */
const originAddressKey = (url: string): string =>
  url
    .replace(/^https:\/\//iu, "")
    .replace(/\/+$/u, "")
    .replace(/\.git$/iu, "")
    .toLowerCase();

export const sameOriginAddress = (a: string, b: string): boolean =>
  originAddressKey(a) === originAddressKey(b);

/**
 * Whether HQ telling `repo`'s origin may answer this request: it asks of that repository, or of the
 * same address for another one (an address is connected once, whichever repository it went to).
 */
export const originMayAnswer = (
  request: Pick<OpenRequest, "origin" | "mirror">,
  repo: string,
  url: string | null,
): boolean =>
  request.mirror?.repo === repo ||
  request.origin?.repo === repo ||
  (url !== null && request.origin !== undefined && sameOriginAddress(request.origin.url, url));

/** An address on GitHub, whose origin HQ records; zcp hears no answer of one from the Mate. */
const onGithubAddress = (url: string): boolean => originAddressKey(url).startsWith("github.com/");

/** What the `origin.answered` effect tells zcp: the person kept `url` in Mate for `repo`. */
export interface OriginAnsweredPayload {
  readonly repo: string;
  readonly url: string;
}

/**
 * What the `value.declined` effect tells zcp: the person declined `key`, of one service or Shared,
 * in the Mate's own project or the stage or production `environment` names by its project id, on
 * the card that opened at `at`. A request made since stands: an old card never declines it.
 */
export interface ValueDeclinedPayload {
  readonly key: string;
  readonly service?: string;
  readonly environment?: string;
  readonly at: number;
}

/**
 * Closes the open origin asks `settled` picks, none of them answered by the person: their card
 * draws nothing and the conversation waits on them no more.
 */
export const settleOrigins = (
  b: StepBuilder,
  settled: (asked: NonNullable<OpenRequest["origin"]>) => boolean,
): void => {
  for (const request of Object.values(b.state.requests)) {
    if (request.origin === undefined || !settled(request.origin)) continue;
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "dismissed",
    });
  }
};

/**
 * Closes the open asks to connect `repo` to GitHub, none of them answered by the person: their
 * card draws nothing and the conversation waits on them no more.
 */
export const settleMirrors = (b: StepBuilder, repo: string): void => {
  for (const request of Object.values(b.state.requests)) {
    if (request.mirror?.repo !== repo) continue;
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "dismissed",
    });
  }
};

/**
 * Closes the open asks to send change #`change` of `repo` to GitHub, none of them answered by the
 * person: a newer ask for the same change and repository replaces them, and the agent's withdraw
 * takes them back. Their cards draw nothing and the conversation waits on them no more.
 */
export const settleGithubSends = (b: StepBuilder, repo: string, change: number): void => {
  for (const request of Object.values(b.state.requests)) {
    if (request.githubSend?.repo !== repo || request.githubSend.change !== change) continue;
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "dismissed",
    });
  }
};

/**
 * Closes the open asks where to start work that `by` settles, none of them answered by the person:
 * a newer ask for the same branch of the same repository replaces them, and the conversation's own
 * acquire of their branch started the work. An ask naming no branch (an older zcp's) is closed by
 * neither, as which work it asks about is unknown: its person's answer or Not now does, or, once,
 * the release that found it left behind (`closeUnnamedStart`). Their cards draw nothing and the
 * conversation waits on them no more.
 */
export const settleStarts = (
  b: StepBuilder,
  by:
    | { readonly asked: { readonly repo: string; readonly branch?: string | undefined } }
    | { readonly acquired: string | null },
): void => {
  for (const request of Object.values(b.state.requests)) {
    const open = request.start;
    if (open === undefined) continue;
    const settled =
      "asked" in by
        ? open.branch !== undefined &&
          open.branch === by.asked.branch &&
          open.repo === by.asked.repo
        : open.branch !== undefined && open.branch === by.acquired;
    if (!settled) continue;
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "dismissed",
    });
  }
};

/**
 * Closes the open ask where to start `id`, unanswered, when it names no branch and its conversation
 * went on to a later run without its answer. One its conversation still stands at is its person's
 * to answer, and stays.
 */
export const closeUnnamedStart = (b: StepBuilder, id: RequestId): void => {
  const request = b.state.requests[id];
  if (request?.start === undefined || request.start.branch !== undefined) return;
  if (request.runId === b.state.latestRunId) return;
  b.emit({
    _tag: "RequestClosed",
    runId: request.runId,
    requestId: request.id,
    state: "dismissed",
  });
};

const sameScope = (left: VaultAsk["scope"], right: VaultAsk["scope"]): boolean =>
  left.kind === "shared"
    ? right.kind === "shared"
    : right.kind === "service" && right.hostname === left.hostname;

/** An open card's value as zcp is asked for it: its key and where it goes. */
export interface OpenValueAsk {
  readonly requestId: RequestId;
  readonly key: string;
  /** One service's own vault; absent for the project's. */
  readonly service?: string;
  /** The stage's or production's project; absent for the Mate's own. */
  readonly environment?: string;
  readonly replace: boolean;
}

/**
 * The open asks for a value. One recorded before its ask said whether it replaces a value is left
 * out: it could be asking for a new value of a key that holds one.
 */
export const openValueAsks = (state: ConversationState): ReadonlyArray<OpenValueAsk> =>
  Object.values(state.requests).flatMap(({ id: requestId, vault, secret }) => {
    const ask = secret ?? vault;
    const replace = secret === undefined ? vault?.replace : false;
    if (ask === undefined || replace === undefined) return [];
    return [
      {
        requestId,
        key: ask.key,
        ...(ask.scope.kind === "service" ? { service: ask.scope.hostname } : {}),
        ...(secret === undefined ? {} : { environment: secret.environment.projectId }),
        replace,
      },
    ];
  });

/**
 * Closes the open ask of a value its person refused in the chat, matched by key, vault and
 * environment (absent for the Mate's own): its card asks no more and the conversation waits on
 * them no more.
 */
export const settleValue = (
  b: StepBuilder,
  refused: Pick<VaultAsk, "key" | "scope"> & { readonly environment?: string },
): void => {
  for (const request of Object.values(b.state.requests)) {
    const ask = refused.environment === undefined ? request.vault : request.secret;
    if (ask === undefined || ask.key !== refused.key || !sameScope(ask.scope, refused.scope))
      continue;
    if (request.secret?.environment.projectId !== refused.environment) continue;
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "dismissed",
    });
  }
};

/** Whether a card still asks the person for `ask`'s value in `ask`'s vault. */
export const vaultAskOpen = (
  state: ConversationState,
  ask: Pick<VaultAsk, "key" | "scope">,
): boolean =>
  Object.values(state.requests).some(
    ({ vault }) =>
      vault !== undefined && vault.key === ask.key && sameScope(vault.scope, ask.scope),
  );

/** Whether a card still asks the person for `ask`'s secret in the same stage or production vault. */
export const secretAskOpen = (
  state: ConversationState,
  ask: Pick<SecretAsk, "key" | "scope" | "environment">,
): boolean =>
  Object.values(state.requests).some(
    ({ secret }) =>
      secret !== undefined &&
      secret.key === ask.key &&
      secret.environment.projectId === ask.environment.projectId &&
      sameScope(secret.scope, ask.scope),
  );

/** Where an asked value goes, as people and the agent read it: `Shared/KEY`, `api/KEY`. */
export const vaultPlace = (ask: Pick<VaultAsk, "key" | "scope">): string =>
  `${ask.scope.kind === "shared" ? "Shared" : ask.scope.hostname}/${ask.key}`;

/** Where a stage or production secret goes: `Production · Shared/KEY`. */
const secretPlace = (ask: Pick<SecretAsk, "key" | "scope" | "environment">): string =>
  `${ask.environment.name} · ${vaultPlace(ask)}`;

/** The longest service name and restart reason the agent's line on a secret carries. */
const HOSTNAME_MAX = 64;
const RESTART_REASON_MAX = 280;

/** How a stage or production secret ended: saved (with what restarted and what did not). */
type SecretOutcome =
  | ({ readonly kind: "saved" } & SavedRestarts)
  | { readonly kind: "declined" }
  | { readonly kind: "leftEmpty" };

/** What the person's card restarted after a save, and the service it did not, with why. */
interface SavedRestarts {
  readonly restarted?: ReadonlyArray<string>;
  readonly notRestarted?: NotRestartedService;
  /** Services that run nothing: they read the value when they next start. */
  readonly stopped?: ReadonlyArray<string>;
}

type NotRestartedService = { readonly hostname: string; readonly reason: string };

/**
 * After "saved to …": the services the card restarted — so an agent told to restart them once the
 * message says saved does not restart them again — and the one that did not restart, with why.
 */
const restartWords = ({ restarted, notRestarted, stopped }: SavedRestarts): string =>
  `${restarted === undefined || restarted.length === 0 ? "" : `; the save restarted ${restarted.join(", ")}, which run it — do not restart ${restarted.length === 1 ? "it" : "them"} again`}${stopped === undefined || stopped.length === 0 ? "" : `; ${stopped.join(", ")} ${stopped.length === 1 ? "is" : "are"} stopped and read it when started`}${notRestarted === undefined ? "" : `; ${notRestarted.hostname} didn't restart: ${notRestarted.reason}`}`;

/** After "Secret request for KEY: ": the person decided the code runs without a value there. */
const leftEmptyWords = (place: string): string =>
  `left empty in ${place} on purpose: the person gives no value there. Make the code work without one, and do not ask for it again`;

/** Whether an answer declines for good, the value written empty (`{ outcome: "declined", empty: true }`). */
const leavesEmpty = (answer: unknown): boolean =>
  typeof answer === "object" &&
  answer !== null &&
  "outcome" in answer &&
  answer.outcome === "declined" &&
  "empty" in answer &&
  answer.empty === true;

/**
 * The agent's line on a secret it asked for in stage or production: where it went, what restarted
 * and what did not, or that it was not given. Never a value.
 */
const secretAnswerWords = (
  ask: Pick<SecretAsk, "key" | "scope" | "environment">,
  outcome: SecretOutcome,
): string =>
  outcome.kind === "declined"
    ? `Secret request for ${ask.key} in ${ask.environment.name}: declined.`
    : outcome.kind === "leftEmpty"
      ? `Secret request for ${ask.key}: ${leftEmptyWords(secretPlace(ask))}.`
      : `Secret request for ${ask.key}: saved to ${secretPlace(ask)}${restartWords(outcome)}.`;

/** The longest list of restarted services the agent's line carries. */
const RESTARTED_MAX = 32;

/** What restarted and what did not, off an answer — bounded; `null` for a malformed one. */
const savedRestarts = (restarted: unknown, notRestarted: unknown): SavedRestarts | null => {
  const failure = notRestarted === undefined ? undefined : restartFailure(notRestarted);
  if (failure === null) return null;
  if (
    restarted !== undefined &&
    (!Array.isArray(restarted) || restarted.some((each) => typeof each !== "string"))
  )
    return null;
  const names = (restarted as ReadonlyArray<string> | undefined)
    ?.slice(0, RESTARTED_MAX)
    .map((name) => name.slice(0, HOSTNAME_MAX));
  return {
    ...(names === undefined || names.length === 0 ? {} : { restarted: names }),
    ...(failure === undefined ? {} : { notRestarted: failure }),
  };
};

/**
 * A secret's answer: declined, or saved into the very project it was asked for, with what
 * restarted and what did not. An answer naming no project or another one — a client that wrote
 * elsewhere — is none.
 */
const secretOutcome = (
  answer: unknown,
  ask: Pick<SecretAsk, "environment">,
): SecretOutcome | null => {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const { outcome, projectId, restarted, notRestarted } = answer as Record<string, unknown>;
  if (outcome === "declined") return { kind: leavesEmpty(answer) ? "leftEmpty" : "declined" };
  if (outcome !== "saved" || projectId !== ask.environment.projectId) return null;
  const restarts = savedRestarts(restarted, notRestarted);
  return restarts === null ? null : { kind: "saved", ...restarts };
};

/** A service the person's card did not restart after a save, and why — bounded; `null` for none. */
const restartFailure = (notRestarted: unknown): NotRestartedService | null => {
  if (typeof notRestarted !== "object" || notRestarted === null) return null;
  const { hostname, reason } = notRestarted as Record<string, unknown>;
  if (typeof hostname !== "string" || typeof reason !== "string") return null;
  return {
    hostname: hostname.slice(0, HOSTNAME_MAX),
    reason: reason.replace(/\s+/gu, " ").trim().slice(0, RESTART_REASON_MAX),
  };
};

/**
 * A value's answer: saved or declined, a save perhaps with what the card restarted and the service
 * it did not (`{ outcome: "saved", restarted?, notRestarted? }`); anything more is none.
 */
const vaultOutcome = (
  answer: unknown,
): ({ readonly outcome: VaultOutcome } & SavedRestarts) | null => {
  const plain = cardOutcome<VaultOutcome>(answer, ["saved", "declined"]);
  if (plain !== null) return { outcome: plain };
  if (leavesEmpty(answer)) return { outcome: "leftEmpty" };
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const { outcome, restarted, notRestarted, ...rest } = answer as Record<string, unknown>;
  if (outcome !== "saved" || Object.keys(rest).length > 0) return null;
  const restarts = savedRestarts(restarted, notRestarted);
  return restarts === null ? null : { outcome: "saved", ...restarts };
};

/**
 * The agent's line on a value it asked for: where it went, what restarted and what did not, or
 * that it was not given. Never a value.
 */
export const vaultAnswerWords = (
  ask: Pick<VaultAsk, "key" | "scope">,
  outcome: VaultOutcome,
  restarts: SavedRestarts = {},
): string =>
  `Secret request for ${ask.key}: ${outcome === "saved" ? `saved to ${vaultPlace(ask)}${restartWords(restarts)}` : outcome === "leftEmpty" ? leftEmptyWords(vaultPlace(ask)) : "declined"}.`;

/**
 * The agent's line on an asked value zcp reads as there: where, and when what runs reads it. Who set
 * it is not known here: the card's own Save writes it before its restarts end. Never a value.
 */
const valueHeldWords = (ask: Pick<VaultAsk, "key" | "scope">, place: string): string =>
  `Secret request for ${ask.key}: already set in ${place}${ask.scope.kind === "service" ? " (its vault or its zerops.yaml, or Shared, which it reads too)" : ""}, so it closed. What runs reads it from its next restart or deploy; a restart may be under way, so look before you ask for one or start one.`;

/** Main's recipe gives a value a person was asked for: nobody is to give it, and it is not there yet. */
const recipeGivesWords = (ask: Pick<SecretAsk, "key" | "environment">, place: string): string =>
  `Secret request for ${ask.key}: closed without a value, because main's recipe gives ${ask.key} now. It is not in ${place} yet: Mate writes it there with ${ask.environment.kind === "production" ? "the next release" : "the next Update of that Stage"}. Nobody has to give it, so do not ask for it again, and do not count on it there before then`;

/**
 * The agent's line on an origin it asked for: where the person keeps the code, in the words zcp's
 * `zerops_origin` names (kept on GitHub, kept in Mate, followed), and connected or not, which a zcp
 * older than those words reads. Never a token.
 */
const originAnswerWords = (
  ask: Pick<OriginAsk, "url" | "repo">,
  outcome: OriginOutcome | "followed",
): string => {
  switch (outcome) {
    case "connected":
      return `Origin request for ${ask.url}: kept on GitHub, connected as ${ask.repo}.`;
    case "followed":
      // HQ's origin delivery says the follow is recorded: nothing is left for anyone to record.
      return `Origin request for ${ask.url}: kept in Mate; HQ recorded the follow into ${ask.repo} and takes its main in, GitHub not connected.`;
    case "declined":
      // The card's Keep in Mate: sent after HQ's follow, or at once for an address outside GitHub.
      return `Origin request for ${ask.url}: kept in Mate as ${ask.repo}, not connected to GitHub.`;
  }
};

/** The agent's line on a repository it asked to connect to GitHub: where it went, or that it did not. */
const mirrorAnswerWords = (ask: Pick<MirrorAsk, "repo">, outcome: MirrorOutcome): string =>
  outcome.kind === "connected"
    ? `The person connected ${ask.repo} at ${outcome.url}.`
    : `The person declined connecting ${ask.repo} to GitHub.`;

/**
 * The agent's line on a change it asked to send to GitHub: which of its commits went and where its
 * pull request is, and that the send was once — nothing stays connected, so a later version goes
 * there only by asking again — or that the person declined.
 */
const githubSendAnswerWords = (
  ask: Pick<GithubSendAsk, "repo" | "change">,
  outcome: GithubSendOutcome,
): string =>
  outcome.kind === "sent"
    ? `The person sent change #${String(ask.change)} of ${ask.repo} to GitHub${outcome.head === null ? "" : ` as it stood at ${outcome.head}`}: its pull request is ${outcome.url}. It went out as one new commit of the change's files, never its history; nothing stays connected, so a later version of the change goes there only through another send (zerops_mirror action=send), which adds a commit on top.`
    : `The person declined sending change #${String(ask.change)} of ${ask.repo} to GitHub.`;

/** The longest remote address the agent's line carries (as `EngineAnswer`'s). */
const REMOTE_URL_MAX = 512;
const isRemoteUrl = Schema.is(HqRemoteUrl);

/**
 * A remote address as HQ keeps one — https, a host, no whitespace, credentials, query or fragment
 * — normalized; `null` for any other, or one too long.
 */
const remoteAddress = (url: unknown): string | null =>
  typeof url === "string" && url.length <= REMOTE_URL_MAX && isRemoteUrl(url)
    ? new URL(url).href
    : null;

/** A mirror ask's answer (`{ outcome: "connected", url }` or `{ outcome: "declined" }`); anything more is none. */
const mirrorOutcome = (answer: unknown): MirrorOutcome | null => {
  if (cardOutcome(answer, ["declined"]) === "declined") return { kind: "declined" };
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const { outcome, url, ...rest } = answer as Record<string, unknown>;
  const address = remoteAddress(url);
  return outcome === "connected" && address !== null && Object.keys(rest).length === 0
    ? { kind: "connected", url: address }
    : null;
};

/** A pull request's address on GitHub; `null` for any other address, or one too long. */
const pullRequestAddress = (url: unknown): string | null => {
  const address = remoteAddress(url);
  return address !== null && /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/u.test(address)
    ? address
    : null;
};

/** A full commit id, as HQ names the commit a send carried. */
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

/**
 * A send ask's answer (`{ outcome: "sent", url, head? }` or `{ outcome: "declined" }`); anything
 * more is none.
 */
const githubSendOutcome = (answer: unknown): GithubSendOutcome | null => {
  if (cardOutcome(answer, ["declined"]) === "declined") return { kind: "declined" };
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const { outcome, url, head, ...rest } = answer as Record<string, unknown>;
  const address = pullRequestAddress(url);
  const commit = typeof head === "string" && COMMIT.test(head) ? head : null;
  return outcome === "sent" &&
    address !== null &&
    (head === undefined || commit !== null) &&
    Object.keys(rest).length === 0
    ? { kind: "sent", url: address, head: commit }
    : null;
};

/**
 * An ask on a card is answered there: the person's client does the work as them (writes the
 * value, connects the origin), and the engine is told only how it ended. The record keeps who and
 * when in the engine's own words — never the client's, which could carry a value or a token — and
 * the agent hears its line in a run of its own, a wake that joins the run that asked while that is
 * the latest — and goes on for whom that run acted, as a self turn does: an answer to a task's ask
 * is the task's work, held to its limits.
 */
const answerOnCard = (
  b: StepBuilder,
  request: OpenRequest,
  ended: {
    readonly declined: boolean;
    readonly valueEnding?: NonNullable<Request["answer"]>["ended"];
    readonly summary: string;
    /**
     * The wake that tells the agent how its ask ended, with its line: what it asked for lets it
     * go on. `null` where the person's answer ends the matter and the agent has nothing to do
     * with it: a run woken only to hear it answered the person with a needless message.
     */
    readonly tell: { readonly wake: string; readonly text: string } | null;
    /**
     * The wake is not armed here but handed back: the caller arms it once what the answer tells
     * another side was told (`EffectRequested.wakes`).
     */
    readonly held?: true;
    /** A board ask put: the task it became, which its card follows. */
    readonly taskId?: string;
    /** A plan put: the tasks it became, in its order, which its card follows. */
    readonly taskIds?: ReadonlyArray<string>;
    /** A change sent to GitHub: its pull request, which its card links. */
    readonly url?: string;
  },
): HeldWake | null => {
  b.emit({
    _tag: "RequestAnswered",
    runId: request.runId,
    requestId: request.id,
    by: b.envelope.principal,
    summary: ended.summary,
    ...(ended.valueEnding === undefined ? {} : { ended: ended.valueEnding }),
    ...(ended.taskId === undefined ? {} : { taskId: ended.taskId }),
    ...(ended.taskIds === undefined ? {} : { taskIds: ended.taskIds }),
    ...(ended.url === undefined ? {} : { url: ended.url }),
  });
  if (ended.declined) {
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "declined",
    });
  }
  if (ended.tell === null) {
    b.result = { ...b.result, requestId: request.id, runId: request.runId };
    return null;
  }
  const joins = request.runId === b.state.latestRunId ? request.runId : null;
  const wake: HeldWake = {
    wakeId: deriveWakeId(b.state.conversationId, ended.tell.wake, request.id),
    kind: ended.tell.wake,
    // An answer the engine records (HQ's delivery) wakes the agent for the person who asked: the
    // engine is never a run's principal.
    principal:
      joins === null && b.envelope.principal.kind !== "engine"
        ? b.envelope.principal
        : request.principal,
    joins,
    text: ended.tell.text,
  };
  b.result = { ...b.result, requestId: request.id, runId: request.runId, wakeId: wake.wakeId };
  if (ended.held === true) return wake;
  armHeldWake(b, wake);
  return null;
};

/**
 * zcp's origin tell settled: the agent hears the person's Keep in Mate now, and when zcp did not
 * take it, that too, so its next origin step is not a refusal it cannot read.
 */
export const originToldSettled = (
  b: StepBuilder,
  wake: HeldWake | undefined,
  outcome: EffectOutcome,
): void => {
  if (wake === undefined) return;
  const missed = tellMissed(outcome);
  armHeldWake(
    b,
    missed === null
      ? wake
      : {
          ...wake,
          text: `${wake.text} Mate could not tell zcp so (${missed}): zcp may still hold this origin ask open; say so to the person rather than asking again.`,
        },
  );
};

/**
 * zcp's tell of a declined value settled: the agent hears the decline now, and when zcp did not
 * take it, what that leaves: a Draft may still name the Mate's own value as waited for, and a later
 * request may ask for a stage's or production's again. Nothing to delete: only zcp knows whether
 * the variable holds a living value.
 */
export const valueDeclinedSettled = (
  b: StepBuilder,
  wake: HeldWake | undefined,
  outcome: EffectOutcome,
): void => {
  if (wake === undefined) return;
  const missed = tellMissed(outcome);
  const leaves =
    wake.missed ??
    "a hand-over may still name this value as waited for; leave the variable as it is and say so to the person.";
  armHeldWake(
    b,
    missed === null
      ? wake
      : {
          ...wake,
          text: `${wake.text} Mate could not tell zcp so (${missed}): ${leaves}`,
        },
  );
};

/** Why zcp did not take what it was told, or null when it did. */
const tellMissed = (outcome: EffectOutcome): string | null => {
  if (outcome.kind === "failed" || outcome.kind === "cut") return outcome.reason;
  if (outcome.kind === "timed-out") return "zcp did not answer in time";
  if (outcome.kind === "unknown") return "an outcome this build does not know";
  const value = outcome.value as { readonly result?: { readonly outcome?: string } } | undefined;
  const result = value?.result as
    | { readonly outcome?: string; readonly code?: string; readonly reason?: string }
    | undefined;
  switch (result?.outcome) {
    case "told":
      return null;
    case "refused":
      return `zcp refused it: ${result.code ?? "no code"}`;
    case "no-zcp":
      return "no zcp on this Mate";
    case "failed":
    case "unreachable":
      return result.reason ?? result.outcome;
    default:
      return "zcp's answer could not be read";
  }
};

/**
 * Arms a wake due now. One held until an effect settled joins its run only while that is still
 * the latest; a run started meanwhile is not the asking one's work going on.
 */
export const armHeldWake = (b: StepBuilder, wake: HeldWake): void => {
  b.emit({
    _tag: "WakeArmed",
    wakeId: wake.wakeId,
    kind: wake.kind,
    dueAt: b.now,
    cron: null,
    principal: wake.principal,
    joins: wake.joins === b.state.latestRunId ? wake.joins : null,
    text: wake.text,
  });
};

const isUserInputAnswers = Schema.is(ProviderUserInputAnswers);

/**
 * Whether an answer names a place zcp offered: with places, one of them (a Draft of its own on a
 * change at any version, HQ may have accepted a newer one, and zcp checks the version on the
 * acquire that follows); without them, main or a listed change.
 */
const startChoiceOffered = (start: NonNullable<OpenRequest["start"]>, choice: string): boolean => {
  const change = startAnswerChange(choice);
  const into = startAnswerInto(choice);
  if (start.places === undefined)
    return (
      choice === "main" ||
      (change !== undefined &&
        start.candidates.some((candidate) => candidate.number === change.number))
    );
  return start.places.some((place) => {
    switch (place.place) {
      case "main":
        return choice === "main";
      case "into":
        return into === place.change;
      case "on":
        return change?.number === place.change;
    }
  });
};

export const answerStart = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const start = request.start;
  const answer = command.answer;
  const answers =
    typeof answer === "object" && answer !== null && "answers" in answer
      ? answer.answers
      : undefined;
  if (start === undefined || !isUserInputAnswers(answers) || Object.keys(answers).length !== 1)
    throw new Rejected("not-answerable");
  const choice = answers[start.id];
  if (typeof choice !== "string" || !startChoiceOffered(start, choice))
    throw new Rejected("not-answerable");
  answerOnCard(b, request, {
    declined: false,
    summary: choice,
    tell: { wake: "start-answer", text: choice },
  });
};

const valueEnding = (outcome: VaultOutcome, notRestarted?: string) =>
  ({
    how: outcome === "saved" ? "given" : outcome === "leftEmpty" ? "left-empty" : "declined",
    ...(notRestarted === undefined ? {} : { notRestarted }),
  }) as const;

export const answerVault = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const answered = vaultOutcome(command.answer);
  if (answered === null || request.vault === undefined) {
    throw new Rejected(
      "not-answerable",
      "A value asked of the person is answered saved or declined, never with the value.",
    );
  }
  const { outcome, ...restarts } = answered;
  const { notRestarted } = restarts;
  // zcp keeps what a Draft still waits on: it hears a decline from here, and the agent wakes only
  // once zcp's answer is in (`valueDeclinedSettled`).
  const declined = outcome !== "saved";
  const held = answerOnCard(b, request, {
    ...(declined ? { held: true as const } : {}),
    declined,
    valueEnding: valueEnding(outcome, notRestarted?.hostname),
    summary:
      outcome === "saved"
        ? `Saved to ${vaultPlace(request.vault)}${notRestarted === undefined ? "" : `; ${notRestarted.hostname} didn't restart`}`
        : outcome === "leftEmpty"
          ? `${LEFT_EMPTY}${vaultPlace(request.vault)}`
          : "Declined",
    tell: { wake: VAULT_ANSWER_WAKE, text: vaultAnswerWords(request.vault, outcome, restarts) },
  });
  if (declined) tellDeclined(b, request, request.vault, held);
};

/** Tells zcp the person declined `asked`, waking the agent with `held` once zcp's answer is in. */
const tellDeclined = (
  b: StepBuilder,
  request: OpenRequest,
  asked: NonNullable<OpenRequest["vault"]> | NonNullable<OpenRequest["secret"]>,
  held: HeldWake | null,
): void => {
  const environment = "environment" in asked ? asked.environment.projectId : undefined;
  const missed =
    environment === undefined ? {} : { missed: "a later request may ask for it again." };
  b.effect(
    "value.declined",
    request.id,
    1,
    null,
    {
      key: asked.key,
      ...(asked.scope.kind === "service" ? { service: asked.scope.hostname } : {}),
      ...(environment === undefined ? {} : { environment }),
      at: asked.askedAt ?? b.now,
    } satisfies ValueDeclinedPayload,
    held === null ? {} : { wakes: { ...held, ...missed } },
  );
};

/**
 * zcp reads that an asked value is there, whoever set it: the open ask is answered with it, so no
 * person is asked for what is there, and the agent goes on. One a person left empty elsewhere (on
 * a release or a Stage) is answered as left empty on its card is. One main's recipe gives now is
 * closed as declined, never as saved: it is there only after the next release or Update. An ask
 * answered already, or none, is left as it is, so hearing it again answers nothing twice.
 */
export const valueHeldTold = (
  b: StepBuilder,
  { requestId, empty, recipe }: Extract<Command, { _tag: "ValueHeldTold" }>,
): void => {
  const request = b.state.requests[requestId];
  const ask = request?.secret ?? request?.vault;
  if (request === undefined || ask === undefined) return;
  const place = request.secret === undefined ? vaultPlace(ask) : secretPlace(request.secret);
  if (recipe === true) {
    // Only a stage or production has a recipe that gives it.
    if (request.secret === undefined) return;
    answerOnCard(b, request, {
      declined: true,
      valueEnding: { how: "recipe" },
      summary: `${RECIPE_GIVES}${place}`,
      tell: { wake: VAULT_ANSWER_WAKE, text: `${recipeGivesWords(request.secret, place)}.` },
    });
    return;
  }
  answerOnCard(b, request, {
    declined: empty === true,
    valueEnding: { how: empty === true ? "left-empty" : "was-there" },
    summary: empty === true ? `${LEFT_EMPTY}${place}` : `Already in ${place}`,
    tell: {
      wake: VAULT_ANSWER_WAKE,
      text:
        empty === true
          ? `Secret request for ${ask.key}: ${leftEmptyWords(place)}.`
          : valueHeldWords(ask, place),
    },
  });
};

export const answerSecret = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const outcome =
    request.secret === undefined ? null : secretOutcome(command.answer, request.secret);
  if (outcome === null || request.secret === undefined) {
    throw new Rejected(
      "not-answerable",
      "A secret for stage or production is answered declined, or saved into the project it was asked for — never with the value.",
    );
  }
  // zcp keeps a decline, so the next request here asks nobody. A value left empty is an answer HQ
  // keeps, so zcp reads it there and is told nothing.
  const declined = outcome.kind === "declined";
  const held = answerOnCard(b, request, {
    ...(declined ? { held: true as const } : {}),
    declined: outcome.kind !== "saved",
    valueEnding: valueEnding(
      outcome.kind,
      outcome.kind === "saved" ? outcome.notRestarted?.hostname : undefined,
    ),
    summary:
      outcome.kind === "declined"
        ? "Declined"
        : outcome.kind === "leftEmpty"
          ? `${LEFT_EMPTY}${secretPlace(request.secret)}`
          : `Saved to ${secretPlace(request.secret)}${outcome.notRestarted === undefined ? "" : `; ${outcome.notRestarted.hostname} didn't restart`}`,
    tell: { wake: VAULT_ANSWER_WAKE, text: secretAnswerWords(request.secret, outcome) },
  });
  if (declined) tellDeclined(b, request, request.secret, held);
};

export const answerOrigin = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const outcome = cardOutcome<OriginOutcome>(command.answer, ["connected", "declined"]);
  if (outcome === null || request.origin === undefined) {
    throw new Rejected(
      "not-answerable",
      "An origin asked of the person is answered kept on GitHub or in Mate, never with a token.",
    );
  }
  // Older tabs send connected before HQ confirms the copy.
  if (outcome === "connected") return;
  // Outside GitHub HQ records no origin: the card's Keep in Mate is the only record, and zcp
  // hears it from here (zcp mate-contract "The origin tell"), so its ask of the address ends. The
  // agent wakes only once zcp's answer is in (`originToldSettled`): woken before, its next
  // origin step is refused as unanswered.
  const tellsZcp = !onGithubAddress(request.origin.url);
  const held = answerOnCard(b, request, {
    declined: true,
    summary: "Kept in Mate",
    tell: { wake: ORIGIN_ANSWER_WAKE, text: originAnswerWords(request.origin, outcome) },
    ...(tellsZcp ? { held: true as const } : {}),
  });
  if (tellsZcp) {
    b.effect(
      "origin.answered",
      request.id,
      1,
      null,
      { repo: request.origin.repo, url: request.origin.url } satisfies OriginAnsweredPayload,
      held === null ? {} : { wakes: held },
    );
  }
};

/**
 * HQ's origin of a repository (its `origin` delivery) answers the open asks of that repository it
 * settles, as the person's pick would: an origin ask once HQ keeps the asked address on GitHub
 * with main copied or paused (kept on GitHub, whichever repository the address went to: it is
 * connected once) or follows it into the asked repository (kept in Mate); a mirror ask once HQ keeps
 * it on GitHub with main copied or paused (a follow mirrors nothing, as zcp's mirror reads it). A
 * main still copying or refused by GitHub, another address and an ask answered already are left as
 * they are: the open card shows GitHub's refusal from HQ's list, and the copy HQ makes once the
 * person fixes GitHub answers it then. HQ telling the same origin again answers nothing twice.
 */
export const originTold = (
  b: StepBuilder,
  told: Extract<Command, { _tag: "OriginTold" }>,
): void => {
  const origin = told.origin;
  if (origin === null) return;
  const onGithub =
    origin.mode === "github" && (origin.main === "copied" || origin.main === "paused");
  for (const request of Object.values(b.state.requests)) {
    if (request.mirror?.repo === told.repo) {
      if (!onGithub) continue;
      answerOnCard(b, request, {
        declined: false,
        summary: `Connected to ${origin.url}`,
        tell: {
          wake: MIRROR_ANSWER_WAKE,
          text: mirrorAnswerWords(request.mirror, { kind: "connected", url: origin.url }),
        },
      });
      continue;
    }
    const asked = request.origin;
    if (asked === undefined || !sameOriginAddress(asked.url, origin.url)) continue;
    const settled = origin.mode === "follow" ? "followed" : onGithub ? "connected" : null;
    if (settled === null || (settled === "followed" && asked.repo !== told.repo)) continue;
    answerOnCard(b, request, {
      declined: settled !== "connected",
      summary: settled === "connected" ? "Kept on GitHub" : "Kept in Mate",
      tell: {
        wake: ORIGIN_ANSWER_WAKE,
        text: originAnswerWords({ url: asked.url, repo: told.repo }, settled),
      },
    });
  }
};

export const answerMirror = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const outcome = mirrorOutcome(command.answer);
  if (outcome === null || request.mirror === undefined) {
    throw new Rejected(
      "not-answerable",
      "A repository asked to be connected to GitHub is answered connected at its address or declined, never with a token.",
    );
  }
  if (outcome.kind === "connected") return;
  answerOnCard(b, request, {
    declined: true,
    summary: "Declined",
    tell: { wake: MIRROR_ANSWER_WAKE, text: mirrorAnswerWords(request.mirror, outcome) },
  });
};

/** A send ask answered sent, by the person's client or from HQ's state: the agent hears where once. */
const sentToGithub = (
  b: StepBuilder,
  request: OpenRequest & { readonly githubSend: NonNullable<OpenRequest["githubSend"]> },
  sent: { readonly url: string; readonly head: string | null },
): void => {
  answerOnCard(b, request, {
    declined: false,
    summary: `Sent to GitHub: ${sent.url}`,
    url: sent.url,
    tell: {
      wake: GITHUB_SEND_ANSWER_WAKE,
      text: githubSendAnswerWords(request.githubSend, { kind: "sent", ...sent }),
    },
  });
};

/**
 * The person's answer to a send ask: `sent` once their client saw HQ's send done, with its pull
 * request; `declined`, not now. A send that failed is no answer: the card says why and is pressed
 * again.
 */
export const answerGithubSend = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const outcome = githubSendOutcome(command.answer);
  const asked = request.githubSend;
  if (outcome === null || asked === undefined) {
    throw new Rejected(
      "not-answerable",
      "A change asked to be sent to GitHub is answered sent, with its pull request's address, or declined, never with a token.",
    );
  }
  if (outcome.kind === "sent") return sentToGithub(b, { ...request, githubSend: asked }, outcome);
  answerOnCard(b, request, {
    declined: true,
    summary: "Declined",
    tell: { wake: GITHUB_SEND_ANSWER_WAKE, text: githubSendAnswerWords(asked, outcome) },
  });
};

/**
 * HQ's state of the Mate's changes answers the open send asks it settles, as the person's client
 * would: a `done` send of the ask's change and repository that started once the ask was open,
 * whatever commit it carried (the card sends the change as it stands at the press), the newest
 * first, with its pull request. A running or failed send, one that started before the ask, and an
 * ask answered already are left as they are: the open card says why from HQ's detail and is
 * pressed again. Told again, it answers nothing twice.
 */
export const githubSendsTold = (
  b: StepBuilder,
  told: Extract<Command, { _tag: "GithubSendsTold" }>,
): void => {
  for (const request of Object.values(b.state.requests)) {
    const asked = request.githubSend;
    if (asked === undefined) continue;
    const done = told.sends
      .filter(
        (send) =>
          send.state === "done" &&
          send.change === asked.change &&
          send.repo === asked.repo &&
          Date.parse(send.at) >= asked.askedAt &&
          pullRequestAddress(send.url) !== null,
      )
      .toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at))[0];
    const url = done === undefined ? null : pullRequestAddress(done.url);
    if (done !== undefined && url !== null)
      sentToGithub(b, { ...request, githubSend: asked }, { url, head: done.head });
  }
};

/** The longest task id the agent's line carries (as `EngineAnswer`'s). */
const TASK_ID_MAX = 128;

/**
 * A plan's answer (`{ outcome: "put", taskIds }`, an id per task of the plan, or
 * `{ outcome: "declined" }`); anything more, or ids that are not one per task, is none.
 */
const boardPlanOutcome = (answer: unknown, tasks: number): BoardPlanOutcome | null => {
  if (cardOutcome(answer, ["declined"]) === "declined") return { kind: "declined" };
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const { outcome, taskIds, ...rest } = answer as Record<string, unknown>;
  if (outcome !== "put" || !Array.isArray(taskIds) || Object.keys(rest).length > 0) return null;
  const ids = taskIds.flatMap((id) =>
    typeof id === "string" && id.trim() !== "" && id.length <= TASK_ID_MAX ? [id.trim()] : [],
  );
  return ids.length === taskIds.length && ids.length === tasks && new Set(ids).size === tasks
    ? { kind: "put", taskIds: ids }
    : null;
};

/** A board ask's answer (`{ outcome: "put", taskId }` or `{ outcome: "declined" }`); anything more is none. */
const boardOutcome = (answer: unknown): BoardOutcome | null => {
  if (cardOutcome(answer, ["declined"]) === "declined") return { kind: "declined" };
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return null;
  const { outcome, taskId, ...rest } = answer as Record<string, unknown>;
  return outcome === "put" &&
    typeof taskId === "string" &&
    taskId.trim() !== "" &&
    taskId.length <= TASK_ID_MAX &&
    Object.keys(rest).length === 0
    ? { kind: "put", taskId: taskId.trim() }
    : null;
};

export const answerBoard = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  if (request.boardPlan !== undefined)
    return answerBoardPlan(b, request, request.boardPlan, command);
  const outcome = boardOutcome(command.answer);
  if (outcome === null || request.board === undefined) {
    throw new Rejected(
      "not-answerable",
      "Work proposed for the Board is answered put, with its task's id, or declined.",
    );
  }
  answerOnCard(b, request, {
    declined: outcome.kind === "declined",
    summary: outcome.kind === "put" ? "On the board" : "Not put on the board",
    // Put or not, the task is the person's from here: whoever takes it does the work.
    tell: null,
    ...(outcome.kind === "put" ? { taskId: outcome.taskId } : {}),
  });
};

const answerBoardPlan = (
  b: StepBuilder,
  request: OpenRequest,
  plan: NonNullable<OpenRequest["boardPlan"]>,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const outcome = boardPlanOutcome(command.answer, plan.titles.length);
  if (outcome === null)
    throw new Rejected(
      "not-answerable",
      "A plan proposed for the Board is answered put, with an id for each of its tasks, or declined.",
    );
  answerOnCard(b, request, {
    declined: outcome.kind === "declined",
    summary: outcome.kind === "put" ? "On the board" : "Not put on the board",
    tell: null,
    ...(outcome.kind === "put" ? { taskIds: outcome.taskIds } : {}),
  });
};

/**
 * HQ's `board-put` delivery answers the board ask it names as the person's put would: put, with
 * the one task of a single put or a plan's tasks in the order asked. An ask answered already, none,
 * or tasks that do not fit it (another count, a blank or repeated id) are left as they are, so HQ
 * telling it again answers nothing twice.
 */
export const boardPutTold = (
  b: StepBuilder,
  told: Extract<Command, { _tag: "BoardPutTold" }>,
): void => {
  const request = b.state.requests[told.requestId];
  if (request === undefined) return;
  if (request.boardPlan !== undefined) {
    const outcome = boardPlanOutcome(
      { outcome: "put", taskIds: told.taskIds },
      request.boardPlan.titles.length,
    );
    if (outcome?.kind !== "put") return;
    answerOnCard(b, request, {
      declined: false,
      summary: "On the board",
      tell: null,
      taskIds: outcome.taskIds,
    });
    return;
  }
  if (request.board === undefined || told.taskIds.length !== 1) return;
  const outcome = boardOutcome({ outcome: "put", taskId: told.taskIds[0] });
  if (outcome?.kind !== "put") return;
  answerOnCard(b, request, {
    declined: false,
    summary: "On the board",
    tell: null,
    taskId: outcome.taskId,
  });
};

/** HQ's or Zerops' code a vault change's restarts ended with, in the agent's and the card's words. */
const restartsEndWords = (code: string): string => {
  switch (code) {
    case "token_expired":
      return "the person's Zerops sign-in ended before it";
    case "zerops_not_answering":
      return "Zerops did not answer";
    case "service_not_in_project":
      return "the project no longer holds it";
    default:
      return `Zerops ended its restart: ${code}`;
  }
};

/**
 * HQ can finish the restarts after zcp has already seen the value. In that case a failure
 * updates the original answer and wakes the agent without answering the request twice.
 */
export const vaultRestartedTold = (
  b: StepBuilder,
  told: Extract<Command, { _tag: "VaultRestartedTold" }>,
): void => {
  const request = b.state.requests[told.requestId];
  if (told.failed?.code === "not_written") return;
  const target = request ?? b.state.restartTargets.find((each) => each.id === told.requestId);
  const key = target?.vault?.key ?? target?.secret?.key;
  const project = target?.secret?.environment.projectId;
  if (key === undefined || !told.keys.includes(key)) return;
  if (project == null ? !told.ownProject : told.projectId !== project) return;
  const serviceName = (id: string) =>
    told.names[id] ?? target?.secret?.restart?.find((reader) => reader.serviceId === id)?.hostname;
  const named = (id: string) => (serviceName(id) ?? id).slice(0, HOSTNAME_MAX);
  const failed = told.failed;
  const service = failed?.serviceId ?? failed?.left[0];
  const hostname = service === undefined ? undefined : serviceName(service)?.slice(0, HOSTNAME_MAX);
  const others = failed === null ? [] : failed.left.filter((id) => id !== failed.serviceId);
  const notRestarted =
    failed === null
      ? undefined
      : {
          hostname: hostname ?? service?.slice(0, HOSTNAME_MAX) ?? "a service",
          reason:
            `${restartsEndWords(failed.code)}${others.length === 0 ? "" : `; ${others.map(named).join(", ")} not restarted either`}`.slice(
              0,
              RESTART_REASON_MAX,
            ),
        };
  if (request === undefined) {
    if (notRestarted === undefined) return;
    b.emit({
      _tag: "VaultRestartFailed",
      requestId: told.requestId,
      ...(hostname === undefined ? {} : { notRestarted: hostname }),
    });
    armHeldWake(b, {
      wakeId: deriveWakeId(b.state.conversationId, VAULT_RESTART_WAKE, told.requestId),
      kind: VAULT_RESTART_WAKE,
      principal: b.envelope.principal,
      joins: null,
      text: `${told.keys.join(", ")} is saved, but ${notRestarted.hostname} didn't restart: ${notRestarted.reason}.`,
    });
    return;
  }
  const restarts: SavedRestarts = {
    ...(told.restarted.length === 0
      ? {}
      : { restarted: told.restarted.slice(0, RESTARTED_MAX).map(named) }),
    ...(told.stopped.length === 0
      ? {}
      : { stopped: told.stopped.slice(0, RESTARTED_MAX).map(named) }),
    ...(notRestarted === undefined ? {} : { notRestarted }),
  };
  const didNot = notRestarted === undefined ? "" : `; ${notRestarted.hostname} didn't restart`;
  if (request.secret !== undefined) {
    answerOnCard(b, request, {
      declined: false,
      valueEnding: valueEnding("saved", hostname),
      summary: `Saved to ${secretPlace(request.secret)}${didNot}`,
      tell: {
        wake: VAULT_ANSWER_WAKE,
        text: secretAnswerWords(request.secret, { kind: "saved", ...restarts }),
      },
    });
    return;
  }
  if (request.vault === undefined) return;
  answerOnCard(b, request, {
    declined: false,
    valueEnding: valueEnding("saved", hostname),
    summary: `Saved to ${vaultPlace(request.vault)}${didNot}`,
    tell: { wake: VAULT_ANSWER_WAKE, text: vaultAnswerWords(request.vault, "saved", restarts) },
  });
};

/** The wake that tells the agent how a value it asked for ended. */
const VAULT_ANSWER_WAKE = "vault-answer";
/** The wake that tells the agent a saved value's service did not restart, its ask closed before. */
const VAULT_RESTART_WAKE = "vault-restart";
/** The wake that tells the agent how an origin it asked for ended. */
export const ORIGIN_ANSWER_WAKE = "origin-answer";
/** The wake that tells the agent how a repository it asked to connect to GitHub ended. */
const MIRROR_ANSWER_WAKE = "mirror-answer";
/** The wake that tells the agent how a change it asked to send to GitHub ended. */
export const GITHUB_SEND_ANSWER_WAKE = "github-send-answer";
