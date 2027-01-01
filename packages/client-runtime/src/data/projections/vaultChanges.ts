/**
 * What a vault write means for the services that read the value, read off the view at once, and
 * the changes since a moment as the note a Mate's agent hears at its next turn: keys, scopes,
 * plain or sensitive, and what each needs to be live — never a value.
 *
 * @module data/projections/vaultChanges
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type {
  VaultChange,
  VaultImpact,
  VaultReader,
  VaultRestarts,
  VaultScope,
  VaultScopeRef,
  VaultValue,
  VaultView,
  VaultWrite,
} from "./vaultModel.ts";
import { readersOf, valueIdOf, type RefWorld } from "./vaultReferences.ts";

type ServiceName = VaultImpact["restart"][number];

const sameScope = (left: VaultScopeRef, right: VaultScopeRef) =>
  left.kind === "shared"
    ? right.kind === "shared"
    : right.kind === "service" && left.serviceId === right.serviceId;

const scopeIn = (view: VaultView, ref: VaultScopeRef): VaultScope | undefined =>
  view.scopes.find((scope) => sameScope(scope.ref, ref));

const nameOf = ({ serviceId, hostname }: ServiceName): ServiceName => ({ serviceId, hostname });

/** Services once each, by hostname. */
function servicesOf(list: ReadonlyArray<ServiceName>): ReadonlyArray<ServiceName> {
  const byId = new Map(list.map((service) => [service.serviceId, nameOf(service)]));
  return [...byId.values()].sort((left, right) => left.hostname.localeCompare(right.hostname));
}

/**
 * A write to the Mate's own vault: the Mate alone reads the value, from its container's own
 * environment within seconds of the write. No service reads it, so nothing restarts for it,
 * nothing is unread and nothing gets literal text.
 */
const MATE_ONLY: VaultImpact = { restart: [], unread: false, literal: [], mateOnly: true };

const isMates = (view: VaultView, ref: VaultScopeRef) => scopeIn(view, ref)?.kind === "mate";

/**
 * The names each service gets as literal text, by its id, each by where it was looked up, and
 * whether it names itself.
 */
type Literals = ReadonlyMap<string, { readonly name: string; readonly itself: boolean }>;
type OnText = ReadonlyMap<string, Literals>;

/** An impact read off a view: where it was not whole, it claims no absence. */
function asRead(view: VaultView, impact: VaultImpact, onText: OnText): VaultImpact {
  if (!view.complete) return { ...impact, unread: false, partial: true };
  const blocked = impact.restart.flatMap((service) => {
    const names = onText.get(service.serviceId);
    if (names === undefined) return [];
    const named = (itself: boolean) =>
      [
        ...new Set(
          [...names.values()].flatMap((each) => (each.itself === itself ? [each.name] : [])),
        ),
      ].sort();
    return [{ ...service, missing: named(false), itself: named(true) }];
  });
  return blocked.length === 0 ? impact : { ...impact, blocked };
}

const heldImpact = (readers: ReadonlyArray<VaultReader>): VaultImpact => ({
  restart: servicesOf(readers.filter((reader) => reader.state !== "live")),
  unread: readers.length === 0,
  literal: [],
});

type ScopedWrite = { readonly scope: VaultScopeRef; readonly write: VaultWrite };

const EMPTY_WORLD: RefWorld = { shared: new Map(), sharedSystem: new Set(), services: [] };

function readersAfter(view: VaultView, writes: ReadonlyArray<ScopedWrite>) {
  const valuesOf = (scope: VaultScopeRef, held: RefWorld["shared"]) => {
    if (!writes.some((each) => sameScope(scope, each.scope))) return held;
    const values = new Map(held);
    for (const { scope: ref, write } of writes) {
      if (!sameScope(scope, ref)) continue;
      if (write.kind === "remove") values.delete(write.key);
      else values.set(write.key, write.sensitive ? null : write.value);
    }
    return values;
  };
  const { world = EMPTY_WORLD } = view;
  const onText = new Map<string, Literals>();
  const readers = readersOf(
    {
      ...world,
      shared: valuesOf({ kind: "shared" }, world.shared),
      services: world.services.map((service) => ({
        ...service,
        own: valuesOf(serviceRef(service.serviceId), service.own),
      })),
    },
    view.complete
      ? (serviceId, name, itself, at) =>
          onText.set(
            serviceId,
            new Map(onText.get(serviceId)).set(`${at}\u0000${name}`, { name, itself }),
          )
      : undefined,
  );
  return { readers, onText };
}

