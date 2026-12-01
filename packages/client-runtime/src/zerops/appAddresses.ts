import type { ZeropsMateCopies } from "@t3tools/contracts";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import type { HqEnvironmentIdentity } from "@t3tools/shared/hqEnvironment";

import { answerLine, answersOf } from "./addressAnswers.ts";
import { workspaceAddresses } from "./addressWorkspace.ts";
import type { ZeropsService } from "./api/service.ts";
import type { GroupFlow, GroupFlowAddress, GroupFlowStop } from "./groupFlow.ts";
import type { Known } from "./knowledge/known.ts";
import { addressRoleTitle, stageAddressVersion, type AddressVersion } from "./mateAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import type { FlowPullRequest } from "./projectFlow.ts";
import type { PreviewAtAddress } from "./yourAppHas.ts";

export { offered } from "./addressAnswers.ts";
export { addressAt, firstAddress } from "./addressFirst.ts";

export type AddressPlace = keyof typeof addressRoleTitle;
export type AddressKind = AddressPlace | "workspace" | "running" | "crew" | "copy" | "tool";
export type Answers = "serves" | "unknown" | "empty" | "stopped";

export interface AppAddress {
  readonly key: string;
  readonly host: string;
  readonly url: string;
  readonly place: AddressPlace | undefined;
  readonly kind: AddressKind;
  readonly environmentId?: string;
  readonly projectId?: string;
  readonly mate?: { readonly projectId: string; readonly name: string };
  readonly part?: string;
  readonly change?: { readonly repo: string; readonly number: number };
  readonly answers: Answers;
  readonly tab: string;
  readonly line: ReadonlyArray<string>;
  readonly versionKey: string | undefined;
}

export type VersionsFrom =
  | { readonly kind: "application" }
  | { readonly kind: "panel"; readonly host: string }
  | {
      readonly kind: "conversation";
      readonly mateProjectId: string;
      readonly draftHost?: string;
      readonly workspaceHost?: string;
    };

type AddressStop = Extract<AddressVersion, { role: "production" | "stage" }> & {
  readonly environmentId?: string;
  readonly projectId: string | undefined;
  readonly name: string | undefined;
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  readonly versionKey: string | undefined;
};

export interface AppPlaceAddressRead {
  readonly groupFlow: Pick<GroupFlow, "production" | "stages"> | undefined;
  readonly flow:
    | {
        readonly environments: ReadonlyArray<Pick<HqEnvironmentIdentity, "id" | "target">>;
        readonly merged: ReadonlyArray<
          Pick<FlowPullRequest, "kind" | "title" | "mergeCommitSha" | "mergedAt">
        >;
      }
    | undefined;
  readonly productionSince: string | undefined;
}

