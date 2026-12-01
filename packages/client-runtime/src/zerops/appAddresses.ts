import type { ZeropsMateCopies, ZeropsVersionRun } from "@t3tools/contracts";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";

import { answerLine, answersOf, offered } from "./addressAnswers.ts";
import { copyAddressesOf, type AddressCrew, type AddressInventory } from "./addressCopies.ts";
import { runVersionSite } from "./addressRunning.ts";
import { workspaceAddresses } from "./addressWorkspace.ts";
import type { ZeropsService } from "./api/service.ts";
import type { GroupFlowAddress } from "./groupFlow.ts";
import type { Known } from "./knowledge/known.ts";
import { addressRoleTitle, type AddressVersion } from "./mateAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { acceptedVersionOfRun } from "./runVersion.ts";
import type { PreviewAtAddress } from "./yourAppHas.ts";

export { addressGroups } from "./addressGroups.ts";
export { offered };
export { addressAt, firstAddress } from "./addressFirst.ts";

type PreviewPlacement =
  | { readonly kind: "work" }
  | { readonly kind: "version"; readonly number: number };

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
  readonly change?: {
    readonly repo: string;
    readonly number: number;
    readonly preview?: PreviewPlacement;
  };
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

export interface AppAddressesInput {
  readonly places: ReadonlyArray<AddressStop>;
  readonly mates: ReadonlyArray<{
    readonly projectId: string;
    readonly name: string;
    readonly sites: ReadonlyArray<AddressSite>;
    readonly tools?: ReadonlyArray<GroupFlowAddress> | undefined;
    readonly deployments: ReadonlyMap<string, string>;
    readonly copies?: Known<ZeropsMateCopies> | undefined;
    readonly runs?: ReadonlyArray<ZeropsVersionRun> | undefined;
    readonly inventory?: AddressInventory | undefined;
    readonly crew?: AddressCrew | undefined;
  }>;
  readonly runVersions?: Parameters<typeof acceptedVersionOfRun>[2] | undefined;
  readonly services: Readonly<
    Record<
      string,
      ReadonlyArray<Pick<ZeropsService, "name" | "status" | "activeAppVersion">> | undefined
    >
  >;
  readonly addressTime: AddressTime;
}

/** A review can open only the copy or Preview that serves the work it shows. */
export function reviewAddresses(
  addresses: ReadonlyArray<AppAddress>,
  change: Pick<HqChange, "mateProjectId" | "repo" | "number">,
  look: { readonly draft: boolean; readonly version?: { readonly number: number } | undefined },
) {
  const matching = addresses.filter(
    (address) =>
      offered(address) &&
      address.mate?.projectId === change.mateProjectId &&
      address.change?.repo === change.repo &&
      address.change.number === change.number,
  );
  return {
    draft: look.draft ? matching.find(({ kind }) => kind === "draft") : undefined,
    previews: matching.filter(({ kind, change }) => {
      if (kind !== "preview") return false;
      const placed = change?.preview;
      return look.draft
        ? placed?.kind === "work"
        : placed?.kind === "version" && placed.number === look.version?.number;
    }),
  };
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
      return [version.title, addressTime(version.at, "merged ")];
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
export function appAddresses(
  input: AppAddressesInput,
): ReadonlyArray<AppAddress & { readonly version?: AddressVersion }> {
  const byHost = new Map<string, AppAddress & { readonly version?: AddressVersion }>();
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
    byHost.set(host, { ...address, key: host, host, url, answers, line, version });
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
  for (const kind of ["preview", "running", "draft"] as const) {
    for (const { projectId, name, sites, deployments, runs } of input.mates) {
      if (kind === "running") {
        for (const run of runs ?? []) {
          if (run.state !== "running") continue;
          const version = acceptedVersionOfRun(run, projectId, input.runVersions ?? []);
          for (const address of runVersionSite(run, version).addresses) {
            if (!byHost.has(address.host))
              byHost.set(address.host, { ...address, mate: { projectId, name } });
          }
        }
        continue;
      }
      for (const site of sites) {
        if (site.kind !== kind || site.url === undefined) continue;
        const change = site.kind === "draft" ? site.change : site.observation;
        const preview = site.kind === "preview" ? site.observation : undefined;
        const placement: PreviewPlacement | undefined =
          preview?.kind === "work"
            ? { kind: "work" }
            : preview?.kind === "version" && preview.version !== undefined
              ? { kind: "version", number: preview.version }
              : undefined;
        add(
          { url: site.url, service: site.service, projectId },
          {
            place: kind,
            kind,
            mate: { projectId, name },
            part: site.service,
            ...(change?.number === undefined
              ? {}
              : {
                  change: {
                    repo: change.repo,
                    number: change.number,
                    ...(placement === undefined ? {} : { preview: placement }),
                  },
                }),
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
  for (const mate of input.mates) {
    for (const address of copyAddressesOf(mate)) {
      const listed = byHost.get(address.host);
      if (
        listed === undefined ||
        (listed.mate?.projectId === mate.projectId &&
          (listed.kind === "draft" || listed.kind === "workspace") &&
          address.answers === "serves")
      ) {
        byHost.set(address.host, address);
      }
    }
  }
  for (const { projectId, name, tools } of input.mates) {
    for (const { service, url } of tools ?? []) {
      if (!isBrowsableUrl(url)) continue;
      const host = new URL(url).hostname;
      if (byHost.has(host)) continue;
      byHost.set(host, {
        key: host,
        host,
        url,
        place: undefined,
        kind: "tool",
        mate: { projectId, name },
        answers: "unknown",
        tab: service,
        line: [],
        versionKey: undefined,
      });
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