/** What a write to one vault means for the services that read the value. */
export function vaultImpact(view: VaultView, ref: VaultScopeRef, write: VaultWrite): VaultImpact {
  if (isMates(view, ref)) return MATE_ONLY;
  const { readers, onText } = readersAfter(view, [{ scope: ref, write }]);
  return asRead(view, impactOn(view, ref, write, readers), onText);
}

function impactOn(
  view: VaultView,
  ref: VaultScopeRef,
  write: VaultWrite,
  projected: ReturnType<typeof readersOf>,
): VaultImpact {
  const scope = scopeIn(view, ref);
  const held: VaultValue | undefined =
    write.kind === "add"
      ? scope?.values.find((each) => each.key === write.key)
      : scope?.values.find((each) => each.id === write.id);
  if (write.kind === "add" && held === undefined) {
    const restart = readersToRestart(view, ref, write, true, projected);
    return { restart, unread: restart.length === 0, literal: [] };
  }
  const readers = held?.readers ?? [];
  if (write.kind !== "remove")
    return { restart: servicesOf(readers), unread: readers.length === 0, literal: [] };
  const { shared, defaulted, literal, absent } = afterRemoval(view, ref, write.key, readers);
  return {
    restart: servicesOf(shared),
    unread: readers.length === 0,
    literal: servicesOf(literal),
    ...(absent.length > 0 ? { absent: servicesOf(absent) } : {}),
    ...(defaulted.length > 0 ? { defaulted: servicesOf(defaulted) } : {}),
  };
}

/** Whether a run entry of a runtime is one of its zerops.yml entries (not a name it has by itself). */
const isEntryOf = (scope: VaultScope | undefined, key: string) =>
  scope?.reads.some((entry) => entry.key === key) ?? false;

/** Whether a reader reads a value through one of its zerops.yml entries, not only by its name. */
const throughEntry = (view: VaultView, reader: Pick<VaultReader, "serviceId" | "via">) =>
  reader.via.some((key) => isEntryOf(scopeIn(view, serviceRef(reader.serviceId)), key));

/**
 * What each reader of a value starts with once it is removed: a service's own value gives way to
 * Shared's of that key for the service itself; a reader through its entries gets their default
 * where every reference states one, else the literal text (a vault not read whole may hide such a
 * reference); one that has it only by its name goes without it.
 */
function afterRemoval(
  view: VaultView,
  ref: VaultScopeRef,
  key: string,
  readers: ReadonlyArray<VaultReader>,
) {
  const fallsBack =
    ref.kind === "service" &&
    (scopeIn(view, { kind: "shared" })?.values.some((each) => each.key === key) ?? false);
  const after = {
    shared: [] as VaultReader[],
    defaulted: [] as VaultReader[],
    literal: [] as VaultReader[],
    absent: [] as VaultReader[],
  };
  for (const reader of readers)
    if (fallsBack && reader.serviceId === ref.serviceId) after.shared.push(reader);
    else if (!throughEntry(view, reader)) after.absent.push(reader);
    else if (view.complete && reader.defaulted === true) after.defaulted.push(reader);
    else after.literal.push(reader);
  return after;
}

/**
 * The runtimes a write to `ref` restarts: every one that has the value, the same the vault says run
 * it — those whose zerops.yml entries reference it and, with `byName`, those that have it by its
 * own name, as the platform hands a Shared value to every service and a service's own to that
 * service, unless an entry, or the service's own value over Shared, of that name shadows it. A
 * removal restarts no reader that references it through an entry — it would start on the literal
 * `${KEY}` — unless its references state a default or its own value gives way to Shared's of that
 * key. A write to the Mate's own vault restarts nothing.
 */
