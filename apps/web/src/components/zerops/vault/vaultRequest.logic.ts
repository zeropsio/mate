/**
 * A value the Mate asked the person for (`zerops_env action=request`): one only they have, typed
 * into the card and written straight to the vault — it never crosses the conversation, and it is
 * held nowhere but the field and the write. Whether it was given is read off the vault itself, so
 * a reload draws the card as it stands: the key in that vault, written since it was asked, is
 * given; a plain one with nothing in it never is, as the Vault shows it "Not set". In a stage or production any value there is: what runs may live by it (an encryption
 * key), so an ask only ever adds one, and a value is changed in Zerops by whoever may.
 */
import {
  VAULT_ASK_ACTIVITY_KIND,
  isMateOwned,
  isVaultHidden,
  vaultWrittenAt,
  type VaultAskActivityPayload,
  type VaultScope,
  type VaultScopeRef,
  type VaultValue,
  type VaultView,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { type SecretRecipe, readSecretRecipe, secretRecipeWords } from "./secretGenerate";
import { recipeBringsWith } from "./givenHere.logic";
import { mateOnlyWords, mateVaultName } from "./vault.logic";
import { holdsValue } from "~/zerops/vaultWords";
import { vaultUnreadWords, type ZeropsOperation } from "@t3tools/client-runtime/zerops/model";

import {
  type AskState,
  type AskWhere,
  NOT_NOW,
  answeredWords,
  notNowWords,
} from "../../ask/ask.logic";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

export interface VaultAsk {
  readonly key: string;
  /** What it is, in people's words ("Stripe secret key"); `null` from an older zcp. */
  readonly label: string | null;
  /**
   * Shared, or one service's own vault by its hostname — what the agent named. The Mate's own
   * vault is asked for as the service its container is (`vaultAskIsMates`).
   */
  readonly scope:
    | { readonly kind: "shared" }
    | { readonly kind: "service"; readonly hostname: string };
  readonly sensitive: boolean;
  /** One sentence for the person: what it is for and where to find it. */
  readonly reason: string | null;
  /** When it was asked: a write since then gives it. */
  readonly askedAt: string;
  /** When it was first asked, where that ask was still open: this call only repeats it. */
  readonly firstAskedAt?: string;
  /**
   * The application's stage or production it goes to (`zerops_propose_env secret=true`): written
   * with the person's own access to that project. Absent: the Mate's own vault.
   */
  readonly environment?: VaultAskEnvironment;
  /**
   * The running services the card restarts once it is saved, so they run the new value: the ones
   * zcp named for stage or production, and those the vault's references say read it.
   */
  readonly restart?: ReadonlyArray<VaultAskRestart>;
  /** A random secret's recipe (`secretGenerate.ts`): the card makes the value at the press. */
  readonly generate?: string;
}

/** The stage or production an ask's vault is in. */
interface VaultAskEnvironment {
  readonly kind: "stage" | "production";
  readonly projectId: string;
  /** As Mate's menu names it: "Production", a stage by its own name. */
  readonly name: string;
}

/** The ask an operation is: a request zcp took (`unasked` says why it did not); `null` otherwise. */
export function vaultAskOf(operation: ZeropsOperation): VaultAsk | null {
  const change = operation.envChange;
  const request = change?.request;
  if (operation.kind !== "env" || operation.phase !== "done") return null;
  if (change === undefined || change.action !== "request" || request === undefined) return null;
  if (request.unasked !== undefined) return null;
  if (change.scope === "service" && change.service === undefined) return null;
  return {
    key: request.key,
    label: request.label ?? null,
    scope:
      change.scope === "project" || change.service === undefined
        ? { kind: "shared" }
        : { kind: "service", hostname: change.service },
    sensitive: request.sensitive,
    reason: request.reason ?? null,
    askedAt: operation.anchorAt,
    ...(request.alreadyAsked === undefined ? {} : { firstAskedAt: request.alreadyAsked }),
    ...(request.environment === undefined ? {} : { environment: request.environment }),
    ...(request.restart === undefined || request.restart.length === 0
      ? {}
      : { restart: request.restart }),
    ...(request.generate === undefined ? {} : { generate: request.generate }),
  };
}

export type VaultAskState =
  /**
   * A name the Mate and zcp keep for themselves (`isVaultHidden`): the vault never lists one, so
   * a value saved under it could be neither seen nor removed. The card takes none.
   */
  | { readonly kind: "reserved" }
  /** The vault has not answered yet: nothing is known of the key. */
  | { readonly kind: "reading" }
  /** The service it names is not in the project. */
  | { readonly kind: "unplaced" }
  /** The vault could not be read, so what it holds of the key is not known: nothing is asked. */
  | { readonly kind: "unread" }
  /** Asked and not given: where it goes, and the value it replaces when the key is held. */
  | {
      readonly kind: "open";
      readonly ref: VaultScopeRef;
      readonly scope: VaultScope;
      readonly held: VaultValue | null;
      /** What reads the key there has a value now, its own or Shared's: left empty, it would lose it. */
      readonly hasValue: boolean;
    }
  /** The key is in that vault, written since it was asked; in a stage or production, whenever. */
  | { readonly kind: "filled"; readonly held: VaultValue; readonly since: boolean };

/** Where the asked value stands, read off the vault. */
export function vaultAskState(view: VaultView, ask: VaultAsk): VaultAskState {
  if (isMateOwned(ask.key)) return { kind: "reserved" };
  if (view.status === "unread") return { kind: "reading" };
  const scope = askScope(view, ask);
  // Refused or failed before it answered whole, it may hold the key.
  const unread = view.status === "failed" && !view.complete;
  if (scope === undefined)
    return { kind: view.complete ? "unplaced" : unread ? "unread" : "reading" };
  // In the Mate's own vault its container's own names are kept too.
  if (isVaultHidden(scope.kind, ask.key)) return { kind: "reserved" };
  const keyIn = (from: typeof scope | undefined) =>
    from?.values.find((value) => value.key.toUpperCase() === ask.key.toUpperCase()) ?? null;
  // A service of a stage or production reads its Shared variables too: one of its own over a Shared
  // one would change what it runs on.
  const own = keyIn(scope);
  const read = own ?? keyIn(view.scopes.find(({ id }) => id === "shared"));
  const held = ask.environment === undefined ? own : read;
  const written = held === null ? null : (held.changedAt ?? held.createdAt);
  const since = written !== null && Date.parse(written) >= Date.parse(ask.askedAt);
  if (holdsValue(held) && (since || ask.environment !== undefined)) {
    return { kind: "filled", held, since };
  }
  if (unread) return { kind: "unread" };
  return { kind: "open", ref: scope.ref, scope, held: own, hasValue: holdsValue(read) };
}

/**
 * The one write a put makes: an add, or an update of the value the vault holds under that key —
 * `sensitive` always sent (Zerops turns a value plain when an update leaves it out). Secret is
 * the person's word on the card (the agent's flag only pre-selects it), and a held secret stays
 * secret whatever is chosen. One left empty is only ever added: over a row that is there it is
 * null, for this read of it may be older than the value somebody gave it.
 */
export function vaultAskWrite(
  ask: VaultAsk,
  held: VaultValue | null,
  value: string,
  secret: boolean,
): Extract<VaultWrite, { kind: "add" | "update" }> | null {
  if (value === "" && held !== null) return null;
  return held === null
    ? { kind: "add", key: ask.key, value, sensitive: secret }
    : {
        kind: "update",
        id: held.id,
        key: ask.key,
        value,
        sensitive: held.sensitive || secret,
        from: vaultWrittenAt(held),
      };
}

/**
 * A name a Zerops credential goes by: a Zerops token or password (`ZEROPS_TOKEN`,
 * `ZEROPS_TOKEN_PROD`), or zcp's own sign-in to Zerops (`ZCP_API_KEY`). Only these are said to look
 * like a Zerops sign-in; a name the Mate keeps for itself is told apart (`reserved`).
 */
const ZEROPS_SIGN_IN =
  /(^|_)ZEROPS_(.*_)?(TOKEN|PASSWORD|SECRET|API_KEY)(_|$)|^ZCP_(.*_)?(TOKEN|API_KEY|PASSWORD|SECRET)$/u;

/** Whether a key is named like a Zerops credential: the card warns before it is given. */
function vaultAskLooksLikeZeropsSignIn(key: string): boolean {
  return ZEROPS_SIGN_IN.test(key.toUpperCase());
}

/** The scope an ask names, in a vault read. */
function askScope(view: VaultView, ask: VaultAsk): VaultScope | undefined {
  return view.scopes.find((candidate) =>
    ask.scope.kind === "shared"
      ? candidate.id === "shared"
      : candidate.hostname === ask.scope.hostname,
  );
}

/**
 * Whether an ask goes to the Mate's own vault: the service it names is the Mate's own container,
 * as the vault's parts say — never a hostname's spelling, never a word from the agent. Known as
 * soon as the project's services are, before any value is read.
 */
export function vaultAskIsMates(view: VaultView, ask: VaultAsk): boolean {
  return ask.environment === undefined && askScope(view, ask)?.kind === "mate";
}

const sameScope = (left: VaultAsk["scope"], right: VaultAskActivityPayload["scope"]): boolean =>
  left.kind === "shared"
    ? right.kind === "shared"
    : right.kind === "service" && right.hostname === left.hostname;

/** The value and vault an engine's record of an ask names. */
type VaultAskNames = Pick<VaultAskActivityPayload, "key" | "scope"> & {
  readonly environment?: { readonly projectId: string } | undefined;
  /** How the ask ended, once it has. */
  readonly answer?: { readonly at: number } | null | undefined;
};

/** The same vault: the same scope, in the same project (the Mate's own, or one stage or production). */
const sameVault = (left: Pick<VaultAsk, "scope" | "environment">, right: VaultAskNames): boolean =>
  sameScope(left.scope, right.scope) &&
  left.environment?.projectId === right.environment?.projectId;

/**
 * The engine's record of the ask a call made, of the records with when each was made: the first
 * ask of that key and vault recorded since the call began. Every ask is the engine's (zcp only
 * answers the call), so a call with none has no card: the record is where what the person said
 * lives. A call that repeats an ask this conversation holds open has none either: the first call's
 * card stands for both, and a record made later is a later call's.
 */
function recordOfAsk<R extends VaultAskNames>(
  ask: VaultAsk,
  records: Iterable<{ readonly at: string; readonly record: R }>,
): R | null {
  const since = Date.parse(ask.askedAt);
  const first = ask.firstAskedAt === undefined ? since : Date.parse(ask.firstAskedAt);
  let found: { readonly at: number; readonly record: R } | null = null;
  for (const { at: madeAt, record } of records) {
    const at = Date.parse(madeAt);
    if (record.key !== ask.key || !sameVault(ask, record)) continue;
    const over = record.answer != null && record.answer.at < since;
    if (at >= first && at < since && !over) return null;
    if (at < since) continue;
    if (found === null || at < found.at) found = { at, record };
  }
  return found?.record ?? null;
}

/** The engine's records of the thread's vault asks, with when each was made. */
function* vaultAskRecords(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
): Generator<{ readonly at: string; readonly record: VaultAskActivityPayload }> {
  for (const activity of activities ?? []) {
    if (activity.kind !== VAULT_ASK_ACTIVITY_KIND) continue;
    yield { at: activity.createdAt, record: activity.payload as VaultAskActivityPayload };
  }
}

/** The engine's record of the ask a call made (`recordOfAsk`). */
export function engineVaultAskFor(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
  ask: VaultAsk,
): VaultAskActivityPayload | null {
  return recordOfAsk(ask, vaultAskRecords(activities));
}

// ---------------------------------------------------------------------------
// The ask's card, and its answer in the run that asked
// ---------------------------------------------------------------------------

/** What the value is, as people name it: the agent's label, else its key. */
export function vaultAskLabel(ask: Pick<VaultAsk, "key" | "label">): string {
  return ask.label ?? ask.key;
}

/**
 * The value as its card's title names it: in the application's stage or production by its key,
 * which is the name the person finds there, else in people's words (`vaultAskLabel`).
 */
export function vaultAskName(ask: Pick<VaultAsk, "environment" | "key" | "label">): string {
  return ask.environment === undefined ? vaultAskLabel(ask) : ask.key;
}

/** What asks for the value, by its name: an agent's "Your shop's address" goes on in lower case. */
export function vaultAskTitle(name: string): string {
  return `Add ${name.replace(/^(?:Your|Our|My|The|An?|Who|What|Where|When|Which|How|Why) /, (word) => word.toLowerCase())}`;
}

/** The one warning that matters: a Zerops sign-in is never the Mate's to have. */
function vaultAskWarning(ask: Pick<VaultAsk, "key">, mateName: string): string | null {
  return vaultAskLooksLikeZeropsSignIn(ask.key)
    ? `Looks like a Zerops sign-in. ${mateName} never needs yours.`
    : null;
}

/** A service the result row offers to restart, so it runs the new value. */
export interface VaultAskRestart {
  readonly serviceId: string;
  readonly hostname: string;
}

/** What an answered ask still needs, in the run that asked: the apps to restart for its value. */
interface VaultAskResultRow {
  readonly title: string;
  readonly restart: ReadonlyArray<VaultAskRestart>;
}

/**
 * The run's row for an answered ask, off the engine's record and the vault: only what the ask's
 * own card does not say (a state is said once) — an app that runs the value it started with, to
 * restart. A Shared value reaches every app by its name, so one no entry of an app names is offered
 * only where that app started while the vault held it: started before, the app runs what was built
 * before the ask, and the change that uses the value starts it again.
 * Nothing for a value no app needs restarting for, for Not now, or while still asked.
 */
export function vaultAskResult(
  ask: VaultAsk,
  engine: VaultAskActivityPayload["state"],
  view: VaultView,
): VaultAskResultRow | null {
  // A value for stage or production restarts its readers from its own card, and `view` is the
  // Mate's own vault.
  if (ask.environment !== undefined) return null;
  if (engine !== "saved" || view.status === "unread") return null;
  const scope = askScope(view, ask);
  const held = scope?.values.find((value) => value.key === ask.key);
  const mayRead = (serviceId: string, via: ReadonlyArray<string>) => {
    if (ask.scope.kind === "service") return true;
    const service = view.scopes.find((each) => each.id === serviceId);
    if (service === undefined) return false;
    const heldAt = held?.createdAt ?? null;
    return (
      service.reads.some((entry) => via.includes(entry.key)) ||
      (service.startedAt !== null &&
        heldAt !== null &&
        Date.parse(service.startedAt) >= Date.parse(heldAt))
    );
  };
  const restart = (held?.readers ?? [])
    .filter(({ state, serviceId, via }) => state === "restart" && mayRead(serviceId, via))
    .map(({ serviceId, hostname }) => ({ serviceId, hostname }));
  return restart.length === 0 ? null : { title: vaultAskLabel(ask), restart };
}

/** The restart a result row offers, in words: how many apps, never their service names. */
export function vaultAskRestartWords(restart: ReadonlyArray<VaultAskRestart>): string {
  return oneOrMany(
    restart.length,
    "restart the app that reads it to use it",
    `restart the ${String(restart.length)} apps that read it to use it`,
  );
}

// ---------------------------------------------------------------------------
// The card in the conversation
// ---------------------------------------------------------------------------

/**
 * A press on the card that is still under way in this tab: what was pressed — Save (the value typed
 * or made on the card), the value given in the Vault since it was asked (Use that one, Restart …),
 * Leave empty, Not now — and the step it is on: the vault write, the services that read the value restarting,
 * the Mate being told.
 */
export interface VaultAskPress {
  readonly pressed: "save" | "useGiven" | "leaveEmpty" | "notNow";
  readonly step: "write" | "restart" | "tell";
}

/**
 * Whether the vault holds the value the Mate asked for, as the card offers it: the key
 * there (`vaultAskState`), and not by this tab's own Save still under way — that press's write is the
 * one the vault now reads, so the card keeps what it was pressed from until the record says saved.
 */
const givenThere = (
  vault: VaultAskState,
  pending: VaultAskPress | null,
): Extract<VaultAskState, { kind: "filled" }> | null =>
  vault.kind === "filled" && pending?.pressed !== "save" ? vault : null;

/**
 * The value was there before the ask, and the Mate's server closed it. A value written since is
 * often this card's own Save, which the Mate can read in the vault before the browser tells it.
 */
const foundThere = (record: VaultAskSource["record"], vault: VaultAskState): boolean =>
  record.answer?.there === true && !(vault.kind === "filled" && vault.since);

/** Whether the vault holds what was saved hidden, as the vault says it and not as it was asked for. */
const hiddenWords = (vault: VaultAskState): string =>
  (vault.kind === "open" || vault.kind === "filled") && vault.held?.sensitive === true
    ? " · hidden"
    : "";

/** The person left it empty for good, which settles the ask: not a "Not now". */
const leftEmptyState = (
  { ask, mateName }: VaultAskSource,
  place: string,
  by: string | null,
  at: string | null,
): AskState => ({
  kind: "done",
  words: answeredWords(LEFT_EMPTY, by, at),
  told: `${mateName} hears: ${ask.key} stays empty in ${place}`,
});

/** Main's recipe gives it now, so nobody is asked; it is not there before the release or Update. */
const recipeGivesState = (
  { ask, mateName }: VaultAskSource,
  environment: VaultAskEnvironment,
  at: string | null,
): AskState => {
  const brings = recipeBringsWith(environment);
  return {
    kind: "done",
    words: answeredWords(`Comes with ${brings}`, null, at),
    told: `${mateName} hears: a merged change gives ${ask.key}, and it isn't in ${environment.name} until ${brings}`,
  };
};

/** The working line of a press under way, in the words of where the value goes. */
function pressWorking(
  pending: VaultAskPress,
  saving: string,
  restarting: string | null,
  mateName: string,
): AskState {
  if (pending.pressed === "notNow") return { kind: "working", words: NOT_NOW, pressed: "notNow" };
  const words =
    pending.step === "write"
      ? pending.pressed === "leaveEmpty"
        ? "Leaving it empty…"
        : saving
      : pending.step === "restart" && restarting !== null
        ? `Restarting ${restarting}…`
        : `Telling ${mateName}…`;
  return { kind: "working", words, pressed: "main" };
}

/**
 * What the card reads. What the person said lives in the engine's record (`record`: saved or
 * declined, who and when) and whether the key is there in the vault (`vault`), so a reload or
 * another device draws the same card. This tab adds only operations: a press still under way and
 * how the last one was refused — never an answer.
 */
export interface VaultAskSource {
  readonly ask: VaultAsk;
  readonly mateName: string;
  readonly record: Pick<VaultAskActivityPayload, "state" | "answer">;
  readonly vault: VaultAskState;
  /** The value goes to the Mate's own vault, which only the Mate reads (`vaultAskIsMates`). */
  readonly matesOwn: boolean;
  readonly pending: VaultAskPress | null;
  readonly refusal: string | null;
  /** A person's name by their Zerops user id. */
  readonly nameOf: (subject: string) => string | undefined;
  /** When the person answered, as its told line says it (`useAnsweredAt`). */
  readonly clock: (atMs: number) => string;
  /**
   * Why this person cannot give a value for stage or production (they cannot change that project);
   * `null` where they can, or while it is not known.
   */
  readonly readOnly?: string | null;
}

export interface VaultAskView {
  readonly state: AskState;
  readonly where: AskWhere;
  readonly title: string;
  readonly why: string | null;
  /**
   * The field to type the value into (`ready` once the vault says where it goes), the value given
   * in the Vault since it was asked, or nothing.
   */
  readonly body:
    | { readonly kind: "field"; readonly ready: boolean }
    | { readonly kind: "given"; readonly words: string }
    | { readonly kind: "none" };
  /** The main press, which a failure's Try again repeats; `null` offers Not now alone. */
  readonly main: { readonly label: string; readonly does: "save" | "useGiven" } | null;
  /** The value may be left empty for good; never in the Mate's own vault, whose value it asked to use itself. */
  readonly mayLeaveEmpty: boolean;
  readonly warning: string | null;
  /**
   * The quiet line while it waits for a value: that it goes to the vault and not the chat, and for
   * the Mate's own vault that only the Mate reads it.
   */
  readonly note: string;
  /** A value for stage or production: always kept hidden, and offered generated. */
  readonly elsewhere: boolean;
  /**
   * A random secret the card makes at the press, in place of the field until the person chooses
   * their own value: what it makes in words, the press that adds it, and how to make it.
   */
  readonly made: {
    readonly words: string;
    readonly label: string;
    readonly recipe: SecretRecipe;
  } | null;
}

/** Declined for good: the code works without it. */
export const LEAVE_EMPTY = "Leave empty";
const LEFT_EMPTY = "Left empty";

const SAVE = { label: "Save to vault", does: "save" } as const;
const USE_GIVEN = { label: "Use that one", does: "useGiven" } as const;

/**
 * The card an ask draws, from its sources: the engine's record first (saved, declined, closed),
 * then this tab's press under way and its refusal, then the vault — given since it was asked, a
 * name it would hide, a service it no longer has, or open to take the value.
 */
export function vaultAskView(source: VaultAskSource): VaultAskView {
  if (source.ask.environment !== undefined)
    return environmentAskView(source, source.ask.environment);
  const { ask, mateName, record, vault, matesOwn } = source;
  const shared = ask.scope.kind === "shared";
  // The Mate's own vault is the Mate's by name: its container's hostname is never said.
  const host = ask.scope.kind === "service" && !matesOwn ? ask.scope.hostname : null;
  // Each vault by its one name: "{Mate}'s vault" is the Mate's own, so Shared is never called it.
  const vaultName = matesOwn
    ? mateVaultName(mateName)
    : host === null
      ? "the Shared vault"
      : `${host}'s vault`;
  const frame = {
    where: { scope: "mate", detail: matesOwn ? `only ${mateName}` : (host ?? "every app") },
    // In people's words ("Add Stripe secret key to the Shared vault"), never its variable's name.
    title: `${vaultAskTitle(vaultAskLabel(ask))} to ${vaultName}`,
    why: ask.reason,
    warning: vaultAskWarning(ask, mateName),
    note: matesOwn
      ? `${mateOnlyWords(mateName)} · goes to the vault, not the chat`
      : "Goes to the vault, not the chat",
    elsewhere: false,
    // Asked for a new value over one that stands, it would erase that one.
    mayLeaveEmpty: !matesOwn && !(vault.kind === "open" && vault.hasValue),
    made: null,
  } as const;
  // Answered, it names the value and no longer orders it.
  const answered = { ...frame, title: vaultAskLabel(ask) };
  const none = { kind: "none" } as const;
  const by =
    record.answer?.by.kind === "person" ? (source.nameOf(record.answer.by.subject) ?? null) : null;
  const hidden = hiddenWords(vault);
  const restart = (ask.restart ?? []).map((service) => service.hostname);
  const restarting = restart.length === 0 ? null : listWords(restart);

  if (record.state === "saved") {
    const unrestarted = record.answer?.notRestarted;
    const found = foundThere(record, vault);
    const fact = [
      `${found ? "Already in" : "In"} ${vaultName}${hidden}`,
      unrestarted === undefined ? null : `${unrestarted} didn't restart`,
    ];
    const at = record.answer === null ? null : source.clock(record.answer.at);
    return {
      ...answered,
      state: {
        kind: "done",
        words: answeredWords(fact.filter((part) => part !== null).join(" · "), by, at),
        told: `${mateName} hears: ${ask.key} is ${found ? "already set" : "saved"} ${matesOwn ? "in its own vault" : `for ${shared ? "every app" : host}`}${unrestarted === undefined ? "" : `, and ${unrestarted} didn't restart`}`,
      },
      body: none,
      main: null,
    };
  }
  if (record.state === "declined") {
    const at = record.answer === null ? null : source.clock(record.answer.at);
    return {
      ...answered,
      state:
        record.answer?.empty === true
          ? leftEmptyState(source, vaultName, by, at)
          : { kind: "notNow", words: notNowWords(by, at) },
      body: none,
      main: null,
    };
  }
  if (record.state === "closed") {
    const words = `${mateName} isn't waiting on this any more.`;
    return { ...answered, state: { kind: "replaced", words }, body: none, main: null };
  }

  const settledInVault =
    vault.kind === "reserved" || vault.kind === "unplaced" || vault.kind === "unread";
  const given = givenThere(vault, source.pending);
  const body: VaultAskView["body"] =
    given !== null
      ? { kind: "given", words: `Added in the Vault since ${mateName} asked${hidden}` }
      : settledInVault
        ? none
        : { kind: "field", ready: vault.kind === "open" };
  const main =
    given !== null
      ? restarting === null
        ? USE_GIVEN
        : { label: `Restart ${restarting}`, does: "useGiven" as const }
      : settledInVault
        ? null
        : restarting === null
          ? SAVE
          : { label: `Save and restart ${restarting}`, does: "save" as const };
  const open = { ...frame, body, main };

  if (source.pending !== null) {
    const working = pressWorking(source.pending, "Saving to vault…", restarting, mateName);
    return { ...open, state: working };
  }
  if (source.refusal !== null) return { ...open, state: { kind: "failed", words: source.refusal } };
  if (vault.kind === "reserved") {
    const words = `${ask.key} is a name ${mateName} keeps for itself, so the vault won't list it.`;
    return { ...open, state: { kind: "failed", words } };
  }
  if (vault.kind === "unplaced") {
    const words = `${host ?? "This vault"} isn't in this project any more.`;
    return { ...open, state: { kind: "failed", words } };
  }
  if (vault.kind === "unread") {
    const place = matesOwn ? mateName : (host ?? "The project");
    return { ...open, state: { kind: "failed", words: `${vaultUnreadWords(place)}.` } };
  }
  return { ...open, state: { kind: "waiting" } };
}

/**
 * The card for a secret asked for in the application's stage or production: titled by its name
 * ("Add AUTH_SECRET"), its chip the environment (Production in the risk colour), written hidden with
 * the person's own access to that project, then the services that read it restarted — the one
 * press says which ("Save and restart api"). A value written there since it was asked restarts
 * them and tells the Mate. Only someone who can change that project gives it.
 */
function environmentAskView(
  source: VaultAskSource,
  environment: VaultAskEnvironment,
): VaultAskView {
  const { ask, mateName, record, vault } = source;
  const host = ask.scope.kind === "service" ? ask.scope.hostname : null;
  const restart = (ask.restart ?? []).map((service) => service.hostname);
  const restarting = restart.length === 0 ? null : listWords(restart);
  const frame = {
    where: { scope: environment.kind, detail: host ?? "every app" },
    title: vaultAskTitle(vaultAskName(ask)),
    why: ask.reason,
    warning: vaultAskWarning(ask, mateName),
    note: `Goes to ${environment.name}, not the chat`,
    elsewhere: true,
    mayLeaveEmpty: true,
    made: null,
  } as const;
  // Answered, it names the value and no longer orders it.
  const answered = { ...frame, title: vaultAskName(ask) };
  const none = { kind: "none" } as const;
  const by =
    record.answer?.by.kind === "person" ? (source.nameOf(record.answer.by.subject) ?? null) : null;

  if (record.state === "saved") {
    const unrestarted = record.answer?.notRestarted;
    const found = foundThere(record, vault);
    // Its chip already names the environment and whom the value reaches.
    const fact = [
      `${found ? "Already set" : "Saved"}${hiddenWords(vault)}`,
      unrestarted === undefined ? null : `${unrestarted} didn't restart`,
    ];
    const at = record.answer === null ? null : source.clock(record.answer.at);
    return {
      ...answered,
      state: {
        kind: "done",
        words: answeredWords(fact.filter((part) => part !== null).join(" · "), by, at),
        told: `${mateName} hears: ${ask.key} is ${found ? "already set" : "saved"} in ${environment.name}${unrestarted === undefined ? "" : `, and ${unrestarted} didn't restart`}`,
      },
      body: none,
      main: null,
    };
  }
  if (record.state === "declined") {
    const at = record.answer === null ? null : source.clock(record.answer.at);
    return {
      ...answered,
      state:
        record.answer?.empty === true
          ? leftEmptyState(source, environment.name, by, at)
          : record.answer?.recipe === true
            ? recipeGivesState(source, environment, at)
            : { kind: "notNow", words: notNowWords(by, at) },
      body: none,
      main: null,
    };
  }
  if (record.state === "closed") {
    const words = `${mateName} isn't waiting on this any more.`;
    return { ...answered, state: { kind: "replaced", words }, body: none, main: null };
  }

  const settledInVault =
    vault.kind === "reserved" || vault.kind === "unplaced" || vault.kind === "unread";
  const given = givenThere(vault, source.pending);
  const body: VaultAskView["body"] =
    given !== null
      ? {
          kind: "given",
          words: given.since
            ? `Added in ${environment.name} since ${mateName} asked`
            : `Already in ${environment.name}`,
        }
      : settledInVault
        ? none
        : { kind: "field", ready: vault.kind === "open" };
  const main: VaultAskView["main"] =
    given !== null
      ? { label: restarting === null ? "Use that one" : `Restart ${restarting}`, does: "useGiven" }
      : settledInVault
        ? null
        : {
            label:
              restarting === null
                ? `Save to ${environment.name}`
                : `Save and restart ${restarting}`,
            does: "save",
          };
  const recipe = readSecretRecipe(ask.generate);
  const made =
    recipe === null || body.kind !== "field"
      ? null
      : {
          words: secretRecipeWords(recipe),
          label: restarting === null ? `Add ${ask.key}` : `Add and restart ${restarting}`,
          recipe,
        };
  const open = { ...frame, body, main, made };

  if (source.pending !== null) {
    const saving = `Saving to ${environment.name}…`;
    return { ...open, state: pressWorking(source.pending, saving, restarting, mateName) };
  }
  if (source.refusal !== null) return { ...open, state: { kind: "failed", words: source.refusal } };
  if (vault.kind === "reserved") {
    const words = `${ask.key} is a name ${mateName} keeps for itself, so the vault won't list it.`;
    return { ...open, state: { kind: "failed", words } };
  }
  if (vault.kind === "unplaced") {
    const words = `${host ?? "That service"} isn't in ${environment.name} any more.`;
    return { ...open, state: { kind: "failed", words } };
  }
  if (source.readOnly !== undefined && source.readOnly !== null) {
    return {
      ...open,
      body: none,
      main: null,
      made: null,
      state: { kind: "othersToAnswer", words: source.readOnly },
    };
  }
  if (vault.kind === "unread") {
    const words = `${vaultUnreadWords(environment.name)}.`;
    return { ...open, state: { kind: "failed", words } };
  }
  return { ...open, state: { kind: "waiting" } };
}
