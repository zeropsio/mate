/** The trial's switch, over every page: the proposal, or the page as it is today. */
import { setKnownAtOnce, useKnownAtOnce } from "~/zerops/knownAtOnce";

export function KnownAtOnceSwitch() {
  const on = useKnownAtOnce();
  return (
    <button
      aria-pressed={on}
      className="fixed end-0 top-1/3 z-50 rounded-s-lg border border-e-0 border-border bg-popover px-2 py-1.5 text-start text-xs text-popover-foreground shadow-md"
      data-known-at-once={on ? "on" : "off"}
      onClick={() => setKnownAtOnce(!on)}
      type="button"
    >
      <span className="block text-muted-foreground">Trial</span>
      <span className="block font-medium">{on ? "Proposed" : "Today"}</span>
    </button>
  );
}
