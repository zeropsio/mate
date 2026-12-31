export const neverHeard = {
  word: "never-heard",
  label: "Never heard",
  line: "Nothing has come from it yet.",
  tone: "neutral",
  moving: false,
  since: null,
  seen: null,
} as const;

export const notYet = {
  word: "not-yet",
  label: "Not yet",
  line: "It has not run yet.",
  tone: "neutral",
  moving: false,
  since: null,
  seen: null,
} as const;

export const refused = {
  word: "refused",
  label: "Refused",
  line: "The last call had a wrong signature. Check the secret.",
  tone: "warning",
  moving: false,
  since: "2026-12-30T14:05:00.000Z",
  seen: "2026-12-30T14:05:00.000Z",
} as const;

export const heard = {
  word: "heard",
  label: "Works",
  line: "Heard last on 30 December at 14:06 UTC.",
  tone: "success",
  moving: false,
  since: "2026-12-30T14:06:00.000Z",
  seen: "2026-12-30T14:06:00.000Z",
} as const;

export const sourceHooks = [
  {
    id: "w1",
    name: "Alerts",
    url: "https://example.test/w1",
    createdAt: "2026-10-17T09:00:00.000Z",
    stands: heard,
    approval: "none",
  },
  {
    id: "w2",
    name: "Reports",
    url: "https://example.test/w2",
    createdAt: "2026-10-17T10:00:00.000Z",
    stands: refused,
    approval: "all",
  },
] as const;

export const stoppedSchedule = {
  stands: {
    word: "maker-left",
    label: "Stopped",
    line: "Whoever made it left the organization, so it does not run.",
    tone: "warning",
    moving: false,
    since: "2026-12-30T14:05:00.000Z",
    seen: null,
  },
  may: [{ act: "adopt", basis: "1" }],
  nextAt: null,
} as const;
