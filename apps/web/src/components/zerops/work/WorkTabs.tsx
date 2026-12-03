import { PHASE_WORDS, WORK_GROUP_WORDS } from "@t3tools/client-runtime/zerops";

import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { Tab, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { WorkTab } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { ActivityLine, ActivityMark } from "./ActivityLine";
import { PLACE_COLOR, workPhaseHead, type WorkTabPhase } from "./phaseLook";

const TABS: readonly WorkTab[] = ["draft", "preview", "stage", "production"];

export function WorkPhaseMark({
  tab,
  mark,
}: {
  readonly tab: WorkTab;
  readonly mark: ReturnType<typeof workPhaseHead>["mark"];
}) {
  if (mark === null) return null;
  return mark === "busy" || mark === "failed" ? (
    <ActivityMark tone={mark} />
  ) : (
    <Dot hollow={mark === "empty"} style={{ color: PLACE_COLOR[tab] }} tone="current" />
  );
}

function WorkTabMarks({ count, waits }: Pick<ReturnType<typeof workPhaseHead>, "count" | "waits">) {
  return (
    <>
      {count === null ? null : <Badge count>{count}</Badge>}
      {waits > 0 ? (
        <>
          <ChangeGlyph className="size-3 text-primary" />
          <span className="sr-only">{WORK_GROUP_WORDS.waits}</span>
        </>
      ) : null}
    </>
  );
}

export function WorkTabs({
  active,
  phases,
  notLiveYet,
  reading = false,
  onSelect,
}: {
  readonly active: WorkTab;
  readonly phases: Readonly<Record<WorkTab, WorkTabPhase>>;
  readonly notLiveYet: boolean;
  readonly reading?: boolean;
  readonly onSelect: (tab: WorkTab) => void;
}) {
  const tabs = TABS.map((id) => {
    const color = PLACE_COLOR[id];
    const phase = phases[id];
    const head = workPhaseHead(id, phase, reading, id === active);
    const label = PHASE_WORDS[id];
    const suffix = id === "production" && !reading && notLiveYet ? "not yet" : undefined;
    return {
      id,
      color,
      label,
      suffix,
      head,
      activity: phase.activity,
      icon: <WorkPhaseMark mark={head.mark} tab={id} />,
      marks: <WorkTabMarks count={head.count} waits={head.waits} />,
    };
  });
  return (
    <div
      aria-label="Work phases"
      className="@container shrink-0 border-b border-border py-1"
      role="group"
    >
      <div className="px-2">
        <TabStrip
          activeId={active}
          fit="scroll"
          items={tabs.map(({ id, icon, label, marks, suffix }) => ({
            id,
            icon,
            label: (
              <>
                {label}
                {suffix === undefined ? null : ` ${suffix}`}
                {marks}
              </>
            ),
          }))}
          onSelect={(id) => {
            const tab = TABS.find((candidate) => candidate === id);
            if (tab !== undefined) onSelect(tab);
          }}
        >
          {tabs.map(({ id, color, label, icon, marks, suffix, activity, head }) => {
            const press = (
              <TabPress
                aria-pressed={id === active}
                data-work-mark={head.mark ?? undefined}
                onClick={() => onSelect(id)}
              >
                {icon}
                <span className={cn("min-w-0 truncate", head.foldWord && "@max-[360px]:sr-only")}>
                  <TabLabel>{suffix === undefined ? label : `${label} · ${suffix}`}</TabLabel>
                </span>
                {marks}
              </TabPress>
            );
            return (
              <Tab key={id} active={id === active} tabId={id} underline={color}>
                {activity === undefined ? (
                  press
                ) : (
                  <Tooltip>
                    <TooltipTrigger render={press} />
                    <TooltipPopup>
                      <ActivityLine activity={activity} mark={false} />
                    </TooltipPopup>
                  </Tooltip>
                )}
              </Tab>
            );
          })}
        </TabStrip>
      </div>
    </div>
  );
}
