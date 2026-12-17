import { expect, it } from "vite-plus/test";

import type { AppAddress } from "./placeAddresses.ts";
import { draftAddress, handedDraftAddresses } from "./draftAddress.ts";

const host = "apppool-9abc-4001.prg1.zerops.app";
const url = `https://${host}/contact?from=chat#email`;
const change = { appId: "sprig", number: 8 } as const;
const handovers = handedDraftAddresses([
  {
    toolName: "zerops_workflow",
    input: { action: "describe-change", handover: true },
    status: "completed",
    startedAt: "2026-12-01T10:00:00Z",
    settledAt: "2026-12-01T10:00:02Z",
    resultText: JSON.stringify({
      pullRequest: change.number,
      pullRequestUrl: "https://hq.example.test/changes/sprig/8",
      draftUrls: [`https://${host}`],
    }),
  },
]);
const address: AppAddress = {
  key: host,
  host,
  url: `https://${host}`,
  kind: "draft",
  place: "draft",
  change: { number: 8 },
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft #8",
  line: ["Draft", "A contact page", "#8", "temporary"],
  versionKey: undefined,
};
const version = (number: number, acceptedAt: string) => ({
  number,
  acceptedAt,
  heads: { web: "31fa5e93a809158eb315a08cd3820aa1b98c699b" },
  title: "A contact page",
});
const accepted = {
  ...change,
  versions: [
    version(3, "2026-12-01T13:00:00Z"),
    version(2, "2026-12-01T11:00:00Z"),
    version(1, "2026-12-01T09:00:00Z"),
  ],
};
const input = { groupId: "sprig", url, handovers, changes: [accepted] };

// witness: packages/client-runtime/src/zerops/draftAddress.ts | { kind: "live", address, href: input.url } → { kind: "live", address, href: address.url }
it("ZV442: A live application link keeps its page, query and fragment while using the address owner's tab.", () => {
  expect(draftAddress({ ...input, addresses: [address] })).toEqual({
    kind: "live",
    address,
    href: url,
  });
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | .sort((left, right) => left.number - right.number) → .sort((left, right) => right.number - left.number)
it("ZV443: A freed Draft link goes to the first recorded acceptance of that handover after its address is reassigned.", () => {
  const reassigned = { ...address, change: { number: 9 } };
  const expected = { kind: "accepted", change, version: 2 };
  expect(draftAddress({ ...input, addresses: [] })).toEqual(expected);
  expect(draftAddress({ ...input, addresses: [reassigned] })).toEqual(expected);
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | return readStringArray(readRecord(answer.description)?.draftUrls); → return [];
it("ZV582: A Draft handed over by an open-change carrying its description keeps its address after the copy is freed, like a describe-change handover; breaks: a link to the first Draft of a conversation opens a new tab once the Draft is merged", () => {
  // zcp's open-change with `description=` nests describe-change's answer under `description`.
  const opened = handedDraftAddresses([
    {
      toolName: "zerops_workflow",
      input: { action: "open-change" },
      status: "completed",
      startedAt: "2026-12-01T10:00:00Z",
      settledAt: "2026-12-01T10:00:02Z",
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
        },
      }),
    },
  ]);
  expect(draftAddress({ ...input, handovers: opened, addresses: [] })).toEqual({
    kind: "accepted",
    change,
    version: 2,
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
