/**
 * An application's address list, as the Browser, the pill, the panel and the Draft pane list it:
 * each Stage's and the Production's doors as `placePage` answers them, open where it says so, then
 * Dev's: each Mate's Drafts, its changes' previews and its main's previews as its runs report
 * names them (HQ's `runs`), each said open by the one rule (`isOpen`) where it is listed. A preview
 * of a Mate that wakes previews stands by its run, and stays listed asleep (`isListed`) while its
 * change stands on it; so does a Draft whose dev copy's pool sleeps, of a Mate that wakes dev
 * copies, at the address it last served.
 *
 * @module data/projections/place/appAddresses
 */
import type { ZeropsLease, ZeropsMateCopies } from "@t3tools/contracts";
import type { HqChange, HqRun, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqEnvironmentIdentity } from "@t3tools/shared/hqEnvironment";

import type { ZeropsService } from "../../../zerops/api/service.ts";
import { standsOnRun } from "../../../zerops/changeSites.ts";
import type { GroupFlow, GroupFlowAddress, GroupFlowStop } from "../../../zerops/groupFlow.ts";
import type { Known } from "../../../zerops/knowledge/known.ts";
import {
  draftAddressLine,
  draftVersionParts,
  type DraftAddressVersion,
} from "../../../zerops/draftAddress.ts";
import { draftAtAddress, isMateDraft } from "../../../zerops/mateAddresses.ts";
import {
  isBrowsableUrl,
  mateParts,
  poolWorkspaceServers,
  type MatePartEntry,
} from "../../../zerops/mateParts.ts";
import { PHASE_WORDS as addressRoleTitle, PLACE_WORDS } from "../../../zerops/phaseWords.ts";
import { isListed, type AddressPlace, type AppAddress } from "../../../zerops/placeAddresses.ts";
import type { FlowPullRequest } from "../../../zerops/projectFlow.ts";
import type { ZeropsPublicRoute } from "../../../zerops/publicRoutes.ts";
import type { PoolPair } from "../../../zerops/servicePairs.ts";
import { namedAddress } from "../../../zerops/work/placeLine.ts";
import { changeWorkTitle } from "../../../zerops/work/workTitle.ts";
import { copyStanding } from "../../../zerops/work/workStep.ts";
import { yourAppHas, type YourAppHas, type YourAppRead } from "../../../zerops/yourAppHas.ts";
import { answersOf, isOpen, knownNotServing, previewRunStands } from "./addressAnswers.ts";
import {
  placeVersion,
  placeVersionLines,
  placeVersionParts,
  type PlaceMoment,
  type ProductionVersion,
  type StageVersion,
} from "./placeVersion.ts";

/** The version an address serves, by its stop. */
export type AddressVersion =
  | ({ readonly role: "draft" } & DraftAddressVersion)
  | { readonly role: "preview"; readonly has: YourAppHas | undefined }
  | { readonly role: "main" }
  | StageVersion
  | ProductionVersion;

type PreviewPlacement = NonNullable<NonNullable<AppAddress["change"]>["preview"]>;

type AddressStop = Extract<AddressVersion, { role: "production" | "stage" }> & {
  readonly environmentId?: string;
  readonly projectId: string | undefined;
  readonly name: string | undefined;
  readonly addresses: ReadonlyArray<
    Pick<GroupFlowAddress, "service" | "url" | "state" | "answers" | "open"> &
      Partial<Pick<GroupFlowAddress, "ownDomain" | "frontDoor">>
  >;
  readonly versionKey: string | undefined;
  /** It deploys a newer version while it serves the one before (`AppAddress.building`). */
  readonly building?: true;
};

export interface AppPlaceAddressRead {
  readonly groupFlow: Pick<GroupFlow, "production" | "stages"> | undefined;
  readonly flow:
    | {
        readonly environments: ReadonlyArray<Pick<HqEnvironmentIdentity, "id" | "target">>;
        readonly merged: ReadonlyArray<
          Pick<FlowPullRequest, "repos" | "number" | "mergedAt" | "work">
        >;
      }
    | undefined;
  readonly productionSince: string | undefined;
}

