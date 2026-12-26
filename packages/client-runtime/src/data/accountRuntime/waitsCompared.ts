/**
 * HQ's rows of what waits for the reader beside the ones this tab finds (`needsOfViewer`), compared
 * for HQ's log. No screen reads HQ's rows yet: the log says whether they may.
 *
 * @module data/accountRuntime/waitsCompared
 */
import {
  HQ_WAIT_KEY,
  HQ_WAIT_NEED,
  HQ_WAIT_WORD,
  HQ_WAITS_APART_MAX,
  HQ_WAITS_MAX,
  WAITS_PROTOCOL,
  type HqWait,
} from "@t3tools/shared/hqStream";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import type { HqWaitsCompared } from "../adapters/hq.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import {
  hqAppsScope,
  hqAppWaitsScope,
  matePartsScope,
  placementsScope,
} from "../families/hqNavigation.ts";
import { hqProtocolOf } from "../families/hqProtocol.ts";
import { sameValue } from "../projections/equal.ts";
import { needsOfViewer, type NeedsYouItem } from "../projections/viewer/needsYou.ts";
import type { AccountStore, Projection, ProjectionReads } from "../store.ts";

/** A row, with the application or the Mate's project whose value holds it. */
type Placed = HqWait & { readonly place: string };

/** Both lists as they stand. */
export interface WaitsSaid {
  readonly hq: ReadonlyArray<Placed>;
  readonly web: ReadonlyArray<Placed>;
  /** The places whose application's detail a screen of this tab holds. */
  readonly detailed: ReadonlyArray<string>;
}

/** HQ's rows; null while an application's are not said. */
function hqRows(read: ProjectionReads, orgId: string): ReadonlyArray<Placed> | null {
  const rows: Placed[] = [];
  for (const appId of read.members(hqAppsScope(orgId)).ids) {
    const waits = read.fact("hqAppWaits", appId);
    if (waits.kind !== "known" || waits.value.rows === undefined) return null;
    for (const row of waits.value.rows) rows.push({ ...row, place: appId });
  }
  for (const projectId of read.members(matePartsScope(orgId)).ids) {
    const parts = read.fact("mateParts", projectId);
    if (parts.kind !== "known") continue;
    for (const row of parts.value.waits ?? []) rows.push({ ...row, place: projectId });
  }
  return rows;
}

/** The asks that one press frees for every change of a repository: HQ names the repository on these alone. */
const SHARED_PRESSES: ReadonlySet<string> = new Set(["reconnect", "disconnect", "unarchive"]);

/** An item of this tab as HQ's row of it would read. */
function rowOf(read: ProjectionReads, orgId: string, item: NeedsYouItem): Placed {
  const key = item.sourceKey;
  switch (item.kind) {
    case "work": {
      const placed =
        item.projectId !== null &&
        read.members(placementsScope(orgId)).ids.includes(item.projectId);
      return {
        kind: item.kind,
        place: item.appId,
        key,
        need: item.ask.kind,
        since: item.ask.since,
        ...(placed && item.projectId !== null ? { mate: item.projectId } : {}),
        ...(item.repo !== undefined && SHARED_PRESSES.has(item.ask.kind)
          ? { repo: item.repo }
          : {}),
        ...(item.signIn === true ? { signIn: true } : {}),
        ...(item.stopped === true ? { stopped: true } : {}),
      };
    }
    case "old-key":
      return { kind: item.kind, place: item.appId, key, mate: item.projectId };
    case "release-failed":
      return { kind: item.kind, place: item.appId, key };
    case "release-asked":
      return { kind: item.kind, place: item.appId, key, since: item.since };
    case "sign-in": {
      const placement = read.fact("placement", item.projectId);
      const place =
        placement.kind === "known" && placement.value.appId != null
          ? placement.value.appId
          : item.projectId;
      return { kind: item.kind, place, key, need: item.need };
    }
    case "mate":
      return { kind: item.kind, place: item.projectId, key, need: item.question };
    case "crew":
      return { kind: item.kind, place: item.projectId, key, need: item.need };
    case "repo":
      return { kind: item.kind, place: item.projectId, key, need: item.on, since: item.since };
    case "send":
      return { kind: item.kind, place: item.projectId, key, since: item.since };
  }
}

/** Both lists; null while either is not whole, or HQ says none. */
export const waitsSaid: Projection<string, WaitsSaid | null> = {
  name: "waitsSaid",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    if (hqProtocolOf(read, orgId)?.waits !== WAITS_PROTOCOL) return null;
    if (read.phase(hqAppWaitsScope(orgId)) !== "live") return null;
    const own = read.derived(needsOfViewer, orgId);
    if (!own.whole) return null;
    const hq = hqRows(read, orgId);
    if (hq === null) return null;
    const web = own.items.map((item) => rowOf(read, orgId, item));
    const places = new Set([...hq, ...web].map(({ place }) => place));
    return {
      hq,
      web,
      detailed: [...places].filter((place) => read.demanded(hqAppDetailScope(orgId, place))),
    };
  },
  equals: sameValue,
};

