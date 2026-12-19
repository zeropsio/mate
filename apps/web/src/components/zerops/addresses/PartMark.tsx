import type { ChangePartMark } from "@t3tools/client-runtime/zerops/changeSites";
import { MoonIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Dot } from "~/components/ui/dot";
import { cn } from "~/lib/utils";

import { PART_MARK } from "./partMark.logic";

/**
 * How a part stands, in one 12 px seat whatever its state, so what it stands on never changes
 * width with it (`PART_MARK`): a dot, a moon, a breathing dot or a cross. The one mark of a part
 * wherever one is drawn: a tile, a place's addresses, a list of services. A change of state
 * cross-fades the new mark in; the breath itself runs only where motion is welcome (`Dot`). In a
 * tooltip the moon takes the tooltip's own ink.
 */
export function PartMark({
  mark,
  inTip = false,
}: {
  readonly mark: ChangePartMark;
  readonly inTip?: boolean;
}) {
  const [shown] = useState(mark);
  const look = PART_MARK[mark];
  return (
    <span
      className={cn(
        "flex size-3 shrink-0 items-center justify-center",
        mark !== shown && "animate-zerops-appear",
      )}
      key={mark}
    >
      {look.shape === "moon" ? (
        <MoonIcon
          aria-hidden="true"
          className={cn("size-3 fill-current", !inTip && "text-muted-foreground")}
          strokeWidth={0}
        />
      ) : look.shape === "cross" ? (
        <XIcon aria-hidden="true" className="size-3 text-status-failed" strokeWidth={3.2} />
      ) : (
        <Dot pulse={look.breathes} tone={look.tone} />
      )}
    </span>
  );
}
