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

export function PageRow({ end, fix, reach, below, onPress, render, ...row }: PageRowProps) {
  const phone = useIsMobile();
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
    <div className={cn("px-2.5 py-1", fix !== undefined && below === undefined && "max-sm:pb-3")}>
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
            {...(onPress === undefined ? {} : { onPress, pressable: true })}
            {...(render === undefined ? {} : { pressable: true, render })}
          />
        </div>
        {ended ? (
          <span className="flex shrink-0 items-center gap-3 pe-2.5">
            {beside}
            {end}
          </span>
        ) : null}
      </div>
      {phone && fix !== undefined ? <div className={cn("flex", edge)}>{fix}</div> : null}
      {below === undefined ? null : (
        <div className={cn(edge, "pb-2.5 empty:hidden", phone && fix !== undefined && "pt-3")}>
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
