import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { createRoot } from "react-dom/client";

import { Button } from "~/components/ui/button";
import {
  pickedStateSrc,
  stateSwitchOf,
  type KitFlow,
  type KitFlowState,
  type StateSwitch,
} from "../flowAddress";
import { StatePicker } from "./FlowPage";

/**
 * A legacy harness page's state switch (d_fb5e2ee9): a quiet chip in the window's corner that
 * names the state shown, opens the list of every state the page declares and steps to the one
 * before or after. The harness page (`harnessPage.ts`) mounts it beside a legacy harness, in a
 * root of its own; a flow page has its rail instead, beside the frame, never over it.
 */
function StateSwitchChip({
  view,
  onPick,
}: {
  readonly view: StateSwitch;
  readonly onPick: (state: KitFlowState) => void;
}) {
  const { states, current } = view;
  const index = current === undefined ? -1 : states.indexOf(current);
  const step = (by: number) => {
    const next = states[(index + by + states.length) % states.length];
    if (next !== undefined) onPick(next);
  };
  return (
    <nav
      aria-label="Design states"
      className="fixed right-3 bottom-3 z-[120] flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 rounded-card border bg-popover p-0.5 text-popover-foreground shadow-popup"
      data-design-state-switch
    >
      <Button aria-label="Previous state" onClick={() => step(-1)} size="icon-sm" variant="ghost">
        <ChevronLeftIcon />
      </Button>
      <StatePicker
        className="w-56 min-w-0 max-w-full"
        current={current}
        onPick={(id) => {
          const picked = states.find((candidate) => candidate.id === id);
          if (picked !== undefined) onPick(picked);
        }}
        states={states}
      />
      <Button aria-label="Next state" onClick={() => step(1)} size="icon-sm" variant="ghost">
        <ChevronRightIcon />
      </Button>
    </nav>
  );
}

/**
 * Draws the page's state switch at the current address and redraws it on `show`. A pick moves the
 * address to the picked state (`pickedStateSrc`) and hands it to `go`, which shows that state.
 */
export function mountStateSwitch(
  flow: KitFlow,
  go: (address: string) => void,
): { readonly show: (search: string) => void } {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const show = (search: string) => {
    const view = stateSwitchOf(flow.states, search);
    root.render(
      view === undefined ? null : (
        <StateSwitchChip
          onPick={(state) => go(pickedStateSrc(flow, state, location.search))}
          view={view}
        />
      ),
    );
  };
  return { show };
}