function readersToRestart(
  view: VaultView,
  ref: VaultScopeRef,
  write: VaultWrite,
  byName: boolean,
  projected: ReturnType<typeof readersOf>,
): ReadonlyArray<ServiceName> {
  const scope = scopeIn(view, ref);
  const held =
    write.kind === "add"
      ? scope?.values.find((each) => each.key === write.key)
      : scope?.values.find((each) => each.id === write.id);
  if (write.kind !== "remove") {
    const readers = held?.readers ?? projected.get(valueIdOf(ref, write.key)) ?? [];
    return servicesOf(readers.filter((reader) => byName || throughEntry(view, reader)));
  }
  if (held === undefined) return [];
  const { shared, defaulted, absent } = afterRemoval(view, ref, held.key, held.readers);
  return servicesOf([...shared, ...defaulted, ...(byName ? absent : [])]);
}

const serviceRef = (serviceId: string): VaultScopeRef => ({ kind: "service", serviceId });

const removal = Symbol();
const ASK = { confirmation: "ask", [removal]: "ask" } as const;
const DIRECT = { confirmation: "direct", [removal]: "direct" } as const;

/** Only an empty value that no app reads can go without confirmation. */
export type VaultRemoval = (typeof ASK | typeof DIRECT) & {
  readonly saved: boolean;
  readonly usage: "mate" | "apps" | "none" | "not-known";
  readonly literal: ReadonlyArray<ServiceName>;
  readonly defaulted: ReadonlyArray<ServiceName>;
  readonly absent: ReadonlyArray<ServiceName>;
  readonly shared: ReadonlyArray<ServiceName>;
};

const CONFIRM = {
  saved: { mate: ASK, apps: ASK, none: ASK, "not-known": ASK },
  empty: { mate: DIRECT, apps: ASK, none: DIRECT, "not-known": ASK },
} as const;

export function vaultRemoval(view: VaultView, ref: VaultScopeRef, valueId: string): VaultRemoval {
  const scope = scopeIn(view, ref);
  const held = scope?.values.find((each) => each.id === valueId);
  const saved = held !== undefined && (held.sensitive || (held.value ?? "") !== "");
  const usage =
    held === undefined
      ? "not-known"
      : scope?.kind === "mate"
        ? "mate"
        : held.readers.length > 0
          ? "apps"
          : view.complete
            ? "none"
            : "not-known";
  const answer: VaultRemoval = {
    ...CONFIRM[saved ? "saved" : "empty"][usage],
    usage,
    saved,
    literal: [],
    defaulted: [],
    absent: [],
    shared: [],
  };
  if (held === undefined || usage !== "apps") return answer;
  const { shared, defaulted, literal, absent } = afterRemoval(view, ref, held.key, held.readers);
  return {
    ...answer,
    literal: servicesOf(literal),
    defaulted: servicesOf(defaulted),
    absent: servicesOf(absent),
    shared: servicesOf(shared),
  };
}

/**
 * What restarts after writes to one project's vault, read off the view before them: each service
 * that reads a written value once, however many changed — a running one restarts; one that runs
 * nothing, or one the view does not know, is named instead; one whose deploy is under way starts
 * with it — plus the services a caller names (the Mate's own list for a stage or production
 * value), held to the same. A service these writes leave on literal text restarts for no other
 * write and by no name: it runs the value it has. One that named a value nobody set before them
 * restarts as any other: an optional value left unset holds back no save. `byName` false (the Mate's own project, where a restart stops the
 * agent's dev servers) restarts only the services whose entries reference what changed.
 */
export function vaultRestarts(
  view: VaultView,
  writes: ReadonlyArray<ScopedWrite>,
  named: ReadonlyArray<ServiceName> = [],
  options: { readonly byName?: boolean } = {},
): VaultRestarts {
  const byName = options.byName ?? true;
  const { readers: projected, onText: literals } = readersAfter(view, writes);
  const { onText: before } = readersAfter(view, []);
  const onText = new Set(
    [...literals].flatMap(([serviceId, names]) =>
      [...names.keys()].some((id) => !before.get(serviceId)?.has(id)) ? [serviceId] : [],
    ),
  );
  if (!view.complete) {
    for (const { scope, write } of writes)
      if (write.kind === "remove")
        for (const service of vaultRemoval(view, scope, write.id).literal)
          onText.add(service.serviceId);
  }
  const readers = servicesOf([
    ...writes.flatMap(({ scope, write }) =>
      readersToRestart(view, scope, write, byName, projected),
    ),
    ...named,
  ]).filter(({ serviceId }) => !onText.has(serviceId));
  const held = (service: ServiceName) => scopeIn(view, serviceRef(service.serviceId));
  return {
    restart: readers.filter(
      (service) => held(service)?.running === true && held(service)?.deploying !== true,
    ),
    notRunning: readers.filter((service) => held(service)?.running !== true),
    deploying: readers.filter(
      (service) => held(service)?.running === true && held(service)?.deploying === true,
    ),
  };
}

