/**
 * The vault panel's words and decisions, from the `vault` projection's view: what a scope is
 * called, which name a value is used as, what a row's second line says, what is not live and how
 * it becomes live, what a write would mean for the services that read it, and what the person may
 * type as a key. Pure: the panel draws what these answer.
 */
import {
  isUnderway,
  isVaultHidden,
  VAULT_READERS_UNKNOWN,
  type Underway,
  type VaultImpact,
  type VaultNotLive,
  type VaultRemoval,
  type VaultScope,
  type VaultScopeRef,
  type VaultView,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { ConfirmAsk } from "~/confirmDialog";
import { appVaultName, SHARED_NAME } from "~/zerops/vaultWords";

/** "app", "app and api", "app, api and web". */
const ref = (name: string) => `\${${name}}`;

/** A part of the vault as its words need it: which part, and its app's hostname. */
export type VaultPart = Pick<VaultScope, "kind" | "hostname">;

/**
 * The Mate's own vault by the Mate's name, as the menu shows it: "Fen's vault". `null` where the
 * vault is drawn without its Mate known.
 */
export function mateVaultName(mateName: string | null): string {
  return `${crewPossessive(mateName ?? "This Mate")} vault`;
}

/**
 * A saved value that changed under an open row, where Zerops takes whichever Save comes last: a
 * field nobody typed in follows it, the person's own Save is no change to tell, and over typed
 * words the row says it before Save replaces it.
 */
export function savedUnderneath(row: {
  /** The saved value the field started from. */
  readonly from: string;
  readonly saved: string;
  readonly typed: string;
  /** What this row last sent, or null. */
  readonly sent: string | null;
}): "same" | "follow" | "tell" {
  if (row.saved === row.from) return "same";
  return row.typed === row.from || row.typed === row.saved || row.saved === row.sent
    ? "follow"
    : "tell";
}

/** The same for a hidden value, whose saved text Mate never reads: only that it was written again. */
export function hiddenUnderneath(row: {
  /** When the saved value was last written as the field started, and now. */
  readonly from: string | null;
  readonly changedAt: string | null;
  readonly typed: boolean;
  /** This row's own Save is on its way or just landed. */
  readonly sent: boolean;
}): "same" | "follow" | "tell" {
  if (row.changedAt === row.from) return "same";
  return row.typed && !row.sent ? "tell" : "follow";
}

/**
 * The saved value now, beside what was typed; one whose name says secret is not spelled out, and
 * a hidden one (`null`) has nothing to spell.
 */
export function changedUnderneathLine(
  saved: string | null,
  masked: boolean,
  then = "Save replaces that",
): string {
  const now = saved === "" ? " and is empty now" : masked || saved === null ? "" : ` to “${saved}”`;
  return `It was changed${now} while you were editing. ${then}.`;
}

/** The same in a review, whose Apply is the press that goes over it. */
export const overtakenLine = (
  removes: boolean,
  how: "changed" | "removed",
  now: string | null,
  masked: boolean,
): string =>
  how === "removed"
    ? "It was removed while you were editing. Apply adds it again."
    : changedUnderneathLine(now, masked, removes ? "Apply removes it" : "Apply replaces that");

/** Who a sentence is about: the shared vault, or the service by its hostname. */
function scopeName(scope: Pick<VaultScope, "hostname">): string {
  return scope.hostname ?? SHARED_NAME;
}

/**
 * A part of the vault by its own name, as its heading and every door to it say it: "Shared vault",
 * "bot vault", "Fen's vault" (the Mate's own). "Every app" alone read as a filter, not as the
 * place the values are kept (the owner, 2026-11-10).
 */
export function vaultName(scope: VaultPart, mateName: string | null): string {
  return scope.kind === "mate" ? mateVaultName(mateName) : appVaultName(scope.hostname);
}

/** Whom a part's values reach, where a vault is picked: "every app", "only bot", "only Fen". */
export function vaultReach(scope: VaultPart, mateName: string | null): string {
  if (scope.kind === "mate") return `only ${mateName ?? "this Mate"}`;
  return scope.hostname === null ? "every app" : `only ${scope.hostname}`;
}

/**
 * Who reads a part's values, said beside its name: "accessible to every app", "only bot can read",
 * "only Fen can read".
 */
export function vaultReaders(scope: VaultPart, mateName: string | null): string {
  return scope.kind !== "mate" && scope.hostname === null
    ? "accessible to every app"
    : `${vaultReach(scope, mateName)} can read`;
}

/** That the Mate alone reads a value of its own vault, as its row and its ask say it. */
export function mateOnlyWords(mateName: string | null): string {
  return `Only ${mateName ?? "this Mate"} reads it, no app does`;
}

/** One row of one scope, for what is in flight or refused there: the scope's id and the key. */
export function vaultRowKey(scopeId: string, key: string): string {
  return `${scopeId}:${key}`;
}

function sameScopeRef(a: VaultScopeRef, b: VaultScopeRef): boolean {
  return a.kind === "shared"
    ? b.kind === "shared"
    : b.kind === "service" && a.serviceId === b.serviceId;
}

function scopeOfRef(view: VaultView, scopeRef: VaultScopeRef): VaultScope | undefined {
  return view.scopes.find((scope) => sameScopeRef(scope.ref, scopeRef));
}

// ── keys ────────────────────────────────────────────────────────────────────

/** The words in a name that make a value sensitive by default; the person can still say no. */
const SENSITIVE_WORDS = [
  "SECRET",
  "TOKEN",
  "PASSWORD",
  "PASS",
  "KEY",
  "DSN",
  "PRIVATE",
  "CREDENTIAL",
] as const;

/** The first sensitive word the name holds (any case), or null. */
export function sensitiveWordIn(key: string): string | null {
  const upper = key.toUpperCase();
  return SENSITIVE_WORDS.find((word) => upper.includes(word)) ?? null;
}

/** Zerops' own rule for a variable's name (`projectEnvKeyInvalid` otherwise). */
export const VAULT_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const KEY_FORMAT_WORDS = "Letters, digits and _ only, not starting with a digit";

/**
 * Why a key cannot be added to a scope, or null: its format, a name the Mate keeps for itself
 * (`isVaultHidden`: that vault never lists one, so the value could be neither seen nor removed), a
 * value the scope already holds (Zerops compares keys case-insensitively), or — in a service — a
 * run entry of its deployed zerops.yml, which Zerops refuses (`userDataDuplicateKey`). An empty
 * key is no problem yet.
 */
export function keyProblem(key: string, scope: VaultScope): string | null {
  if (key === "") return null;
  if (!VAULT_KEY_PATTERN.test(key)) return KEY_FORMAT_WORDS;
  if (isVaultHidden(scope.kind, key)) return `${key} is a name Mate keeps for itself`;
  const upper = key.toUpperCase();
  const held = scope.values.find((value) => value.key.toUpperCase() === upper);
  if (held !== undefined) return `${held.key} already exists`;
  const entry = scope.reads.find((read) => read.key.toUpperCase() === upper);
  if (entry !== undefined) return `${scopeName(scope)}'s zerops.yml already sets ${entry.key}`;
  return null;
}

/** A key the add card has sent to a scope. */
export interface VaultAddSent {
  readonly key: string;
  readonly scopeId: string;
}

/**
 * Why the add card cannot save a key to a scope (`keyProblem`), or null — never for the key it has
 * sent there: the vault shows the card's own write before that write ends, which the card would
 * otherwise read as the key already being there.
 */
export function addKeyProblem(
  key: string,
  scope: VaultScope,
  sent: VaultAddSent | null,
): string | null {
  return sent?.key === key && sent.scopeId === scope.id ? null : keyProblem(key, scope);
}

/** 32 random bytes in base64url (43 characters), from the given source of randomness. */
export function generateVaultValue(
  fill: (target: Uint8Array<ArrayBuffer>) => Uint8Array = (target) =>
    crypto.getRandomValues(target),
): string {
  const bytes = fill(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

const NOTHING_READS_YET = "nothing reads it yet";

/** A managed service's hostname in a reference: Zerops writes it as it is. */
interface VaultReference {
  /** How its own service, or any service for Shared and managed values, reads it. */
  readonly own: string;
  /** How another service reads a service's own value; null for Shared and managed ones. */
  readonly other: string | null;
}

export function referenceFor(scope: VaultScope, key: string): VaultReference {
  if (scope.kind === "managed") return { own: ref(`${scope.hostname ?? ""}_${key}`), other: null };
  if (scope.hostname === null) return { own: ref(key), other: null };
  return { own: ref(key), other: ref(`${scope.hostname}_${key}`) };
}

// ── what is not live yet ────────────────────────────────────────────────────

interface VaultTarget {
  readonly scopeId: string;
  /** The row to open; null to show the scope (what a service reads is at its foot). */
  readonly valueId: string | null;
}

/** Where clicking a not-live item goes: the value it names, else the service whose yaml it is. */
export function notLiveTarget(view: VaultView, item: VaultNotLive): VaultTarget | null {
  switch (item.kind) {
    case "restart": {
      for (const scope of view.scopes) {
        const value = scope.values.find(
          (candidate) =>
            item.keys.includes(candidate.key) &&
            candidate.readers.some(
              (reader) => reader.serviceId === item.serviceId && reader.state === "restart",
            ),
        );
        if (value !== undefined) return { scopeId: scope.id, valueId: value.id };
      }
      return { scopeId: item.serviceId, valueId: null };
    }
    case "unread": {
      const scope = scopeOfRef(view, item.scope);
      if (scope === undefined) return null;
      const value = scope.values.find((candidate) => candidate.key === item.key);
      return { scopeId: scope.id, valueId: value?.id ?? null };
    }
    case "missing":
    case "self":
      return { scopeId: item.serviceId, valueId: null };
  }
}

/**
 * The Vault's one line about values its apps don't run yet: how many, and what makes them live:
 * the Mate with the next message, else a restart the person does, or the restarts already on
 * their way (`underway`). `null` when nothing waits on a
 * restart (a deploy-only fact is the open row's to say).
 */
export function notLiveLine(
  items: ReadonlyArray<VaultNotLive>,
  mateName: string | null,
  underway: Readonly<Record<string, Underway>>,
): {
  /** What is not live: "2 values aren't live yet". */
  readonly fact: string;
  /** What makes them live: the restarts on their way, the Mate's next message, or a restart. */
  readonly fix: string;
  readonly restarts: ReadonlyArray<{ readonly serviceId: string; readonly hostname: string }>;
  /** The first service `fix` names: a press on the line opens its value. */
  readonly opens: Parameters<typeof notLiveTarget>[1] | undefined;
} | null {
  const restarts = items.filter(
    (item): item is Extract<VaultNotLive, { kind: "restart" }> => item.kind === "restart",
  );
  if (restarts.length === 0) return null;
  const count = new Set(restarts.flatMap((item) => item.keys)).size;
  const waiting = restarts.filter((item) => !isUnderway(underway[item.serviceId]));
  const named = waiting.length === 0 ? restarts : waiting;
  const hosts = listWords(named.map((item) => item.hostname));
  const fact = oneOrMany(count, "1 value isn't live yet", `${count} values aren't live yet`);
  const fix =
    waiting.length === 0
      ? `Restarting ${hosts}…`
      : mateName === null
        ? `Restart ${hosts}`
        : `${mateName} restarts ${hosts} with your next message`;
  return {
    fact,
    fix,
    restarts: restarts.map(({ serviceId, hostname }) => ({ serviceId, hostname })),
    opens: named[0],
  };
}

export const RESTART_CONFIRM = (host: string) =>
  `${host} restarts now. Its containers restart one by one.`;

// ── what a write means ──────────────────────────────────────────────────────

const reads = (hosts: ReadonlyArray<string>) =>
  `${listWords(hosts)} ${oneOrMany(hosts.length, "reads", "read")} it`;

/**
 * The line under a saved row: who runs the previous value, or that nothing reads it yet. Nothing
 * for a value of the Mate's own vault, which waits on nothing.
 */
export function impactLine(impact: VaultImpact): string | null {
  if (impact.mateOnly === true) return null;
  if (impact.restart.length > 0) {
    return `${reads(impact.restart.map((service) => service.hostname))} · a restart applies it`;
  }
  return impact.unread ? NOTHING_READS_YET : null;
}

interface VaultReviewLine {
  readonly mark: "+" | "~" | "−";
  readonly key: string;
  readonly consequence: string;
  readonly state: "held" | "confirmed" | "ready";
}

const hostnames = (services: VaultRemoval["literal"]) =>
  services.map((service) => service.hostname);

function removalLine(removal: VaultRemoval, mateName: string | null): string {
  switch (removal.usage) {
    case "mate":
      return `only ${mateName ?? "this Mate"} reads it`;
    case "not-known":
      return VAULT_READERS_UNKNOWN;
    case "none":
      return "nothing reads it";
    case "apps": {
      const hosts = hostnames(removal.literal);
      return hosts.length > 0
        ? `${reads(hosts)} — ${oneOrMany(hosts.length, "it", "they")} would get its name instead of its value`
        : reads(hostnames([...removal.absent, ...removal.defaulted, ...removal.shared]));
    }
  }
}

/** One change of an edit as text, with what it means once applied. */
export function reviewLine(
  write: VaultWrite,
  review: {
    readonly impactOf: (write: VaultWrite) => VaultImpact;
    readonly removalOf: (id: string) => VaultRemoval;
    readonly mateName: string | null;
  },
  confirmed: ReadonlyMap<string, string | null>,
): VaultReviewLine {
  if (write.kind === "remove") {
    const removal = review.removalOf(write.id);
    return {
      mark: "−",
      key: write.key,
      consequence: removalLine(removal, review.mateName),
      state:
        removal.confirmation === "direct"
          ? "ready"
          : confirmed.get(write.id) === write.from
            ? "confirmed"
            : "held",
    };
  }
  const impact = review.impactOf(write);
  const hosts = hostnames(impact.restart);
  return {
    mark: write.kind === "add" ? "+" : "~",
    key: write.key,
    consequence:
      impact.mateOnly === true
        ? `only ${review.mateName ?? "this Mate"} reads it`
        : hosts.length > 0
          ? `${reads(hosts)} — restart ${listWords(hosts)}`
          : impact.unread
            ? NOTHING_READS_YET
            : VAULT_READERS_UNKNOWN,
    state: "ready",
  };
}

export const removalUsage = (removal: VaultRemoval, usedBy: string) =>
  removal.usage === "not-known" ? VAULT_READERS_UNKNOWN : usedBy;

export function removeAsk(key: string, removal: VaultRemoval, usedBy: string): ConfirmAsk | null {
  if (removal.confirmation === "direct") return null;
  const literal = hostnames(removal.literal);
  const absent = hostnames(removal.absent);
  const defaulted = hostnames(removal.defaulted);
  const shared = hostnames(removal.shared);
  const lines = [
    removal.usage === "apps" ? null : usedBy,
    literal.length === 0
      ? null
      : `${reads(literal)}. After the next restart ${oneOrMany(literal.length, "it gets", "they get")} only the text ${ref(key)}, so what needs the value stops working.`,
    absent.length === 0
      ? null
      : `${reads(absent)}. After the next restart ${oneOrMany(absent.length, "it", "they")} won't have it, so what needs the value stops working.`,
    defaulted.length === 0
      ? null
      : `${listWords(defaulted)} ${oneOrMany(defaulted.length, "uses its", "use their")} configured default for ${key} after the next restart.`,
    shared.length === 0
      ? null
      : `${listWords(shared)} ${oneOrMany(shared.length, "gets", "get")} the shared vault's ${key} after the next restart.`,
    removal.saved ? "The saved value can't be brought back." : null,
  ];
  return {
    title: `Remove ${key} for good?`,
    description: lines.filter((line) => line !== null).join("\n"),
    confirm: "Remove",
    tone: "destructive",
  };
}

/**
 * What a refused write says: the account's own sentence when it gave one, else words for the
 * platform's code. A name taken in the Mate's own vault is said in the vault's own words: the
 * account's sentence for it speaks of a service and its zerops.yml.
 */
export function refusalWords(
  errorCode: string | null,
  scope: VaultScope,
  key: string,
  reason: string | null,
  mateName: string | null,
): string {
  if (scope.kind === "mate" && errorCode === "userDataDuplicateKey")
    return `${key} is already taken in ${mateVaultName(mateName)}`;
  if (reason !== null && reason !== "") return reason;
  switch (errorCode) {
    case "projectEnvDuplicateKey":
      return `${key} already exists`;
    case "userDataDuplicateKey":
      return `${scopeName(scope)} already has ${key} in its values or zerops.yml`;
    case "projectEnvKeyInvalid":
      return KEY_FORMAT_WORDS;
    default:
      return "Zerops refused it";
  }
}
