import { PHASE_WORDS } from "@t3tools/client-runtime/zerops";

import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { Tab, TabLabel, TabPress, TabStrip, useTabFolded } from "~/components/ui/tab-strip";
import type { WorkTab } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { PLACE_COLOR, showsWorkPhaseCount } from "./phaseLook";
import type { WorkPhase } from "./work.logic";

const TABS: readonly WorkTab[] = ["draft", "preview", "stage", "production"];

type WorkTabPhase = Pick<WorkPhase, "count" | "waits">;

function WorkTabMarks({ phase }: { readonly phase: WorkTabPhase }) {
  const folded = useTabFolded();
  return (
    <>
      {phase.count > 0 ? <Badge count>{phase.count}</Badge> : null}
      {phase.waits > 0 ? (
        <>
          {folded ? null : <ChangeGlyph className="size-3 text-primary" />}
          <span className="sr-only">Waits for you</span>
        </>
      ) : null}
    </>
  );
}

export function WorkTabs({
  active,
  phases,
  notLiveYet,
  onSelect,
}: {
  readonly active: WorkTab;
  readonly phases: Readonly<Record<WorkTab, WorkTabPhase>>;
  readonly notLiveYet: boolean;
  readonly onSelect: (tab: WorkTab) => void;
}) {
  const tabs = TABS.map((id) => {
    const color = PLACE_COLOR[id];
    const phase = phases[id];
    const label = PHASE_WORDS[id];
    const suffix = id === "production" && notLiveYet ? "not yet" : undefined;
    return {
      id,
      color,
      label,
      suffix,
      icon: <Dot hollow={phase.count === 0} style={{ color }} tone="current" />,
      marks: showsWorkPhaseCount(id) ? <WorkTabMarks phase={phase} /> : null,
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
        fit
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
        {tabs.map(({ id, color, label, icon, marks, suffix }) => (
          <Tab key={id} active={id === active} tabId={id} underline={color}>
            <TabPress aria-pressed={id === active} onClick={() => onSelect(id)} title={label}>
              {icon}
              <TabLabel>{label}</TabLabel>
              {suffix === undefined ? null : <TabLabel>{suffix}</TabLabel>}
              {marks}
            </TabPress>
          </Tab>
        ))}
      </TabStrip>
    </div>
  );
}
