import { PlusIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

/** The grid of faces on a project's Overview, with the add slot on those same columns. */
export function MateCards({ children }: { readonly children: ReactNode }) {
  return (
    <ul aria-label="Mates" className="grid gap-2.5 @2xl/overview:grid-cols-2">
      {children}
    </ul>
  );
}

const CARD = "h-16 w-full min-w-0 justify-center";
const CONTENT = "grid min-w-0 grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3 px-4";

export function MateCardStandIn() {
  return (
    <li aria-hidden="true">
      <Card className={CARD}>
        <span className={CONTENT}>
          <Skeleton className="size-10" shape="pill" surface="card" />
          <span className="grid gap-2">
            <Skeleton className="h-3 w-24" surface="card" />
            <Skeleton className="h-2.5 w-36 max-w-full" surface="card" />
          </span>
        </span>
      </Card>
    </li>
  );
}

/**
 * One press to the Mate's settings, with the same height whether its line is present or absent.
 * Its `doors` stand at the end of its first line and its `addresses` under its face and name,
 * inside its edge, beside the press and never inside it.
 */
export function MateCard({
  name,
  face,
  line,
  press,
  coming,
  doors,
  addresses,
  mark,
}: {
  readonly name: string;
  readonly face: ReactNode;
  readonly line?: ReactNode;
  /** The mark after its name: an automated Mate's (`MateAutomatedMark`). */
  readonly mark?: ReactNode;
  readonly press: ReactElement;
  readonly coming?: "working" | "stopped";
  readonly doors?: ReactNode;
  /** Its address lines (`overviewMateAddresses`); the card grows under its first 64 px to hold them. */
  readonly addresses?: ReactNode;
}) {
  const below = addresses != null;
  return (
    <li
      aria-busy={coming === "working" || undefined}
      // With addresses the press spans both rows and the lines stand over its second.
      className={cn("relative min-w-0", below && "grid grid-rows-[4rem_auto]")}
    >
      {doors == null ? null : (
        <span
          className="absolute end-3 top-2.5 z-10 flex items-center gap-x-1 text-line"
          data-mate-card-doors=""
        >
          {doors}
        </span>
      )}
      <Card
        className={cn(CARD, below && "col-start-1 row-span-2 row-start-1 h-auto justify-start")}
        data-face-card-press=""
        data-zerops-surface={coming === undefined ? "card-mate" : "mate-coming"}
        pressable
        render={press}
      >
        <span className={cn(CONTENT, below && "h-16")}>
          <span
            className="relative flex *:data-[zerops-primitive=mate-face]:size-10 [&_[data-zerops-surface=sidebar-mate-owner]]:size-4.5 [&_[data-zerops-surface=sidebar-mate-owner]]:text-4xs"
            data-face=""
          >
            {face}
          </span>
          <span className="grid min-w-0 gap-0.5">
            <span
              // The doors stand over the card's end: its name stops short of them.
              className={cn("flex min-w-0 items-center gap-1.5", doors != null && "pe-14")}
            >
              <span
                className="truncate text-emphasis leading-5 font-medium text-foreground"
                data-mate-card-name=""
              >
                {name}
              </span>
              {mark}
            </span>
            {line == null ? null : (
              <Text className="flex min-w-0 items-center gap-1.5" truncate variant="note">
                {line}
              </Text>
            )}
          </span>
        </span>
      </Card>
      {below ? (
        // Under the name's column: 16 px edge, 40 px face and 12 px gap, less the rows' own 6 px.
        // Only the lines' links take the press; the rest of each line still opens the card.
        <div
          className="pointer-events-none relative z-10 col-start-1 row-start-2 min-w-0 ps-15.5 pe-1.5 pb-1.5 [&_a]:pointer-events-auto"
          data-mate-card-addresses=""
        >
          {addresses}
        </div>
      ) : null}
    </li>
  );
}

export function ComingMateCard({
  name,
  face,
  line,
  stopped = false,
  press,
}: {
  readonly name: string;
  readonly face: ReactNode;
  readonly line: string;
  readonly stopped?: boolean;
  readonly press: ReactElement;
}) {
  return (
    <MateCard
      coming={stopped ? "stopped" : "working"}
      face={face}
      line={
        <>
          {stopped ? <Dot tone="warning" /> : null}
          <span className="truncate">{line}</span>
        </>
      }
      name={name}
      press={press}
    />
  );
}

/** The grid's add slot: the same height, the mark in the face's place. */
export function AddMateCard({
  onAdd,
  alone,
}: {
  readonly onAdd: () => void;
  readonly alone: boolean;
}) {
  return (
    <li className={cn("min-w-0", alone && "col-span-full")}>
      <Card
        className={CARD}
        data-zerops-surface="add-mate"
        onClick={onAdd}
        pressable
        variant="slot"
      >
        <span className={CONTENT}>
          <span
            aria-hidden="true"
            className="flex size-10 items-center justify-center rounded-full bg-foreground/4 text-muted-foreground"
          >
            <PlusIcon className="size-5" />
          </span>
          <span className="grid min-w-0 gap-0.5">
            <span className="truncate text-emphasis leading-5 font-medium text-foreground">
              Add a Mate
            </span>
            <Text truncate variant="note">
              Its own workspace and preview
            </Text>
          </span>
        </span>
      </Card>
    </li>
  );
}