/**
 * Place addresses describe the active version, even while a different one builds; a Stage names
 * the change it serves by the Work title on its own record.
 */
export function appPlaceStops(
  { groupFlow, flow, productionSince }: AppPlaceAddressRead,
  stageTitle: (name: string) => string,
): ReadonlyArray<AddressStop> {
  if (groupFlow === undefined) return [];
  const place = (stop: GroupFlowStop, role: "production" | "stage"): ReadonlyArray<AddressStop> => {
    if (stop.state === "empty") return [];
    const environment = flow?.environments.find(({ id }) => id === stop.id);
    const version = placeVersion(
      stop,
      role === "stage" ? { role, merged: flow?.merged } : { role, since: productionSince },
    );
    if (version === undefined && stop.addresses.length === 0) return [];
    const evidence = {
      ...(stop.state === "deploying" && stop.served !== undefined
        ? { building: true as const }
        : {}),
      environmentId: stop.id,
      projectId: environment?.target.kind === "zerops" ? environment.target.projectId : stop.id,
      addresses: stop.addresses,
    };
    if (role === "stage") {
      const name = stageTitle(stop.name);
      const stage = version?.role === "stage" ? version : undefined;
      return [
        {
          ...evidence,
          role,
          ...(stage?.label === undefined ? {} : { label: stage.label }),
          ...(stage?.title === undefined ? {} : { title: stage.title }),
          ...(stage?.at === undefined ? {} : { at: stage.at }),
          name: name === "Stage" ? undefined : name,
          versionKey: version?.key,
        },
      ];
    }
    const live = version?.role === "production" ? version : undefined;
    return [
      {
        ...evidence,
        role,
        name: undefined,
        ...(live?.label === undefined ? {} : { label: live.label }),
        ...(live?.at === undefined ? {} : { at: live.at }),
        versionKey: version?.key,
      },
    ];
  };
  const { production, stages } = groupFlow;
  const productionPlaces: ReadonlyArray<AddressStop> =
    production.kind === "outside"
      ? [
          {
            role: "production",
            outside: true,
            projectId: undefined,
            name: undefined,
            addresses: production.addresses,
            versionKey: undefined,
          },
        ]
      : "stop" in production
        ? place(production.stop, "production")
        : [];
  return [...productionPlaces, ...stages.flatMap((stop) => place(stop, "stage"))];
}

type AddressSite = {
  readonly service: string;
  readonly url: string | undefined;
  readonly routePort?: number | undefined;
  /** Its run builds a newer version while it serves the one before (`AppAddress.building`). */
  readonly building?: true;
} & (
  | {
      readonly kind: "draft";
      readonly change: number;
      /** Its pooled copy's lease acquisition: a pool hands the host out again to a later lease. */
      readonly acquiredAt?: string;
      /** The part its dev run serves, by its stage hostname (`HqRun.part`), where its run says. */
      readonly part?: string;
      readonly version: Extract<AddressVersion, { role: "draft" }>;
      /** Its dev run asleep or waking, where its Mate wakes dev copies: then it says how it stands. */
      readonly run?: Extract<HqRun["state"], "asleep" | "waking">;
    }
  | {
      readonly kind: "preview";
      readonly change: number;
      /** The part it previews, by its stage hostname (`HqRun.part`). */
      readonly part: string;
      readonly has: YourAppHas | undefined;
      /** Its run's state, where its Mate wakes previews: then the run says how it stands. */
      readonly run?: HqRun["state"];
    }
  | { readonly kind: "main" }
);

