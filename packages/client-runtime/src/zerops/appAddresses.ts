import type { ZeropsMateCopies } from "@t3tools/contracts";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";

import { answerLine, answersOf } from "./addressAnswers.ts";
import { workspaceAddresses } from "./addressWorkspace.ts";
import type { ZeropsService } from "./api/service.ts";
import type { GroupFlowAddress } from "./groupFlow.ts";
import type { Known } from "./knowledge/known.ts";
import { addressRoleTitle, type AddressVersion } from "./mateAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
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
  readonly projectId: string | undefined;
  readonly name: string | undefined;
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  readonly versionKey: string | undefined;
};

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
type DraftAddressVersion = Omit<Extract<AddressVersion, { role: "draft" }>, "role">;

export interface AppAddressesInput {
  readonly places: ReadonlyArray<AddressStop>;
  readonly mates: ReadonlyArray<{
    readonly projectId: string;
    readonly name: string;
    readonly mine?: boolean;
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

function draftVersionParts(
  { title, number }: DraftAddressVersion,
  pooled: boolean,
): ReadonlyArray<string | undefined> {
  return [title, number === undefined ? undefined : `#${number}`, pooled ? "temporary" : undefined];
}

const hasWord = (word: string | undefined): word is string => word !== undefined && word !== "";

/** A Draft's identity is also used while its pane waits for the on-demand address. */
export function draftAddressLine(
  version: DraftAddressVersion,
  pooled: boolean,
): ReadonlyArray<string> {
  return [addressRoleTitle.draft, ...draftVersionParts(version, pooled)].filter(hasWord);
}

/** The title has a reserved position so a surface can render it separately. */
export function addressVersionParts(
  version: AddressVersion,
  addressTime: AddressTime,
): ReadonlyArray<string | undefined> {
  switch (version.role) {
    case "draft":
      return draftVersionParts(version, true);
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
      return [version.title, addressTime(version.at, "merged ")];
    case "production":
      return version.outside
        ? [undefined, "outside Mate"]
        : [version.release, addressTime(version.at)];
  }
}

function versionLine(version: AddressVersion, addressTime: AddressTime): ReadonlyArray<string> {
  if (version.role === "draft") return draftAddressLine(version, true);
  return [addressRoleTitle[version.role], ...addressVersionParts(version, addressTime)].filter(
    hasWord,
  );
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

const PLACE_ORDER: Record<AddressPlace, number> = {
  draft: 0,
  preview: 1,
  stage: 2,
  production: 3,
};

/** One entry per host, in ladder order with the reader's Mates first within each place. */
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
  const mateOrder = new Map(
    input.mates.map(({ projectId, mine }, index) => [
      projectId,
      mine === true ? index : index + input.mates.length,
    ]),
  );
  const placeRank = (address: AppAddress) =>
    address.place === undefined ? 4 : PLACE_ORDER[address.place];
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
