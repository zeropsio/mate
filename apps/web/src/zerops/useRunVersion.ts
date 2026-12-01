import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  accountReadsAtom,
  changeReadOwner,
  hqChangeMetadata,
  makeRunVersionCommands,
} from "@t3tools/client-runtime/data";
import { versionRunsOf } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId, ZeropsVersionRun } from "@t3tools/contracts";
import type { ChangeLink, HqChange } from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useContext, useEffect, useMemo } from "react";
import { connectionAtomRuntime } from "~/connection/runtime";
import { randomUUID } from "~/lib/utils";
import { environmentPresentations } from "~/state/presentation";
import { currentAccountEnvironments } from "./accountEnvironments";
import { captureAccountLifetime } from "./accountLifetime";
import { useHqAppDetail } from "./useHqAppDetail";
import { useAccountDataOptional, useAccountStoreForAdapters } from "./accountData";
import { zeropsFeeds } from "./feeds";
import { zeropsMatesAtom } from "./useZeropsMates";

const connectionRegistry = connectionAtomRuntime.atom(EnvironmentRegistry);

const runVersionAvailable = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const mate = get(environmentPresentations.presentationAtom(environmentId));
    return (
      mate?.connection.phase === "connected" &&
      mate.serverConfig?.environment.capabilities.runVersion === true
    );
  }),
);

interface Source {
  readonly environmentId: EnvironmentId | undefined;
  readonly supported: boolean;
  readonly runs: ReadonlyArray<ZeropsVersionRun> | undefined;
}
const UNSUPPORTED: Source = { environmentId: undefined, supported: false, runs: undefined };

const runVersionSource = Atom.family((projectId: string) =>
  Atom.make((get): Source => {
    const directory = get(zeropsMatesAtom);
    const entries = [...directory].filter(([, mate]) => mate?.projectId === projectId);
    const environmentId = entries.length === 1 ? entries[0]?.[0] : undefined;
    if (environmentId === undefined) return UNSUPPORTED;
    if (!get(runVersionAvailable(environmentId))) return { ...UNSUPPORTED, environmentId };
    return {
      environmentId,
      supported: true,
      runs: versionRunsOf(get(zeropsFeeds.copies(environmentId))),
    };
  }),
);

/** Run facts come from the same Mate-wide feed as the dev copies. */
export function useRunVersionSource(projectId: string) {
  return useAtomValue(runVersionSource(projectId));
}

export function useRunVersionCommands() {
  const store = useAccountStoreForAdapters();
  const atoms = useContext(RegistryContext);
  const registry = Option.getOrUndefined(AsyncResult.value(useAtomValue(connectionRegistry)));
  return useMemo(() => {
    if (store === null || registry === undefined) return undefined;
    const isCurrent = captureAccountLifetime();
    return makeRunVersionCommands({
      store,
      registry,
      available: (id) => isCurrent() && atoms.get(runVersionAvailable(id)),
      hold: (id) => {
        const releaseMate = currentAccountEnvironments()?.hold(id);
        const releaseCopies = atoms.mount(zeropsFeeds.copies(id));
        return () => {
          releaseCopies();
          releaseMate?.();
        };
      },
      makeId: randomUUID,
    });
  }, [atoms, registry, store]);
}

export interface RunVersionRead {
  readonly link: ChangeLink;
  readonly version: number;
}

const ownerOf = (read: RunVersionRead): string =>
  changeReadOwner({ link: read.link, snapshot: { version: read.version } });

const NO_READS = Atom.make(new Map<string, ReturnType<typeof hqChangeMetadata.derive>>());

/** Hold the immutable HQ versions named by the running trees or an open confirmation. */
export function useRunVersionReads(requests: ReadonlyArray<RunVersionRead>) {
  const account = useAccountDataOptional();
  const demand = useAtomValue(accountReadsAtom)?.demandDetail;
  const orgId = account?.orgId;
  const data = account?.data;
  const key = JSON.stringify([...new Set(requests.map(ownerOf))].sort());
  useEffect(() => {
    if (demand === undefined || orgId == null) return;
    const releases = (JSON.parse(key) as string[]).map((ownerId) =>
      demand({ family: "hqChangeMetadata", ownerId }),
    );
    return () => releases.forEach((release) => release());
  }, [demand, key, orgId]);
  const reads = useAtomValue(
    useMemo(() => {
      if (data === undefined || orgId == null || key === "[]") return NO_READS;
      const owners = JSON.parse(key) as string[];
      return Atom.make(
        (get) =>
          new Map(
            owners.map((owner) => [owner, get(data.project(hqChangeMetadata, { orgId, owner }))]),
          ),
      );
    }, [data, key, orgId]),
  );
  return useMemo(
    () => ({
      forVersion: (request: RunVersionRead) => reads.get(ownerOf(request)),
      versions: [...reads.values()].flatMap((read) =>
        read.kind !== "read" || read.detail.change.acceptedVersion === undefined
          ? []
          : [read.detail.change],
      ),
    }),
    [reads],
  );
}

export function usePublishedRunVersions(
  appId: string | undefined,
  runs: ReadonlyArray<ZeropsVersionRun>,
  navigation?: ReadonlyArray<Pick<HqChange, "repo" | "number">>,
) {
  const { repos, changes } = useHqAppDetail(runs.length === 0 ? null : (appId ?? null));
  const requests = runs.flatMap((run) => {
    if (appId === undefined || run.state === "stopped") return [];
    const reposOfNumber = new Set(
      (changes ?? navigation)
        ?.filter(({ number }) => number === run.change)
        .map(({ repo }) => repo),
    );
    const names = repos?.map(({ name }) => name) ?? [...reposOfNumber];
    return names.map((repo) => ({
      link: { appId, repo, number: run.change },
      version: run.version,
    }));
  });
  return useRunVersionReads(requests).versions;
}
