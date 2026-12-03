import { PHASE_WORDS, WORK_GROUP_WORDS } from "@t3tools/client-runtime/zerops";

import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { Tab, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { WorkTab } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { ActivityLine, ActivityMark } from "./ActivityLine";
import { PLACE_COLOR, showsWorkPhaseCount } from "./phaseLook";
import type { WorkPhase } from "./work.logic";

const TABS: readonly WorkTab[] = ["draft", "preview", "stage", "production"];

type WorkTabPhase = Pick<WorkPhase, "count" | "waits" | "activity">;

function WorkTabMarks({ phase }: { readonly phase: WorkTabPhase }) {
  return (
    <>
      {phase.count > 0 ? <Badge count>{phase.count}</Badge> : null}
      {phase.waits > 0 ? (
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
    const label = PHASE_WORDS[id];
    const suffix = id === "production" && !reading && notLiveYet ? "not yet" : undefined;
    return {
      id,
      color,
      label,
      suffix,
      activity: phase.activity,
      icon: reading ? null : phase.activity === undefined ? (
        <Dot hollow={phase.count === 0} style={{ color }} tone="current" />
      ) : (
        <ActivityMark tone={phase.activity.tone} />
      ),
      marks: !reading && showsWorkPhaseCount(id) ? <WorkTabMarks phase={phase} /> : null,
    };
  });
  return (
    <div
      aria-label="Work phases"
      className="shrink-0 border-b border-border px-2 py-1"
      role="group"
    >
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
        {tabs.map(({ id, color, label, icon, marks, suffix, activity }) => {
          const press = (
            <TabPress aria-pressed={id === active} onClick={() => onSelect(id)}>
              {icon}
              <TabLabel>{label}</TabLabel>
              {suffix === undefined ? null : <TabLabel>{suffix}</TabLabel>}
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
  );
}