export interface MateAddressFacts {
  readonly projectId: string;
  /** Its live public routes: the only ones its sites stand on (`appAddresses`). */
  readonly routes: ReadonlyArray<ZeropsPublicRoute> | undefined;
  readonly hostnames: ReadonlyArray<string> | undefined;
  readonly controlPlane: string | undefined;
  readonly pools: ReadonlyArray<string> | undefined;
  readonly leases: ReadonlyArray<ZeropsLease> | undefined;
  readonly poolPairs: ReadonlyArray<PoolPair> | undefined;
  readonly standIns?: ReadonlyArray<string> | undefined;
  readonly yourApp?: YourAppRead | undefined;
  readonly copies?: Known<ZeropsMateCopies> | undefined;
  readonly repositories?: ReadonlyArray<RepoListEntry> | undefined;
  /** Its overview says it wakes previews (`mateWakesPreviews`): an asleep one is still listed. */
  readonly wakesPreviews?: boolean;
  /** Its overview says it wakes dev copies (`mateWakesDevCopies`): an asleep Draft is still listed. */
  readonly wakesDevCopies?: boolean;
}

/**
 * An address a Mate's own dev copy serves at, whatever it holds: a Draft, `main`, or work the Mate
 * has not pushed yet. Only a conversation's browser lists it (`browserAddressList`); the
 * application's list keeps to Drafts.
 */
interface MateDevSite {
  readonly key: string;
  readonly service: string;
  readonly url: string;
  readonly routePort?: number | undefined;
}

export type MateAddressSite = { readonly key: string } & (
  | (Extract<AddressSite, { kind: "draft" }> & { readonly unsaved: boolean })
  | Extract<AddressSite, { kind: "preview" | "main" }>
);

const matePartsOf = (mate: MateAddressFacts) =>
  mateParts({
    services: (mate.hostnames ?? []).map((hostname) => ({ hostname })),
    routes: mate.routes ?? [],
    controlPlane: mate.controlPlane,
    pools: mate.pools,
    poolPairs: mate.poolPairs,
    previewParts: mate.yourApp?.runs?.filter(({ slot }) => slot === "main"),
    standIns: mate.standIns,
    leases: mate.leases,
  });

/** Copy evidence identifies the checkout and the servers on that copy. */
export const readsAddressCopies = (mate: MateAddressFacts): boolean =>
  (mate.pools ?? []).length > 0 ||
  (mate.yourApp?.history?.some((change) => isMateDraft(change, mate.projectId)) ?? false);

