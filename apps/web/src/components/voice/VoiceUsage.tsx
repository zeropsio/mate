/**
 * Usage › Voice: what the calls cost, an estimate; how long and how many; day by day and split by
 * project, Mate or person. A day pressed narrows the split to it. Nobody's words are here.
 */
import {
  formatDayShort,
  formatTokens,
  formatUsd,
  formatUsdTick,
} from "@t3tools/shared/usageFormat";
import { countWords } from "@t3tools/shared/listWords";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { SettingsGroup } from "~/components/settings/settingsLayout";
import { SettingsChoice } from "~/components/settings/settingsParts";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ChartAxis } from "~/components/ui/chart";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { EmptyState } from "~/components/ui/empty";
import { Fact, Facts } from "~/components/ui/facts";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { niceScale } from "../usage/UsageProviderChart";
import { ShareLine } from "../usage/UsageSplit";
import {
  splitCalls,
  sumCalls,
  type VoiceCalls,
  type VoiceSplit,
  type VoiceSum,
} from "./voiceUsage.logic";

export interface VoiceUsageProps {
  readonly calls: ReadonlyArray<VoiceCalls>;
  /** Every day of the month so far, `YYYY-MM-DD`. */
  readonly days: ReadonlyArray<string>;
  /** The month's name. */
  readonly month: string;
  /** Tokens the models took, for the cost's details. */
  readonly tokens: { readonly input: number; readonly cached: number; readonly output: number };
  /** Calls whose final figures never came. */
  readonly unfinished: number;
  /** A member sees only their own calls, by who paid for them. */
  readonly paid?: ReadonlyArray<{
    readonly name: string;
    readonly line: string;
    readonly usd: number | null;
  }>;
  readonly lead: (name: string, by: VoiceSplit) => ReactNode;
  readonly initialDay?: string | undefined;
  readonly initialSplit?: VoiceSplit | undefined;
  readonly detailsOpen?: boolean | undefined;
}

const SPLITS: ReadonlyArray<{ readonly value: VoiceSplit; readonly label: string }> = [
  { value: "project", label: "Project" },
  { value: "mate", label: "Mate" },
  { value: "person", label: "Person" },
];

const howMuch = ({ minutes, calls }: { readonly minutes: number; readonly calls: number }) =>
  `${String(minutes)} min · ${countWords(calls, "call")}`;

const withTokens = (sum: VoiceSum) =>
  sum.tokens === 0 ? howMuch(sum) : `${howMuch(sum)} · ${formatTokens(sum.tokens)} tokens`;

/** Each day a bar to press; the one pressed keeps its ink and the others step back. */
function VoiceDays({
  calls,
  days,
  day,
  onDay,
}: Pick<VoiceUsageProps, "calls" | "days"> & {
  readonly day: string | null;
  readonly onDay: (day: string | null) => void;
}) {
  const sums = days.map((at) => sumCalls(calls.filter((call) => call.day === at)));
  const { max, ticks } = niceScale(Math.max(0, ...sums.map(({ usd }) => usd)), 3);
  const share = (usd: number) => (max === 0 ? 0 : usd / max);
  const middle = days[Math.floor(days.length / 2)] ?? "";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <div className="relative h-40 w-14 shrink-0">
          {ticks.map((tick) => (
            <Text
              className="absolute right-0 -translate-y-1/2"
              key={tick}
              style={{ top: `${String((1 - share(tick)) * 100)}%` }}
              variant="meta"
            >
              {tick === 0 ? "0" : formatUsdTick(tick)}
            </Text>
          ))}
        </div>
        <div className="relative h-40 min-w-0 flex-1">
          {ticks.map((tick) => (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-border"
              key={tick}
              style={{ top: `${String((1 - share(tick)) * 100)}%` }}
            />
          ))}
          <div className="absolute inset-0 flex">
            {days.map((at, index) => {
              const sum = sums[index]!;
              const bar = (
                <span
                  className={cn(
                    "absolute bottom-0 left-1/2 w-3/4 max-w-10 -translate-x-1/2 bg-(--color-series-1) transition-opacity duration-150",
                    day !== null && day !== at && "opacity-40",
                  )}
                  style={{ height: `${String(share(sum.usd) * 100)}%` }}
                />
              );
              return sum.calls === 0 ? (
                <span className="flex-1" key={at} />
              ) : (
                <Button
                  aria-label={`${formatDayShort(at)}: ${formatUsd(sum.usd)}, ${howMuch(sum)}`}
                  aria-pressed={day === at}
                  className="relative h-full min-w-0 flex-1"
                  key={at}
                  onClick={() => onDay(day === at ? null : at)}
                  variant="bare"
                >
                  {bar}
                </Button>
              );
            })}
          </div>
        </div>
      </div>
      <ChartAxis
        className="ms-16"
        labels={[days[0] ?? "", middle, days.at(-1) ?? ""].map((at) => formatDayShort(at))}
      />
    </div>
  );
}

