import type { HqActivityEntry } from "@t3tools/shared/hqActivity";
import { expect, it } from "vite-plus/test";

import { activityFeed, activityReferenceLabel, type ActivityNames } from "./activitySettings.logic";

const names: ActivityNames = {
  person: (id) => ({ nina: "Nina", ben: "Ben" })[id],
  mate: (id) => ({ "mate-lark": "Lark" })[id],
  picture: () => null,
  mateLook: () => undefined,
  project: () => undefined,
  listedByHq: null,
};

function said(entry: Partial<HqActivityEntry> & Pick<HqActivityEntry, "action">) {
  const page = {
    entries: [
      {
        id: "1",
        at: "2026-12-26T13:14:00Z",
        outcome: "ok",
        actor: { kind: "person", userId: "nina" },
        appId: null,
        repo: null,
        number: null,
        subjectId: null,
        subjectLabel: null,
        sha: null,
        endedAt: null,
        ...entry,
      } satisfies HqActivityEntry,
    ],
    next: null,
  };
  const item = activityFeed([{ before: null, read: { state: "known", stale: false, page } }], names)
    .days[0]!.items[0]!;
  if (item.kind !== "one") throw new Error("one act read as many");
  const { who, what, subject, outcome } = item.line;
  return [`${who} ${what}`, subject && activityReferenceLabel(subject), outcome];
}

// witness: apps/web/src/components/settings/activitySettings.logic.ts | what: act?.what ?? activityWhat(entry, names), → what: activityWhat(entry, names),
it("STG-ACTIVITY-ACTS: What people do with Mates, projects and each other reads as a sentence with the Mate, the project or the person it was done to, a deleted Mate by the name it had, and an act with no end yet says so; breaks: the organization's record reads mate handed over and names nobody", () => {
  const lark = { subjectId: "mate-lark", subjectLabel: "Lark" };
  const stop = { action: "mate_stopped", ...lark };
  expect(said(stop)).toEqual(["Nina stopped Lark", null, null]);
  expect(said({ ...stop, actor: { kind: "token" } })[0]).toBe("An access token stopped Lark");
  expect(said({ ...stop, outcome: "unknown" })[2]).toBe("No result yet");
  expect(said({ action: "mate_handed_over", ...lark, aboutUserId: "ben" })[0]).toBe(
    "Nina handed Lark over to Ben",
  );
  expect(said({ action: "mate_claimed", ...lark })[0]).toBe("Nina became Lark's owner");
  expect(said({ action: "mate_deleted", subjectId: "mate-gone", subjectLabel: "Pip" })[0]).toBe(
    "Nina deleted Pip",
  );
  expect(said({ action: "mate_renamed", ...lark, subjectLabel: "Lena → Lark" })).toEqual([
    "Nina renamed a Mate",
    "Lena → Lark",
    null,
  ]);
  expect(said({ action: "access_changed", aboutUserId: "ben", subjectLabel: "Shop" })).toEqual([
    "Nina changed Ben's access",
    "Shop",
    null,
  ]);
  expect(said({ action: "person_invited" })[0]).toBe("Nina invited a person");
  expect(said({ action: "proposal_approved", subjectLabel: "service.stop" })[0]).toBe(
    "Nina approved stopping a service",
  );
});
