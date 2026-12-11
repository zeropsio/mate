/**
 * What a task given to a crew may use: its spend, its time, and whether its lead asks before it
 * starts a plan. Three quiet controls on one row, wherever a task is given. A crew that can't keep
 * a budget (`crewSpendOf`) holds its spend at No limit, the picker off, and says why under the row.
 */
import type { CrewSpend } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  CREW_BUDGET_CHOICES,
  CREW_HOURS_CHOICES,
  type CrewValues,
} from "@t3tools/client-runtime/zerops/crew/crewValues";
import {
  CREW_WORDS,
  crewBudgetTip,
  crewBudgetWord,
  crewHoursTip,
  crewHoursWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { ChevronDownIcon, ClockIcon, DollarSignIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../../ui/menu";
import { Switch } from "../../ui/switch";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";

/** What each task holds, as the row's pickers change it; `spend`: how its spend is offered. */
export interface CrewValuesRow {
  readonly values: CrewValues;
  readonly spend: CrewSpend;
  readonly onPick: ((values: Partial<CrewValues>) => void) | null;
}

/** The three values on one row: two pickers and a switch, never a button. */
export function CrewTaskLimits({ values, spend, onPick }: CrewValuesRow) {
  const row = (
    <div className="-ms-2 flex min-w-0 items-center gap-0.5">
      {spend.kind === "none" ? null : (
        <Picker
          choices={CREW_BUDGET_CHOICES}
          icon={<DollarSignIcon aria-hidden="true" />}
          onPick={
            onPick === null || spend.kind === "unkept" ? null : (budgetUsd) => onPick({ budgetUsd })
          }
          tip={crewBudgetTip}
          value={spend.kind === "unkept" ? "unlimited" : values.budgetUsd}
          word={crewBudgetWord}
        />
      )}
      <Picker
        choices={CREW_HOURS_CHOICES}
        icon={<ClockIcon aria-hidden="true" />}
        onPick={onPick === null ? null : (timeLimitHours) => onPick({ timeLimitHours })}
        tip={crewHoursTip}
        value={values.timeLimitHours}
        word={crewHoursWord}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <label className="ms-2.5 inline-flex cursor-pointer items-center gap-2 text-line text-foreground" />
          }
        >
          <Switch
            checked={values.asksFirst}
            disabled={onPick === null}
            onCheckedChange={(asksFirst) => onPick?.({ asksFirst })}
          />
          {CREW_WORDS.asksFirst}
        </TooltipTrigger>
        <TooltipPopup>{CREW_WORDS.asksFirstTip}</TooltipPopup>
      </Tooltip>
    </div>
  );
  if (spend.kind !== "unkept") return row;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {row}
      <Text variant="description">{spend.why}</Text>
    </div>
  );
}

function Picker<V extends number | "unlimited">({
  value,
  choices,
  icon,
  word,
  tip,
  onPick,
}: {
  readonly value: V;
  readonly choices: ReadonlyArray<V>;
  readonly icon: ReactNode;
  readonly word: (value: V) => string;
  readonly tip: (value: V) => string;
  readonly onPick: ((value: V) => void) | null;
}) {
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              disabled={onPick === null}
              render={<Button aria-label={tip(value)} size="sm" variant="ghost" />}
            />
          }
        >
          {icon}
          <span className="tabular-nums">{word(value)}</span>
          <ChevronDownIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipPopup>{tip(value)}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" width="sm">
        <MenuRadioGroup
          onValueChange={(picked) => {
            const choice = choices.find((option) => String(option) === picked);
            if (choice !== undefined) onPick?.(choice);
          }}
          value={String(value)}
        >
          {choices.map((choice) => (
            <MenuRadioItem closeOnClick key={String(choice)} value={String(choice)}>
              {word(choice)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