export function VoiceUsage({
  calls,
  days,
  month,
  tokens,
  unfinished,
  paid,
  lead,
  initialDay,
  initialSplit = "project",
  detailsOpen = false,
}: VoiceUsageProps) {
  const [day, setDay] = useState<string | null>(initialDay ?? null);
  const [split, setSplit] = useState<VoiceSplit>(initialSplit);
  const whole = sumCalls(calls);
  if (whole.calls === 0)
    return (
      <Card>
        <EmptyState size="list">No calls in {month} yet.</EmptyState>
      </Card>
    );
  const shown = day === null ? calls : calls.filter((call) => call.day === day);
  const sum = sumCalls(shown);
  return (
    <>
      <Card>
        <div className="flex min-w-0 flex-col gap-1 px-5 pt-4 pb-5">
          <p className="m-0 text-display font-semibold text-foreground tabular-nums">
            {formatUsd(whole.usd)}
          </p>
          <Text render={<p />} variant="description">
            {paid === undefined ? "Everyone’s calls" : "Your calls"} in {month}: {howMuch(whole)}.
            Estimated at OpenAI’s prices; its bill has the last word.
          </Text>
        </div>
        <div className="px-5 pb-4">
          <VoiceDays calls={calls} day={day} days={days} onDay={setDay} />
        </div>
        <div className="border-t border-border px-5 py-3">
          <Collapsible defaultOpen={detailsOpen}>
            <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <Text variant="note">
                {unfinished === 0
                  ? "Every call’s final figures came."
                  : `${countWords(unfinished, "call")} ended before OpenAI sent the final figures: they count by their minutes only.`}
              </Text>
              <Text variant="note">
                <CollapsibleTrigger render={<InlineButton tone="muted" />}>
                  Cost details
                  <ChevronDownIcon
                    aria-hidden="true"
                    className="transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180"
                  />
                </CollapsibleTrigger>
              </Text>
            </span>
            <CollapsiblePanel>
              <div className="max-w-md pt-3">
                <Facts>
                  <Fact label="Voice, by the minute">{formatUsd(whole.voiceUsd)}</Fact>
                  <Fact label="Model requests">{formatUsd(whole.modelUsd)}</Fact>
                  <Fact label="Input tokens">{formatTokens(tokens.input)}</Fact>
                  <Fact label="Cached input tokens">{formatTokens(tokens.cached)}</Fact>
                  <Fact label="Output tokens">{formatTokens(tokens.output)}</Fact>
                </Facts>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        </div>
      </Card>
      {paid === undefined ? (
        <SettingsGroup
          action={
            <SettingsChoice label="Split by" onChange={setSplit} options={SPLITS} value={split} />
          }
          line={
            day === null ? undefined : (
              <>
                {formatUsd(sum.usd)} · {howMuch(sum)}.{" "}
                <InlineButton onClick={() => setDay(null)}>Show all of {month}</InlineButton>
              </>
            )
          }
          title={day === null ? "Where it went" : `On ${formatDayShort(day)}`}
        >
          {splitCalls(shown, split).map(({ name, of, sum: part }) => (
            <ShareLine
              key={name}
              lead={lead(name, split)}
              line={of === undefined ? withTokens(part) : `${of} · ${withTokens(part)}`}
              name={name}
              share={sum.usd === 0 ? 0 : part.usd / sum.usd}
              value={formatUsd(part.usd)}
            />
          ))}
        </SettingsGroup>
      ) : (
        <SettingsGroup title="Who paid">
          {paid.map(({ name, line, usd }) => (
            <ShareLine
              key={name}
              line={line}
              name={name}
              share={null}
              value={usd === null ? "" : formatUsd(usd)}
            />
          ))}
        </SettingsGroup>
      )}
    </>
  );
}
