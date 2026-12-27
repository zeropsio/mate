import { expect, it } from "vite-plus/test";

import type { AppAddress } from "./placeAddresses.ts";
import { draftAddress, handedDraftAddresses } from "./draftAddress.ts";

const host = "apppool-9abc-4001.prg1.zerops.app";
const url = `https://${host}/contact?from=chat#email`;
const change = { appId: "sprig", number: 8 } as const;
const acquiredAt = "2026-12-01T09:58:00Z";
const handovers = handedDraftAddresses([
  {
    toolName: "zerops_workflow",
    input: { action: "describe-change", handover: true },
    status: "completed",
    resultText: JSON.stringify({
      pullRequest: change.number,
      pullRequestUrl: "https://hq.example.test/changes/sprig/8",
      draftUrls: [`https://${host}`],
      draftCopies: [{ url: `https://${host}`, lease: "apppool-9abc", acquiredAt }],
    }),
  },
]);
const address: AppAddress = {
  key: host,
  host,
  url: `https://${host}`,
  kind: "draft",
  place: "draft",
  change: { number: 8, acquiredAt },
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft #8",
  line: ["Draft", "A contact page", "#8", "temporary"],
  versionKey: undefined,
};
const input = { groupId: "sprig", url, handovers };

// witness: packages/client-runtime/src/zerops/draftAddress.ts | { kind: "live", address, href: input.url } → { kind: "live", address, href: address.url }
it("ZV442: A live application link keeps its page, query and fragment while using the address owner's tab.", () => {
  expect(draftAddress({ ...input, addresses: [address] })).toEqual({
    kind: "live",
    address,
    href: url,
  });
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts |             : { number: latest.change.number, acquiredAt: latest.acquiredAt }, →             : { number: latest.change.number },
it("ZV-POOLHOST: A Draft link opens its pool host only while the copy the handover named serves there: leased again, to another change or to the same change anew, the link names its change and opens no copy; breaks: a link #4 handed over opens #6's Draft, or a later lease's, on a reused pool host", () => {
  const expected = { kind: "unavailable", change };
  const otherChange = { ...address, change: { number: 9, acquiredAt: "2026-12-01T12:00:00Z" } };
  const leasedAnew = { ...address, change: { number: 8, acquiredAt: "2026-12-01T12:00:00Z" } };
  expect(draftAddress({ ...input, addresses: [] })).toEqual(expected);
  expect(draftAddress({ ...input, addresses: [otherChange] })).toEqual(expected);
  expect(draftAddress({ ...input, addresses: [leasedAnew] })).toEqual(expected);
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts |   if (copy.acquiredAt === undefined) return true; →   if (copy.acquiredAt === undefined) return false;
it("ZV-CLASSICCOPY: A classic dev copy's handed Draft, which names no lease, opens while its change's Draft serves there.", () => {
  const classic = handedDraftAddresses([
    {
      toolName: "zerops_workflow",
      input: { action: "describe-change" },
      status: "completed",
      resultText: JSON.stringify({
        pullRequest: change.number,
        pullRequestUrl: "https://hq.example.test/changes/sprig/8",
        draftUrls: [`https://${host}`],
        draftCopies: [{ url: `https://${host}` }],
      }),
    },
  ]);
  const served = { ...address, change: { number: 8 } };
  expect(draftAddress({ ...input, handovers: classic, addresses: [served] })).toMatchObject({
    kind: "live",
  });
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | ? readRecord(answer.description) → ? undefined
it("ZV582: A Draft handed over by an open-change carrying its description keeps naming its change after the copy is freed, like a describe-change handover; breaks: a link to the first Draft of a conversation opens a new tab once the copy is freed", () => {
  // zcp's open-change with `description=` nests describe-change's answer under `description`.
  const opened = handedDraftAddresses([
    {
      toolName: "zerops_workflow",
      input: { action: "open-change" },
      status: "completed",
      resultText: JSON.stringify({
        service: "apppool-1",
        branch: "contact-page",
        pullRequest: change.number,
        pullRequestUrl: "https://hq.example.test/changes/sprig/8",
        created: true,
        description: {
          service: "apppool-1",
          pullRequest: change.number,
          pullRequestUrl: "https://hq.example.test/changes/sprig/8",
          described: true,
          draftUrls: [`https://${host}`],
          draftCopies: [{ url: `https://${host}`, lease: "apppool-9abc", acquiredAt }],
        },
      }),
    },
  ]);
  expect(draftAddress({ ...input, handovers: opened, addresses: [] })).toEqual({
    kind: "unavailable",
    change,
  });
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts |   if (latest === undefined) return undefined; →   if (latest === undefined) return { kind: "unavailable" };
it("ZV444: An unknown host gets no Draft destination even when it resembles a recorded address.", () => {
  expect(
    draftAddress({
      ...input,
      url: "https://apppool-9abc-4002.prg1.zerops.app/contact",
      addresses: [address],
    }),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | return address.open → return address.open || address.answers === "empty"
it("ZV445: An exact address with no running version has no Open action.", () => {
  // A Draft whose copy holds nothing is not open (`isOpen`).
  const empty = { ...address, answers: "empty" as const, open: false, listed: false };
  expect(draftAddress({ ...input, addresses: [empty] })).toEqual({
    kind: "unavailable",
    address: empty,
  });
});

const handover = (copies: {
  readonly draftUrls: ReadonlyArray<string>;
  readonly draftCopies?: unknown;
}) => ({
  toolName: "zerops_workflow",
  input: { action: "describe-change" },
  status: "completed" as const,
  resultText: JSON.stringify({
    pullRequest: change.number,
    pullRequestUrl: "https://hq.example.test/changes/sprig/8",
    ...copies,
  }),
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts |   return readList(described.draftUrls).flatMap((entry) => { →   return readList(undefined).flatMap((entry) => {
it("ZV-OLDHANDOVER: A handover from a zcp that names its Draft's addresses without their copies still names its change, so its link on a pool host another change took since opens no copy; breaks: an old conversation's link to #8's pool host opens #9's Draft", () => {
  const old = handedDraftAddresses([handover({ draftUrls: [`https://${host}`] })]);
  const nine = { ...address, change: { number: 9, acquiredAt: "2026-12-01T12:00:00Z" } };
  expect(draftAddress({ ...input, handovers: old, addresses: [nine] })).toEqual({
    kind: "unavailable",
    change,
  });
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts |   const latest = handed.at(-1); →   const latest = handed.at(0);
it("ZV-RELEASED: A Draft that lost its pool lease and got the same host anew opens at that host by its latest handover, which names the new acquisition; breaks: once the same change is handed the host again, every link to it reads as no longer running", () => {
  const later = "2026-12-01T12:00:00Z";
  const twice = handedDraftAddresses([
    handover({
      draftUrls: [`https://${host}`],
      draftCopies: [{ url: `https://${host}`, acquiredAt }],
    }),
    handover({
      draftUrls: [`https://${host}`],
      draftCopies: [{ url: `https://${host}`, acquiredAt: later }],
    }),
  ]);
  const anew = { ...address, change: { number: 8, acquiredAt: later } };
  expect(draftAddress({ ...input, handovers: twice, addresses: [anew] })).toMatchObject({
    kind: "live",
  });
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | Date.parse(writtenAt) > Date.parse(overAt); → Date.parse(writtenAt) < 0;
it("ZV-AFTERMERGE: A link to a Draft's host written once its change was merged is that address alone, and one written before still names the change; breaks: a Mate puts newer work on the copy, sends its address, and the chat shows the merged change's token in place of the link", () => {
  const read = (writtenAt: string) =>
    draftAddress({
      ...input,
      addresses: [],
      writtenAt,
      overAt: ({ number }) => (number === change.number ? "2026-12-01T12:00:00Z" : null),
    });
  expect([read("2026-12-01T11:00:00Z"), read("2026-12-01T15:00:00Z")]).toEqual([
    { kind: "unavailable", change },
    undefined,
  ]);
});
