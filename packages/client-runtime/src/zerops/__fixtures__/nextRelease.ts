export const readyNext = {
  word: "ready",
  label: "Ready to release v1.0.0",
  line: "2 changes merged.",
  tone: "neutral",
  moving: false,
  since: null,
  seen: null,
  untold: [],
  changes: 2,
  commits: 0,
  repos: [],
  halves: [],
  people: null,
  because: [],
  inFlight: null,
  may: [{ act: "review_release" }],
} as const;

export const failedNext = {
  ...readyNext,
  word: "failed",
  tag: "v0.9.0",
  label: "v0.9.0 didn't go live",
  line: "You can release v1.0.0 once it's fixed.",
  tone: "danger",
} as const;

export const openOffer = {
  head: null,
  suggestion: "v1.0.0",
  summary: { total: 2, changeCount: 2, atLeast: false },
  gate: { allow: true },
  releaser: { allow: true },
  inFlight: null,
  fromRoot: false,
  repos: [],
} as const;
