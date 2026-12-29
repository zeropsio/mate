/**
 * The web's binding to the account runtime's Mate environments (DESIGN §7.3): the post-grant
 * stage the host binds once the verified account built it — what surfaces ask of it — and the
 * hooks surfaces read each Mate through: projections of what the Mate adapter wrote to the
 * account's store (`mateLinks`). Nothing here holds a fact of its own.
 *
 * Closing the account lifetime unbinds it at once: a reader after sign-out sees no environments.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type {
  AtomCommandOptions,
  AtomCommandResult,
  MateCommand,
} from "@t3tools/client-runtime/state/runtime";
import type { AccountEnvironments } from "@t3tools/client-runtime/data/accountRuntime";
import { normalizeOrigin, type ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import type { OrganizationRef } from "@t3tools/client-runtime/zerops/data";
import {
  mateOfEnvironmentAtom,
  shownMateLinksAtom,
  type MateLinkValue,
} from "@t3tools/client-runtime/data";
import type { IdentityExchangeReason } from "@t3tools/client-runtime/zerops/diagnostics";
import {
  indexDescriptors,
  mateLink,
  reachabilityPhrase,
  resolveEnvironment,
  type ConnectOutcome,
  type DescriptorIndex,
  type EnvironmentMachine,
  type MateLink,
  type TargetKey,
} from "@t3tools/client-runtime/zerops/environments";
import type { ZeropsIdentityExchangeResult } from "@t3tools/client-runtime/zerops/identityExchange";
import { EnvironmentId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import { AsyncResult, Atom, type AtomRegistry } from "effect/reactivity";
import { useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { useAtomCommand } from "../state/use-atom-command";
import { hqMatesAtom, hqProjectAtom, hqProjectOf } from "../state/zerops";
import { invalidateZerops } from "./accountInvalidations";
import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";
import { pressOnMate, whileMateHeld, type PressedMates } from "./matePress";
import { useAccountDataOptional, useProjectServices } from "./ZeropsAccountData";
import { useInventoryCandidates } from "./inventoryContext";
import { batchedPerTask } from "./taskBatch";
import { environmentPresentations } from "../state/presentation";

// ── The binding ──────────────────────────────────────────────────────────────────────────────

let bound: AccountEnvironments | null = null;
const listeners = new Set<() => void>();

function publish(next: AccountEnvironments | null): void {
  bound = next;
  for (const listener of listeners) listener();
}

onAccountLifetimeClose(() => {
  if (bound !== null) publish(null);
});

/**
 * Makes `environments` — the open account's verified account stage — the one surfaces read. Returns the
 * way to unbind it, which leaves a newer binding alone.
 */
export function bindAccountEnvironments(environments: AccountEnvironments): () => void {
  publish(environments);
  return () => {
    if (bound === environments) publish(null);
  };
}

/** The bound stage; null while the account starts and after sign-out. */
export function currentAccountEnvironments(): AccountEnvironments | null {
  return bound;
}

