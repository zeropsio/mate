/**
 * What every page under a project is made of: one card of ruled rows (`PageRows`), each saying what
 * it is, how it stands and what is reached from it (`PageRow`), and the rows that lead on to a page
 * of their own (`DoorRow`). A row's words start on one edge down the page, past a 32 px mark or its
 * empty seat; what stands at its end is centred on it, whatever its height.
 *
 * On a wide screen a list whose facts run down the list (a place's releases, its services) sets
 * them in columns instead (`PageColumns`, `ColumnRow`), and a page's doors stand as tiles on one
 * line under its top (`PageDoors`); on a phone both are the rows above.
 */
import { useRender } from "@base-ui/react/use-render";
import { ArrowUpRightIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import {
  Children,
  isValidElement,
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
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

/** A part that only says more under the pointer (a face, a reading) still opens the row. */
function pressThrough(event: MouseEvent<HTMLDivElement>) {
  const from = event.target;
  if (!(from instanceof Element) || !event.currentTarget.contains(from)) return;
  if (from.closest(OWN_PRESS) !== null) return;
  event.currentTarget.querySelector<HTMLElement>(ROW_PRESS)?.click();
}

/** The lit ground of a row that is one press, inside the card's corner, ringed while its press has the keyboard. */
function RowLit() {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-1 -z-1 rounded-card ring-ring transition-colors duration-150 ease-out-strong group-hover/page-row:bg-item-hover group-has-[:is([data-slot=row-press],a[data-slot=row],button[data-slot=row]):focus-visible]/page-row:ring-2 motion-reduce:transition-none"
    />
  );
}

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
  return (
    <div
      className={cn(
        "group/page-row relative isolate px-2.5 py-1",
        presses && "cursor-pointer",
        fix !== undefined && below === undefined && "max-sm:pb-3",
      )}
      onClick={presses ? pressThrough : undefined}
    >
      {presses ? <RowLit /> : null}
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

/**
 * Where a page's rows would stand while there is none: what will stand there drawn in dashes, one
 * line of words, and the press that brings the first, in one dashed row as tall as a real one. On a
 * phone the words have the drawing's room.
 */
export function PageNone({
  drawing,
  children,
  end,
}: {
  readonly drawing: ReactNode;
  readonly children: ReactNode;
  /** The press, or who may press it. */
  readonly end?: ReactNode;
}) {
  return (
    <Card variant="slot">
      <PageRow
        end={end}
        title={
          <span className="flex min-w-0 items-center gap-4">
            <span className="flex flex-none items-center gap-2 max-sm:hidden">{drawing}</span>
            <Text className="min-w-0" render={<span />} variant="description">
              {children}
            </Text>
          </span>
        }
      />
    </Card>
  );
}

/** A row that leads to a page of its own, with what is in it where that is worth saying. */
export function DoorRow({
  icon,
  title,
  what,
  link,
  help,
}: {
  /** What stands behind it (`SectionHelp`). */
  readonly help?: ReactElement | undefined;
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
          {help}
          <RowOpens />
        </>
      }
      lead={<LogoTile>{icon}</LogoTile>}
      render={link}
      title={title}
    />
  );
}

/**
 * A card of rows whose facts stand in columns (`ColumnRow`), each column as wide as `columns` sets
 * it (the list's tracks as `grid-template-columns` says them, the last one for a row's sign), on every row alike. A
 * child that is not a `ColumnRow` (what is wrong, what comes next, a stand-in) spans every column,
 * a `PageRow` as it stands anywhere. `tight`, the tracks where the card itself is narrow: the menu
 * beside it takes 435 px of whatever the window has.
 */
export function PageColumns({
  columns,
  tight = columns,
  children,
  ...data
}: ComponentProps<typeof List> & { readonly columns: string; readonly tight?: string }) {
  return (
    <Card className="@container">
      <List
        className="grid grid-cols-(--page-columns-tight) *:col-span-full @min-[43rem]:grid-cols-(--page-columns)"
        style={{ "--page-columns": columns, "--page-columns-tight": tight } as CSSProperties}
        {...data}
      >
        {children}
      </List>
    </Card>
  );
}

/** The names of a `PageColumns`' columns, where its facts are figures: one muted line, each over its column. */
export function ColumnHead({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="grid h-9 grid-cols-subgrid items-center px-5" render={<div />} variant="note">
      {children}
    </Text>
  );
}

/** A `ColumnRow`'s cell: `span` columns wide, its content at its end where `end` says so. */
export function Cell({
  children,
  span,
  end = false,
}: {
  readonly children?: ReactNode;
  readonly span?: 2 | 3 | undefined;
  readonly end?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-2",
        span === 2 && "col-span-2",
        span === 3 && "col-span-3",
        end && "justify-end text-end",
      )}
      data-cell=""
    >
      {children}
    </span>
  );
}

/** Its cells over the row's press: their own presses and tooltips take theirs, the rest lets it through. */
const OVER_CELLS =
  "[&>[data-cell]]:pointer-events-none [&>[data-cell]]:relative [&>[data-cell]]:z-2 [&>[data-cell]_:is(a,button,input,label,[data-slot=tooltip-trigger])]:pointer-events-auto";

/** What a row's last column says comes of its press: a page here, a page outside Mate, more of the list. */
const SIGNS = {
  opens: <RowOpens />,
  leaves: <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />,
  unfolds: <RowUnfolds />,
} as const;

