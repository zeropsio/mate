/**
 * Usage › Pictures and videos: what the month's makes cost, day by day and split by project, Mate,
 * person or model; a day pressed narrows the split to it. A member sees their own, and who paid.
 * A make that failed cost nothing and is counted apart.
 */
import { formatDayShort, formatUsd } from "@t3tools/shared/usageFormat";
import { countWords } from "@t3tools/shared/listWords";
import { type ReactNode, useState } from "react";

import { SettingsGroup } from "~/components/settings/settingsLayout";
import { SettingsChoice } from "~/components/settings/settingsParts";
import { InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Text } from "~/components/ui/text";
import {
  madeWords,
  type MadeSplit,
  type MadeUsageRow,
  splitMade,
  sumMade,
  whoPaidMade,
} from "~/zerops/made/madeUsage.logic";

import { ShareLine } from "../usage/UsageSplit";
import { DayBars } from "./VoiceUsage";

const SPLITS: ReadonlyArray<{ readonly value: MadeSplit; readonly label: string }> = [
  { value: "project", label: "Project" },
  { value: "mate", label: "Mate" },
  { value: "person", label: "Person" },
  { value: "model", label: "Model" },
];

export interface MadeUsageProps {
  readonly rows: ReadonlyArray<MadeUsageRow>;
  /** Every day of the month so far, `YYYY-MM-DD`. */
  readonly days: ReadonlyArray<string>;
  readonly month: string;
  /** A member's own page: the organisation's name, for who paid. */
  readonly organization?: string | undefined;
  readonly lead: (name: string, by: MadeSplit, key: string) => ReactNode;
  readonly initialDay?: string | undefined;
  readonly initialSplit?: MadeSplit | undefined;
}

export function MadeUsage({
  rows,
  days,
  month,
  organization,
  lead,
  initialDay,
  initialSplit = "project",
}: MadeUsageProps) {
  const [day, setDay] = useState<string | null>(initialDay ?? null);
  const [split, setSplit] = useState<MadeSplit>(initialSplit);
  const whole = sumMade(rows);
  if (whole.pictures + whole.videos + whole.failed === 0)
    return (
      <Card>
        <EmptyState size="list">No pictures or videos in {month} yet.</EmptyState>
      </Card>
    );
  const shown = day === null ? rows : rows.filter((row) => row.day === day);
  const sum = sumMade(shown);
  const at =
    day === null ? undefined : (
      <>
        {formatUsd(sum.usd)} · {madeWords(sum)}.{" "}
        <InlineButton onClick={() => setDay(null)}>Show all of {month}</InlineButton>
      </>
    );
  const paid = organization === undefined ? null : whoPaidMade(shown, organization);
  return (
    <>
      <Card>
        <div className="flex min-w-0 flex-col gap-1 px-5 pt-4 pb-5">
          <p className="m-0 text-display font-semibold text-foreground tabular-nums">
            {formatUsd(whole.usd)}
          </p>
          <Text render={<p />} variant="description">
            {organization === undefined ? "Everyone’s" : "Your"} {madeWords(whole)} in {month}
            {whole.failed === 0
              ? "."
              : `; ${countWords(whole.failed, "failed make")}, not charged.`}
          </Text>
        </div>
        <div className="px-5 pb-5">
          <DayBars
            day={day}
            days={days.map((each) => {
              const part = sumMade(rows.filter((row) => row.day === each));
              return {
                day: each,
                usd: part.usd,
                some: part.pictures + part.videos + part.failed > 0,
                words: madeWords(part),
              };
            })}
            onDay={setDay}
          />
        </div>
      </Card>
      {paid === null ? (
        <SettingsGroup
          action={
            <SettingsChoice label="Split by" onChange={setSplit} options={SPLITS} value={split} />
          }
          line={at}
          title={day === null ? "Where it went" : `On ${formatDayShort(day)}`}
        >
          {splitMade(shown, split).map(({ key, name, sum: part }) => (
            <ShareLine
              key={key}
              lead={lead(name, split, key)}
              line={madeWords(part)}
              name={name}
              share={sum.usd === 0 ? 0 : part.usd / sum.usd}
              value={formatUsd(part.usd)}
            />
          ))}
        </SettingsGroup>
      ) : (
        <SettingsGroup
          line={at}
          title={day === null ? "Who paid" : `Who paid on ${formatDayShort(day)}`}
        >
          {paid.map(({ name, sum: part }) => (
            <ShareLine
              key={name}
              line={madeWords(part)}
              name={name}
              share={null}
              value={formatUsd(part.usd)}
            />
          ))}
        </SettingsGroup>
      )}
    </>
  );
}
