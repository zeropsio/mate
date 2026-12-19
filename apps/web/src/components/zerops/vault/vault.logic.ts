/**
 * The vault panel's words and decisions, from the `vault` projection's view: what a scope is
 * called, which name a value is used as, what a row's second line says, what is not live and how
 * it becomes live, what a write would mean for the services that read it, and what the person may
 * type as a key. Pure: the panel draws what these answer.
 */
import {
  isVaultHidden,
  type VaultImpact,
  type VaultNotLive,
  type VaultScope,
  type VaultScopeRef,
  type VaultView,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** A run of words, some of them a name: a hostname is strong, a key is code. */
export interface VaultWordPart {
  readonly kind: "text" | "strong" | "code";
  readonly text: string;
}

const t = (text: string): VaultWordPart => ({ kind: "text", text });
const strong = (text: string): VaultWordPart => ({ kind: "strong", text });
const code = (text: string): VaultWordPart => ({ kind: "code", text });

/** "app", "app and api", "app, api and web". */
const ref = (name: string) => `\${${name}}`;

const SHARED_NAME = "Shared vault";

/** A part of the vault as its words need it: which part, and its app's hostname. */
export type VaultPart = Pick<VaultScope, "kind" | "hostname">;

/**
 * The Mate's own vault by the Mate's name, as the menu shows it: "Fen's vault". `null` where the
 * vault is drawn without its Mate known.
 */
export function mateVaultName(mateName: string | null): string {
  return `${crewPossessive(mateName ?? "This Mate")} vault`;
}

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
  if (scope.kind === "mate") return mateVaultName(mateName);
  return scope.hostname === null ? SHARED_NAME : `${scope.hostname} vault`;
}

/** What the apps' own vaults are called together, over them, where the shared one stands first. */
export const OWN_VAULTS_LABEL = "Each app's own";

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
 * the Mate with the next message, else a restart the person does. `null` when nothing waits on a
 * restart (a deploy-only fact is the open row's to say).
 */
export function notLiveLine(
  items: ReadonlyArray<VaultNotLive>,
  mateName: string | null,
): {
  readonly text: string;
  readonly restarts: ReadonlyArray<{ readonly serviceId: string; readonly hostname: string }>;
} | null {
  const restarts = items.filter(
    (item): item is Extract<VaultNotLive, { kind: "restart" }> => item.kind === "restart",
  );
  if (restarts.length === 0) return null;
  const count = new Set(restarts.flatMap((item) => item.keys)).size;
  const hosts = listWords(restarts.map((item) => item.hostname));
  const fact = oneOrMany(count, "1 value isn't live yet", `${count} values aren't live yet`);
  const fix =
    mateName === null ? `restart ${hosts}` : `${mateName} restarts ${hosts} with your next message`;
  return {
    text: `${fact} — ${fix}`,
    restarts: restarts.map(({ serviceId, hostname }) => ({ serviceId, hostname })),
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
  /** A removal that services still read: it needs the person's explicit yes. */
  readonly guarded: boolean;
}

/** One change of an edit as text, with what it means once applied. */
export function reviewLine(
  write: VaultWrite,
  impact: VaultImpact,
  mateName: string | null,
): VaultReviewLine {
  if (impact.mateOnly === true) {
    return {
      mark: write.kind === "remove" ? "−" : write.kind === "add" ? "+" : "~",
      key: write.key,
      consequence: `only ${mateName ?? "this Mate"} reads it`,
      guarded: false,
    };
  }
  if (write.kind === "remove") {
    const hosts = impact.literal.map((service) => service.hostname);
    return {
      mark: "−",
      key: write.key,
      consequence:
        hosts.length === 0
          ? "nothing reads it"
          : `${reads(hosts)} — ${oneOrMany(hosts.length, "it", "they")} would get the literal text`,
      guarded: hosts.length > 0,
    };
  }
  const hosts = impact.restart.map((service) => service.hostname);
  return {
    mark: write.kind === "add" ? "+" : "~",
    key: write.key,
    consequence:
      hosts.length > 0
        ? `${reads(hosts)} — restart ${listWords(hosts)}`
        : impact.unread
          ? NOTHING_READS_YET
          : "nothing reads it",
    guarded: false,
  };
}

/**
 * The guard a removal shows while services read the value, a sentence for each way they would
 * start after it: on the literal `${KEY}`, without it, or on Shared's value of that key.
 */
export function removeGuardWords(
  key: string,
  removal: {
    readonly literal: ReadonlyArray<string>;
    readonly absent: ReadonlyArray<string>;
    readonly shared: ReadonlyArray<string>;
  },
): ReadonlyArray<VaultWordPart> {
  const sentence = (
    hosts: ReadonlyArray<string>,
    verb: readonly [string, string],
    after: readonly [string, string],
    tail: ReadonlyArray<VaultWordPart>,
  ): ReadonlyArray<VaultWordPart> => {
    if (hosts.length === 0) return [];
    const many = hosts.length > 1 ? 1 : 0;
    return [
      ...hosts.flatMap((host, index) => {
        const joiner = index === 0 ? [] : index === hosts.length - 1 ? [t(" and ")] : [t(", ")];
        return [...joiner, strong(host)];
      }),
      t(` ${verb[many]} `),
      code(key),
      t(`. ${after[many]}`),
      ...tail,
    ];
  };
  const restart = ["After its next restart it", "After their next restart they"] as const;
  return [
    sentence(
      removal.literal,
      ["reads", "read"],
      [`${restart[0]}'d get the literal text `, `${restart[1]}'d get the literal text `],
      [code(ref(key)), t(".")],
    ),
    sentence(
      removal.absent,
      ["gets", "get"],
      [`${restart[0]} won't have it.`, `${restart[1]} won't have it.`],
      [],
    ),
    sentence(
      removal.shared,
      ["gets", "get"],
      [`${restart[0]} gets Shared's `, `${restart[1]} get Shared's `],
      [code(key), t(".")],
    ),
  ]
    .filter((part) => part.length > 0)
    .flatMap((part, index) => (index === 0 ? part : [t(" "), ...part]));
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