/**
 * One row of a `PageColumns`: its title (after its mark where it has one, its badges after it) in
 * the first column, or the first two with `titleSpan`, its `Cell`s in the next ones, its sign in the
 * last. 56 px tall, one line of words; a cell's words that need two (a refusal's reason) fit in it.
 * Where it has a press (`render`) it is that press from edge to edge, its
 * sign too, lit as one, as a `PageRow` is; `below` is a line under it across every column.
 */
export function ColumnRow({
  lead,
  title,
  badges,
  titleSpan,
  render,
  sign,
  below,
  children,
  ...data
}: {
  readonly lead?: ReactNode;
  readonly title: ReactNode;
  readonly badges?: ReactNode;
  readonly titleSpan?: 2 | undefined;
  /** The row's press: a `<button>` or a link element. */
  readonly render?: ReactElement | undefined;
  readonly sign?: keyof typeof SIGNS | undefined;
  readonly below?: ReactNode;
  readonly children?: ReactNode;
  readonly [data: `data-${string}`]: string | undefined;
}) {
  const presses = render !== undefined;
  const named = useRender({
    defaultTagName: "span",
    render,
    props: {
      className: cn(
        "min-w-0 truncate text-body font-medium text-foreground",
        presses && "cursor-pointer text-start outline-none after:absolute after:inset-0 after:z-1",
      ),
      children: title,
      ...(presses ? { "data-slot": "row-press" } : {}),
    },
  });
  return (
    <div
      className={cn(
        "group/page-row relative isolate grid grid-cols-subgrid items-center px-5",
        below === undefined ? "min-h-14" : "grid-rows-[3.5rem_auto]",
        presses && cn("cursor-pointer", OVER_CELLS),
      )}
      onClick={presses ? pressThrough : undefined}
      {...data}
    >
      {presses ? <RowLit /> : null}
      <span className={cn("flex min-w-0 items-center gap-3", titleSpan === 2 && "col-span-2")}>
        {lead}
        <span className="flex min-w-0 items-center gap-2">
          {named}
          {badges}
        </span>
      </span>
      {children}
      {sign === undefined ? null : (
        <span className="flex justify-end [grid-column-end:-1]" data-cell="">
          {SIGNS[sign]}
        </span>
      )}
      {below === undefined ? null : (
        <div className="col-span-full min-w-0 pb-2.5" data-cell="">
          {below}
        </div>
      )}
    </div>
  );
}

/** A `PageColumns`' rows while they are read: `count` rows of its height, so nothing moves when they land. */
export function ColumnRowsLoading({
  count,
  label,
}: {
  readonly count: number;
  readonly label: string;
}) {
  return (
    <Loading label={label}>
      <div className="grid">
        {Array.from({ length: count }, (_, index) => (
          <div className="flex h-14 items-center gap-10 px-5" key={index}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-40" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** A page of a place's or a Mate's own: its mark, its name, what is in it where that is worth saying. */
export interface PageDoor {
  readonly id: string;
  /** What stands behind it (`SectionHelp`). */
  readonly help: ReactElement;
  readonly icon: ReactNode;
  readonly title: string;
  readonly what?: ReactNode;
  /** The page it opens, as a link element. */
  readonly link: ReactElement;
}

/** A door as a tile: its mark, its name, and what is in it under the name. */
function DoorTile({ icon, title, what, link, help }: PageDoor) {
  return (
    <div className="group/section relative">
      <Card pressable render={link}>
        <span className="grid h-14 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 px-3.5">
          <span aria-hidden="true" className="flex text-muted-foreground [&_svg]:size-4.5">
            {icon}
          </span>
          <span className="grid min-w-0">
            <Text render={<span />} truncate variant="heading">
              {title}
            </Text>
            {what === undefined ? null : (
              <Text render={<span />} truncate variant="note">
                {what}
              </Text>
            )}
          </span>
        </span>
      </Card>
      {/* Beside the card's press, never inside it: a link holds no button. */}
      <span className="absolute end-0.5 top-0.5 flex">{help}</span>
    </div>
  );
}

/**
 * A page's doors, right under its top: on a wide screen tiles on one line, `columns` to the line
 * (every door the page can have), so a reader with fewer keeps each tile its size; five go three to
 * a line where the page is too narrow for their names; on a phone a card of `DoorRow`s. Nothing
 * where there is none.
 */
export function PageDoors({
  doors,
  columns,
  ...data
}: {
  readonly doors: ReadonlyArray<PageDoor>;
  readonly columns: 3 | 5;
  readonly [data: `data-${string}`]: string | undefined;
}) {
  const phone = useIsMobile();
  if (doors.length === 0) return null;
  if (phone)
    return (
      <PageRows {...data}>
        {doors.map((door) => (
          <DoorRow
            help={door.help}
            icon={door.icon}
            key={door.id}
            link={door.link}
            title={door.title}
            what={door.what}
          />
        ))}
      </PageRows>
    );
  return (
    <div className="@container" {...data}>
      <div className={cn("grid grid-cols-3 gap-3", columns === 5 && "@min-[45rem]:grid-cols-5")}>
        {doors.map((door) => (
          <DoorTile key={door.id} {...door} />
        ))}
      </div>
    </div>
  );
}