/** Match the Mate's routes to its parts and current Drafts, then list what its runs report serves. */
export function mateAddressSites(mate: MateAddressFacts) {
  const { parts } = matePartsOf(mate);
  const { projectId, yourApp } = mate;
  const drafts = (yourApp?.history ?? []).filter((change) => isMateDraft(change, projectId));
  const leasesByAlias = new Map(mate.leases?.map((lease) => [lease.alias, lease]));
  // A copy's dev run, by its lease alias or dev service (zcp's runs `host`), while its pool sleeps.
  // The part each dev run serves, by its lease alias or dev service (zcp's runs `host`).
  const devParts = new Map(
    (yourApp?.runs ?? []).flatMap((run) => (run.slot === "dev" ? [[run.host, run.part]] : [])),
  );
  const asleepCopies = new Map(
    mate.wakesDevCopies === true
      ? (yourApp?.runs ?? []).flatMap((run) =>
          run.slot === "dev" && (run.state === "asleep" || run.state === "waking")
            ? [[run.host, { state: run.state, address: run.address }] as const]
            : [],
        )
      : [],
  );
  const sites = new Map<string, MateAddressSite>();
  const devs: Array<MateDevSite> = [];
  const add = (
    site: MateAddressSite,
    otherAddresses: ReadonlyArray<
      Pick<MatePartEntry["otherAddresses"][number], "url" | "routePort">
    >,
  ) => {
    if (sites.has(site.key)) return;
    sites.set(site.key, site);
    for (const { url, routePort } of otherAddresses) {
      const key = `${site.key}:${url}`;
      sites.set(key, { ...site, key, url, routePort });
    }
  };
  for (const part of parts) {
    for (const { otherAddresses, key, service, url, routePort } of part.dev) {
      const lease = leasesByAlias.get(service);
      const poolServers =
        part.pooled && lease !== undefined ? poolWorkspaceServers(lease).servers : undefined;
      const reported = poolServers?.filter(({ status }) => !knownNotServing(status));
      const asleep = asleepCopies.get(service);
      const draftUrl = url ?? reported?.[0]?.url ?? asleep?.address;
      const others: ReadonlyArray<
        Pick<MatePartEntry["otherAddresses"][number], "url" | "routePort">
      > = reported?.filter((server) => server.url !== draftUrl) ?? otherAddresses;
      if (draftUrl !== undefined)
        for (const each of [{ url: draftUrl, routePort }, ...others])
          devs.push({
            key: each.url === draftUrl ? key : `${key}:${each.url}`,
            service,
            url: each.url,
            routePort: each.routePort,
          });
      const draft =
        draftUrl === undefined
          ? undefined
          : draftAtAddress({
              drafts,
              service,
              pooled: part.pooled,
              lease,
              repositories: mate.repositories,
              copies: mate.copies,
            });
      if (draft === undefined) continue;
      const unsaved = lease?.unsaved;
      const devPart = devParts.get(service);
      add(
        {
          key,
          service,
          url: draftUrl,
          routePort,
          kind: "draft",
          change: draft.number,
          ...(part.pooled && lease?.acquiredAt !== undefined
            ? { acquiredAt: lease.acquiredAt }
            : {}),
          ...(devPart === undefined ? {} : { part: devPart }),
          version: {
            role: "draft",
            title: changeWorkTitle(draft),
            number: draft.number,
            // Beside its Preview, newer than the version accepted there, as its card says.
            ...(copyStanding(draft).ahead && draft.acceptedVersion !== undefined
              ? { newerThan: draft.acceptedVersion.number }
              : {}),
          },
          unsaved: unsaved !== undefined && (unsaved.fileCount > 0 || unsaved.unpushedCommits > 0),
          ...(asleep === undefined ? {} : { run: asleep.state }),
        },
        others,
      );
    }
  }
  // A change's previews and the main's previews, each at the address zcp reports it serves at.
  for (const run of yourApp?.runs ?? []) {
    if (run.address === undefined || run.slot === "dev") continue;
    const site = {
      key: `run:${run.host}`,
      service: run.host,
      url: run.address,
      ...(run.state === "building" ? { building: true as const } : {}),
    };
    if (run.slot === "main") add({ ...site, kind: "main" }, []);
    else if (run.change !== undefined && yourApp !== undefined) {
      const ofRun = ({ number, mateProjectId }: Pick<HqChange, "number" | "mateProjectId">) =>
        number === run.change && mateProjectId === projectId;
      const change = yourApp.changes?.find(ofRun) ?? yourApp.history?.find(ofRun);
      // Stopped by newer work, not asleep: a wake would start the Draft's dev copies, never this.
      const sleeps = run.state === "asleep" || run.state === "waking";
      if (sleeps && standsOnRun(change?.open, run) === false) continue;
      add(
        {
          ...site,
          kind: "preview",
          change: run.change,
          part: run.part,
          has: yourAppHas({ ...yourApp, mateProjectId: projectId, change: run.change }),
          ...(mate.wakesPreviews === true ? { run: run.state } : {}),
        },
        [],
      );
    }
  }
  return { sites: [...sites.values()], drafts, devs };
}

export interface AppAddressesInput {
  readonly places: ReadonlyArray<AddressStop>;
  readonly mates: ReadonlyArray<{
    readonly projectId: string;
    readonly name: string;
    readonly mine?: boolean;
    /**
     * Zerops lists it stopped (`matesStopped`): its runs report is what it last told HQ, so none of
     * its sites serves or wakes, and each is closed with its Mate named stopped.
     */
    readonly stopped?: true;
    readonly sites: ReadonlyArray<AddressSite>;
    readonly deployments: ReadonlyMap<string, string>;
    readonly copies?: Known<ZeropsMateCopies> | undefined;
    readonly drafts?: ReadonlyArray<Pick<HqChange, "repos" | "number">> | undefined;
    readonly crewCopies?: ReadonlyArray<AppAddress>;
    readonly devs?: ReadonlyArray<MateDevSite>;
  }>;
  readonly services: Readonly<
    Record<
      string,
      | ReadonlyArray<Pick<ZeropsService, "name" | "status" | "activeAppVersion" | "base">>
      | undefined
    >
  >;
  readonly formatMoment: PlaceMoment;
}

