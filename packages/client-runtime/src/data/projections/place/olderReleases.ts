/**
 * An application's releases older than the newest ten its detail holds (S18a), ten a page: for a list
 * the pages its reader asked for, one a press, and for one release's sheet the page that begins with it
 * and every one between, so what a roll back to it takes out is whole. A page asked for stays where it
 * is while a new release moves the ten: the releases that left them are read beside it.
 */
import type { Release } from "@t3tools/shared/hqRelease";
import { compareReleaseTags, nextPatch } from "@t3tools/shared/hqRelease";

import { detailScopeOf } from "../../demand.ts";
import { liveWorkId, liveWorkOwner, type HqLiveWorkPage } from "../../families/hqLiveWork.ts";
import type { ProjectionReads } from "../../store.ts";
import { hqAppDetail } from "../hqAppDetail.ts";

/** The detail holds this many of the newest releases. */
const RELEASES_SHOWN = 10;

/** A list's pages, each by the release it starts after; or one release, by its tag. */
export type OlderReleasesAsk =
  | { readonly after: ReadonlyArray<string> }
  | { readonly reach: string };

export interface OlderReleases {
  /** Newest first. */
  readonly releases: ReadonlyArray<Release>;
  /** `more`: the next page starts after `after`. `failed`: `owners` are the pages to read again. */
  readonly rest:
    | { readonly kind: "more"; readonly after: string }
    | { readonly kind: "reading" | "end" }
    | { readonly kind: "failed"; readonly owners: ReadonlyArray<string> };
}

export interface OlderReleasesKey {
  readonly orgId: string;
  readonly appId: string;
  readonly ask: OlderReleasesAsk;
}

/** A page's read: its value once known, asked and not answered yet, or failed (refused, withheld). */
type PageRead =
  | { readonly kind: "known"; readonly value: HqLiveWorkPage }
  | { readonly kind: "reading" | "failed" };

/** The pages `ask` needs beyond `listed`, the detail's releases, and what they hold (`page`, each one's read). */
export function olderReleasesOf(
  { appId, ask }: Pick<OlderReleasesKey, "appId" | "ask">,
  listed: ReadonlyArray<{ readonly tag: string }> | undefined,
  page: (owner: string) => PageRead,
): OlderReleases & { readonly owners: ReadonlyArray<string> } {
  const oldest = listed?.at(-1)?.tag;
  const older = (tag: string) => oldest !== undefined && compareReleaseTags(tag, oldest) < 0;
  if (
    oldest === undefined ||
    (listed?.length ?? 0) < RELEASES_SHOWN ||
    ("reach" in ask && !older(ask.reach))
  )
    return { owners: [], releases: [], rest: { kind: "end" } };
  const reads = new Map<string, PageRead>();
  const found = new Map<string, Release>();
  /** Reads the page after `before`; the release the next one starts after, none where it is the last. */
  const readAfter = (before: string): string | undefined => {
    const owner = liveWorkOwner({ appId, of: "releases", before });
    // Read already: a chain that came back to where it was ends there.
    if (reads.has(owner)) return undefined;
    const read = page(owner);
    reads.set(owner, read);
    if (read.kind !== "known" || read.value.of !== "releases") return undefined;
    for (const release of read.value.releases)
      if (older(release.tag)) found.set(release.tag, release);
    return read.value.more ? (read.value.last ?? read.value.releases.at(-1)?.tag) : undefined;
  };
  const target = ("reach" in ask ? ask.reach : ask.after[0]) ?? oldest;
  // The page that begins with the one release, whatever the ten hold meanwhile.
  if ("reach" in ask) readAfter(nextPatch([ask.reach]));
  for (
    let from: string | undefined = oldest;
    from !== undefined && compareReleaseTags(from, target) > 0;
  )
    from = readAfter(from);
  const after =
    "reach" in ask
      ? undefined
      : ask.after.reduce<string | undefined>((_, before) => readAfter(before), oldest);
  const failed = [...reads].flatMap(([owner, { kind }]) => (kind === "failed" ? [owner] : []));
  const reading = [...reads.values()].some(({ kind }) => kind === "reading");
  return {
    owners: [...reads.keys()],
    releases: [...found.values()].sort((a, b) => compareReleaseTags(b.tag, a.tag)),
    rest:
      failed.length > 0
        ? { kind: "failed", owners: failed }
        : reading
          ? { kind: "reading" }
          : after === undefined
            ? { kind: "end" }
            : { kind: "more", after },
  };
}

/** What `ask` names beyond the detail's ten, with the pages (`owners`) it is read from. */
export function olderReleasesIn(read: ProjectionReads, { orgId, appId, ask }: OlderReleasesKey) {
  const { releases } = read.derived(hqAppDetail, { orgId, appId });
  return olderReleasesOf({ appId, ask }, releases, (owner) => {
    const fact = read.fact("hqLiveWork", liveWorkId(orgId, owner));
    if (fact.kind === "known") return fact;
    const scope = detailScopeOf(orgId, { family: "hqLiveWork", ownerId: owner });
    return { kind: fact.kind === "unknown" && read.fault(scope) === null ? "reading" : "failed" };
  });
}
