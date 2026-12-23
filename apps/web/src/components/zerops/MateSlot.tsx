import type { ZeropsGroupPendingMember } from "@t3tools/client-runtime/zerops";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { MateTintId } from "@t3tools/shared/brand";
import { PauseIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateWorkingTime } from "./SidebarMateWorkingTime";
import { SidebarMateAge } from "./SidebarMateAge";
import { MateOffMark } from "./MateOffMark";
import type { MateRowSlot } from "./SidebarMateRow.logic";
import { TIME_CLASS } from "./MateRowBox";

/** One place in a project's run of Mates: a Mate, one being created, or the quiet ones' fold. */
export type MateSlot<T> =
  | { readonly kind: "mate"; readonly item: T }
  | { readonly kind: "coming"; readonly member: ZeropsGroupPendingMember };

/**
 * The row's right edge: when the Mate last did something, as a messenger
 * dates its rows — or, while it works, its work left running in the
 * background included, the run's clock counting up in ink (S3: blue is for
 * what clicks, and a running clock is not that); or, paused at a usage
 * limit, when it picks up again; or that it is off, whose line under the
 * name is still its last message. Nothing at all for a Mate nobody has
 * spoken to yet.
 */
export function MateSlot({
  slot,
  at,
  unseen,
  timestampFormat,
  tint,
}: {
  readonly slot: MateRowSlot;
  /** When it last did something, for the age. */
  readonly at: string | undefined;
  /** A result not seen (`MateRowView.unseen`): the unread dot stands before the age. */
  readonly unseen: boolean;
  readonly timestampFormat: TimestampFormat;
  /** Its Mate's colour: the working clock wears it. */
  readonly tint: MateTintId;
}) {
  // A run ending hands its clock over to the age in place, and a run starting the age to its
  // clock: the newcomer fades in (220 ms). What the row opened onto is simply there.
  const [shown, setShown] = useState(slot);
  const [handedOver, setHandedOver] = useState(false);
  // The clock of a run whose end is known here before its age is (0.3 s at each end on screen): it
  // stands until the age takes its place, and fades out where none comes.
  const [leaving, setLeaving] = useState<string>();
  if (shown.kind !== slot.kind) {
    setShown(slot);
    setLeaving(shown.kind === "clock" && slot.kind === "none" ? shown.since : undefined);
    setHandedOver(
      (slot.kind === "age" && (shown.kind === "clock" || leaving !== undefined)) ||
        (shown.kind === "age" && slot.kind === "clock") ||
        shown.kind === "off" ||
        slot.kind === "off",
    );
  } else if (shown.kind === "clock" && slot.kind === "clock" && shown.since !== slot.since) {
    setShown(slot);
  }
  const fadeIn = handedOver ? "animate-zerops-appear motion-reduce:animate-none" : undefined;
  switch (slot.kind) {
    case "none":
      return leaving === undefined ? null : (
        <span
          aria-hidden="true"
          className="animate-clock-leaves"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) setLeaving(undefined);
          }}
        >
          <MateWorkingTime since={leaving} tint={tint} />
        </span>
      );
    case "clock":
      return <MateWorkingTime className={fadeIn} since={slot.since} tint={tint} />;
    case "paused": {
      const upcoming = formatUpcomingTimestamp(slot.until, timestampFormat);
      return (
        <Tooltip>
          <TooltipTrigger
            render={<span className={TIME_CLASS} data-zerops-surface="sidebar-mate-time" />}
          >
            {/* Until when is the row's line under its name: its end only marks it. */}
            <PauseIcon
              aria-hidden="true"
              className="size-3"
              data-zerops-surface="sidebar-mate-paused"
            />
            <span className="sr-only">{`Paused at a usage limit, available again ${upcoming}`}</span>
          </TooltipTrigger>
          <TooltipPopup side="right">{`Usage limit · available again ${upcoming}`}</TooltipPopup>
        </Tooltip>
      );
    }
    case "off":
      return <MateOffMark at={at} className={cn(TIME_CLASS, fadeIn)} off={slot.off} />;
    case "age":
      return <SidebarMateAge at={at} className={cn(TIME_CLASS, fadeIn)} unseen={unseen} />;
  }
}