/** Place addresses describe the active version, even while a different one builds. */
export function appPlaceStops(
  { groupFlow, flow, productionSince }: AppPlaceAddressRead,
  stageTitle: (name: string) => string,
): ReadonlyArray<AddressStop> {
  if (groupFlow === undefined) return [];
  const place = (stop: GroupFlowStop, role: "production" | "stage"): ReadonlyArray<AddressStop> => {
    if (stop.git !== undefined || stop.state === "empty") return [];
    const environment = flow?.environments.find(({ id }) => id === stop.id);
    const version = stop.state === "deploying" ? stop.activeWhileDeploying?.version : stop.version;
    if (version === undefined && stop.addresses.length === 0) return [];
    const evidence = {
      environmentId: stop.id,
      projectId: environment?.target.kind === "zerops" ? environment.target.projectId : stop.id,
      addresses: stop.addresses,
    };
    if (role === "stage") {
      const name = stageTitle(stop.name);
      return [
        {
          ...evidence,
          ...stageAddressVersion(version?.sha, flow?.merged),
          name: name === "Stage" ? undefined : name,
          versionKey: version?.sha ?? version?.name,
        },
      ];
    }
    const release = version?.label;
    const since = stop.activeWhileDeploying?.activatedAt ?? productionSince;
    return [
      {
        ...evidence,
        role,
        name: undefined,
        ...(release === undefined ? {} : { release }),
        ...(release === undefined || since === undefined ? {} : { at: since }),
        versionKey:
          release === undefined ? undefined : JSON.stringify([version?.sha ?? release, since]),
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
            addresses:
              production.address === null ? [] : [{ service: "main", url: production.address }],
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
} & (
  | { readonly kind: "service" }
  | {
      readonly kind: "draft";
      readonly change: Pick<HqChange, "repo" | "number">;
      readonly version: Extract<AddressVersion, { role: "draft" }>;
    }
  | {
      readonly kind: "preview";
      readonly observation: HqPreview | undefined;
      readonly standing: PreviewAtAddress & { readonly rebuiltAt?: string };
    }
);

type AddressTime = (at: string | undefined, prefix?: string) => string | undefined;

export interface AppAddressesInput {
  readonly places: ReadonlyArray<AddressStop>;
  readonly mates: ReadonlyArray<{
    readonly projectId: string;
    readonly name: string;
    readonly sites: ReadonlyArray<AddressSite>;
    readonly deployments: ReadonlyMap<string, string>;
    readonly copies?: Known<ZeropsMateCopies> | undefined;
  }>;
  readonly services: Readonly<
    Record<
      string,
      ReadonlyArray<Pick<ZeropsService, "name" | "status" | "activeAppVersion">> | undefined
    >
  >;
  readonly addressTime: AddressTime;
}

/** The title has a reserved position so a surface can render it separately. */
export function addressVersionParts(
  version: AddressVersion,
  addressTime: AddressTime,
): ReadonlyArray<string | undefined> {
  switch (version.role) {
    case "draft":
      return [
        version.title,
        version.number === undefined ? undefined : `#${version.number}`,
        "temporary",
      ];
    case "preview": {
      const { standing } = version;
      switch (standing.kind) {
        case "version":
          return standing.has === undefined
            ? []
            : [
                standing.has.title,
                `version ${standing.has.version}`,
                addressTime(standing.has.at, "accepted "),
              ];
        case "work":
          return [standing.title, "built while working", "not accepted"];
        case "birth":
          return [undefined, "nothing accepted yet"];
        case "unpassed":
          return standing.failed ? [undefined, "did not pass", addressTime(standing.at)] : [];
        case "unknown":
          return [];
      }
    }
    case "stage":
      return [version.title?.trim() || "main", addressTime(version.at, "merged ")];
    case "production":
      return version.outside
        ? [undefined, "outside Mate"]
        : [version.release, addressTime(version.at)];
  }
}

function versionLine(version: AddressVersion, addressTime: AddressTime): ReadonlyArray<string> {
  return [addressRoleTitle[version.role], ...addressVersionParts(version, addressTime)].filter(
    (word): word is string => word !== undefined && word !== "",
  );
}

export interface AppPlaceVersion {
  readonly kind: "stage" | "production";
  readonly environmentId: string | undefined;
  readonly projectId: string | undefined;
  readonly release: string | undefined;
  readonly line: ReadonlyArray<string>;
}

/** A place can have an active version without a public address. */
export function appPlaceVersions({
  places,
  addressTime,
}: Pick<AppAddressesInput, "places" | "addressTime">): ReadonlyArray<AppPlaceVersion> {
  return places.map((place) => ({
    kind: place.role,
    environmentId: place.environmentId,
    projectId: place.projectId,
    release: place.role === "production" ? place.release : undefined,
    line: versionLine(place, addressTime),
  }));
}

function placeTab(place: AddressStop): string {
  const label = addressRoleTitle[place.role];
  if (place.role === "stage") return place.name ? `${label} · ${place.name}` : label;
  return place.release ? `${label} ${place.release}` : label;
}

type MateSite = Exclude<AddressSite, { readonly kind: "service" }>;

function siteTab(site: MateSite, name: string): string {
  const label = addressRoleTitle[site.kind];
  if (site.kind === "draft") return `${label} #${site.change.number}`;
  const version = site.standing.kind === "version" ? site.standing.has?.version : undefined;
  return `${label} · ${name}${version === undefined ? "" : ` v${version}`}`;
}

function siteVersion(site: MateSite, deployed: string | undefined): string {
  if (site.kind === "draft")
    return JSON.stringify([site.change.repo, site.change.number, deployed]);
  const { observation, standing } = site;
  return JSON.stringify([
    standing.kind,
    observation?.repo,
    observation?.number,
    observation?.version,
    standing.kind === "version" ? standing.rebuiltAt : undefined,
    deployed,
  ]);
}

/** One entry per host, in the Versions bar's order. */
export function appAddresses(input: AppAddressesInput): ReadonlyArray<AppAddress> {
  const byHost = new Map<string, AppAddress>();
  const add = (
    { url, service, projectId }: GroupFlowAddress & { readonly projectId: string | undefined },
    address: Omit<AppAddress, "key" | "host" | "url" | "answers" | "line"> & {
      readonly place: AddressPlace;
    },
    version: AddressVersion,
  ) => {
    const host = isBrowsableUrl(url) ? new URL(url).hostname : undefined;
    if (host === undefined || byHost.has(host)) return;
    const answers = answersOf({ place: address.place, projectId, service, host }, input);
    const line = answerLine(version, answers, versionLine(version, input.addressTime));
    byHost.set(host, { ...address, key: host, host, url, answers, line });
  };
  for (const kind of ["production", "stage"] as const) {
    for (const place of input.places.filter((place) => place.role === kind)) {
      for (const source of place.addresses)
        add(
          { ...source, projectId: place.projectId },
          {
            place: kind,
            kind,
            ...(place.environmentId === undefined ? {} : { environmentId: place.environmentId }),
            ...(place.projectId === undefined ? {} : { projectId: place.projectId }),
            part: source.service,
            tab: placeTab(place),
            versionKey: place.versionKey,
          },
          place,
        );
    }
  }
  for (const kind of ["preview", "draft"] as const) {
    for (const { projectId, name, sites, deployments } of input.mates) {
      for (const site of sites) {
        if (site.kind !== kind || site.url === undefined) continue;
        const change = site.kind === "draft" ? site.change : site.observation;
        add(
          { url: site.url, service: site.service, projectId },
          {
            place: kind,
            kind,
            mate: { projectId, name },
            ...(site.kind === "preview" ? { part: site.service } : {}),
            ...(change?.number === undefined
              ? {}
              : { change: { repo: change.repo, number: change.number } }),
            tab: siteTab(site, name),
            versionKey: siteVersion(site, deployments.get(site.service)),
          },
          site.kind === "draft" ? site.version : { role: "preview", standing: site.standing },
        );
      }
    }
  }
  for (const address of workspaceAddresses(input)) {
    const listed = byHost.get(address.host);
    // A classic dev service may supply the words for its own Draft at that same host.
    if (
      listed === undefined ||
      (listed.kind === "draft" &&
        address.kind === "draft" &&
        listed.mate?.projectId === address.mate?.projectId)
    ) {
      byHost.set(address.host, address);
    }
  }
  const tabCounts = new Map<string, number>();
  for (const { tab } of byHost.values()) tabCounts.set(tab, (tabCounts.get(tab) ?? 0) + 1);
  return Array.from(byHost.values(), (address) =>
    (tabCounts.get(address.tab) ?? 0) > 1
      ? { ...address, tab: `${address.tab} · ${address.host}` }
      : address,
  );
}
