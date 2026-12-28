import { PlusIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";

/**
 * The one door that adds something to a list of cards: a dashed card at the list's end, its plus
 * where the cards carry a face, its title and one line saying what the new thing brings. It stands
 * in a grid's `ul`; `wide` spans the grid when it is the list's only card.
 */
export function AddCard({
  title,
  line,
  wide = false,
  onSelect,
}: {
  readonly title: string;
  readonly line: string;
  readonly wide?: boolean;
  readonly onSelect: () => void;
}) {
  return (
    <li className={cn("grid", wide && "col-span-full")}>
      <Button className="group/add grid" onClick={onSelect} variant="bare">
        <span className="relative grid min-w-0 grid-cols-[40px_minmax(0,1fr)] content-center items-center gap-x-3 rounded-card px-4 py-3 text-start outline-1 -outline-offset-1 outline-foreground/16 outline-dashed transition-colors duration-150 ease-out-strong group-hover/add:bg-item-hover">
          <span
            aria-hidden="true"
            className="flex size-10 items-center justify-center rounded-full bg-foreground/4 text-muted-foreground *:size-5"
          >
            <PlusIcon />
          </span>
          <span className="grid min-w-0 gap-0.5">
            <span className="truncate text-emphasis leading-5 font-medium text-foreground">
              {title}
            </span>
            <Text render={<span />} variant="note">
              <span className="block min-w-0 sm:truncate">{line}</span>
            </Text>
          </span>
        </span>
      </Button>
    </li>
  );
}

/**
 * An add card's stand-in while whether it is offered is read: its dashed box at its height, so the
 * list does not grow when the answer lands.
 */
export function AddCardStandIn({ wide = false }: { readonly wide?: boolean }) {
  return (
    <li aria-hidden="true" className={cn("grid", wide && "col-span-full")}>
      <span className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3 rounded-card px-4 py-3 outline-1 -outline-offset-1 outline-foreground/16 outline-dashed">
        <Skeleton className="size-10" shape="pill" still />
        <span className="grid gap-2">
          <Skeleton className="h-3.5 w-24" still />
          <Skeleton className="h-3 w-40 max-w-full" still />
        </span>
      </span>
    </li>
  );
}
