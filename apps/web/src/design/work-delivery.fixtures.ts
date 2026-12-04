import { overviewStandingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqWork, HqWorkVerdict } from "@t3tools/shared/hqWork";

const merged = overviewStandingLiterals.empty[0]!;
type DeliveryChange = HqChange & { readonly work: HqWorkVerdict };

function change(
  number: number,
  title: string,
  state: "merged" | "live",
  reason: NonNullable<HqWorkVerdict["stands"]>["reason"],
  release: NonNullable<HqWorkVerdict["stands"]>["release"],
  repo = merged.repo,
): DeliveryChange {
  return {
    ...merged,
    number,
    repo,
    title,
    work: {
      key: `c:${repo}:${number}`,
      state,
      stands: { stage: true, reason, release, liveIn: null },
    },
  };
}

const carried = change(45, "Sort postcards by date", "merged", null, "carried");
const candidate = {
  candidate: "postcards-selection",
  carries: [carried.work.key],
  gate: "open",
  reason: null,
  tag: "v1.2.2",
  inFlight: null,
  outside: 0,
} satisfies HqWork["release"];
const inFlight = {
  ...candidate,
  gate: "closed",
  reason: "in-flight",
  inFlight: "v1.2.1",
} satisfies HqWork["release"];

export const workDeliveryFixtures = {
  "outside-candidate": {
    change: change(46, "Add a postcard map", "merged", "outside-candidate", "not-carried"),
    alongside: [carried],
    release: inFlight,
  },
  "not-production": {
    change: change(
      47,
      "Update the delivery guide",
      "merged",
      "not-production",
      "not-carried",
      "docs",
    ),
    alongside: [carried],
    release: candidate,
  },
  "history-unknown": {
    change: change(48, "Show regional postage", "merged", "history-unknown", "pending"),
    alongside: [],
    release: { ...inFlight, carries: null, outside: null },
  },
  "live-untagged": {
    change: change(49, "Save a return address", "live", null, null),
    alongside: [],
    release: {
      ...candidate,
      candidate: null,
      carries: [],
      gate: "closed",
      reason: "nothing-new",
      tag: null,
    },
  },
} satisfies Record<
  string,
  {
    readonly change: DeliveryChange;
    readonly alongside: ReadonlyArray<HqChange>;
    readonly release: HqWork["release"];
  }
>;