function subscribeBinding(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The bound stage, re-read when it is bound or unbound. */
export function useAccountEnvironments(): AccountEnvironments | null {
  return useSyncExternalStore(
    subscribeBinding,
    currentAccountEnvironments,
    currentAccountEnvironments,
  );
}

/** Keeps the Mate on screen connected while the address or view names its project. */
export function useMateScreenLease(projectId: string | null): void {
  const environments = useAccountEnvironments();
  useEffect(() => {
    if (environments === null || projectId === null) return;
    return environments.holdOnScreen(projectId);
  }, [environments, projectId]);
}

/**
 * One snapshot of the bound stage, re-read after its publications — once per task, however many
 * a reconnect lands in it; `empty` while none is.
 */
function useAccountEnvironmentsSnapshot<T>(
  read: (environments: AccountEnvironments) => T,
  empty: T,
): T {
  const environments = useAccountEnvironments();
  const subscribe = useCallback(
    (listener: () => void) => {
      if (environments === null) return () => undefined;
      const batched = batchedPerTask(listener);
      const unsubscribe = environments.subscribe(batched.notify);
      return () => {
        unsubscribe();
        batched.cancel();
      };
    },
    [environments],
  );
  const snapshot = useCallback(
    () => (environments === null ? empty : read(environments)),
    [empty, environments, read],
  );
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

// ── What surfaces read ───────────────────────────────────────────────────────────────────────

/** Module-level, so the snapshot's `read` stays stable across renders. */
const readLastRoute = (environments: AccountEnvironments) => environments.lastRouteEnvironmentId();

/** The Mate the person is on: the environment the route names, else the one it named last; null before any. */
export function useLastRouteEnvironmentId(): EnvironmentId | null {
  return useAccountEnvironmentsSnapshot(readLastRoute, null);
}

/** Account publications reach these atom readers through the same task boundary as runtime readers. */
function useShownMateLinks() {
  const registry = useContext(RegistryContext);
  const subscribe = useCallback(
    (listener: () => void) => {
      const batched = batchedPerTask(listener);
      const stop = registry.subscribe(shownMateLinksAtom, batched.notify);
      return () => {
        stop();
        batched.cancel();
      };
    },
    [registry],
  );
  const snapshot = useCallback(() => registry.get(shownMateLinksAtom), [registry]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Every Mate target's environment machine (§4.4), as the account's store holds it. */
export function useEnvironmentMachines(): ReadonlyMap<TargetKey, EnvironmentMachine> {
  return useShownMateLinks().machines;
}

/**
 * A row's link read at a press, from the same store and through the same `mateLink` the Mate's
 * page derives its own from (`useEnvironmentLinks`), so a door names the environment the page
 * would open; it subscribes to nothing.
 */
export function readMateLink(
  registry: AtomRegistry.AtomRegistry,
  row: Pick<ZeropsCandidate, "key"> & { readonly project: { readonly id: string } },
): MateLink {
  const links = registry.get(shownMateLinksAtom);
  return mateLink({
    key: row.key,
    projectId: row.project.id,
    machines: links.machines,
    index: indexDescriptors(links.machines, links.containers),
    registered: new Set(registry.get(environmentPresentations.presentationsAtom).keys()),
  });
}

/** A row as its link is asked by: its key and its project, one per line (`rowLinksAtom`). */
const rowLine = (
  row: Pick<ZeropsCandidate, "key"> & { readonly project: { readonly id: string } },
) => `${row.key}\t${row.project.id}`;

/**
 * The links of the rows named (`rowLine`, one per line), as `readMateLink` reads one, shared with
 * the last answer: a step of a Mate's machine that moves none of these links reaches no reader.
 */
const rowLinksAtom = Atom.family((rows: string) =>
  Atom.make((get): ReadonlyArray<MateLink> => {
    const links = get(shownMateLinksAtom);
    const index = indexDescriptors(links.machines, links.containers);
    const registered = new Set(get(environmentPresentations.presentationsAtom).keys());
    const next =
      rows === ""
        ? []
        : rows.split("\n").map((line) => {
            const [key = "", projectId = ""] = line.split("\t");
            return mateLink({ key, projectId, machines: links.machines, index, registered });
          });
    return shareEqual(Option.getOrUndefined(get.self<ReadonlyArray<MateLink>>()), next);
  }),
);

/**
 * Each row's link (`mateLink`), heard only as one of theirs moves: a list's reader does not draw
 * again for every step of every Mate's machine. A row outside them is read at the call.
 */
export function useRowLinks(
  rows: ReadonlyArray<Pick<ZeropsCandidate, "key"> & { readonly project: { readonly id: string } }>,
): (row: Pick<ZeropsCandidate, "key"> & { readonly project: { readonly id: string } }) => MateLink {
  const registry = useContext(RegistryContext);
  const lines = rows.map(rowLine).join("\n");
  const links = useAtomValue(rowLinksAtom(lines));
  return useMemo(() => {
    const byLine = new Map(
      lines === "" ? [] : lines.split("\n").map((line, at) => [line, links[at]]),
    );
    return (row) => byLine.get(rowLine(row)) ?? readMateLink(registry, row);
  }, [lines, links, registry]);
}

/** The descriptor index over every present target (§4.8). */
export function useDescriptorIndex(): DescriptorIndex {
  const links = useShownMateLinks();
  return useMemo(() => indexDescriptors(links.machines, links.containers), [links]);
}

/**
 * Where the Mate serving an environment is, as this tab read it: its project, the organization
 * that lists it and its address. Undefined while no Mate read names the environment.
 */
export function useMateOfEnvironment(environmentId: string | null | undefined):
  | {
      readonly projectId: string;
      readonly orgId: string | null;
      readonly origin: string | null;
    }
  | undefined {
  const mate = useAtomValue(environmentId == null ? NO_MATE : mateLocationAtom(environmentId));
  return mate ?? undefined;
}

/** A Mate's location is independent of its transport and the platform's freshness. */
const mateLocationAtom = Atom.family((environmentId: string) =>
  Atom.make((get): Pick<MateLinkValue, "projectId" | "orgId" | "origin"> | null => {
    const mate = get(mateOfEnvironmentAtom(environmentId));
    return mate === null
      ? null
      : { projectId: mate.projectId, orgId: mate.orgId, origin: mate.origin };
  }).pipe(Atom.withEquality(sameValue)),
);

const NO_MATE = Atom.make(null);

const NO_DETAIL_PROJECTS: ReadonlySet<string> = new Set();
const detailProjectsOf = (environments: AccountEnvironments) => environments.detailProjects();

/** Deployment reads share the active detail scopes, rather than following cached sidebar rows. */
export function useDetailProjects(): ReadonlySet<string> {
  return useAccountEnvironmentsSnapshot(detailProjectsOf, NO_DETAIL_PROJECTS);
}

/** The screen or route's refused inventory read, and one manual new attempt. */
export function useMateDetailRead(
  projectId: string | null,
  environmentId: EnvironmentId | null = null,
) {
  const account = useAccountDataOptional();
  const hqProject = useAtomValue(
    environmentId === null ? NO_DETAIL_PROJECT : hqProjectAtom(environmentId),
  );
  const mate = useMateOfEnvironment(environmentId);
  const project = projectId ?? hqProject ?? mate?.projectId ?? null;
  const read = useProjectServices(project);
  const failure =
    read.unavailableReason === undefined
      ? null
      : { message: "Zerops refused this project's services." };
  const again = useCallback(() => {
    if (project !== null) account?.retry();
  }, [account, project]);
  return { failure, again };
}

const NO_DETAIL_PROJECT = Atom.make<string | null>(null);

// ── An action's lease ────────────────────────────────────────────────────────────────────────

/** The stage's lease over the Mates as `registry` holds them. */
function pressedMates(
  environments: AccountEnvironments,
  registry: AtomRegistry.AtomRegistry,
): PressedMates {
  return {
    hold: environments.hold,
    links: () => registry.get(shownMateLinksAtom),
    expected: (environmentId) =>
      (registry.get(hqMatesAtom)?.mates.size ?? 0) === 0 ||
      registry.get(hqProjectAtom(environmentId)) !== null,
    subscribe: (listener) => {
      const unsubscribes = [
        registry.subscribe(shownMateLinksAtom, listener),
        registry.subscribe(hqMatesAtom, listener),
      ];
      return () => {
        for (const unsubscribe of unsubscribes) unsubscribe();
      };
    },
    after: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  };
}

/**
 * Holds the Mate of `environmentId` connected for as long as a surface names it — the jump box's
 * picked Mate, a running clone's toast — and lets it go once it names another, or none (null).
 */
export function useMateHeld(environmentId: EnvironmentId | null): void {
  const environments = useAccountEnvironments();
  useEffect(() => {
    if (environments === null || environmentId === null) return;
    return environments.hold(environmentId);
  }, [environments, environmentId]);
}

/** What holds a Mate connected from a press to its end, though the page that made it is left. */
export function useWhileMateHeld(
  environmentId: EnvironmentId,
): <T>(work: () => Promise<T>) => Promise<T> {
  const environments = useAccountEnvironments();
  return useCallback(
    (work) => (environments === null ? work() : whileMateHeld(environments, environmentId, work)),
    [environments, environmentId],
  );
}

/**
 * A press on a Mate as every surface sends it (`pressOnMate`): once its Mate is connected, however
 * early it was pressed. HQ's word is read as it is sent, so no surface re-renders on HQ's every
 * word. Where no account is bound, the command runs as it is.
 */
export function useMateCommand<A, E, W extends { readonly environmentId: EnvironmentId }>(
  command: MateCommand<W, A, E>,
  options?: string | AtomCommandOptions,
): (value: W) => Promise<AtomCommandResult<A, E>> {
  const { onceConnected } = command;
  const send = useAtomCommand(onceConnected, options);
  const environments = useAccountEnvironments();
  const atoms = useContext(RegistryContext);
  return useCallback(
    (value: W) => {
      if (environments === null) return send(value);
      // The account of the press: one signed out while it waited sends nothing.
      const alive = captureAccountLifetime();
      return pressOnMate(
        pressedMates(environments, atoms),
        value.environmentId,
        JSON.stringify([onceConnected.label, value]),
        () =>
          alive() ? send(value) : Promise.resolve(AsyncResult.failure<A, E>(Cause.interrupt(0))),
      );
    },
    [atoms, environments, onceConnected, send],
  );
}

// ── The user's Connect ───────────────────────────────────────────────────────────────────────

/** The verdicts a retry of the same Connect does not change. */
const TERMINAL_CONNECT: ReadonlySet<string> = new Set([
  "gone",
  "replaced",
  "refused-role",
  "refused-configuration",
  "refused-credential",
  "update-required",
  "update-unavailable",
  "no-address",
]);

/** A settled Connect as the projects page reads it. */
function connectResult(outcome: ConnectOutcome): ZeropsIdentityExchangeResult {
  switch (outcome._tag) {
    case "Connected":
      return { _tag: "Success", environmentId: outcome.environmentId };
    case "Closed":
      return { _tag: "Failure", error: "This account session has ended.", retryable: false };
    case "NotConnected": {
      const verdict = outcome.reachability;
      const text = reachabilityPhrase(verdict, { nowMs: Date.now(), mateName: "This Mate" }).text;
      const upgrade = verdict.kind === "update-required" || verdict.kind === "update-unavailable";
      return {
        _tag: "Failure",
        error: `Could not connect to this container. ${text ?? ""}`.trim(),
        retryable: !TERMINAL_CONNECT.has(verdict.kind),
        ...(upgrade
          ? {
              upgradeRequired: true,
              ...(outcome.descriptor === null
                ? {}
                : { serverVersion: outcome.descriptor.serverVersion }),
            }
          : {}),
      };
    }
  }
}

/**
 * What a Connect names: a Mate's target, when the caller knows it (a birth's harden found its
 * service), or the origin a person saw the Mate at, with the organization it was seen in.
 */
export type MateConnectTarget =
  | { readonly key: TargetKey }
  | { readonly origin: string; readonly organization: OrganizationRef | null };

/**
 * The user's Connect: a demand on the account's exchange driver, which runs the exchange,
 * installs the credential and answers with the environment — or with why it did not. A target
 * key is connected as it is: while its presence is unknown the driver waits on it and answers a
 * retryable verdict. An origin the inventory does not list yet is presence unknown too (§0A law
 * 3), never absence: the answer is retryable, and the organization named is read again.
 */
async function connectMate(input: {
  readonly environments: AccountEnvironments | null;
  readonly candidates: ReadonlyArray<Pick<ZeropsCandidate, "key" | "containerOrigin">>;
  readonly target: MateConnectTarget;
  readonly reason: IdentityExchangeReason;
}): Promise<ZeropsIdentityExchangeResult> {
  const { target } = input;
  let key: TargetKey;
  if ("key" in target) {
    key = target.key;
  } else {
    const origin = normalizeOrigin(target.origin);
    const candidate = input.candidates.find(
      (entry) => entry.containerOrigin && normalizeOrigin(entry.containerOrigin) === origin,
    );
    if (candidate === undefined) {
      if (target.organization !== null) {
        invalidateZerops({ topic: "inventory", organization: target.organization });
      }
      return {
        _tag: "Failure",
        error: "This Mate isn't listed in your projects yet. Try again in a moment.",
        retryable: true,
      };
    }
    key = candidate.key;
  }
  if (input.environments === null) return connectResult({ _tag: "Closed" });
  return connectResult(await input.environments.connect(key, input.reason));
}

/**
 * The listed Mate of the project HQ names for an environment: its service's target, never the
 * project's own row, whose key is the project alone.
 */
export function hqNamedTarget(
  machines: ReadonlyMap<TargetKey, EnvironmentMachine>,
  projectId: string | null,
): { readonly key: TargetKey; readonly machine: EnvironmentMachine } | undefined {
  if (projectId === null) return undefined;
  for (const [key, machine] of machines) {
    if (key.startsWith(`${projectId}:`)) return { key, machine };
  }
  return undefined;
}

/**
 * The target a Mate link's verdict speaks for, as the route gate finds it: the one a machine or a
 * descriptor names for the environment, else the listed Mate of the project HQ names for it.
 */
function tryAgainTarget(input: {
  readonly machines: ReadonlyMap<TargetKey, EnvironmentMachine>;
  readonly index: DescriptorIndex;
  readonly environmentId: EnvironmentId;
  /** The project HQ names for the environment (`hqProjectOf`); null where it names none. */
  readonly hqProject: string | null;
}): TargetKey | undefined {
  return (
    resolveEnvironment(input.machines, input.index, input.environmentId)?.key ??
    hqNamedTarget(input.machines, input.hqProject)?.key
  );
}

/**
 * A Mate link's *Try now* and *Try again*, by the environment a surface shows: the user's Connect
 * on the target its verdict speaks for (`tryAgainTarget`) — its exchange started over, or its link
 * asked again. Nothing while no target names it.
 */
export function useTryMateAgain(): (environmentId: EnvironmentId) => void {
  const environments = useAccountEnvironments();
  const atoms = useContext(RegistryContext);
  return useCallback(
    (environmentId: EnvironmentId) => {
      if (environments === null) return;
      const { machines, containers } = atoms.get(shownMateLinksAtom);
      const key = tryAgainTarget({
        machines,
        index: indexDescriptors(machines, containers),
        environmentId,
        hqProject: hqProjectOf(atoms.get(hqMatesAtom), environmentId),
      });
      if (key !== undefined) void environments.connect(key, "user");
    },
    [atoms, environments],
  );
}

/** The user's Connect as a surface asks it; `reason` names the exchange in diagnostics. */
export function useConnectMate(reason: IdentityExchangeReason) {
  const environments = useAccountEnvironments();
  const candidates = useInventoryCandidates();

  return useCallback(
    (target: MateConnectTarget): Promise<ZeropsIdentityExchangeResult> =>
      connectMate({ environments, candidates, target, reason }),
    [environments, candidates, reason],
  );
}
