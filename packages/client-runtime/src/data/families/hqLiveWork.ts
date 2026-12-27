/**
 * The application's live work beyond what its detail holds (`mate-hq spec/changes.md`, Live work):
 * one page of its live changes after a change, or of those one release brought, with how many follow,
 * how many there are and how many each release brought; and the releases older than a tag, ten a page
 * (S18a). Each page is one read, keyed by what it asks; the Board asks the pages it draws.
 */
import { HqChange } from "@t3tools/shared/hqChanges";
import { Release } from "@t3tools/shared/hqRelease";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { FamilySpec } from "./spec.ts";

/**
 * One page a read asks for: of the application's live work (`live`) or its releases (`releases`),
 * after `before` (a change's number, a release's tag), and of live work only what `since` brought.
 * `live` is what the asker's detail says of what is live, which HQ is never sent: the number of the
 * latest live merge, then of the earlier merges not live yet. A move of it asks every page again; a
 * merge or a drop does not move it.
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
  changes: Schema.Array(HqChange),
  more: Schema.Int,
  count: Schema.Int,
  brought: Schema.Record(Schema.String, Schema.Int),
});
const ReleasesPage = Schema.Struct({ releases: Schema.Array(Release), more: Schema.Boolean });
/** A page as its read answered it. */
export type HqLiveWorkPage =
  | ({ readonly of: "live" } & typeof LivePage.Type)
  | ({ readonly of: "releases" } & typeof ReleasesPage.Type);
const decodeLive = Schema.decodeUnknownOption(LivePage);
const decodeReleases = Schema.decodeUnknownOption(ReleasesPage);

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
      if (Option.isSome(live)) return { of: "live", ...live.value };
      const releases = decodeReleases(raw);
      return Option.isSome(releases) ? { of: "releases", ...releases.value } : null;
    },
  },
};