/** Each group's rows, by what names a row. */
function named(rows: ReadonlyArray<Placed>): ReadonlyMap<string, ReadonlyArray<Placed>> {
  const groups = new Map<string, Placed[]>();
  for (const row of rows) {
    const name = JSON.stringify([row.place, row.kind, row.key, row.need ?? ""]);
    const group = groups.get(name);
    if (group === undefined) groups.set(name, [row]);
    else group.push(row);
  }
  return groups;
}

type Apart = HqWaitsCompared["apart"][number];

/** The parts in which two rows of one name differ. A tab gives a question no time, so HQ's own is no difference. */
function differing(hq: Placed, web: Placed): ReadonlyArray<Apart["differs"]> {
  return [
    ...(hq.mate !== web.mate && (hq.kind === "work" || hq.kind === "old-key")
      ? (["mate"] as const)
      : []),
    ...(hq.repo === web.repo ? [] : (["repo"] as const)),
    ...((hq.signIn ?? false) === (web.signIn ?? false) ? [] : (["sign-in"] as const)),
    ...((hq.stopped ?? false) === (web.stopped ?? false) ? [] : (["stopped"] as const)),
    ...(web.since === undefined || Date.parse(hq.since ?? "") === Date.parse(web.since)
      ? []
      : (["since"] as const)),
  ];
}

/** The kinds whose key names a repository, a release's tag or a crewmate: a person's words stay out of the log. */
const PERSONS_KEY: ReadonlySet<string> = new Set(["repo", "release-failed", "crew"]);

/** How the two lists compare, in kinds and ids. */
export function compareWaits({ hq, web, detailed }: WaitsSaid): HqWaitsCompared {
  const apart: Apart[] = [];
  const tell = (row: Placed, differs: Apart["differs"]) => {
    if (!HQ_WAIT_WORD.test(row.kind)) return;
    apart.push({
      kind: row.kind,
      place: row.place,
      ...(PERSONS_KEY.has(row.kind) || !HQ_WAIT_KEY.test(row.key) ? {} : { key: row.key }),
      ...(row.need === undefined || !HQ_WAIT_NEED.test(row.need) ? {} : { need: row.need }),
      differs,
      ...(detailed.includes(row.place) ? { detail: true } : {}),
    });
  };
  const [ofHq, ofWeb] = [named(hq), named(web)];
  for (const name of [...new Set([...ofHq.keys(), ...ofWeb.keys()])].sort()) {
    const [left, right] = [ofHq.get(name) ?? [], ofWeb.get(name) ?? []];
    for (let at = 0; at < Math.max(left.length, right.length); at += 1) {
      const [said, found] = [left[at], right[at]];
      if (said === undefined) tell(found!, "only-web");
      else if (found === undefined) tell(said, "only-hq");
      else for (const differs of differing(said, found)) tell(said, differs);
    }
  }
  return {
    hq: Math.min(hq.length, HQ_WAITS_MAX),
    web: Math.min(web.length, HQ_WAITS_MAX),
    apart: apart.slice(0, HQ_WAITS_APART_MAX),
  };
}

/** How long both lists stand unchanged before they are compared: one write reaches them by two ways. */
export const WAITS_STILL_MS = 5_000;

/** A wait that ends this much late was slept through (a laptop closed, a tab put to sleep): what reached the tab meanwhile is not read yet. */
export const WAITS_LATE_MS = 1_000;

/** Runs after `ms` unless the returned call cancels it. */
type Later = (ms: number, run: () => void) => () => void;
const later: Later = (ms, run) => {
  const fiber = Effect.runFork(Effect.delay(Effect.sync(run), ms));
  return () => void Effect.runFork(Fiber.interrupt(fiber));
};

/**
 * Tells how the two lists compare: once they first stand still, then whenever they differ in other
 * rows. The result stops it.
 */
export function followWaitsCompared(options: {
  readonly store: Pick<AccountStore, "follow">;
  readonly orgId: string;
  readonly compared: (comparison: HqWaitsCompared) => void;
  readonly later?: Later;
  readonly now?: () => number;
}): () => void {
  const now = options.now ?? Date.now;
  let told: string | null = null;
  let cancel: (() => void) | null = null;
  const wait = (said: WaitsSaid) => {
    const since = now();
    cancel = (options.later ?? later)(WAITS_STILL_MS, () => {
      if (now() - since > WAITS_STILL_MS + WAITS_LATE_MS) return wait(said);
      const comparison = compareWaits(said);
      const apart = JSON.stringify(comparison.apart);
      if (apart === told) return;
      told = apart;
      options.compared(comparison);
    });
  };
  const stop = options.store.follow(waitsSaid, options.orgId, (said) => {
    cancel?.();
    cancel = null;
    if (said !== null) wait(said);
  });
  return () => {
    cancel?.();
    stop();
  };
}
