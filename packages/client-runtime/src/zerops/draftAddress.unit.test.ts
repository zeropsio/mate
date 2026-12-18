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

// witness: packages/client-runtime/src/zerops/draftAddress.ts | return served.acquiredAt !== undefined && sameInstant(served.acquiredAt, handed.acquiredAt); → return true;
it("ZV-POOLHOST: A Draft link opens its pool host only while the copy the handover named serves there: leased again, to another change or to the same change anew, the link names its change and opens no copy; breaks: a link #4 handed over opens #6's Draft, or a later lease's, on a reused pool host", () => {
  const expected = { kind: "unavailable", change };
  const otherChange = { ...address, change: { number: 9, acquiredAt: "2026-12-01T12:00:00Z" } };
  const leasedAnew = { ...address, change: { number: 8, acquiredAt: "2026-12-01T12:00:00Z" } };
  expect(draftAddress({ ...input, addresses: [] })).toEqual(expected);
  expect(draftAddress({ ...input, addresses: [otherChange] })).toEqual(expected);
  expect(draftAddress({ ...input, addresses: [leasedAnew] })).toEqual(expected);
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | if (handed.acquiredAt === undefined) return true; → if (handed.acquiredAt === undefined) return false;
it("ZV-CLASSICCOPY: A classic dev copy's handed Draft, which names no lease, opens while its change's Draft serves there.", () => {
  const classic = handedDraftAddresses([
    {
      toolName: "zerops_workflow",
      input: { action: "describe-change" },
      status: "completed",
      resultText: JSON.stringify({
        pullRequest: change.number,
        pullRequestUrl: "https://hq.example.test/changes/sprig/8",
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

// witness: packages/client-runtime/src/zerops/draftAddress.ts | const first = handed[0]; → const first = handed[0] ?? input.handovers.values().next().value?.[0];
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