const hasWord = (word: string | undefined): word is string => word !== undefined && word !== "";

/** The title has a reserved position so a surface can render it separately. */
function addressVersionParts(
  version: AddressVersion,
  formatMoment: PlaceMoment,
): ReadonlyArray<string | undefined> {
  switch (version.role) {
    case "draft":
      return draftVersionParts(version);
    case "preview": {
      const { has } = version;
      return has === undefined
        ? []
        : [
            has.title,
            has.main === undefined
              ? `version ${has.version}`
              : `version ${has.version} ${has.main}`,
            formatMoment(has.at, "accepted "),
          ];
    }
    case "main":
      return [];
    case "stage":
    case "production":
      return placeVersionParts(version, formatMoment);
  }
}

function versionLine(version: AddressVersion, formatMoment: PlaceMoment): ReadonlyArray<string> {
  if (version.role === "draft") return draftAddressLine(version);
  return [addressRoleTitle[version.role], ...addressVersionParts(version, formatMoment)].filter(
    hasWord,
  );
}

function answerLine(
  version: AddressVersion,
  { answers, sleep }: Pick<AppAddress, "answers" | "sleep">,
  line: ReadonlyArray<string>,
): ReadonlyArray<string> {
  if (sleep !== undefined) return [...line, sleep];
  return (version.role === "preview" || version.role === "main") && answers === "stopped"
    ? [...line, "stopped"]
    : line;
}

function placeTab(place: AddressStop): string {
  const label = addressRoleTitle[place.role];
  if (place.role === "stage") return place.name ? `${label} · ${place.name}` : label;
  return place.label ? `${label} ${place.label}` : label;
}

function siteTab(site: AddressSite, name: string): string {
  const label = addressRoleTitle[site.kind];
  if (site.kind === "main") return `${label} · ${name}`;
  const version = site.kind === "preview" ? site.has?.version : undefined;
  return `${label} #${site.change}${version === undefined ? "" : ` v${version}`}`;
}

function siteVersion(site: AddressSite, deployed: string | undefined): string {
  if (site.kind === "draft") return JSON.stringify([site.change, deployed]);
  if (site.kind === "main") return JSON.stringify([site.kind, deployed]);
  return JSON.stringify([site.kind, site.change, site.has?.version, deployed]);
}

const addressPlaces = ["draft", "preview", "main", "stage", "production"] as const;

/** The reader's Mates first, keeping the application order within each group. */
function addressMatesInOrder<Mate extends { readonly mine?: boolean | undefined }>(
  mates: ReadonlyArray<Mate>,
): ReadonlyArray<Mate> {
  return [...mates].sort((left, right) => Number(right.mine === true) - Number(left.mine === true));
}

export function addressGroups(addresses: ReadonlyArray<AppAddress>) {
  const rowsByPlace = new Map<AddressPlace, Array<AppAddress>>();
  for (const address of addresses) {
    if (!isListed(address)) continue;
    const place = address.place;
    const rows = rowsByPlace.get(place);
    if (rows === undefined) rowsByPlace.set(place, [address]);
    else rows.push(address);
  }
  return addressPlaces.flatMap((place) => {
    const rows = rowsByPlace.get(place);
    return rows === undefined ? [] : [{ place, title: addressRoleTitle[place], rows }];
  });
}

