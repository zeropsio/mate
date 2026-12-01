/**
 * A Mate's public addresses: the Draft and Preview, the application's Stage and Production,
 * and other public services by their own names.
 *
 * The owner, 2026-10-03: "the browser automatically opens all tabs, imo it
 * shouldnt and you should be able to open each separately". Picking Browser
 * used to open a tab per address; now this list is what a person picks from,
 * in the conversation's top bar and in the Browser tab, and a tab exists only
 * for an address somebody opened.
 *
 * The Mate's own addresses are its parts (`mateParts`, the one reader the menu's Sites and the
 * Mate rows read too): each part's dev entries — a dev service's route, or each workspace the Mate
 * holds on a dev pool that opens by zcp's rule — and its preview, each by its real hostname (a
 * workspace by its alias, and the chat it is for); then every other public service by its name. A service's first route is its address: a second port
 * is the same page — except where a dev entry runs several dev servers (a monorepo's web and api):
 * then each running one is its own address, by the server's own name (its port where it has none),
 * never numbered. One dev server names nothing. The control plane serves Mate itself; browsing it from inside Mate is noise.
 *
 * Pure: no React, no store.
 */
import { draftDisposition, draftLook } from "./draftLook.ts";
import { projectNameInApp } from "./groups.ts";
import type { HqPlacement } from "./hq/placement.ts";
import { devServerName, isBrowsableUrl, mateParts, type MatePartLeaseChat } from "./mateParts.ts";
import { displayChangeTitle, type FlowPullRequest } from "./projectFlow.ts";
import { classicCopyRead } from "./serviceMap.ts";
import type { PoolPair } from "./servicePairs.ts";
import type { ZeropsTopologyGroup } from "./topology.ts";
import { resolveCommit, sameCommit } from "./versionName.ts";
import { previewAtAddress, type PreviewAtAddress, type YourAppRead } from "./yourAppHas.ts";
import type { ZeropsDevServer, ZeropsLease } from "@t3tools/contracts";
import type { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

export const addressRoleTitle = {
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
} as const;

export type MateAddressRole = keyof typeof addressRoleTitle;

export type AddressVersion =
  | { readonly role: "draft"; readonly title?: string; readonly number?: number }
  | { readonly role: "preview"; readonly standing: PreviewAtAddress }
  | { readonly role: "stage"; readonly title?: string; readonly at?: string }
  | {
      readonly role: "production";
      readonly release?: string;
      readonly at?: string;
      readonly outside?: true;
    };

export const isMateDraft = (change: HqChange, projectId: string): boolean =>
  change.mateProjectId === projectId &&
  change.repo !== RECIPE_REPO &&
  draftDisposition(change) === "open";

/** The HQ Draft that owns this address, by the copy's repository and branch. */
export function draftAtAddress(input: {
  readonly drafts: ReadonlyArray<HqChange> | undefined;
  readonly service: string;
  readonly pooled: boolean;
  readonly lease: ZeropsLease | undefined;
  readonly repositories: ReadonlyArray<RepoListEntry> | undefined;
  readonly copies: Parameters<typeof classicCopyRead>[1];
}): HqChange | undefined {
  const { drafts, service, pooled, lease, repositories, copies } = input;
  return drafts?.find((change) => {
    const repository = repositories?.find((repo) => repo.name === change.repo);
    return (
      draftLook({
        disposition: "open",
        mateGone: change.mateGone === true,
        branch: change.branch,
        repositoryUrl: repository?.url,
        repositoryRemote: repository?.remote?.url ?? repository?.follows,
        leases: lease === undefined ? [] : [lease],
        classic:
          !pooled && service === change.repo
            ? { hostname: service, ...classicCopyRead(service, copies) }
            : null,
      }).kind === "openable"
    );
  });
}

type StageChange =
  | Pick<HqChange, "repo" | "title" | "mergedSha" | "mergedAt">
  | Pick<FlowPullRequest, "kind" | "title" | "mergeCommitSha" | "mergedAt">;

/** A Stage's running commit can name only the merge that produced it. */
export function stageVersionChange<T extends StageChange>(
  commit: string | undefined,
  changes: ReadonlyArray<T> | undefined,
): T | undefined {
  if (commit === undefined || changes === undefined) return undefined;
  const shaOf = (change: StageChange) =>
    "repo" in change ? (change.mergedSha ?? undefined) : change.mergeCommitSha;
  const sha = resolveCommit(commit, changes.map(shaOf));
  return changes.find((change) => sameCommit(sha, shaOf(change)));
}

export function stageAddressVersion(
  commit: string | undefined,
  changes: ReadonlyArray<StageChange> | undefined,
): Extract<AddressVersion, { role: "stage" }> {
  const change = stageVersionChange(commit, changes);
  return change === undefined
    ? { role: "stage" }
    : {
        role: "stage",
        title: displayChangeTitle(change),
        ...(change.mergedAt == null ? {} : { at: change.mergedAt }),
      };
}

export interface MateAddress {
  /**
   * The tab's key and its title, unique in the list and stable: a service of
   * the Mate's own project by its hostname (a pool workspace by its lease's alias), one of another
   * project by its hostname and its role — or its project's name where two projects share the
   * role. A hostname holds no space, so the two never meet.
   */
  readonly service: string;
  readonly role: MateAddressRole | undefined;
  readonly url: string;
  /** The address without its scheme — what a row shows and what a person copies. */
  readonly host: string;
  /**
   * What a row names after the address's role: the service's real hostname (a workspace's alias,
   * and the chat it is for), with its environment's name only where its role has several — never
   * the role again.
   */
  readonly name: string;
  readonly version?: AddressVersion;
}

type GroupRole = "stage" | "prod";

/** A dev server as zcp read it on a dev service or a workspace. */
type DevServerAddress = Pick<ZeropsDevServer, "name" | "port" | "url" | "status">;
type EnvironmentRoute = {
  readonly service: string;
  readonly url: string;
  readonly version?: Extract<AddressVersion, { role: "stage" | "production" }>;
};

/**
 * A dev entry's running dev servers, each with an address, where it runs several; none where it
 * runs one or none, as its entry's own address is then the one.
 */
function runningServers(
  servers: ReadonlyArray<DevServerAddress> | undefined,
): ReadonlyArray<DevServerAddress & { readonly url: string }> {
  const running = (servers ?? []).flatMap((server) =>
    server.status === "running" && server.url !== undefined && isBrowsableUrl(server.url)
      ? [{ ...server, url: server.url }]
      : [],
  );
  return running.length > 1 ? running : [];
}

export interface MateAddressInput {
  /** The Mate's own project's services, in topology order. */
  readonly services: ReadonlyArray<{
    readonly hostname: string;
    readonly group: ZeropsTopologyGroup;
    /** The type-version, which tells a pool or a Box from a runtime (`servicePairs`). */
    readonly type?: string;
    readonly routes: ReadonlyArray<{ readonly url: string }>;
    /** The dev servers zcp last read on it (`devServersOf`); absent while unread. */
    readonly devServers?: ReadonlyArray<DevServerAddress> | undefined;
    readonly activeVersion?: Parameters<typeof previewAtAddress>[0]["activeVersion"];
    readonly addressVersion?: EnvironmentRoute["version"];
  }>;
  /** zcp's leases for the whole Mate, in the newest envelope its conversation read; absent unread. */
  readonly leases?: ReadonlyArray<ZeropsLease> | undefined;
  /** The Mate's chats bound to a lease, by title: what each workspace is for. */
  readonly leaseChats?: ReadonlyArray<MatePartLeaseChat> | undefined;
  /**
   * The pairs the conversation's last envelope keys by a dev pool (`poolPairsOf`); none before it
   * carries one.
   */
  readonly poolPairs?: ReadonlyArray<PoolPair> | undefined;
  /** The services that envelope marks as a repository's stand-in (`standInsOf`): they open nothing. */
  readonly standIns?: ReadonlyArray<string> | undefined;
  /** The Mate's own project's role tag, where it is a stage or a production. */
  readonly ownRole?: GroupRole | undefined;
  readonly mate?:
    | {
        readonly projectId: string;
        readonly preview: YourAppRead;
        readonly repositories: ReadonlyArray<RepoListEntry> | undefined;
        readonly copies: Parameters<typeof draftAtAddress>[0]["copies"];
      }
    | undefined;
  /** The Mate's group's stage and production projects the account holds, with their routes. */
  readonly environments?: ReadonlyArray<{
    readonly projectId: string;
    readonly name: string;
    readonly role: GroupRole;
    readonly routes: ReadonlyArray<EnvironmentRoute>;
  }>;
}

const ROLE_ORDER: ReadonlyArray<MateAddressRole | undefined> = [
  "draft",
  "preview",
  "stage",
  "production",
  undefined,
];

const ADDRESS_ROLE: Record<GroupRole, MateAddressRole> = { stage: "stage", prod: "production" };

const hostOf = (url: string) => url.replace(/^https?:\/\//u, "").replace(/\/$/u, "");

export function mateAddresses(input: MateAddressInput): ReadonlyArray<MateAddress> {
  // Infrastructure is never browsed (the control plane serves Mate itself), but a pool keying a
  // migrated part's pair stands there, so every service is handed to the reader.
  const { parts, others } = mateParts({
    services: input.services,
    routes: input.services
      .filter((service) => service.group !== "infrastructure")
      .flatMap((service) =>
        service.routes.map((route) => ({ service: service.hostname, url: route.url })),
      ),
    poolPairs: input.poolPairs,
    standIns: input.standIns,
    leases: input.leases,
    leaseChats: input.leaseChats,
    previewParts: input.mate?.preview.preview,
  });

  const addresses: Array<MateAddress> = [];
  const seenUrls = new Set<string>();
  const add = (
    key: string,
    role: MateAddressRole | undefined,
    url: string,
    name = key,
    version?: AddressVersion,
  ) => {
    if (!isBrowsableUrl(url) || seenUrls.has(url)) return;
    seenUrls.add(url);
    addresses.push({
      service: key,
      role,
      url,
      host: hostOf(url),
      name,
      ...(version === undefined ? {} : { version }),
    });
  };

  const projectRole = input.ownRole === undefined ? undefined : ADDRESS_ROLE[input.ownRole];
  const { mate } = input;
  const drafts = mate?.preview.history?.filter((change) => isMateDraft(change, mate.projectId));
  const services = new Map(input.services.map((service) => [service.hostname, service]));
  const leases = new Map(input.leases?.map((lease) => [lease.alias, lease]));
  for (const part of parts) {
    // A dev's first address stands for it: its running dev servers are listed from zcp's record.
    const devs = new Set<string>();
    for (const entry of part.dev) {
      if (entry.url === undefined || devs.has(entry.service)) continue;
      devs.add(entry.service);
      const name = entry.label === "dev" ? entry.service : `${entry.service} · ${entry.label}`;
      const lease = leases.get(entry.service);
      const draft = draftAtAddress({
        drafts,
        service: entry.service,
        pooled: part.pooled,
        lease,
        repositories: mate?.repositories,
        copies: mate?.copies,
      });
      const version: AddressVersion = {
        role: "draft",
        ...(draft === undefined ? {} : { title: displayChangeTitle(draft), number: draft.number }),
      };
      const several = runningServers(lease?.devServers ?? services.get(entry.service)?.devServers);
      if (several.length === 0) add(entry.service, "draft", entry.url, name, version);
      for (const server of several)
        add(
          `${entry.service} ${devServerName(server)}`,
          "draft",
          server.url,
          `${name} · ${devServerName(server)}`,
          version,
        );
    }
    const preview = part.preview;
    if (preview?.url === undefined) continue;
    const service = services.get(preview.service);
    const version: AddressVersion | undefined =
      projectRole === undefined
        ? {
            role: "preview",
            standing: previewAtAddress({
              read: mate?.preview,
              preview: mate?.preview.preview?.find((answer) => answer.part === preview.service),
              projectId: mate?.projectId ?? "",
              activeVersion: service?.activeVersion,
            }).standing,
          }
        : service?.addressVersion;
    add(preview.service, projectRole ?? "preview", preview.url, preview.service, version);
  }
  // A service's first route is its address: a second port is the same page.
  const listed = new Set<string>();
  for (const other of others) {
    if (listed.has(other.service)) continue;
    listed.add(other.service);
    add(
      other.service,
      projectRole,
      other.url,
      other.service,
      services.get(other.service)?.addressVersion,
    );
  }

  const environments = input.environments ?? [];
  for (const groupRole of ["stage", "prod"] as const) {
    const ofRole = environments.filter((environment) => environment.role === groupRole);
    for (const environment of ofRole) {
      const firstByService = new Map<string, EnvironmentRoute>();
      for (const entry of environment.routes) {
        if (!firstByService.has(entry.service) && isBrowsableUrl(entry.url))
          firstByService.set(entry.service, entry);
      }
      const role = ADDRESS_ROLE[groupRole];
      const suffix = ofRole.length === 1 ? role : environment.name;
      for (const { service, url, version } of firstByService.values())
        add(
          `${service} ${suffix}`,
          role,
          url,
          ofRole.length === 1 ? service : `${service} · ${environment.name}`,
          version,
        );
    }
  }
  // Two projects of one role and one name stay apart by the order the account lists them.
  const counts = new Map<string, number>();
  const unique = addresses.map((address) => {
    const seen = counts.get(address.service) ?? 0;
    counts.set(address.service, seen + 1);
    return seen === 0 ? address : { ...address, service: `${address.service} ${seen + 1}` };
  });
  return [...unique].sort(
    (left, right) => ROLE_ORDER.indexOf(left.role) - ROLE_ORDER.indexOf(right.role),
  );
}

/** A stage's or a production's role where HQ places a project as one. */
const roleOf = (placement: HqPlacement | undefined): GroupRole | undefined =>
  placement?.kind === "stage" ? "stage" : placement?.kind === "production" ? "prod" : undefined;

/**
 * What the account holds of the Mate's application for its addresses, as HQ places its projects
 * (`ZeropsProject.hq`): the Mate's own project's role, and the application's stage and production
 * projects with their routes. A project whose services are not read yet is left out until they
 * are, and `pending` says so — as it does while the Mate's own project is not held. Another
 * Mate's dev is that Mate's, never this one's.
 */
export function groupAddressEnvironments<
  P extends {
    readonly id: string;
    readonly name: string;
    readonly hq?: HqPlacement | undefined;
  },
>(input: {
  readonly projectId: string;
  readonly projects: ReadonlyArray<P>;
  readonly routesOf: (project: P) => ReadonlyArray<EnvironmentRoute> | undefined;
}): {
  readonly ownRole: GroupRole | undefined;
  readonly environments: NonNullable<MateAddressInput["environments"]>;
  readonly pending: boolean;
} {
  const own = input.projects.find((project) => project.id === input.projectId);
  if (own === undefined) return { ownRole: undefined, environments: [], pending: true };
  const ownRole = roleOf(own.hq);
  const appId = own.hq?.appId ?? null;
  if (appId === null) return { ownRole, environments: [], pending: false };
  let pending = false;
  const environments = input.projects.flatMap((project) => {
    if (project.id === input.projectId) return [];
    const role = roleOf(project.hq);
    if (project.hq?.appId !== appId || role === undefined) return [];
    const routes = input.routesOf(project);
    if (routes === undefined) {
      pending = true;
      return [];
    }
    return [{ projectId: project.id, name: projectNameInApp(project), role, routes }];
  });
  return { ownRole, environments, pending };
}
