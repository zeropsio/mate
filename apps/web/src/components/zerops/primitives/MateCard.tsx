import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";
import { BotIcon, ChevronRightIcon } from "lucide-react";
import {
  cloneElement,
  createContext,
  useContext,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { MoneyRow } from "~/components/ui/money";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import type { MateOperationWord } from "~/components/zerops/mateActions/mateMenu.logic";

import { MateFace } from "./MateFace";
import { PlatformLink } from "./PlatformLink";

type Face = Pick<ComponentProps<typeof MateFace>, "tint" | "shape" | "state">;

/** Whether the grid stands inside another card (Dev's on Places), where its cards are wells. */
const MateGridNested = createContext(false);

/**
 * The grid every list of Mates stands in: two columns, one below `sm`. On a page its cards are the
 * page's default cards; `nested` inside another card, they are wells set into it.
 */
export function MateGrid({
  children,
  nested = false,
}: {
  readonly children: ReactNode;
  readonly nested?: boolean;
}) {
  return (
    <MateGridNested value={nested}>
      <ul aria-label="Mates" className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
        {children}
      </ul>
    </MateGridNested>
  );
}

/**
 * A Mate's card while the list is read: its face, name and line as stand-ins at a card's height, so
 * the cards that land move nothing below the grid. A list draws one for each Mate it already knows.
 */
export function MateCardStandIn() {
  const nested = useContext(MateGridNested);
  return (
    <li aria-hidden="true" className="grid" data-slot="mate-card-stand-in">
      <Card variant={nested ? "well" : "default"}>
        <div className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3 py-3 ps-4 pe-3">
          <Skeleton className="size-10" shape="pill" surface="card" />
          <span className="grid gap-2">
            <Skeleton className="h-3.5 w-28" surface="card" />
            <Skeleton className="h-3 w-40 max-w-full" surface="card" />
          </span>
        </div>
      </Card>
    </li>
  );
}

/**
 * One Mate in any list (`mateCards`): its face; its name and whose it is; what it works on, or in
 * red why it cannot work; its state; its one fix where the reader may press it; its cost where cost
 * is the list's topic. The whole card opens its page (`render`), and its › says so as a place row's
 * does; a Mate whose page the reader may not open stands without either. Its ↗ opens its project on
 * Zerops (`platformHref`), where the reader opens its page.
 */
export function MateCard({
  name,
  face,
  whose,
  automated,
  work,
  state,
  cost,
  render,
  platformHref,
  onFix,
  operation = [],
}: {
  readonly name: string;
  readonly face: Face;
  /** Whose it is; none where the list says it once above, or HQ has not said. */
  readonly whose: string | undefined;
  readonly automated: boolean;
  /** Its work line; none while its Drafts are read. */
  readonly work: string | undefined;
  readonly state: MateCardState;
  /** Its last 30 days' cost in whole cents, where cost is the topic; none without billing. */
  readonly cost?: number | undefined;
  /** The link to its page. */
  readonly render?:
    | ReactElement<{ readonly "aria-label"?: string; readonly className?: string }>
    | undefined;
  /** Its project on Zerops, where the reader may open it there. */
  readonly platformHref?: string | undefined;
  readonly onFix?: (() => void) | undefined;
  /**
   * Its stopped operation's End and Continue, or a failed hand-over's Hand over again, as HQ offers
   * them (`mateOperationPresses`), beside the red line that says so; they take the fix's place.
   */
  readonly operation?:
    | ReadonlyArray<{
        readonly id: string;
        readonly word: MateOperationWord;
        readonly label: string;
        readonly onSelect?: (() => void) | undefined;
      }>
    | undefined;
}) {
  const fix = state.fix?.offered === true ? state.fix : undefined;
  const nested = useContext(MateGridNested);
  return (
    <li className="@container grid" data-slot="mate-card">
      <Card variant={nested ? "well" : "default"}>
        <div className="relative grid min-w-0 grid-cols-[40px_minmax(0,1fr)_auto_auto] items-center gap-x-3 py-3 ps-4 pe-3 @max-[22rem]:grid-cols-[40px_minmax(0,1fr)_auto]">
          {render === undefined
            ? null
            : cloneElement(render, {
                "aria-label": name,
                className: "absolute inset-0 rounded-card transition-colors hover:bg-item-hover",
              })}
          <MateFace {...face} size={40} />
          <span className="grid min-w-0 gap-0.5">
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <Text className="min-w-0" truncate variant="heading">
                {name}
              </Text>
              {whose === undefined ? null : (
                <Text className="inline-flex shrink-0 items-center gap-1" variant="meta">
                  {automated ? <BotIcon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
                  <span>{whose}</span>
                </Text>
              )}
            </span>
            {state.cause !== undefined ? (
              <Text variant="error">{state.cause}</Text>
            ) : work === undefined ? (
              <Skeleton className="h-3 w-24" />
            ) : (
              <Text truncate variant="note">
                {work}
              </Text>
            )}
          </span>
          {/* A narrow card puts its state, cost and fix under the name, so the name and work keep the width. */}
          <span className="flex flex-col items-end gap-1.5 @max-[22rem]:col-start-2 @max-[22rem]:flex-row @max-[22rem]:flex-wrap @max-[22rem]:items-center @max-[22rem]:pt-1.5">
            <Badge tone={state.tone}>{state.word}</Badge>
            {cost === undefined ? null : (
              <Text variant="meta">
                <MoneyRow usd={cost / 100} />
              </Text>
            )}
            {operation.length > 0 ? (
              <span className="relative z-10 flex gap-1.5" data-mate-card-operation="">
                {operation.map((press) => (
                  <Button
                    aria-label={press.label}
                    key={press.id}
                    onClick={press.onSelect}
                    size="xs"
                    variant={press.word === "End" ? "secondary" : "primary"}
                  >
                    {press.word}
                  </Button>
                ))}
              </span>
            ) : fix === undefined ? null : (
              <span className="relative z-10">
                <Button onClick={onFix} size="xs" variant="secondary">
                  {fix.label}
                </Button>
              </span>
            )}
          </span>
          {platformHref === undefined && render === undefined ? null : (
            <span className="-me-1 flex items-center gap-0.5 text-muted-foreground @max-[22rem]:col-start-3 @max-[22rem]:row-start-1">
              {platformHref === undefined ? null : <PlatformLink compact href={platformHref} />}
              {render === undefined ? null : (
                <ChevronRightIcon aria-hidden="true" className="size-4" />
              )}
            </span>
          )}
        </div>
      </Card>
    </li>
  );
}