/** One entry per host, in ladder order with the reader's Mates first within each place. */
export function appAddresses(input: AppAddressesInput): ReadonlyArray<AppAddress> {
  const byHost = new Map<string, AppAddress>();
  const add = (
    {
      url,
      service,
      projectId,
      standsAt,
    }: Pick<GroupFlowAddress, "service" | "url"> & {
      readonly projectId: string | undefined;
      /**
       * Whether it serves and is open: a place's door says both (`placePage`), a Mate's site is
       * asked and judged by the one rule (`isOpen`); a preview its Mate wakes, by its run.
       */
      readonly standsAt: (host: string) => Pick<AppAddress, "answers" | "open" | "sleep">;
    },
    address: Omit<
      AppAddress,
      "key" | "host" | "url" | "answers" | "open" | "sleep" | "listed" | "line" | "serviceType"
    >,
    version: AddressVersion,
  ) => {
    const host = isBrowsableUrl(url) ? new URL(url).hostname : undefined;
    if (host === undefined || byHost.has(host)) return;
    const { place } = address;
    const stands = standsAt(host);
    if (place === "draft" && !isListed(stands)) return;
    const line = answerLine(version, stands, versionLine(version, input.formatMoment));
    const serviceType =
      projectId === undefined
        ? undefined
        : input.services[projectId]?.find(({ name }) => name === service)?.base;
    byHost.set(host, {
      ...address,
      key: host,
      host,
      url,
      ...stands,
      listed: isListed(stands),
      line,
      serviceType,
    });
  };
  for (const kind of ["production", "stage"] as const) {
    for (const place of input.places.filter((place) => place.role === kind)) {
      // In the place's order, own domains first (`applicationPlaces`).
      for (const source of place.addresses)
        add(
          {
            ...source,
            projectId: place.projectId,
            standsAt: () => ({ answers: source.answers, open: source.open }),
          },
          {
            place: kind,
            kind,
            state: source.state,
            ...(place.environmentId === undefined ? {} : { environmentId: place.environmentId }),
            ...(place.projectId === undefined ? {} : { projectId: place.projectId }),
            part: source.service,
            ownDomain: source.ownDomain === true,
            ...(source.frontDoor === undefined ? {} : { frontDoor: source.frontDoor }),
            ...(place.building === true ? { building: true as const } : {}),
            tab: placeTab(place),
            versionKey: place.versionKey,
          },
          place,
        );
    }
  }
  for (const kind of ["preview", "main", "draft"] as const) {
    for (const { projectId, name, stopped, sites, deployments } of input.mates) {
      for (const site of sites) {
        if (site.kind !== kind || site.url === undefined) continue;
        const change = site.kind === "main" ? undefined : site.change;
        const version = site.kind === "preview" ? site.has?.version : undefined;
        const placement: PreviewPlacement | undefined =
          version === undefined ? undefined : { kind: "version", number: version };
        const { service, routePort } = site;
        add(
          {
            url: site.url,
            service,
            projectId,
            standsAt: (host) => {
              if (stopped === true) return { answers: "stopped", open: false };
              const run =
                site.kind !== "main" && site.run !== undefined
                  ? previewRunStands(site.run)
                  : undefined;
              const asked = answersOf({ place: kind, projectId, service, host, routePort }, input);
              // A Draft whose run last read running does not serve once its copy's service is down.
              const down = kind === "draft" && run?.sleep === undefined && asked === "stopped";
              const answers = down ? asked : (run?.answers ?? asked);
              // A Mate's sites stand on its live routes only (`MateAddressFacts.routes`).
              return {
                answers,
                open: isOpen({ place: kind, state: "live", answers }),
                ...(run?.sleep === undefined ? {} : { sleep: run.sleep }),
              };
            },
          },
          {
            place: kind,
            kind: site.kind,
            // A Mate's sites stand on its live routes only (`MateAddressFacts.routes`).
            state: "live",
            mate: { projectId, name, ...(stopped === true ? { stopped } : {}) },
            part: site.service,
            ...(change === undefined
              ? {}
              : {
                  change: {
                    number: change,
                    ...(placement === undefined ? {} : { preview: placement }),
                    ...(site.kind === "draft" && site.acquiredAt !== undefined
                      ? { acquiredAt: site.acquiredAt }
                      : {}),
                    ...(site.kind !== "main" && site.part !== undefined ? { part: site.part } : {}),
                  },
                }),
            ...(site.building === true ? { building: true as const } : {}),
            tab: siteTab(site, name),
            versionKey: siteVersion(site, deployments.get(site.service)),
          },
          site.kind === "draft"
            ? site.version
            : site.kind === "preview"
              ? { role: "preview", has: site.has }
              : { role: "main" },
        );
      }
    }
  }
  for (const { projectId, crewCopies, drafts } of input.mates) {
    for (const address of crewCopies ?? []) {
      const listed = byHost.get(address.host);
      if (listed !== undefined && (listed.mate?.projectId !== projectId || listed.kind !== "draft"))
        continue;
      const { change } = address;
      if (change !== undefined && drafts?.some(({ number }) => number === change.number)) {
        byHost.set(address.host, address);
      } else {
        byHost.delete(address.host);
      }
    }
  }
  const tabCounts = new Map<string, number>();
  for (const { tab } of byHost.values()) tabCounts.set(tab, (tabCounts.get(tab) ?? 0) + 1);
  const mateOrder = new Map(
    addressMatesInOrder(input.mates).map(({ projectId }, index) => [projectId, index]),
  );
  const placeRank = (address: AppAddress) => addressPlaces.indexOf(address.place);
  const mateRank = (address: AppAddress) => mateOrder.get(address.mate?.projectId ?? "") ?? 0;
  const ordered = [...byHost.values()].sort(
    (left, right) => placeRank(left) - placeRank(right) || mateRank(left) - mateRank(right),
  );
  return ordered.map((address) =>
    (tabCounts.get(address.tab) ?? 0) > 1
      ? { ...address, tab: `${address.tab} · ${address.host}` }
      : address,
  );
}

