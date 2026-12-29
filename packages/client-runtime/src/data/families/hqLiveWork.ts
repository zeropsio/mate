/**
 * The application's live work beyond what its detail holds (`mate-hq spec/changes.md`, Live work):
 * one page of its live changes after a change, or of those one release brought, with how many follow,
 * how many there are and how many each release brought; and the releases older than a tag, ten a page
 * (S18a). Each page is one read, keyed by what it asks; the Board asks the pages it draws.
 */
import { HqChange, withoutUnknownStandingOffers } from "@t3tools/shared/hqChanges";
import { Release } from "@t3tools/shared/hqRelease";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { entriesOf, tellUnread } from "../../zerops/hq/lists.ts";
import { readEach } from "./navigationRecord.ts";
import type { FamilySpec } from "./spec.ts";

/**
 * One page a read asks for: of the application's live work (`live`) or its releases (`releases`),
 * after `before` (a change's number, a release's tag), and of live work only what `since` brought.
 * `live` is what the asker's detail says of what is live, which HQ is never sent: the number of the
 * latest live merge, then of the earlier merges not live yet. A move of it asks every page again.
 */
const Owner = Schema.Struct({
  appId: Schema.String,
  of: Schema.Literals(["live", "releases"]),
  before: Schema.optionalKey(Schema.String),
  since: Schema.optionalKey(Schema.String),
  live: Schema.optionalKey(Schema.String),
});
export type HqLiveWorkPageAsk = typeof Owner.Type;
const decodeOwner = Schema.decodeUnknownOption(Schema.fromJsonString(Owner));
export const liveWorkOwner = (ask: HqLiveWorkPageAsk): string => JSON.stringify(ask);
export const liveWorkPageAsk = (owner: string): HqLiveWorkPageAsk | null =>
  Option.getOrNull(decodeOwner(owner));
export const liveWorkId = (orgId: string, owner: string): string => JSON.stringify([orgId, owner]);

const LivePage = Schema.Struct({
  changes: Schema.Array(Schema.Unknown),
  more: Schema.Int,
  count: Schema.Int,
  brought: Schema.Record(Schema.String, Schema.Int),
});
const ReleasesPage = Schema.Struct({
  releases: Schema.Array(Schema.Unknown),
  more: Schema.Boolean,
});
/**
 * A page as its read answered it, its changes or releases read one at a time. `last`: what HQ calls
 * the last one it sent, which the next page starts after, read here or not; absent for none.
 */
export type HqLiveWorkPage =
  | ({
      readonly of: "live";
      readonly changes: ReadonlyArray<HqChange>;
      readonly last?: string;
      /** The numbers of its changes this build could not read whole; absent when none. */
      readonly unread?: ReadonlyArray<string>;
    } & Omit<typeof LivePage.Type, "changes">)
  | {
      readonly of: "releases";
      readonly releases: ReadonlyArray<Release>;
      readonly more: boolean;
      readonly last?: string;
    };
const decodeLive = Schema.decodeUnknownOption(LivePage);
const decodeReleases = Schema.decodeUnknownOption(ReleasesPage);
const readChanges = readEach(HqChange.from.fields, {
  list: "live changes",
  finish: withoutUnknownStandingOffers,
  nameOf: ({ number }) => String(number),
});
const readReleases = entriesOf("older releases", Release);
const lastNamed = (sent: ReadonlyArray<unknown>, member: "number" | "tag") => {
  const last = sent.at(-1);
  const name: unknown =
    typeof last === "object" && last !== null ? Reflect.get(last, member) : undefined;
  return typeof name === "string" || typeof name === "number" ? { last: String(name) } : {};
};

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqLiveWork: HqLiveWorkPage;
  }
}

export const hqLiveWorkFamily: FamilySpec<"hqLiveWork"> = {
  family: "hqLiveWork",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-live-work", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => {
      const ask = liveWorkPageAsk(ownerId);
      if (ask === null) throw new Error("Invalid live work page.");
      const query = new URLSearchParams();
      if (ask.before !== undefined) query.set("before", ask.before);
      if (ask.of === "live" && ask.since !== undefined) query.set("since", ask.since);
      const suffix = query.size === 0 ? "" : `?${query.toString()}`;
      const app = encodeURIComponent(ask.appId);
      return ask.of === "live"
        ? `/api/apps/${app}/changes/live${suffix}`
        : `/api/apps/${app}/releases${suffix}`;
    },
    freshMs: null,
    // The page tells which read it is: a live page carries `count`, a releases page `releases`.
    decode: (raw) => {
      const live = decodeLive(raw);
      if (Option.isSome(live)) {
        const { changes: sent, ...page } = live.value;
        const read = readChanges(sent)!;
        for (const part of read.unreadParts) tellUnread("live changes", part);
        return {
          of: "live",
          ...page,
          changes: read.records,
          ...lastNamed(sent, "number"),
          ...(read.unreadNames.length === 0 ? {} : { unread: read.unreadNames }),
        };
      }
      const releases = decodeReleases(raw);
      if (Option.isNone(releases)) return null;
      const { releases: sent, more } = releases.value;
      return {
        of: "releases",
        releases: readReleases(sent).entries,
        more,
        ...lastNamed(sent, "tag"),
      };
    },
  },
};
