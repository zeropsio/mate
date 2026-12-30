/**
 * What every page under a project is made of: one card of ruled rows (`PageRows`), each saying what
 * it is, how it stands and what is reached from it (`PageRow`), and the rows that lead on to a page
 * of their own (`DoorRow`). A row's words start on one edge down the page, past a 32 px mark or its
 * empty seat; what stands at its end is centred on it, whatever its height.
 */
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import {
  Children,
  isValidElement,
  type ComponentProps,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

export function PageRows({ children, ...data }: ComponentProps<typeof List>) {
  return (
    <Card>
      <List {...data}>{children}</List>
    </Card>
  );
}

/** A page's card of the kit's own `Row`s (a list that opens in place), with the room a `PageRow` keeps. */
export function PlainRows({ children }: { readonly children: ReactNode }) {
  return (
    <PageRows>
      {Children.toArray(children).map((child) => (
        <div className="px-2.5 py-1" key={isValidElement(child) ? child.key : String(child)}>
          {child}
        </div>
      ))}
    </PageRows>
  );
}

/** A mark's seat with nothing or a dot in it, as wide as a tile. */
export function RowSeat({ children }: { readonly children?: ReactNode }) {
  return <span className="flex size-8 items-center justify-center">{children}</span>;
}

/** The end of a row that opens a page. */
export function RowOpens() {
  return <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />;
}

/** The end of a row that unfolds under itself. */
export function RowUnfolds() {
  return <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />;
}

interface PageRowProps extends Pick<
  ComponentProps<typeof Row>,
  "badges" | "lead" | "line" | "title" | "aria-busy"
> {
  /** What a press of the whole row opens, beside presses of its own. */
  readonly onPress?: (() => void) | undefined;
  /** The whole row as a link, where it holds no other press. */
  readonly render?: ReactElement | undefined;
  /** At its end: a count, a time, faces, its presses, `RowOpens`. */
  readonly end?: ReactNode;
  /** What mends what the row says is wrong: before its end, under its words on a phone. */
  readonly fix?: ReactNode;
  /** What is reached from it most: before its end, on its name's line on a phone. */
  readonly reach?: ReactNode;
  /** What it opens, on a line of its own under its words. */
  readonly below?: ReactNode;
}

/** The row's own press: its title, or the row itself where it is a link. */
const ROW_PRESS = "[data-slot=row-press],a[data-slot=row],button[data-slot=row]";

/** What answers a press of its own on a row, so the row's own press is not meant. */
const OWN_PRESS = "a,button,input,select,textarea,label,[role=switch],[role=menuitem]";

/** Over the row's press: its buttons take theirs, every other part of it lets the press through. */
const OVER_PRESS =
  "pointer-events-none relative z-2 [&_:is(a,button,input,label,[role=switch],[data-slot=tooltip-trigger])]:pointer-events-auto";

/**
 * One row of a page's card. The whole row is its press, its end with the arrow and the line under
 * its words too: it lights as one, and its own presses lie on top of it.
 */
export function PageRow({ end, fix, reach, below, onPress, render, ...row }: PageRowProps) {
  const phone = useIsMobile();
  const presses = onPress !== undefined || render !== undefined;
  const beside = phone ? null : (
    <>
      {fix}
      {reach}
    </>
  );
  // Under its words: past the mark where it has one.
  const edge = row.lead === undefined ? "ps-2.5" : "ps-13.5";
  const ended = end !== undefined || (!phone && (fix !== undefined || reach !== undefined));
  // A part that only says more under the pointer (a face, a reading) still opens the row.
  const pressThrough = (event: MouseEvent<HTMLDivElement>) => {
    const from = event.target;
    if (!(from instanceof Element) || !event.currentTarget.contains(from)) return;
    if (from.closest(OWN_PRESS) !== null) return;
    event.currentTarget.querySelector<HTMLElement>(ROW_PRESS)?.click();
  };
  return (
    <div
      className={cn(
        "group/page-row relative isolate px-2.5 py-1",
        presses && "cursor-pointer",
        fix !== undefined && below === undefined && "max-sm:pb-3",
      )}
      onClick={presses ? pressThrough : undefined}
    >
      {presses ? (
        <span
          aria-hidden="true"
          className="absolute inset-1 -z-1 rounded-card ring-ring transition-colors duration-150 ease-out-strong group-hover/page-row:bg-item-hover group-has-[:is([data-slot=row-press],a[data-slot=row],button[data-slot=row]):focus-visible]/page-row:ring-2 motion-reduce:transition-none"
        />
      ) : null}
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 text-pretty">
          <Row
            {...row}
            lineWraps
            meta={
              phone && reach !== undefined ? (
                <span className="relative z-2">{reach}</span>
              ) : undefined
            }
            size="md"
            titleWraps
            {...(presses ? { pressable: "over" as const } : {})}
            {...(onPress === undefined ? {} : { onPress })}
            {...(render === undefined ? {} : { render })}
          />
        </div>
        {ended ? (
          <span className={cn("flex shrink-0 items-center gap-3 pe-2.5", presses && OVER_PRESS)}>
            {beside}
            {end}
          </span>
        ) : null}
      </div>
      {phone && fix !== undefined ? (
        <div className={cn("flex", edge, presses && OVER_PRESS)}>{fix}</div>
      ) : null}
      {below === undefined ? null : (
        <div
          className={cn(
            edge,
            "pb-2.5 empty:hidden",
            phone && fix !== undefined && "pt-3",
            presses && OVER_PRESS,
          )}
        >
          {below}
        </div>
      )}
    </div>
  );
}

/** A row that leads to a page of its own, with what is in it where that is worth saying. */
export function DoorRow({
  icon,
  title,
  what,
  link,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly what?: ReactNode;
  /** The page it opens, as a link element. */
  readonly link: ReactElement;
}) {
  return (
    <PageRow
      end={
        <>
          {what === undefined ? null : (
            <Text render={<span />} variant="description">
              {what}
            </Text>
          )}
          <RowOpens />
        </>
      }
      lead={<LogoTile>{icon}</LogoTile>}
      render={link}
      title={title}
    />
  );
}
