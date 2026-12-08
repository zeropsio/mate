import { workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import {
  offered,
  type Answers,
  type AppAddress,
} from "@t3tools/client-runtime/zerops/appAddresses";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import type { AppMateAddressRead } from "~/zerops/useAppAddresses";

type WaitingRelease = Extract<NeedsYouItem, { kind: "release-failed" }>;
type WaitingWork = Extract<NeedsYouItem, { kind: "work" | "board" }>;

function overviewWait(item: NeedsYouItem) {
  if (item.kind === "release-failed")
    return { kind: "failed-release" as const, item } satisfies {
      kind: "failed-release";
      item: WaitingRelease;
    };
  if (item.kind !== "work" && item.kind !== "board") return undefined;
  const { change, task } = workReference(item.sourceKey);
  if (change === null && task === null) return undefined;
  return { kind: "work" as const, item, number: change?.number } satisfies {
    kind: "work";
    item: WaitingWork;
    number: number | undefined;
  };
}

export function overviewNextStep(facts: {
  readonly reading: boolean;
  readonly readOnly: boolean;
  readonly failing: boolean;
  readonly canAskFixer: boolean;
  readonly release: boolean;
  readonly waits: ReadonlyArray<NeedsYouItem>;
}) {
  if (facts.reading) return { kind: "reading" } as const;
  if (facts.readOnly) return { kind: "none" } as const;
  if (facts.failing) return { kind: facts.canAskFixer ? "failing" : "none" } as const;
  if (facts.release) return { kind: "release" } as const;

  const ready = facts.waits.find(
    (item) =>
      item.kind === "work" &&
      (item.ask.kind === "accept" || item.ask.kind === "accept-merge") &&
      workReference(item.sourceKey).change !== null,
  );
  const first = ready ?? facts.waits.find((item) => overviewWait(item) !== undefined);
  const target = first === undefined ? undefined : overviewWait(first);
  if (target === undefined) return { kind: "none" } as const;
  if (target.kind === "failed-release") return target;
  return { ...target, kind: ready === undefined ? "waiting" : "ready" } as const;
}

/** One of a Mate card's address lines: an open Draft, or a Preview part. */
export type MateCardAddress =
  | {
      readonly place: "draft";
      readonly repo: string;
      readonly number: number;
      /** Its repository, where the Mate's open Drafts span more than one. */
      readonly repoShown: string | undefined;
      /** None where no web address reaches it. */
      readonly host: string | undefined;
      /** Its site, only while it answers (`offered`). */
      readonly href: string | undefined;
    }
  | {
      readonly place: "preview";
      /** Its part, where the Mate has more than one Preview. */
      readonly part: string | undefined;
      /** None where its service has no public route. */
      readonly host: string | undefined;
      readonly href: string | undefined;
      readonly answers: Answers | undefined;
    };

/**
 * What the Overview's Dev row says runs there: the project's Mates, then its open Drafts while one
 * is. Nothing while the Mates are read; the Drafts' part waits for HQ's read of them.
 */
export function overviewDevLine(facts: {
  readonly mates: number | undefined;
  readonly openDrafts: number | undefined;
}) {
  if (facts.mates === undefined) return undefined;
  const mates =
    facts.mates === 0 ? "No Mates yet" : `${facts.mates} ${facts.mates === 1 ? "Mate" : "Mates"}`;
  if (facts.openDrafts === undefined || facts.openDrafts === 0) return mates;
  const drafts = `${facts.openDrafts} ${PLACE_WORDS.draft}${facts.openDrafts === 1 ? "" : "s"}`;
  return `${mates} · ${drafts} open`;
}

/**
 * A Mate card's addresses on the Overview. Its open Drafts are the owner's (`mateAddressSites`'
 * `drafts`), each once, with its address as Sites and the Versions bar read it (`appAddresses`,
 * its sites from `mateParts`): opening its site while it answers, named while it does not, or
 * with no address where none reaches it. Then each Preview part once, by its first address, or
 * with none where its service has no public route. Empty `drafts` means no Draft is open, empty
 * `previews` no Preview yet; `undefined` while the Mate's routes or its Drafts are unread, so no
 * card claims either before it knows.
 */
export function mateCardAddresses(
  addresses: ReadonlyArray<AppAddress>,
  read: Pick<AppMateAddressRead, "sites" | "routesRead" | "drafts"> | undefined,
  mateProjectId: string,
):
  | {
      readonly drafts: ReadonlyArray<Extract<MateCardAddress, { place: "draft" }>>;
      readonly previews: ReadonlyArray<Extract<MateCardAddress, { place: "preview" }>>;
    }
  | undefined {
  if (read === undefined || !read.routesRead || read.drafts === undefined) return undefined;
  const own = addresses.filter((address) => address.mate?.projectId === mateProjectId);
  const repos = new Set(read.drafts.map(({ repo }) => repo));
  const drafts = read.drafts.map(({ repo, number }) => {
    const isIt = (change: { readonly repo: string; readonly number: number } | undefined) =>
      change?.repo === repo && change.number === number;
    // `appAddresses` keeps a Draft's address only while it answers; its site still names it.
    const address = own.find(({ kind, change }) => kind === "draft" && isIt(change));
    const site = read.sites.find(
      (site) =>
        site.kind === "draft" &&
        isIt(site.change) &&
        site.url !== undefined &&
        isBrowsableUrl(site.url),
    );
    return {
      place: "draft",
      repo,
      number,
      repoShown: repos.size > 1 ? repo : undefined,
      host: address?.host ?? (site?.url === undefined ? undefined : new URL(site.url).hostname),
      href: address !== undefined && offered(address) ? address.url : undefined,
    } as const;
  });
  const previews = new Map<string, AppAddress | undefined>();
  for (const address of own) {
    const part = address.part ?? address.host;
    if (address.kind === "preview" && !previews.has(part)) previews.set(part, address);
  }
  // A Preview whose service has no public route is still the Mate's Preview, with no address.
  for (const site of read.sites)
    if (site.kind === "preview" && site.url === undefined && !previews.has(site.service))
      previews.set(site.service, undefined);
  const several = previews.size > 1;
  return {
    drafts,
    previews: [...previews].map(([part, shown]) => ({
      place: "preview",
      part: several ? part : undefined,
      host: shown?.host,
      href: shown !== undefined && offered(shown) ? shown.url : undefined,
      answers: shown?.answers,
    })),
  };
}
