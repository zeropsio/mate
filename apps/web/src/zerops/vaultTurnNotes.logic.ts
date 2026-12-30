/**
 * What a Mate is told of its vault with the next message: the person's own writes from this client
 * not yet told — whenever they were made, a write during the agent's turn included — and the
 * changes the platform shows since the last message the agent read, from anywhere else. One per value, minus
 * the ones already sent. Never a value: the note names keys and what each
 * change needs.
 *
 * Pure: no network, no clock.
 */
import {
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
  type VaultChange,
  vaultIsNews,
} from "@t3tools/client-runtime/data";

const scopeIdOf = (change: Pick<VaultChange, "scope">): string =>
  change.scope.kind === "shared" ? "shared" : change.scope.serviceId;

/** Which value a change is of. */
export const vaultValueIdOf = (change: Pick<VaultChange, "scope" | "key">): string =>
  `${scopeIdOf(change)}\u0000${change.key}`;

/** One change's identity: which value, which way, when. */
export const vaultChangeIdOf = (change: Pick<VaultChange, "scope" | "key" | "kind" | "at">) =>
  `${vaultValueIdOf(change)}\u0000${change.kind}\u0000${change.at}`;

/**
 * The project whose process history the note holds: asked only once a change may wait on a start,
 * which is all the history answers, and then `held` while there is any change, since the answer
 * itself is what says that nothing waits.
 */
export function vaultNoteHistoryOf(
  projectId: string | null,
  changes: ReadonlyArray<Pick<VaultChange, "impact">>,
  held: string | null,
): string | null {
  const asks = changes.some(({ impact }) => impact.restart.length > 0);
  return asks || (changes.length > 0 && held === projectId) ? projectId : null;
}

/**
 * The changes to tell, oldest first: per value the platform's word where it has one (its times are
 * the platform's), else the person's own write; none already sent.
 */
export function vaultTurnChanges(input: {
  /** This client's writes not yet told. */
  readonly own: ReadonlyArray<VaultChange>;
  /** What the platform shows changed since the last message the agent read; none before it has spoken. */
  readonly since: ReadonlyArray<VaultChange>;
  /** Changes sent, by `vaultChangeIdOf`. */
  readonly hidden: ReadonlySet<string>;
  /** Values the engine told the Mate of as it answered their ask. */
  readonly answered: ReadonlyArray<VaultAskAnswered>;
}): ReadonlyArray<VaultChange> {
  const byValue = new Map<string, VaultChange>();
  for (const change of input.own) byValue.set(vaultValueIdOf(change), change);
  // The platform's word on a value replaces the client's — except a removal, which it cannot show.
  for (const change of input.since) byValue.set(vaultValueIdOf(change), change);
  return [...byValue.values()]
    .filter((change) => !input.hidden.has(vaultChangeIdOf(change)))
    .filter((change) => !input.answered.some((answer) => toldByAnswer(change, answer)))
    .sort(
      // Times come from the platform (seconds) and this client (milliseconds): compared as times.
      (left, right) =>
        Date.parse(left.at) - Date.parse(right.at) || left.key.localeCompare(right.key),
    );
}

/** Of the changes to tell, the news: every write from this client, and what `vaultIsNews`. */
export function vaultNews(
  changes: ReadonlyArray<VaultChange>,
  own: ReadonlyArray<VaultChange>,
  spokeAt: string | undefined,
): ReadonlyArray<VaultChange> {
  const mine = new Set(own.map(vaultValueIdOf));
  return changes.filter(
    (change) =>
      mine.has(vaultValueIdOf(change)) || spokeAt === undefined || vaultIsNews(change, spokeAt),
  );
}

/** A value the engine told the Mate of as it answered the ask for it: its key, vault and when. */
export interface VaultAskAnswered {
  readonly key: string;
  readonly scope: VaultAskActivityPayload["scope"];
  /** When the ask was answered (epoch ms). */
  readonly at: number;
}

/** A change the ask's answer already told: that key in that vault, made before the answer. */
const toldByAnswer = (change: VaultChange, answer: VaultAskAnswered): boolean =>
  change.key === answer.key &&
  (answer.scope.kind === "shared"
    ? change.scope.kind === "shared"
    : change.scope.kind === "service" && change.hostname === answer.scope.hostname) &&
  Date.parse(change.at) <= answer.at;

/** The values the engine's asks were answered saved for, off the conversation's records. */
export function vaultAsksAnswered(
  activities: ReadonlyArray<{ readonly kind: string; readonly payload: unknown }> | undefined,
): ReadonlyArray<VaultAskAnswered> {
  const answered: VaultAskAnswered[] = [];
  for (const activity of activities ?? []) {
    if (activity.kind !== VAULT_ASK_ACTIVITY_KIND) continue;
    const ask = activity.payload as VaultAskActivityPayload;
    // A secret saved in stage or production told nothing of the Mate's own vault.
    if (ask.environment !== undefined) continue;
    if (ask.state === "saved" && ask.answer !== null)
      answered.push({ key: ask.key, scope: ask.scope, at: ask.answer.at });
  }
  return answered;
}

/**
 * The person's writes still to tell once one more is made: one per value. A value added and removed
 * before it was told is no news at all; one added and then changed is still news of its adding.
 */
export function heldWrites(
  held: ReadonlyArray<VaultChange>,
  change: VaultChange,
): ReadonlyArray<VaultChange> {
  const id = vaultValueIdOf(change);
  const before = held.find((each) => vaultValueIdOf(each) === id);
  const rest = held.filter((each) => vaultValueIdOf(each) !== id);
  if (before?.kind === "added" && change.kind === "removed") return rest;
  if (before?.kind === "added" && change.kind === "changed")
    return [...rest, { ...change, kind: "added" }];
  return [...rest, change];
}
