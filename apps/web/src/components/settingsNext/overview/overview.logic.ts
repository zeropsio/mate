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
      readonly number: number;
      readonly host: string;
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
 * A Mate card's addresses on the Overview, as Sites and the Versions bar read them
 * (`appAddresses`, its sites from `mateParts`): each open Draft once, by its change, opening its
 * site while it answers; then each Preview part once, by its first address, or with none where its
 * service has no public route. Empty `drafts` means no Draft is open, empty `previews` no Preview
 * yet; `undefined` while the Mate's routes are unread, so no card claims either before it knows.
 */
export function mateCardAddresses(
  addresses: ReadonlyArray<AppAddress>,
  read: Pick<AppMateAddressRead, "sites" | "routesRead"> | undefined,
  mateProjectId: string,
):
  | {
      readonly drafts: ReadonlyArray<Extract<MateCardAddress, { place: "draft" }>>;
      readonly previews: ReadonlyArray<Extract<MateCardAddress, { place: "preview" }>>;
    }
  | undefined {
  if (read === undefined || !read.routesRead) return undefined;
  const own = addresses.filter((address) => address.mate?.projectId === mateProjectId);
  const drafts = new Map<string, Extract<MateCardAddress, { place: "draft" }>>();
  // `appAddresses` keeps a Draft's address only while it answers; its site still says it is open.
  for (const address of own) {
    const { kind, change, host } = address;
    if (kind !== "draft" || change === undefined) continue;
    const key = `${change.repo}#${change.number}`;
    if (!drafts.has(key))
      drafts.set(key, {
        place: "draft",
        number: change.number,
        host,
        href: offered(address) ? address.url : undefined,
      });
  }
  for (const site of read.sites) {
    if (site.kind !== "draft" || site.url === undefined) continue;
    const key = `${site.change.repo}#${site.change.number}`;
    if (!drafts.has(key) && isBrowsableUrl(site.url))
      drafts.set(key, {
        place: "draft",
        number: site.change.number,
        host: new URL(site.url).hostname,
        href: undefined,
      });
  }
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
    drafts: [...drafts.values()],
    previews: [...previews].map(([part, shown]) => ({
      place: "preview",
      part: several ? part : undefined,
      host: shown?.host,
      href: shown !== undefined && offered(shown) ? shown.url : undefined,
      answers: shown?.answers,
    })),
  };
}
