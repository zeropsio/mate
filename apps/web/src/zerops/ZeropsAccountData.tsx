import { useMateFeeds } from "./useMateFeeds";
/**
 * The signed-in account's data layer: one store per account (its atom registry), and the active
 * organization's Zerops navigation observed for as long as it is shown, with the details screens
 * hold. Components read the store through projections only.
 */
import { MateImages } from "../assets/MateImagesProvider";
import { RegistryContext } from "@effect/atom-react";
import {
  makeAccountStore,
  closeSharedMateSetupDemand,
  mateConversationStoreAtom,
  makeHqExecutor,
  makeVaultReveal,
  makeZeropsExecutor,
  makeZeropsWire,
  observeAccount,
  readsOfState,
  repairZeropsSession,
  accountReadsAtom,
  followAccessChanges,
  platformMembership,
  type AccountStore,
} from "@t3tools/client-runtime/data";
import {
  makeOrganizationRef,
  makeZeropsApiOrigin,
  ZeropsAccountId,
} from "@t3tools/client-runtime/zerops/data";
import { useAtomValue } from "@effect/atom-react";
import { useContext, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";

import { MateBrowserFrames } from "./browserStreamLinks";
import { MateMacViews } from "./macViewLinks";
import { useAccountWorkspace } from "./accountWorkspace";
import { useAccountDatabase } from "./accountDatabase";
import { useAccountBuildLogs } from "./accountBuildLogs";
import { onZeropsInvalidation } from "./accountInvalidations";
import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";
import {
  accountOperations,
  AccountOperationsContext,
  type AccountOperations,
} from "./accountOperations";
import { hqProjectIdOf, hqWritesOf } from "./hqWrites";
import { useMateResultsSeen, useOpenMatesAttention } from "./mateAttentionLinks";
import { useZeropsSession, type ZeropsSessionValue } from "./ZeropsSessionProvider";
import { TaskSourceSettingsContext, useAccountTaskSources } from "./useTaskSourceSettings";

import { AccountDataContext, AccountStoreContext } from "./accountData";
export * from "./accountData";

// Reuse the executors for this session even when React repeats the render. HQ registers cleanup
// with the account store for candidate credentials.
const coordinators = new WeakMap<
  AccountStore,
  WeakMap<ZeropsSessionValue["client"], AccountOperations>
>();

export function ZeropsAccountData({ children }: { readonly children: ReactNode }) {
  const { client, status, user, activeOrganization, updateVerifiedMemberships } =
    useZeropsSession();
  const registry = useContext(RegistryContext);
  const store = useMemo(() => makeAccountStore(registry), [registry]);
  const taskSources = useAccountTaskSources(store);
  useEffect(() => {
    registry.set(mateConversationStoreAtom, store);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      closeSharedMateSetupDemand(store);
      if (registry.get(mateConversationStoreAtom) === store)
        registry.set(mateConversationStoreAtom, null);
    };
    const stop = onAccountLifetimeClose(close);
    return () => {
      stop();
      close();
    };
  }, [registry, store]);
  useMateFeeds(store);
  const observation = useMemo(
    () =>
      observeAccount({
        store,
        wire: makeZeropsWire({ client }),
        repairSession: repairZeropsSession(client),
      }),
    [client, store],
  );
  const logs = useAccountBuildLogs(client, store);
  const reveal = useMemo(() => makeVaultReveal(client), [client]);
  const database = useAccountDatabase(store);
  useAccountWorkspace(store);
  const selectedId = activeOrganization?.id;
  const userId = user?.id;
  const organization = useMemo(
    () =>
      status === "signed-in" && userId !== undefined && selectedId !== undefined
        ? makeOrganizationRef(
            {
              apiOrigin: makeZeropsApiOrigin(client.baseUrl),
              accountId: ZeropsAccountId.make(userId),
            },
            selectedId,
          )
        : null,
    [client.baseUrl, selectedId, status, userId],
  );
  const orgId = organization?.organizationId ?? null;
  const membership = useAtomValue(store.data.fact("organizationUser", orgId ?? ""));
  useEffect(() => {
    if (orgId === null) return;
    return observation.demandDetail({ family: "organizationUser", ownerId: orgId });
  }, [observation, orgId]);
  useEffect(() => {
    if (membership.kind === "known") updateVerifiedMemberships(membership.value);
  }, [membership, updateVerifiedMemberships]);
  const currentMembership = useAtomValue(store.data.project(platformMembership, orgId ?? ""));
  const viewer = currentMembership.viewer;

  // The account's lifetime closes (sign-out, another account) before React unmounts this, and
  // disposes the registry right after: the account's data ends first, so what the unmounting
  // screens still release publishes nothing.
  useEffect(() => onAccountLifetimeClose(observation.close), [observation]);
  // The one owner of the Zerops listing: an organization's inventory invalidated is read again.
  useEffect(
    () =>
      onZeropsInvalidation((invalidation) => {
        if (invalidation.topic === "inventory")
          observation.rereadListing(invalidation.organization.organizationId);
      }),
    [observation],
  );
  useEffect(() => {
    observation.show(orgId, user ?? undefined);
  }, [observation, orgId, user]);
  // The person's access moving in Zerops' own data has HQ read again what it shows them.
  useEffect(
    () => followAccessChanges(registry, observation.accessChanged),
    [observation, registry],
  );
  useEffect(() => () => observation.stop(), [observation]);
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    // Visible is enough: `navigator.onLine` can say offline while requests flow, and resuming
    // through a real outage only fails the reads it makes.
    const resume = () => {
      if (document.visibilityState === "visible") observation.resume();
    };
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    document.addEventListener("resume", resume);
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      document.removeEventListener("resume", resume);
    };
  }, [observation]);
  const value = useMemo(
    () => ({
      data: store.data,
      database,
      viewer,
      organization,
      orgId,
      demandDetail: observation.demandDetail,
      renewHeld: observation.renewHeld,
      readDetail: observation.readDetail,
      revalidate: observation.revalidate,
      retryDetail: observation.retryDetail,
      retry: observation.retry,
      showHq: observation.showHq,
      readNavigation: observation.readNavigation,
      readAppWork: observation.readAppWork,
      moveOffers: observation.moveOffers,
      logs,
      reveal,
      compare: observation.compare,
    }),
    [viewer, database, logs, observation, organization, orgId, reveal, store],
  );
  // Each open Mate's attention straight from it, and what the person saw of its results to HQ.
  useOpenMatesAttention(store);
  useMateResultsSeen(store, orgId, observation.seen);
  // The operations are built here, over the store this mount owns: no screen reaches its writer.
  const operations = useMemo(() => {
    let byClient = coordinators.get(store);
    if (byClient === undefined) {
      byClient = new WeakMap();
      coordinators.set(store, byClient);
    }
    const held = byClient.get(client);
    if (held !== undefined) return held;
    const active = captureAccountLifetime();
    const wired = accountOperations(store, registry, {
      hq: makeHqExecutor({
        apiOf: hqWritesOf,
        active,
        hqProjectIdOf,
        gitStore: store,
        store,
      }),
      zerops: makeZeropsExecutor({
        client,
        viewerOf: (orgId) => platformMembership.derive(readsOfState(store.state()), orgId).viewer,
        active,
        readDetail: observation.readDetail,
        store,
        demandDetail: observation.demandDetail,
        revalidate: (orgId, demand) => {
          if (registry.get(accountReadsAtom)?.orgId === orgId) observation.revalidate(demand);
        },
      }),
    });
    byClient.set(client, wired);
    return wired;
  }, [client, observation, registry, store]);
  // The account's reads move to each new value as it comes, never unset between: a moment without
  // them would read every organization's listing as gone. They go only with this mount.
  useLayoutEffect(() => {
    if (!observation.closed())
      registry.set(accountReadsAtom, {
        data: store.data,
        organization,
        demandDetail: observation.demandDetail,
        renewHeld: observation.renewHeld,
      });
  }, [observation, organization, registry, store]);
  useEffect(
    () => () => {
      if (!observation.closed()) registry.set(accountReadsAtom, null);
    },
    [observation, registry],
  );
  return (
    <AccountStoreContext value={store}>
      <MateImages store={store}>
        <AccountDataContext value={value}>
          <MateBrowserFrames store={store}>
            <MateMacViews store={store}>
              <AccountOperationsContext value={operations}>
                <TaskSourceSettingsContext value={taskSources}>
                  {children}
                </TaskSourceSettingsContext>
              </AccountOperationsContext>
            </MateMacViews>
          </MateBrowserFrames>
        </AccountDataContext>
      </MateImages>
    </AccountStoreContext>
  );
}