const after = (left: string | null, right: string) =>
  left !== null && Date.parse(left) > Date.parse(right);

/**
 * The person's vault changes since a moment: values added or changed (by the platform's times), and
 * the removals the caller kept (a removed value is no longer in the view), oldest first.
 */
export function vaultChangesSince(
  view: VaultView,
  since: string,
  removed: ReadonlyArray<{
    readonly scope: VaultScopeRef;
    readonly key: string;
    readonly sensitive: boolean;
    readonly at: string;
    readonly impact: VaultImpact;
  }>,
): ReadonlyArray<VaultChange> {
  const changes: VaultChange[] = [];
  const { onText } = readersAfter(view, []);
  for (const scope of view.scopes) {
    if (!scope.editable) continue;
    for (const value of scope.values) {
      const added = after(value.createdAt, since);
      if (!added && !after(value.changedAt, since)) continue;
      changes.push({
        scope: scope.ref,
        hostname: scope.hostname,
        key: value.key,
        kind: added ? "added" : "changed",
        sensitive: value.sensitive,
        at: (added ? value.createdAt : value.changedAt) ?? since,
        impact: scope.kind === "mate" ? MATE_ONLY : asRead(view, heldImpact(value.readers), onText),
      });
    }
  }
  for (const removal of removed)
    if (after(removal.at, since))
      changes.push({
        ...removal,
        // A service gone from the view since is named by its id, never as Shared.
        hostname:
          removal.scope.kind === "shared"
            ? null
            : (scopeIn(view, removal.scope)?.hostname ?? removal.scope.serviceId),
        kind: "removed",
      });
  return changes.sort(
    (left, right) =>
      Date.parse(left.at) - Date.parse(right.at) || left.key.localeCompare(right.key),
  );
}

/**
 * Whether a change since the last message the Mate read is news to it: made after the Mate last
 * spoke, or still waiting on something. One made while it worked and live since is not: the Mate
 * made it itself, or nothing is left to do for it.
 */
export function vaultIsNews(change: VaultChange, spokeAt: string): boolean {
  const { mateOnly, partial, unread, restart } = change.impact;
  const waits = mateOnly === true || partial === true || unread || restart.length > 0;
  return waits || after(change.at, spokeAt);
}

const SIGN: Readonly<Record<VaultChange["kind"], string>> = {
  added: "+",
  changed: "~",
  removed: "−",
};

const names = (list: ReadonlyArray<ServiceName>) => list.map((each) => each.hostname).join(", ");
const reads = (list: ReadonlyArray<ServiceName>) =>
  `${names(list)} ${oneOrMany(list.length, "reads", "read")} it`;

/** What an app that would start on literal text lacks, and what to do about it first. */
function blockedText({
  hostname,
  missing,
  itself,
}: NonNullable<VaultImpact["blocked"]>[number]): string {
  return [
    ...(missing.length === 0
      ? []
      : [
          `${hostname} has no value for ${listWords(missing.map((name) => `\${${name}}`))}. Set ${oneOrMany(missing.length, "it", "them")} before you restart.`,
        ]),
    ...itself.map(
      (name) =>
        `In ${hostname}, ${name} points to itself, so it has no value. Fix it before you restart.`,
    ),
  ].join(" ");
}

function impactText(change: VaultChange): string {
  const { restart } = change.impact;
  const restarted = change.restarted ?? [];
  const blocked = (change.impact.blocked ?? []).filter(
    (service) => !restarted.some((each) => each.serviceId === service.serviceId),
  );
  if (blocked.length === 0) return restartText(change);
  const safe = restart.filter(
    (service) => !blocked.some((each) => each.serviceId === service.serviceId),
  );
  const warning = blocked.map(blockedText).join(" ");
  if (safe.length === 0 && restarted.length === 0 && change.kind !== "removed") return warning;
  return `${restartText({ ...change, impact: { ...change.impact, restart: safe } })}. ${warning}`;
}

