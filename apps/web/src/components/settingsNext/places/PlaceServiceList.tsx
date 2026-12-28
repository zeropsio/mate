import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { formatCents } from "@t3tools/shared/usageFormat";
import {
  ArchiveIcon,
  ArrowUpRightIcon,
  DatabaseIcon,
  GlobeIcon,
  LayersIcon,
  NetworkIcon,
  ServerIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { MateMark } from "~/components/MateMark";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { PartMark } from "~/components/zerops/addresses/PartMark";

import { ResourceMeterCells } from "../ResourceMeters";
import { RESOURCE_METRICS } from "../resources.logic";
import type { ServiceMark } from "@t3tools/client-runtime/data/projections/place";

import type { BandServiceRow } from "./places.logic";

const MARK: Record<Exclude<ServiceMark, "computer">, typeof ServerIcon> = {
  pool: LayersIcon,
  runtime: ServerIcon,
  static: GlobeIcon,
  data: DatabaseIcon,
  storage: ArchiveIcon,
  core: NetworkIcon,
};

/**
 * A services list's columns, the same wherever one is drawn (a place's page, a Mate's), so meters
 * and costs line up down the list: mark · name · how it stands · CPU · RAM · Disk · cost. The list
 * measures its own box: where that is narrow, how a service stands goes under its name and the
 * meters shorten. The mark's and the cost's columns are as wide as what stands in them (`auto`): a
 * row's own inset (`--row-pad-x`) is taken from its first and last column, so a fixed width there
 * would leave the mark less room than it is wide and push it onto the name.
 */
const COLUMNS =
  "grid-cols-[auto_minmax(4.75rem,1fr)_repeat(3,minmax(1rem,2rem))_auto] @2xl/services:grid-cols-[auto_minmax(0,1fr)_11rem_4.5rem_4.5rem_4.5rem_auto]";

/** The columns a row's name and how it stands take before its meters: what a head or a foot spans. */
const BEFORE_METERS = "col-span-2 @2xl/services:col-span-3";

/**
 * A service's mark in its tile: a Mate's computer by the Mate's mark, every other by its kind. `sm`
 * on a compact line, `md` at the start of an `md` row.
 */
export function ServiceMarkTile({
  mark,
  size = "sm",
}: {
  readonly mark: ServiceMark;
  readonly size?: "sm" | "md";
}) {
  if (mark === "computer")
    return (
      <LogoTile size={size}>
        <MateMark className={size === "sm" ? "size-3.5" : "size-4"} />
      </LogoTile>
    );
  const Icon = MARK[mark];
  return (
    <LogoTile size={size}>
      <Icon className="text-muted-foreground" />
    </LogoTile>
  );
}

/**
 * How a service stands, after its name: how it scales while it runs; stopped, the mark and word
 * every stopped part wears (`PartMark`, the tiles' *Stopped*), with why HQ stopped it in the
 * mark's tooltip where HQ did (`tierStop`).
 */
function ServiceStanding({
  line,
}: {
  readonly line: Pick<BandServiceRow, "stopped" | "scaling" | "tierStop" | "standing" | "why">;
}) {
  // A Mate's row says how it stands on a line of its own, never cut: its words wrap, and where the
  // list is narrow (a phone) how it scales is left out, the words alone.
  if (line.standing !== undefined && line.tierStop === undefined)
    return (
      <Text className="flex min-w-0 items-start gap-2" data-service-standing="" variant="meta">
        <span className="flex h-lh shrink-0 items-center">
          <PartMark mark={line.standing.mark} />
        </span>
        <span className="min-w-0">
          {line.standing.words}
          {line.stopped || line.scaling === undefined ? null : (
            <span className="hidden @md/services:inline" data-service-scaling="">
              {` · ${line.scaling}`}
            </span>
          )}
        </span>
      </Text>
    );
  if (!line.stopped && line.why !== undefined)
    return (
      <Text className="min-w-0" data-service-why="" variant="meta">
        {line.why}
      </Text>
    );
  if (!line.stopped)
    return line.scaling === undefined ? null : (
      <Text className="block min-w-0" variant="meta">
        {line.scaling}
      </Text>
    );
  const stopped = (
    <Text className="flex min-w-0 items-center gap-2" data-place-service-stopped="" variant="meta">
      <PartMark mark="stopped" />
      {CHANGE_SITES_WORDS.stopped}
    </Text>
  );
  return line.tierStop === undefined ? (
    stopped
  ) : (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0" />}>{stopped}</TooltipTrigger>
      <TooltipPopup>{line.tierStop.why}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A row's own press, where the row's meters would stand, so no row of the list is wider for it and
 * every cost keeps the list's edge: over the row and outside its link, with what its last refusal
 * said under the row. What a list's `actionOf` answers for a row that has a press.
 */
export function ServiceRowPress({
  children,
  trouble,
}: {
  readonly children: ReactNode;
  readonly trouble?: string | undefined;
}) {
  return (
    <>
      <span className="relative z-10 col-span-3 col-start-3 row-start-1 flex justify-end @2xl/services:col-start-4">
        {children}
      </span>
      {trouble === undefined ? null : (
        <Text className="col-span-full px-(--row-pad-x) pb-2" render={<p />} variant="error">
          {trouble}
        </Text>
      )}
    </>
  );
}

/**
 * One service of a list: its mark, its name (its hostname and type in the name's tooltip), how it
 * stands, three bare meters and what it cost over the last 30 days. Wide it is one line, 44 px
 * tall; narrow, how it stands goes under its name, 2 px apart, and the row is 56 px tall with its mark
 * centred on the two lines, 12 px before the words. A reason for one container makes it taller:
 * under the name when wide, on a line of its own when narrow. The whole row opens the service on
 * Zerops. A service whose use nobody read has no meters, and one billing named no cost for has
 * none: never zeros. The core opens nothing. A row's own press (`ServiceRowPress`) stands in its
 * meters' place: the press is on a service that runs nothing.
 */
function ServiceLineRow({
  line,
  action,
  ...props
}: {
  readonly line: BandServiceRow;
  readonly action: ReactNode;
} & Record<`data-${string}`, string>) {
  const name =
    line.kind === undefined ? (
      <span className="min-w-0 truncate">{line.name}</span>
    ) : (
      <Tooltip>
        <TooltipTrigger
          render={
            // A Mate's row names its role, which wraps to a second line before it is cut.
            <span
              className={line.detail === undefined ? "min-w-0 truncate" : "line-clamp-2 min-w-0"}
            />
          }
        >
          {line.name}
        </TooltipTrigger>
        <TooltipPopup>{line.kind}</TooltipPopup>
      </Tooltip>
    );
  // How it stands is a sentence: a Mate's row's standing, or why a service runs one container.
  const reasoned = line.standing === undefined && line.why !== undefined && !line.stopped;
  const told = line.standing !== undefined || reasoned;
  const row = (
    <Row
      className={action === undefined ? "items-center" : "row-start-1 items-center"}
      columns
      externalHref={line.mark === "core" ? undefined : serviceDashboardUrl(line.serviceId)}
      {...props}
    >
      <span className="flex min-h-10 items-center @2xl/services:min-h-6">
        <ServiceMarkTile mark={line.mark} />
      </span>
      <span
        className={
          // A sentence stands under the name at every width, the name taking the standing column as
          // well: that column is too narrow for its words.
          told
            ? "flex min-w-0 flex-col gap-0.5 @2xl/services:col-span-2"
            : "flex min-w-0 flex-col gap-0.5"
        }
      >
        <span className="flex min-w-0 flex-col text-body text-foreground @2xl/services:flex-row @2xl/services:items-baseline @2xl/services:gap-2">
          {line.mark === "core" ? (
            name
          ) : (
            <span className="flex min-w-0 items-center gap-1">
              {name}
              <ArrowUpRightIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            </span>
          )}
          {line.detail === undefined ? null : (
            // Narrow it wraps under the name, as the role does; wide it is cut on the name's line.
            <span className="min-w-0 shrink-[2] @2xl/services:truncate">
              <Text render={<span />} variant="meta">
                {line.detail}
              </Text>
            </span>
          )}
        </span>
        <span
          className={
            reasoned
              ? "hidden min-w-0 @2xl/services:flex"
              : told
                ? "flex min-w-0 empty:hidden"
                : "flex min-w-0 empty:hidden @2xl/services:hidden"
          }
        >
          <ServiceStanding line={line} />
        </span>
      </span>
      {told ? null : (
        <span className="hidden min-w-0 @2xl/services:flex">
          <ServiceStanding line={line} />
        </span>
      )}
      {line.usage === undefined || action !== undefined ? (
        <span className="col-span-3" />
      ) : (
        <ResourceMeterCells usage={line.usage} />
      )}
      <Text className="min-w-14 text-end @2xl/services:min-w-18" variant="meta">
        {line.cents === undefined ? null : (
          <span className="text-foreground tabular-nums" data-place-service-spend="">
            {formatCents(line.cents)}
          </span>
        )}
      </Text>
      {reasoned ? (
        // Narrow the name's column is too short for a sentence: it runs under the meters too.
        <span className="col-span-5 col-start-2 min-w-0 @2xl/services:hidden">
          <ServiceStanding line={line} />
        </span>
      ) : null}
    </Row>
  );
  if (action === undefined) return row;
  return (
    <div className="col-span-full grid grid-cols-subgrid items-center">
      {row}
      {action}
    </div>
  );
}

/**
 * A place's or a Mate's services as a list in the app's table rhythm: one CPU, RAM and Disk head
 * on a rule, rows that light as the links they are and part by a gap alone, and the total set
 * apart under a rule in the rows' cost column. A billed service with nothing to meter (the core, a bucket or a
 * shared disk) and what the place cost outside its listed services are rows only where they cost a
 * cent. Its card is its frame. Where two rows or more cost something, the place's total ends the
 * list; one row already says it.
 */
export function PlaceServiceList({
  rows,
  totalCents,
  actionOf,
}: {
  readonly rows: ReadonlyArray<BandServiceRow>;
  /** The place's last 30 days, in whole cents; none where billing named none. */
  readonly totalCents: number | undefined;
  /**
   * A row's own press, a `ServiceRowPress`: *Delete* on a service HQ stopped that the setup no
   * longer has. None for a row with none.
   */
  readonly actionOf?: ((row: BandServiceRow) => ReactElement | undefined) | undefined;
}) {
  const billed = rows.filter(({ cents }) => cents !== undefined && cents > 0).length;
  const actions = new Map(
    rows.flatMap((row) => {
      const action = actionOf?.(row);
      return action === undefined ? [] : [[row.serviceId, action] as const];
    }),
  );
  return (
    <div className="@container/services min-w-0">
      <div
        className={`grid min-w-0 gap-x-3 gap-y-0.5 [--row-pad-x:--spacing(3.5)] [--row-pad-y:--spacing(2)] @2xl/services:[--row-pad-y:--spacing(2.5)] ${COLUMNS}`}
        data-place-services=""
      >
        <div
          className="col-span-full grid grid-cols-subgrid items-end px-(--row-pad-x) pt-1.5 pb-2"
          data-place-services-head=""
        >
          <span className={BEFORE_METERS} />
          {RESOURCE_METRICS.map(({ label }) => (
            <Text key={label} variant="label">
              {label}
            </Text>
          ))}
        </div>
        <div className="col-span-full pb-1">
          <Separator />
        </div>
        {rows.map((row) => (
          <ServiceLineRow
            action={actions.get(row.serviceId)}
            data-place-service={row.serviceId}
            key={row.serviceId}
            line={row}
          />
        ))}
        {totalCents === undefined || billed < 2 ? null : (
          <>
            <div className="col-span-full pt-1">
              <Separator />
            </div>
            <Text
              className="col-span-full grid min-h-11 grid-cols-subgrid items-center px-(--row-pad-x)"
              data-place-spend=""
              render={<p />}
              variant="meta"
            >
              <span className="col-span-5 text-end @2xl/services:col-span-6">
                Total, last 30 days
              </span>
              <span className="text-end text-foreground">{formatCents(totalCents)}</span>
            </Text>
          </>
        )}
      </div>
    </div>
  );
}
