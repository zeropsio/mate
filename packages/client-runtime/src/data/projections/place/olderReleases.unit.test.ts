import type { Release } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import { liveWorkOwner, type HqLiveWorkPage } from "../../families/hqLiveWork.ts";
import { olderReleasesOf, type OlderReleasesAsk } from "./olderReleases.ts";

const release = (n: number) => ({ tag: `v0.1.${String(n)}` }) as Release;
/** The detail's newest ten, from `newest` down. */
const ten = (newest: number) => Array.from({ length: 10 }, (_, at) => release(newest - at));
const owner = (n: number) =>
  liveWorkOwner({ appId: "shop", of: "releases", before: `v0.1.${String(n)}` });
/** HQ's page of at most ten releases before v0.1.`before`, v0.1.1 being the first ever. */
const pageOf = (ownerId: string): HqLiveWorkPage => {
  const before = Number((JSON.parse(ownerId) as { before: string }).before.slice("v0.1.".length));
  const releases = Array.from({ length: Math.min(10, before - 1) }, (_, at) =>
    release(before - 1 - at),
  );
  return { of: "releases", releases, more: before - 1 > 10 };
};
const read = (
  ask: OlderReleasesAsk,
  listed: ReadonlyArray<Release> | undefined,
  missing: Readonly<Record<string, "reading" | "failed">> = {},
) => {
  const { owners, releases, rest } = olderReleasesOf({ appId: "shop", ask }, listed, (ownerId) => {
    const kind = missing[ownerId];
    return kind === undefined ? { kind: "known", value: pageOf(ownerId) } : { kind };
  });
  return { owners, tags: releases.map(({ tag }) => Number(tag.slice("v0.1.".length))), rest };
};
const down = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, at) => from - at);

// witness: packages/client-runtime/src/data/projections/place/olderReleases.ts | ask.after.reduce<string | undefined>((_, before) => readAfter(before), oldest) → undefined
it("PLC-OLDERRELEASES: A Production's list offers the releases past its newest ten, one page a press, until HQ holds no more, and a list shorter than ten offers none; breaks: Show all releases stops at the tenth, or offers a press that shows nothing", () => {
  expect({
    opened: read({ after: [] }, ten(25)),
    pressed: read({ after: ["v0.1.16"] }, ten(25)),
    again: read({ after: ["v0.1.16", "v0.1.6"] }, ten(25)).tags,
    last: read({ after: ["v0.1.16", "v0.1.6"] }, ten(25)).rest,
    short: read({ after: [] }, ten(25).slice(0, 9)),
    unread: read({ after: [] }, undefined).rest,
  }).toEqual({
    opened: { owners: [], tags: [], rest: { kind: "more", after: "v0.1.16" } },
    pressed: { owners: [owner(16)], tags: down(15, 6), rest: { kind: "more", after: "v0.1.6" } },
    again: down(15, 1),
    last: { kind: "end" },
    short: { owners: [], tags: [], rest: { kind: "end" } },
    unread: { kind: "end" },
  });
});

// witness: packages/client-runtime/src/data/projections/place/olderReleases.ts | let from: string | undefined = oldest; → let from: string | undefined = undefined;
it("PLC-OLDERSHIFT: A release that goes out while older ones are shown leaves no hole: the one that left the newest ten is read beside the pages already asked, which stay as they are; breaks: a release vanishes from the list until a reload", () => {
  const shifted = read({ after: ["v0.1.16"] }, ten(26));
  expect({ tags: shifted.tags, keeps: shifted.owners.includes(owner(16)) }).toEqual({
    tags: down(16, 6),
    keeps: true,
  });
});

// witness: packages/client-runtime/src/data/projections/place/olderReleases.ts | ("reach" in ask && !older(ask.reach)) → false
it("PLC-OLDERREACH: One older release's sheet reads the page it begins and every page between it and the newest ten, and a release among the ten reads nothing; breaks: an older release opens as not found, or its roll back leaves out releases it takes out", () => {
  const far = read({ reach: "v0.1.3" }, ten(25));
  expect({
    first: far.owners[0],
    tags: far.tags,
    rest: far.rest,
    listed: read({ reach: "v0.1.16" }, ten(25)),
  }).toEqual({
    first: owner(4),
    tags: down(15, 1),
    rest: { kind: "end" },
    listed: { owners: [], tags: [], rest: { kind: "end" } },
  });
});

// witness: packages/client-runtime/src/data/projections/place/olderReleases.ts | failed.length > 0 → false
it("PLC-OLDERFAILED: A page on its way reads as reading, and one that failed names itself to be read again while the pages before it stay; breaks: a failed read looks like the end of the releases", () => {
  const ask = { after: ["v0.1.16", "v0.1.6"] };
  const failed = read(ask, ten(25), { [owner(6)]: "failed" });
  expect({
    reading: read(ask, ten(25), { [owner(6)]: "reading" }).rest,
    failed: failed.rest,
    tags: failed.tags,
  }).toEqual({
    reading: { kind: "reading" },
    failed: { kind: "failed", owners: [owner(6)] },
    tags: down(15, 6),
  });
});
