import type { DevWorkRead } from "@t3tools/client-runtime/data/devWork";
import { DEV_WORK_WORDS } from "@t3tools/client-runtime/data/devWork";

import { StatusMark } from "~/components/ui/status-mark";

/**
 * What every Draft shares (`devWork.together`), as Dev's line says it once after its own words:
 * "· ● none can merge: GitHub disconnected · none on an address now". Nothing where the Drafts
 * share nothing.
 */
function DraftsTogether({ together }: { readonly together: DevWorkRead["together"] }) {
  const { state, noAddress } = together;
  const parts = [
    ...(state === undefined ? [] : [<StatusMark key="state" state={state} />]),
    ...(noAddress ? [<span key="address">{DEV_WORK_WORDS.noneOnAddress}</span>] : []),
  ];
  return parts.map((part) => (
    // The dot travels with what it leads, so no line ends on it.
    <span className="flex min-w-0 items-baseline gap-x-1.5" key={part.key}>
      <span aria-hidden="true">·</span>
      {part}
    </span>
  ));
}

/** Dev's line (`devWork`): how many Mates and Drafts are open, then what every Draft shares. */
export function DevLine({ dev }: { readonly dev: DevWorkRead }) {
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
      <span>{dev.line}</span>
      <DraftsTogether together={dev.together} />
    </span>
  );
}
