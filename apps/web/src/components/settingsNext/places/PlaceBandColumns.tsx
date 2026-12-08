import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * The one body of every band on Places: what runs in the place and where it is seen at the start,
 * what it takes at the end. Without an end the start spans the card; where Places is narrower than
 * two columns the end stands under the start, in the same order.
 */
export function PlaceBandColumns({
  start,
  end,
}: {
  readonly start: ReactNode;
  readonly end?: ReactNode;
}) {
  const ends = end !== undefined && end !== null;
  return (
    <div className={cn("grid min-w-0 grid-cols-1", ends && "gap-x-3 @2xl/places:grid-cols-2")}>
      <div className="min-w-0" data-place-band-start="">
        {start}
      </div>
      {ends ? (
        <div className="min-w-0" data-place-band-end="">
          {end}
        </div>
      ) : null}
    </div>
  );
}
