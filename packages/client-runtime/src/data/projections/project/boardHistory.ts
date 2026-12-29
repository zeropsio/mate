/**
 * What a project's Board holds of its history beyond its detail (`mate-hq spec/changes.md`, Live
 * work; S18a): its live changes, read a page at a time — the first as the Board opens, for HQ's
 * count of them and of what each release brought, each next one as the reader asks for it — every
 * page of what one release brought while it is picked, and its releases older than the detail's
 * newest ten, ten a page as the reader asks. Each page after the first starts after the last one
 * read. A move of what is live reads every page again: a change the detail newly says live (a
 * release landed, or an older change turned live without one) or no longer live (a roll back). So
 * does an earlier merge not live yet that leaves the detail's latest settled ones, which the detail
 * cannot tell from one that turned live. What was read stands meanwhile (the web's
 * `useBoardHistory`).
 */
import {
  liveWorkId,
  liveWorkOwner,
  type HqLiveWorkPage,
  type HqLiveWorkPageAsk,
} from "../../families/hqLiveWork.ts";
import { detailScopeOf } from "../../demand.ts";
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
  /** The numbers of its changes this build could not read whole; absent for none. */
  readonly unreadChangeNames?: ReadonlyArray<string> | undefined;
}

/** A page's read: its value once known, asked and not answered yet, or failed (refused, withheld). */
type PageRead =
  | { readonly kind: "known"; readonly value: HqLiveWorkPage }
  | { readonly kind: "reading" | "failed" };

const NONE: BoardHistory = {
  changes: [],
  unread: undefined,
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
  // The latest merge the detail says live, and the ones merged before it that are not live yet: they
  // move as a release lands or rolls back, and as an older change turns live with no release.
  let newest: { readonly number: number; readonly at: string } | undefined;
  for (const change of detail.changes) {
    const at = change.mergedAt;
    if (change.work?.state !== "live" || at === null) continue;
    if (newest === undefined || at > newest.at) newest = { number: change.number, at };
  }
  const held = detail.changes.flatMap(({ number, mergedAt, work }) =>
    newest !== undefined && mergedAt !== null && mergedAt < newest.at && work?.state !== "live"
      ? [number]
      : [],
  );
  const chain = (
    first: Omit<HqLiveWorkPageAsk, "appId">,
    limit: number,
    next: (read: HqLiveWorkPage) => string | undefined,
  ) => {
    const owners: string[] = [];
    const read: HqLiveWorkPage[] = [];
    let firstRead: PageRead["kind"] | undefined;
    let ask: Omit<HqLiveWorkPageAsk, "appId"> | undefined = first;
    while (ask !== undefined && owners.length < limit) {
      const owner = liveWorkOwner({ appId: key.appId, ...ask });
      owners.push(owner);
      const answered = page(owner);
      firstRead ??= answered.kind;
      // A page not read yet, or refused, ends the chain there: nothing after it is asked.
      let after: string | undefined;
      if (answered.kind === "known") {
        read.push(answered.value);
        after = next(answered.value);
      }
      ask = after === undefined ? undefined : { ...first, before: after };
    }
    return { owners, read, firstRead };
  };
  const afterLive = (read: HqLiveWorkPage) =>
    read.of === "live" && read.more > 0
      ? (read.last ?? read.changes.at(-1)?.number.toString())
      : undefined;
  const liveAsk = newest === undefined ? {} : { live: [newest.number, ...held].join(" ") };
  const live = chain({ of: "live", ...liveAsk }, key.livePages, afterLive);
  const picked =
    key.since === null
      ? { owners: [], read: [], firstRead: undefined }
      : chain({ of: "live", since: key.since, ...liveAsk }, Number.POSITIVE_INFINITY, afterLive);
  const oldest = detail.releases?.at(-1)?.tag;
  const whole = (detail.releases?.length ?? 0) < RELEASES_SHOWN;
  const older =
    oldest === undefined || whole || key.releasePages === 0
      ? { owners: [], read: [], firstRead: undefined }
      : chain({ of: "releases", before: oldest }, key.releasePages, (read) =>
          read.of === "releases" && read.more
            ? (read.last ?? read.releases.at(-1)?.tag)
            : undefined,
        );
  const livePages = live.read.filter((read): read is LivePage => read.of === "live");
  const pickedPages = picked.read.filter((read): read is LivePage => read.of === "live");
  const seen = new Set<number>();
  const changes = [...livePages, ...pickedPages]
    .flatMap((read) => read.changes)
    .filter((change) => !seen.has(change.number) && seen.add(change.number) !== undefined);
  for (const change of detail.changes) if (change.work?.state === "live") seen.add(change.number);
  // One a page could not read is no earlier work: another page would not show it either.
  const unreadable = new Set([...livePages, ...pickedPages].flatMap((read) => read.unread ?? []));
  for (const name of unreadable) seen.add(Number(name));
  for (const name of detail.unreadChangeNames ?? []) unreadable.delete(name);
  const first = livePages[0];
  const last = livePages.at(-1);
  const releasePages = older.read.filter((read): read is ReleasesPage => read.of === "releases");
  const lastOlder = releasePages.at(-1);
  return {
    owners: [...live.owners, ...picked.owners, ...older.owners],
    history: {
      changes,
      ...(first === undefined ? {} : { live: { count: first.count, brought: first.brought } }),
      // Unknown while the first page reads: no count is taken from what is read so far.
      unread:
        first !== undefined
          ? Math.max(0, first.count - seen.size)
          : live.firstRead === "reading"
            ? undefined
            : 0,
      ...(unreadable.size === 0 ? {} : { unreadable: unreadable.size }),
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
  return boardHistoryOf(key, detail, (owner) => {
    const fact = read.fact("hqLiveWork", liveWorkId(key.orgId, owner));
    if (fact.kind === "known") return fact;
    const scope = detailScopeOf(key.orgId, { family: "hqLiveWork", ownerId: owner });
    return fact.kind === "unknown" && read.fault(scope) === null
      ? { kind: "reading" }
      : { kind: "failed" };
  });
}
