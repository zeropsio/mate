/**
 * Over one box of a page that something is being made into, or failed to be: the page shows through
 * a light blur, whichever theme it has and whichever the app has, and what is said stands on a pill
 * in the app's own colours, so it reads over a light page in a dark app and the other way round.
 *
 * - `making`: the work's spinner and its `words` (how long it has taken), the pill's width kept.
 * - `failed`: the cause in the failure ink and, under the pill, its `action` (Close, Try again…).
 *   A box too small for the words keeps a red mark alone; the words and the action open from it,
 *   under the pointer and at a press alike.
 *
 * `face` stands in the box's corner: who asked for it. The layer fills its positioned parent and
 * takes a press only on its pill's action and mark. An `Overlay` says one thing over a surface
 * while it lasts and takes no press; a box of a page that waits on a make is this.
 */
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "./button";
import { Popover, PopoverPopup, PopoverTrigger } from "./popover";
import { Spinner } from "./spinner";

function MakingOver({
  state,
  words,
  face,
  action,
}: {
  readonly state: "making" | "failed";
  readonly words: string;
  readonly face?: ReactNode;
  readonly action?: ReactNode;
}) {
  const failed = state === "failed";
  return (
    <div
      className="@container absolute inset-0 grid place-items-center overflow-hidden rounded-[inherit] bg-foreground/4 backdrop-blur-[3px]"
      data-slot="making-over"
      data-state={state}
    >
      {face === undefined ? null : <span className="absolute top-2.5 left-2.5 flex">{face}</span>}
      <div
        className={
          failed
            ? "flex max-w-[min(18rem,calc(100%-1.5rem))] flex-col items-center gap-2 @max-[11rem]:hidden"
            : "flex"
        }
      >
        <span
          className={
            failed
              ? "popup-surface rounded-card px-3.5 py-2 text-center text-body text-status-failed-text shadow-popup"
              : "popup-surface flex items-center gap-2 rounded-full px-3 py-1.5 text-caption text-muted-foreground tabular-nums shadow-popup"
          }
          role="status"
        >
          {failed ? null : <Spinner size="md" tone="busy" />}
          {/* A box too small for the time keeps the spinner alone. */}
          <span className={failed ? undefined : "@max-[7rem]:hidden"}>{words}</span>
        </span>
        {failed && action !== undefined ? (
          <span className="pointer-events-auto flex gap-1.5">{action}</span>
        ) : null}
      </div>
      {failed ? (
        <span className="pointer-events-auto hidden rounded-full popup-surface shadow-popup @max-[11rem]:flex">
          <Popover>
            <PopoverTrigger
              closeDelay={150}
              delay={150}
              openOnHover
              render={<Button aria-label={words} size="icon-sm" variant="ghost" />}
            >
              <CircleAlertIcon aria-hidden className="text-status-failed-text" />
            </PopoverTrigger>
            <PopoverPopup side="bottom" width="sm">
              <div className="flex flex-col items-start gap-2.5">
                <span className="text-body text-status-failed-text">{words}</span>
                {action === undefined ? null : <span className="flex gap-1.5">{action}</span>}
              </div>
            </PopoverPopup>
          </Popover>
        </span>
      ) : null}
    </div>
  );
}

export { MakingOver };