/**
 * A Mate's own dev copy at its address, as its browser names it ("Dev · appdev"): at Draft by
 * its stop, open on its copy's word as a Draft's address is (`answersOf`).
 */
function mateDevAddress(
  mate: Pick<AppAddressesInput["mates"][number], "projectId" | "name">,
  { service, url, routePort }: MateDevSite,
  input: AppAddressesInput,
): AppAddress | undefined {
  if (!isBrowsableUrl(url)) return undefined;
  const host = new URL(url).hostname;
  const { projectId, name } = mate;
  const answers = answersOf({ place: "draft", projectId, service, host, routePort }, input);
  const open = isOpen({ place: "draft", state: "live", answers });
  const tab = `${PLACE_WORDS.dev} · ${service}`;
  return {
    key: host,
    host,
    url,
    place: "draft",
    kind: "dev",
    mate: { projectId, name },
    part: service,
    state: "live",
    answers,
    open,
    listed: isListed({ open }),
    tab,
    line: [PLACE_WORDS.dev, service],
    versionKey: undefined,
  };
}

/**
 * What a conversation's browser shows, and its panel tab names: the application's addresses, then
 * its crew's copies, then its Mate's own dev copies (`MateDevSite`), each at a host not already
 * among them. A Mate's dev site is where a person tries what it just built, Draft or not: every
 * part a turn or a change offers to open beside the chat stands here.
 */
export function browserAddressList(
  addresses: ReadonlyArray<AppAddress>,
  input: AppAddressesInput,
): ReadonlyArray<AppAddress> {
  const list = [...addresses];
  const hosts = new Set(addresses.map(({ host }) => host));
  const add = (address: AppAddress | undefined) => {
    if (address === undefined || hosts.has(address.host)) return;
    hosts.add(address.host);
    list.push(address);
  };
  for (const { crewCopies } of input.mates) for (const copy of crewCopies ?? []) add(copy);
  for (const mate of input.mates)
    for (const dev of mate.devs ?? []) add(mateDevAddress(mate, dev, input));
  return list;
}

/**
 * The application's address list as places name it, each Stage's and the Production's version
 * line (the Versions bar's places without a public address), from the same places, and what a
 * conversation's browser shows (`browserAddressList`).
 */
export function placeAddressLines(input: AppAddressesInput) {
  const addresses = appAddresses(input).map(namedAddress);
  return {
    addresses,
    versions: placeVersionLines(input.places, input.formatMoment),
    browserAddresses: browserAddressList(addresses, input),
  };
}
