/**
 * A project's Automation on its overview card: one row under its Mates, the menu's row in the
 * card's drawing (`MateRow`), its faces in colour. Its press opens the project's Automation page.
 */
import { useNavigate } from "@tanstack/react-router";
import { memo } from "react";

import { automationLocation } from "../../settingsNext/settingsNext.logic";
import { Badge } from "../../ui/badge";
import {
  AUTOMATION,
  automationRowReading,
  type AutomationRowReading,
  type CardAutomation,
} from "../automation/automationRow.logic";
import { AutomationSeat } from "../automation/AutomationSeat";
import { useAutomationGlance } from "../automation/useProjectAutomation";
import { tasksWaitingWords } from "../SidebarMateRow.logic";
import { MateRow, MateRowTime } from "../system/MateRow";
import { CardMateSlot } from "./overviewSlots";
import type { CardMateReading } from "./projectCard.logic";

const TONE: Record<AutomationRowReading["tone"], CardMateReading["tone"]> = {
  quiet: "muted",
  on: "ink",
  warning: "attention",
  failed: "failed",
};

export const OverviewCardAutomation = memo(function OverviewCardAutomation({
  groupId,
  automation,
}: {
  readonly groupId: string;
  readonly automation: CardAutomation;
}) {
  const navigate = useNavigate();
  const { mates, fed } = automation;
  const { standing, waiting } = useAutomationGlance(groupId, {
    mates: mates.length,
    coming: mates.some((mate) => mate.coming !== undefined),
    worked: mates.some(({ automation: line }) => line.task !== null || line.last !== undefined),
    fed,
  });
  if (standing.kind === "none") return null;
  const reading = automationRowReading({ standing, mates });
  return (
    <MateRow
      face={<AutomationSeat ground="card" reading={reading} />}
      line={
        reading.whose === undefined ? undefined : (
          <>
            <span className="font-medium text-foreground">{`${reading.whose} · `}</span>
            {reading.line}
          </>
        )
      }
      mark={
        waiting > 0 ? (
          <Badge aria-label={tasksWaitingWords(waiting)} count tone="neutral">
            {String(waiting)}
          </Badge>
        ) : undefined
      }
      name={AUTOMATION}
      onOpen={() => void navigate(automationLocation(groupId))}
      reading={{ text: reading.line, tone: TONE[reading.tone] }}
      time={
        <MateRowTime dot={undefined}>
          <CardMateSlot
            at={reading.at}
            slot={reading.at === undefined ? { kind: "none" } : { kind: "age" }}
          />
        </MateRowTime>
      }
    />
  );
});
