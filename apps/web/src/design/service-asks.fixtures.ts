export const cacheAsk = {
  id: "10000000-0000-4000-8000-000000000001",
  type: "valkey@7.2",
  hostname: "cache",
  answer: "asked",
  change: { number: 4, title: "Show plant care" },
} as const;
export const databaseAsk = {
  id: "10000000-0000-4000-8000-000000000002",
  type: "postgresql@18",
  hostname: "postgresql",
  answer: "asked",
  change: { number: 5, title: "Pay by card" },
} as const;
