/**
 * What a project's Board holds of its history beyond its detail (`mate-hq spec/changes.md`, Live
 * work; S18a): its live changes, read a page at a time — the first as the Board opens, for HQ's
 * count of them and of what each release brought, each next one as the reader asks for it — every
 * page of what one release brought while it is picked, and its releases older than the detail's
 * newest ten, ten a page as the reader asks. Each page after the first starts after the last one
 * read. A merge or a drop the detail says (when its latest change settled) reads every page again.
 */
import {
  liveWorkId,
  liveWorkOwner,
  type HqLiveWorkPage,
  type HqLiveWorkPageAsk,
} from "../../families/hqLiveWork.ts";
import type { PublicRead } from "../../model.ts";
import type { ProjectionReads } from "../../store.ts";
import type { BoardHistory, BoardHistoryKey } from "./index.ts";
import { hqAppDetail } from "../hqAppDetail.ts";

type LivePage = Extract<HqLiveWorkPage, { readonly of: "live" }>;
type ReleasesPage = Extract<HqLiveWorkPage, { readonly of: "releases" }>;
/** A live change as a page carries it, the detail's change shape. */
export type BoardHistoryChange = LivePage["changes"][number];
export type BoardHistoryRelease = ReleasesPage["releases"][number];

/** The detail's releases hold the newest this many (S18a). */
const RELEASES_SHOWN = 10;

/** The detail's changes and releases a Board history reads beside its pages. */
export interface BoardHistoryDetail {
  readonly changes:
    | ReadonlyArray<
        Pick<BoardHistoryChange, "number" | "mergedAt" | "closedAt"> & {
          readonly work?: { readonly state: string } | undefined;
        }
      >
    | undefined;
  readonly releases: ReadonlyArray<{ readonly tag: string }> | undefined;
}

/** A page's read: its value once known, else where it stands (`PublicRead`'s kinds). */
type PageRead =
  | { readonly kind: "known"; readonly value: HqLiveWorkPage }
  | { readonly kind: Exclude<PublicRead<HqLiveWorkPage>["kind"], "known"> };

const NONE: BoardHistory = {
  changes: [],
  unread: 0,
  liveMore: false,
  releases: [],
  releasesMore: false,
};

/**
 * The pages a key asks for (`owners`, `liveWorkOwner` each) and the history they make: as many pages
 * of live work as asked, every one of the picked release's, as many of releases as asked, each after
 * the last change or tag the page before it read (`page`, each page's read). Nothing is asked
 * before the detail holds the changes.
 */
export function boardHistoryOf(
  key: Pick<BoardHistoryKey, "appId" | "livePages" | "since" | "releasePages">,
  detail: BoardHistoryDetail,
  /** A page's read as the account holds it: known once read. */
  page: (owner: string) => PageRead,
): { readonly owners: ReadonlyArray<string>; readonly history: BoardHistory } {
  if (detail.changes === undefined) return { owners: [], history: NONE };
  let settled: string | undefined;
  for (const change of detail.changes) {
    const at = change.mergedAt ?? change.closedAt;
    if (at !== null && (settled === undefined || at > settled)) settled = at;
  }
  const chain = (
    first: Omit<HqLiveWorkPageAsk, "appId">,
    limit: number,
    next: (read: HqLiveWorkPage) => string | undefined,
  ) => {
    const owners: string[] = [];
    const read: HqLiveWorkPage[] = [];
    let ask: Omit<HqLiveWorkPageAsk, "appId"> | undefined = first;
    while (ask !== undefined && owners.length < limit) {
      const owner = liveWorkOwner({ appId: key.appId, ...ask });
      owners.push(owner);
      const answered = page(owner);
      // A page not read yet, or refused, ends the chain there: nothing after it is asked.
      let after: string | undefined;
      if (answered.kind === "known") {
        read.push(answered.value);
        after = next(answered.value);
      }
      ask = after === undefined ? undefined : { ...first, before: after };
    }
    return { owners, read };
  };
  const afterLive = (read: HqLiveWorkPage) =>
    read.of === "live" && read.more > 0 ? read.changes.at(-1)?.number.toString() : undefined;
  const settledAsk = settled === undefined ? {} : { settled };
  const live = chain({ of: "live", ...settledAsk }, key.livePages, afterLive);
  const picked =
    key.since === null
      ? { owners: [], read: [] }
      : chain({ of: "live", since: key.since, ...settledAsk }, Number.POSITIVE_INFINITY, afterLive);
  const oldest = detail.releases?.at(-1)?.tag;
  const whole = (detail.releases?.length ?? 0) < RELEASES_SHOWN;
  const older =
    oldest === undefined || whole || key.releasePages === 0
      ? { owners: [], read: [] }
      : chain({ of: "releases", before: oldest }, key.releasePages, (read) =>
          read.of === "releases" && read.more ? read.releases.at(-1)?.tag : undefined,
        );
  const livePages = live.read.filter((read): read is LivePage => read.of === "live");
  const pickedPages = picked.read.filter((read): read is LivePage => read.of === "live");
  const seen = new Set<number>();
  const changes = [...livePages, ...pickedPages]
    .flatMap((read) => read.changes)
    .filter((change) => !seen.has(change.number) && seen.add(change.number) !== undefined);
  for (const change of detail.changes) if (change.work?.state === "live") seen.add(change.number);
  const first = livePages[0];
  const last = livePages.at(-1);
  const releasePages = older.read.filter((read): read is ReleasesPage => read.of === "releases");
  const lastOlder = releasePages.at(-1);
  return {
    owners: [...live.owners, ...picked.owners, ...older.owners],
    history: {
      changes,
      ...(first === undefined ? {} : { live: { count: first.count, brought: first.brought } }),
      unread: first === undefined ? 0 : Math.max(0, first.count - seen.size),
      liveMore: last !== undefined && last.more > 0 && livePages.length === live.owners.length,
      releases: releasePages.flatMap((read) => read.releases),
      releasesMore:
        lastOlder === undefined
          ? !whole && older.owners.length === 0
          : lastOlder.more && releasePages.length === older.owners.length,
    },
  };
}

/** The history over the account's reads: the detail as `hqAppDetail` says it, each page's fact. */
export function historyIn(read: ProjectionReads, key: BoardHistoryKey) {
  const detail = hqAppDetail.derive(read, { orgId: key.orgId, appId: key.appId });
  return boardHistoryOf(key, detail, (owner) =>
    read.fact("hqLiveWork", liveWorkId(key.orgId, owner)),
  );
}
