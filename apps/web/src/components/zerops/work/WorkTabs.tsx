import { PHASE_WORDS } from "@t3tools/client-runtime/zerops";

import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { Tab, TabLabel, TabPress, TabStrip, useTabFolded } from "~/components/ui/tab-strip";
import type { WorkTab } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { PLACE_COLOR } from "./phaseLook";
import type { WorkPhase } from "./work.logic";

const TABS: readonly WorkTab[] = ["draft", "preview", "stage", "production"];

type WorkTabPhase = Pick<WorkPhase, "count" | "waits"> & {
  readonly items: Pick<WorkPhase["items"], "length">;
};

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
      icon: <Dot hollow={phase.items.length === 0} style={{ color }} tone="current" />,
      phase,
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
        items={tabs.map(({ id, icon, label, phase, suffix }) => ({
          id,
          icon,
          label: (
            <>
              {label}
              {suffix === undefined ? null : ` ${suffix}`}
              <WorkTabMarks phase={phase} />
            </>
          ),
        }))}
        onSelect={(id) => {
          const tab = TABS.find((candidate) => candidate === id);
          if (tab !== undefined) onSelect(tab);
        }}
      >
        {tabs.map(({ id, color, label, icon, phase, suffix }) => (
          <Tab key={id} active={id === active} tabId={id} underline={color}>
            <TabPress aria-pressed={id === active} onClick={() => onSelect(id)} title={label}>
              {icon}
              <TabLabel>{label}</TabLabel>
              {suffix === undefined ? null : <TabLabel>{suffix}</TabLabel>}
              <WorkTabMarks phase={phase} />
            </TabPress>
          </Tab>
        ))}
      </TabStrip>
    </div>
  );
}
