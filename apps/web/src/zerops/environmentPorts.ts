/**
 * The web's ports for the account runtime's Mate environments (DESIGN §7.3): the exchange through
 * the connection runtime, the connection catalog and its links, the probe through the data layer's
 * reads (`mateContainerReads`), and this tab's intents. Adapters only: every decision is the
 * runtime's.
 */
import {
  ConnectionBlockedError,
  EnvironmentRegistry,
  connectionAdmission,
  connectionCatalogDisplayUrl,
  zeropsMateSocketAddress,
  type SupervisorConnectionState,
  type ZeropsMateConnectionRegistration,
} from "@t3tools/client-runtime/connection";
import {
  mateContainerReads,
  mateSocketOpening,
  mateSocketsAhead,
  webFailureKindOf,
  hqMateAddressAtom,
} from "@t3tools/client-runtime/data";
import type {
  AccountEnvironmentPorts,
  DoorCredential,
  RegisteredEnvironment,
} from "@t3tools/client-runtime/data/accountRuntime";
import { normalizeOrigin, zeropsMateBaseUrl } from "@t3tools/client-runtime/zerops/candidates";
import { systemExchangeClock, type LinkPhase } from "@t3tools/client-runtime/zerops/environments";
import {
  descriptorFacts,
  exchangeAtMate,
  installMateRegistration,
} from "@t3tools/client-runtime/zerops/identityExchange";
import { createRuntimeCommand, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";

import { appBasePath } from "~/basePath";
import { environmentCatalog } from "~/connection/catalog";
import {
  clientMetadata,
  primeMateTicket,
  reportMateNotOpened,
  reportMateOpened,
} from "~/connection/platform";
import { connectionAtomRuntime } from "~/connection/runtime";
import { environmentIdFromAddress } from "~/routes/-environmentRoute";
import { hqMatesAtom, hqProjectOrRemembered } from "~/state/zerops";

import { accountStorageKey } from "./accountLifetime";
import { mateDescriptors } from "./mateDescriptors";

// ── The exchange, through the connection runtime ─────────────────────────────────────────────

/** Registers a Mate the exchange accepted; one already registered at the same place stays. */
const installCommand = createRuntimeCommand(connectionAtomRuntime, {
  label: "web:zerops:install-mate-registration",
  execute: installMateRegistration,
});

const retryLinkCommand = createRuntimeCommand(connectionAtomRuntime, {
  label: "web:zerops:retry-link",
  execute: (environmentId: EnvironmentId) =>
    EnvironmentRegistry.pipe(Effect.flatMap((registry) => registry.retryNow(environmentId))),
});

const parkCommand = createRuntimeCommand(connectionAtomRuntime, {
  label: "web:zerops:park",
  execute: (environmentId: EnvironmentId) =>
    EnvironmentRegistry.pipe(Effect.flatMap((registry) => registry.park(environmentId))),
});

const unparkCommand = createRuntimeCommand(connectionAtomRuntime, {
  label: "web:zerops:unpark",
  execute: (environmentId: EnvironmentId) =>
    EnvironmentRegistry.pipe(Effect.flatMap((registry) => registry.unpark(environmentId))),
});

const quiet = { reportFailure: false } as const;

const servedApp = () => ({ origin: window.location.origin, basePath: appBasePath() });

/** An accepted registration, installed through the connection registry. */
function mateCredential(
  registry: AtomRegistry.AtomRegistry,
  registration: ZeropsMateConnectionRegistration,
): DoorCredential {
  return {
    install: async () => {
      const result = await runAtomCommand(registry, installCommand, registration, quiet);
      return result._tag === "Failure" ? { ok: false } : { ok: true };
    },
  };
}

// ── The catalog and its links ────────────────────────────────────────────────────────────────

const isConnectionBlockedError = Schema.is(ConnectionBlockedError);

/** Region L as the supervisor publishes it; null for a block that names no reason. */
function linkPhaseOf(state: SupervisorConnectionState): LinkPhase | null {
  const { hqWords, unanswered } =
    state.lastFailure?._tag === "ConnectionTransientError"
      ? state.lastFailure
      : { hqWords: undefined, unanswered: undefined };
  const unavailable = {
    ...(hqWords === undefined ? {} : { unavailableReason: hqWords }),
    ...(unanswered === undefined ? {} : { unanswered }),
    ...(state.lastFailure?.reason === "mate-not-linked" ? { noLink: true as const } : {}),
    ...(state.lastFailure?.reason === "mate-restarting"
      ? { mateClosed: "restart" as const }
      : state.lastFailure?.reason === "mate-updating"
        ? { mateClosed: "update" as const }
        : {}),
  };
  switch (state.phase) {
    case "available":
      return { phase: "idle" };
    case "offline":
      return { phase: "offline" };
    case "connecting":
      return { phase: "connecting", ...unavailable };
    case "connected":
      return { phase: "connected" };
    case "backoff":
      return { phase: "backoff", retryAtMs: state.retryAt, ...unavailable };
    case "blocked":
      return isConnectionBlockedError(state.lastFailure)
        ? {
            phase: "blocked",
            reason: state.lastFailure.reason,
            ...(state.lastFailure.chiefOwnerName === undefined
              ? {}
              : { chiefOwnerName: state.lastFailure.chiefOwnerName }),
          }
        : null;
  }
}

/**
 * The catalog's environments, and every publication of each one's link: a repeated rejection is
 * counted by the runtime, never coalesced here.
 */
function catalogPort(registry: AtomRegistry.AtomRegistry): AccountEnvironmentPorts["catalog"] {
  return {
    listen: (listener) => {
      const links = new Map<EnvironmentId, () => void>();
      const stopCatalog = registry.subscribe(
        environmentCatalog.catalogValueAtom,
        ({ entries }) => {
          const registered: Array<RegisteredEnvironment> = [];
          for (const [environmentId, entry] of entries) {
            const url = connectionCatalogDisplayUrl(entry);
            registered.push({ environmentId, origin: url === null ? null : normalizeOrigin(url) });
          }
          for (const [environmentId, stop] of links) {
            if (entries.has(environmentId)) continue;
            links.delete(environmentId);
            stop();
          }
          for (const environmentId of entries.keys()) {
            if (links.has(environmentId)) continue;
            const stopLink = registry.subscribe(
              environmentCatalog.stateAtom(environmentId),
              (result) => {
                const state = Option.getOrNull(AsyncResult.value(result));
                const phase = state === null ? null : linkPhaseOf(state);
                if (phase !== null) listener.link(environmentId, phase);
              },
              { immediate: true },
            );
            links.set(environmentId, stopLink);
          }
          listener.environments(registered);
        },
        { immediate: true },
      );
      return () => {
        stopCatalog();
        for (const stop of links.values()) stop();
        links.clear();
      };
    },
  };
}

// ── This account's storage ───────────────────────────────────────────────────────────────────

/** This tab's container intents, under the account's key (C8); unreadable storage keeps none. */
const intentStorage: AccountEnvironmentPorts["intents"] = {
  read: () => {
    const key = accountStorageKey("container-intents.v1");
    try {
      return key === null ? null : window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (value) => {
    const key = accountStorageKey("container-intents.v1");
    if (key === null) return;
    try {
      if (value === null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, value);
    } catch {
      // A storage policy that refuses the write leaves the intent in memory only.
    }
  },
};

// ── The ports ────────────────────────────────────────────────────────────────────────────────

/**
 * HQ's index of the Mates the reader observes (`hqMatesAtom`): the project whose Mate serves an
 * environment, for a route or an action no record or descriptor names yet.
 */
function hqIndexPort(
  registry: AtomRegistry.AtomRegistry,
): NonNullable<AccountEnvironmentPorts["hqIndex"]> {
  return {
    projectOf: (environmentId) => hqProjectOrRemembered(registry.get(hqMatesAtom), environmentId),
    addressOf: (projectId) => registry.get(hqMateAddressAtom(projectId)),
    // Read once as it mounts, so the listener hears HQ's next word, not the atom's own first read.
    subscribe: (listener) => {
      let mounted = false;
      const stop = registry.subscribe(
        hqMatesAtom,
        () => {
          if (mounted) listener();
        },
        { immediate: true },
      );
      mounted = true;
      return stop;
    },
  };
}

/**
 * The Mate environments' ports on the web, for one account epoch: `registry` is the atom registry
 * the connection runtime publishes to.
 */
export function webEnvironmentPorts(registry: AtomRegistry.AtomRegistry): AccountEnvironmentPorts {
  return {
    clock: systemExchangeClock,
    door: {
      exchange: async (request) => {
        // The connection presents a ticket HQ is asked for now, while the descriptor is read:
        // one-use, so one never presented ends unused. A conversation read ahead asks the same way:
        // the press that follows waits on this very exchange.
        // Where its answer names the Mate's environment and version, the exchange answers from
        // it and the descriptor is read once the Mate's socket is open.
        const ticket = primeMateTicket({
          orgId: request.organizationId,
          projectId: request.projectId,
        });
        // Dialled beside that question: the attempt that presents the ticket takes the socket.
        if (!mateSocketOpening(request.projectId))
          mateSocketsAhead.open(
            zeropsMateSocketAddress(request.origin, clientMetadata()).socketUrl,
          );
        const answer = await exchangeAtMate(
          {
            readDescriptor: (httpBaseUrl) =>
              mateDescriptors.descriptor(httpBaseUrl, request.signal),
            ticket,
          },
          request.origin,
          {
            reason: request.reason,
            orgId: request.organizationId,
            projectId: request.projectId,
            servedApp: servedApp(),
          },
        );
        const mate = { orgId: request.organizationId, projectId: request.projectId };
        if (answer.ok) {
          reportMateOpened(mate);
        } else {
          const kind = webFailureKindOf(answer.failure);
          if (kind !== null) reportMateNotOpened(mate, kind);
        }
        return answer.ok
          ? { ...answer, credential: mateCredential(registry, answer.credential) }
          : answer;
      },
      primeTicket: primeMateTicket,
      readDescriptor: async (origin, signal) =>
        descriptorFacts(
          await mateDescriptors.descriptor(zeropsMateBaseUrl(origin, servedApp()), signal),
        ),
      retryLink: (environmentId) => {
        void runAtomCommand(registry, retryLinkCommand, environmentId, quiet);
      },
      remove: (environmentId) => {
        void runAtomCommand(registry, environmentCatalog.remove, environmentId, quiet);
      },
      park: (environmentId) => {
        void runAtomCommand(registry, parkCommand, environmentId, quiet);
      },
      unpark: (environmentId) => {
        void runAtomCommand(registry, unparkCommand, environmentId, quiet);
      },
    },
    ...mateContainerReads(mateDescriptors.read),
    intents: intentStorage,
    catalog: catalogPort(registry),
    route: () => {
      const environmentId = environmentIdFromAddress(window.location.pathname, appBasePath());
      return environmentId === null ? null : EnvironmentId.make(environmentId);
    },
    admission: connectionAdmission,
    hqIndex: hqIndexPort(registry),
  };
}