function restartText(change: VaultChange): string {
  if (change.impact.mateOnly === true)
    return change.kind === "removed"
      ? "only you read it; stop using it"
      : "only you read it: no app does, and it waits on nothing";
  const restarted = change.restarted ?? [];
  if (restarted.length === 0) return impactBefore(change);
  if (change.kind === "removed") {
    const runsShared = (list: ReadonlyArray<ServiceName>) =>
      `now ${oneOrMany(list.length, "runs", "run")} Shared's ${change.key}`;
    const without = withoutValue(change);
    if (without.length === 0)
      return `restarted ${names(restarted)}, which ${runsShared(restarted)}`;
    const shared = restarted.filter((each) =>
      change.impact.restart.some((service) => service.serviceId === each.serviceId),
    );
    return [
      `restarted ${names(restarted)}`,
      ...(shared.length === 0 ? [] : [`${names(shared)} ${runsShared(shared)}`]),
      ...without,
    ].join("; ");
  }
  const left = change.impact.restart.filter(
    (service) => !restarted.some((each) => each.serviceId === service.serviceId),
  );
  const done = `restarted ${names(restarted)}, which ${oneOrMany(restarted.length, "runs", "run")} it`;
  return left.length === 0 ? done : `${done}; ${reads(left)} — restart ${names(left)}`;
}

export const VAULT_READERS_UNKNOWN = "who reads it is not known yet — the vault was not read whole";

/** What a removal means for the services that no longer get any saved value. */
function withoutValue({ impact, key }: VaultChange): string[] {
  const { literal, absent = [], defaulted = [] } = impact;
  const gets = (list: ReadonlyArray<ServiceName>) => oneOrMany(list.length, "it gets", "they get");
  return [
    ...(literal.length === 0
      ? []
      : [
          `${reads(literal)} — ${gets(literal)} the literal text \${${key}} on the next start. Stop using it`,
        ]),
    ...(absent.length === 0
      ? []
      : [
          `${names(absent)} ${oneOrMany(absent.length, "starts", "start")} without the ${key} variable`,
        ]),
    ...(defaulted.length === 0
      ? []
      : [`${reads(defaulted)} with a default — ${gets(defaulted)} the default at startup`]),
  ];
}

/** What a change means before anything restarted. */
function impactBefore(change: VaultChange): string {
  const { impact, key } = change;
  if (change.kind === "removed") {
    const after = withoutValue(change);
    if (impact.restart.length > 0)
      after.push(
        `${reads(impact.restart)} — it runs Shared's ${key} after a restart; restart ${names(impact.restart)}`,
      );
    if (after.length > 0) return after.join("; ");
    if (impact.blocked !== undefined)
      return `${names(impact.blocked)} ${oneOrMany(impact.blocked.length, "gets", "get")} the value from Shared`;
    return impact.partial === true
      ? "who read it is not known — the vault was not read whole"
      : "nothing read it";
  }
  if (impact.restart.length === 0 && impact.partial === true) return VAULT_READERS_UNKNOWN;
  if (impact.unread)
    return "nothing reads it yet — reference it in zerops.yml where the app needs it, then deploy";
  if (impact.restart.length > 0)
    return `${reads(impact.restart)} at run — restart ${names(impact.restart)}`;
  return "read at run, live in every service that reads it";
}

/** The text a Mate's agent receives of the changes; `null` when there are none. */
export function vaultNote(changes: ReadonlyArray<VaultChange>): string | null {
  if (changes.length === 0) return null;
  return [
    "Vault changes since your last turn (values are never shown to you):",
    ...changes.map(
      (change) =>
        `${SIGN[change.kind]} ${change.key}  ${change.impact.mateOnly === true ? "your own vault" : (change.hostname ?? "Shared")} · ${change.sensitive ? "sensitive" : "plain"} · ${impactText(change)}`,
    ),
  ].join("\n");
}
