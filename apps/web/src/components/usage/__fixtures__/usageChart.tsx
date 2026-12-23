/** Thirty days of one agent's tokens, for a look at the chart alone. */
import { UsageProviderChart } from "../UsageProviderChart";

const days = Array.from({ length: 30 }, (_, at) =>
  new Date(Date.UTC(2026, 10, 23 + at)).toISOString().slice(0, 10),
);
const daily = days.flatMap((day, at) => {
  const totalTokens = at < 6 || at % 7 === 5 ? 0 : (((at * 7) % 11) + 3) * 2_100_000;
  if (totalTokens === 0) return [];
  const costUsd = totalTokens / 1_000_000;
  return [
    {
      day,
      costUsd,
      totalTokens,
      byProvider: new Map([["claude" as const, { costUsd, totalTokens }]]),
    },
  ];
});

export function UsageDays() {
  return (
    <UsageProviderChart
      daily={daily}
      days={days}
      hourly={[]}
      hours={[]}
      metric="tokens"
      providers={["claude"]}
      resolution="day"
      timeZone="UTC"
    />
  );
}
