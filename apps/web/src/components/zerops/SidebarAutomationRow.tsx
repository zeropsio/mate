/**
 * A project's Automation in the menu: one row after the Mates people talk to, standing for every
 * automated Mate of the project and the tasks that wait for them (the owner, 2027-01-02: Automation
 * is a product of its own, beside the Mates). Its seat holds their faces in grey, its name the count
 * of tasks waiting, its clock and line its lead's (`automationRowReading`). A press opens the
 * project's Automation page. It has no fold, and none stands while nothing of it is set.
 */
import { useNavigate } from "@tanstack/react-router";
import { memo, type ComponentProps } from "react";

import { afterPaint } from "~/lib/afterPaint";
import { cn } from "~/lib/utils";
import { useSidebarReveal } from "~/zerops/sidebarReveal";

import { automationLocation } from "../settingsNext/settingsNext.logic";
import { Badge } from "../ui/badge";
import { Row } from "../ui/row";
import {
  AUTOMATION,
  automationRowReading,
  type AutomationRowMate,
  type AutomationRowReading,
} from "./automation/automationRow.logic";
import { AutomationSeat } from "./automation/AutomationSeat";
import { useAutomationGlance } from "./automation/useProjectAutomation";
import { ROW_BOX, TITLE_END, TagsRoom, rowBoxStyle } from "./MateRowBox";
import { LINE_LEAD } from "./MateReply";
import { MateSlot } from "./MateSlot";
import { projectRowKey } from "./SidebarProjectRow.logic";
import { tasksWaitingWords } from "./SidebarMateRow.logic";
import { MateUnit } from "./SidebarMateUnit";
import { slideSelectedBandTo } from "./SidebarSelectedBand";
import type { MateRowKeys } from "./sidebarRowKeys";

/** The key the list's band and the row's unit know the row by. */
export const automationRowKey = (groupId: string) => `automation:${groupId}`;

/** The row a Mate of it is found at, for a reveal or the open conversation's scroll. */
export const automationRowOf = (root: ParentNode | null | undefined, projectId: string) =>
  root?.querySelector<HTMLElement>(
    `[data-zerops-automation-mates~="${CSS.escape(projectId)}"] [data-zerops-row]`,
  ) ?? null;

/** The line's ink by what it says: a task asking, in ink; what stops it, in its tone. */
export const AUTOMATION_LINE_TONE: Record<AutomationRowReading["tone"], string> = {
  quiet: "text-muted-foreground",
  on: "text-sidebar-foreground",
  warning: "text-status-attention-text",
  failed: "text-status-failed-text",
};

export const SidebarAutomationRow = memo(function SidebarAutomationRow({
  groupId,
  mates,
  fed,
  current,
  keys,
  onOut,
  timestampFormat,
}: {
  readonly groupId: string;
  /** Its automated Mates, those still being made included (`AutomationRowMate`). */
  readonly mates: ReadonlyArray<AutomationRowMate>;
  /** HQ's navigation names a source that feeds it. */
  readonly fed: boolean;
  /** Its page is open, or one of its Mates' conversations: the list's band stands on it. */
  readonly current: boolean;
  readonly keys: MateRowKeys;
  /** ←: back to its project's row. */
  readonly onOut: () => void;
  readonly timestampFormat: ComponentProps<typeof MateSlot>["timestampFormat"];
}) {
  const navigate = useNavigate();
  const { standing, waiting } = useAutomationGlance(groupId, {
    mates: mates.length,
    coming: mates.some((mate) => mate.coming !== undefined),
    worked: mates.some(
      ({ automation }) => automation.task !== null || automation.last !== undefined,
    ),
    fed,
  });
  if (standing.kind === "none") return null;
  const reading = automationRowReading({ standing, mates });
  const lead = reading.faces[0];
  const key = automationRowKey(groupId);
  return (
    <MateUnit active={current} kid projectId={key}>
      <div
        className={ROW_BOX}
        data-menu-row-box=""
        data-zerops-automation-mates={mates.map((mate) => mate.projectId).join(" ")}
        data-zerops-automation-row={groupId}
        data-zerops-surface="sidebar-automation-row"
        style={rowBoxStyle(0)}
      >
        <Row
          aria-current={current ? "true" : undefined}
          data-zerops-row=""
          data-zerops-surface="sidebar-automation"
          lead={
            <span className="relative flex size-9 items-center justify-center">
              <AutomationSeat ground="menu" reading={reading} />
            </span>
          }
          lineInSubgrid
          onClick={() => {
            slideSelectedBandTo(key);
            afterPaint(() => void navigate(automationLocation(groupId)));
          }}
          onFocus={() => {
            // "The next one that waits" starts from the Mate the row speaks for.
            if (lead !== undefined) useSidebarReveal.getState().setCursor(lead.projectId);
          }}
          onKeyDown={(event) => {
            const step = projectRowKey({
              key: event.key,
              modified: event.metaKey || event.ctrlKey || event.altKey,
              kind: "kid",
              open: false,
            });
            if (step === "next" || step === "previous") {
              event.preventDefault();
              keys.move(event.currentTarget, step === "next" ? 1 : -1);
              return;
            }
            if (step === "out") {
              event.preventDefault();
              onOut();
            }
          }}
          pressable="band"
          render={<button type="button" />}
          size="lg"
          title={<span className="min-w-0 truncate">{AUTOMATION}</span>}
          badges={
            waiting > 0 ? (
              <Badge aria-label={tasksWaitingWords(waiting)} count tone="neutral">
                {String(waiting)}
              </Badge>
            ) : null
          }
          meta={
            <>
              <TagsRoom />
              <span
                className={cn(
                  "relative flex h-5.5 shrink-0 items-center justify-end",
                  TITLE_END.none.time,
                )}
                data-menu-time-box=""
              >
                <span className="relative flex items-center" data-menu-time="">
                  <MateSlot
                    at={reading.at}
                    slot={reading.at === undefined ? { kind: "none" } : { kind: "age" }}
                    timestampFormat={timestampFormat}
                    tint={lead?.tint ?? "slate"}
                    unseen={false}
                  />
                </span>
              </span>
            </>
          }
          line={
            <span
              className={cn(
                "flex min-w-0 text-body leading-5.5 phone:text-line",
                AUTOMATION_LINE_TONE[reading.tone],
              )}
              data-zerops-surface="sidebar-automation-line"
            >
              {reading.whose === undefined ? null : (
                <span className={LINE_LEAD}>{`${reading.whose} · `}</span>
              )}
              <span className="min-w-0 flex-1 truncate">{reading.line}</span>
            </span>
          }
        />
      </div>
    </MateUnit>
  );
});
