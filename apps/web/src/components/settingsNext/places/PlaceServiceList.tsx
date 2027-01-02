import { grantedNothing } from "@t3tools/client-runtime/zerops/topology";
import { ServicesHelp } from "~/components/zerops/project/projectHelp";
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
import type { ReactNode, ReactElement } from "react";

import { MateMark } from "~/components/MateMark";
import { Sparkline } from "~/components/ui/chart";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { PartMark } from "~/components/zerops/addresses/PartMark";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import {
  Cell,
  ColumnHead,
  ColumnRow,
  ColumnRowsLoading,
  PageColumns,
  PageRow,
  PageRows,
} from "../pageRows";
import { RESOURCE_METRICS, resourceMeter } from "../resources.logic";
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

/** A row's own press and what its last one left unfinished, where a list's `actionOf` gives one. */
export interface ServiceRowAction {
  /** At the row's end, before its cost: *Delete* on a service HQ stopped. */
  readonly press?: ReactNode;
  /** Under the row: what its last press did not finish. */
  readonly trouble?: string | undefined;
}

/** A figure as Settings meters write it: two decimals at most, a sum's float noise dropped. */
const figure = (value: number): string => String(Number(value.toFixed(2)));

/**
 * One resource in its column: what the service holds of it, and its last day of use beside it
 * where that is read (its room kept empty while it is not); how much of that it uses now is the
 * tooltip's. One close to full says how much of how much, in the ink of what needs a look, in the
 * line's place. While its use is read, the figure's room.
 */
function ServiceFigure({
  metric,
  usage,
  trend,
}: {
  readonly metric: (typeof RESOURCE_METRICS)[number];
  readonly usage: Exclude<BandServiceRow["usage"], undefined>;
  readonly trend: BandServiceRow["trend"];
}) {
  // The CPU's figure is a count, a GB's a decimal: each column's lines start on one edge.
  const room = metric.units === "" ? "w-5" : "w-13";
  if (usage === "waiting")
    return (
      <span className="flex items-center gap-2.5">
        <span className={cn("flex", room)}>
          <Skeleton className={cn("h-3", metric.units === "" ? "w-2" : "w-9")} />
        </span>
        <span aria-hidden="true" className="h-3.5 w-12" />
      </span>
    );
  const pair = usage[metric.key];
  const meter = resourceMeter(pair);
  const full = meter.tone !== "neutral";
  const values = trend?.[metric.key];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className="flex items-center gap-2.5 text-body whitespace-nowrap tabular-nums"
            data-resource={metric.key}
          />
        }
      >
        {full ? (
          <span className="text-status-attention-text">{`${meter.used} of ${meter.limit}${metric.units}`}</span>
        ) : (
          <>
            <span className={cn("text-foreground", room)}>
              {figure(pair.limit)}
              {metric.units === "" ? null : (
                <span className="text-muted-foreground">{metric.units}</span>
              )}
            </span>
            {values === undefined ? (
              <span aria-hidden="true" className="hidden h-3.5 w-12 @min-[43rem]:block" />
            ) : (
              <span className="hidden @min-[43rem]:flex">
                <Sparkline values={values} />
              </span>
            )}
          </>
        )}
      </TooltipTrigger>
      <TooltipPopup>
        {`${metric.label}: ${meter.used} of ${meter.limit}${metric.units} in use now.${values === undefined ? "" : " The line is the last 24 hours."}`}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * A service's figures on a phone, one line of words: what it holds of each, or only what is close
 * to full, in the ink of what needs a look.
 */
function figuresSaid(usage: Exclude<BandServiceRow["usage"], undefined>): ReactNode {
  if (usage === "waiting") return <Skeleton className="h-3 w-32" />;
  const full = RESOURCE_METRICS.filter(({ key }) => resourceMeter(usage[key]).tone !== "neutral");
  if (full.length > 0)
    return (
      <span className="text-status-attention-text">
        {full
          .map(({ key, label, units }) => {
            const meter = resourceMeter(usage[key]);
            return `${label} ${meter.used} of ${meter.limit}${units}`;
          })
          .join(", ")}
      </span>
    );
  return `${figure(usage.cores.limit)} CPU, ${figure(usage.memoryGb.limit)} GB, ${figure(usage.diskGb.limit)} GB disk`;
}

/** How a service stands, in the tiles' mark and words: *Asleep*, *Stopped*, *Building*. */
function ServiceStanding({
  standing,
}: {
  readonly standing: NonNullable<BandServiceRow["standing"]>;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2" data-place-service-standing="">
      <PartMark mark={standing.mark} />
      {standing.words}
    </span>
  );
}

const STOPPED = { mark: "stopped", words: CHANGE_SITES_WORDS.stopped } as const;

/** Active on the platform with nothing granted to run on (`grantedNothing`): its figures would read 0. */
export const NOT_RUNNING = { mark: "failed", words: "Not running" } as const;

/** Whether a service's figures say that nothing runs in it. */
export const readsDead = ({ stopped, usage }: BandServiceRow): boolean =>
  !stopped && usage !== undefined && usage !== "waiting" && grantedNothing(usage);

/**
 * How a stopped service stands, in the mark and word every such part wears (a Draft pool sleeps),
 * with why HQ stopped it in its tooltip where HQ did.
 */
function StoppedStanding({ row }: { readonly row: BandServiceRow }) {
  const stopped = <ServiceStanding standing={row.standing ?? STOPPED} />;
  return row.tierStop === undefined ? (
    stopped
  ) : (
    <Tooltip>
      <TooltipTrigger render={<span className="relative z-2 flex min-w-0" />}>
        {stopped}
      </TooltipTrigger>
      <TooltipPopup>{row.tierStop.why}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * After a service's name: how it stands where it neither runs plainly nor is stopped, its own name
 * where the row's says what it is for (a Mate's computer: its version), and how many containers it
 * runs where more than one. Why it runs one, where its setup says, is a sentence: it stands under
 * the row, so the name never gives way to it.
 */
function serviceBadges(row: BandServiceRow): ReactNode {
  const containers =
    row.usage === undefined || row.usage === "waiting" || row.stopped
      ? undefined
      : row.usage.containers;
  const standing =
    row.stopped || row.standing === undefined || row.standing.mark === "running"
      ? undefined
      : row.standing;
  const many = containers !== undefined && containers > 1 ? containers : undefined;
  if (standing === undefined && row.detail === undefined && many === undefined) return undefined;
  return (
    <Text className="flex min-w-0 items-center gap-2" render={<span />} variant="meta">
      {standing === undefined ? null : <ServiceStanding standing={standing} />}
      {row.detail === undefined ? null : <span className="truncate">{row.detail}</span>}
      {many === undefined ? null : <span>{`×${String(many)}`}</span>}
    </Text>
  );
}

/** The list's columns on a wide screen: its name, CPU, RAM, Disk, what it cost, its sign. */
const SERVICE_COLUMNS = "minmax(0, 1fr) 7rem 9rem 9rem minmax(4.5rem, auto) 3.25rem";
/** The same where the list is narrow: the figures without their lines, so the names keep their room. */
const SERVICE_COLUMNS_TIGHT = "minmax(0, 1fr) 3.5rem 6rem 6rem minmax(4.5rem, auto) 3.25rem";

/**
 * One service: its mark, its name with what tells it apart (`serviceBadges`), its CPU, RAM and
 * Disk where it runs (stopped, how it stands across them; nothing where nothing is metered: the
 * core, a storage, what no service holds), and what it cost over the last 30 days. On a wide screen
 * those stand in the list's columns, on a phone under its name in words. The row opens the service
 * in Platform, its ↗ at the end; the core and what no service holds open nothing. A row's own
 * press (`actionOf`) stands at the end of its figures. On a line under it, what that press left
 * unfinished, else why it runs one container.
 */
function ServiceRow({
  row,
  action,
}: {
  readonly row: BandServiceRow;
  readonly action: ServiceRowAction | undefined;
}) {
  const opens = row.kind !== undefined && row.mark !== "core";
  const phone = useIsMobile();
  const cost =
    row.cents === undefined ? undefined : (
      <span className="text-body text-foreground tabular-nums" data-place-service-spend="">
        {formatCents(row.cents)}
      </span>
    );
  // The row's press, as its link: one element each time, the kit's rows taking it as theirs.
  const link = {
    "aria-label": `${row.name}, open in Platform`,
    href: serviceDashboardUrl(row.serviceId),
    rel: "noopener noreferrer",
    target: "_blank",
  };
  const title =
    row.kind === undefined ? (
      row.name
    ) : (
      <Tooltip>
        <TooltipTrigger render={<span className="relative z-2 min-w-0 truncate" />}>
          {row.name}
        </TooltipTrigger>
        <TooltipPopup>{row.kind}</TooltipPopup>
      </Tooltip>
    );
  const own =
    action?.press === undefined ? null : <span className="relative z-2 flex">{action.press}</span>;
  const why = row.stopped ? undefined : row.why;
  const below =
    action?.trouble === undefined ? (
      why === undefined ? undefined : (
        // On the name's edge: past the mark in a wide row, where a phone's row stands it by itself.
        <Text className={phone ? undefined : "ps-8.5"} render={<p />} variant="meta">
          {why}
        </Text>
      )
    ) : (
      <Text render={<p />} variant="error">
        {action.trouble}
      </Text>
    );
  const dead = readsDead(row);
  const usage = row.stopped || dead ? undefined : row.usage;
  if (phone) {
    const shown = {
      badges: serviceBadges(row),
      below,
      end: (
        <>
          {own}
          {cost}
          {opens ? (
            <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          ) : (
            <span aria-hidden="true" className="size-4" />
          )}
        </>
      ),
      lead: <ServiceMarkTile mark={row.mark} size="md" />,
      line: row.stopped ? (
        <StoppedStanding row={row} />
      ) : dead ? (
        <ServiceStanding standing={NOT_RUNNING} />
      ) : usage === undefined ? undefined : (
        figuresSaid(usage)
      ),
      title,
    };
    return (
      <div data-place-service={row.serviceId}>
        {opens ? <PageRow {...shown} render={<a {...link} />} /> : <PageRow {...shown} />}
      </div>
    );
  }
  const columns = {
    badges: serviceBadges(row),
    below,
    "data-place-service": row.serviceId,
    lead: <ServiceMarkTile mark={row.mark} />,
    title,
    children: (
      <>
        {usage === undefined ? (
          // Stopped (a Draft pool asleep), not running or metering nothing: one cell across the three.
          <Cell span={3}>
            {row.stopped ? (
              <Text render={<span />} variant="description">
                <StoppedStanding row={row} />
              </Text>
            ) : dead ? (
              <Text render={<span />} variant="description">
                <ServiceStanding standing={NOT_RUNNING} />
              </Text>
            ) : null}
            {own === null ? null : <span className="ms-auto flex pe-4">{own}</span>}
          </Cell>
        ) : (
          RESOURCE_METRICS.map((metric) => (
            <Cell key={metric.key}>
              <ServiceFigure metric={metric} trend={row.trend} usage={usage} />
            </Cell>
          ))
        )}
        <Cell end>
          {usage === undefined ? null : own}
          {cost}
        </Cell>
      </>
    ),
  };
  return opens ? (
    <ColumnRow {...columns} render={<a {...link} />} sign="leaves" />
  ) : (
    <ColumnRow {...columns} />
  );
}

/**
 * A place's services, under their heading with what they cost over the last 30 days: one row each
 * (`ServiceRow`), under the names of its columns on a wide screen, then what of them needs a person
 * (`children`). A billed service with nothing to meter (the core, a bucket or a shared disk) and
 * what the place cost outside its listed services are rows only where they cost a cent. Where
 * billing named no cost, none is said, never a zero. While they are read, three rows' room.
 */
export function PlaceServiceList({
  rows,
  help = <ServicesHelp />,
  totalCents,
  actionOf,
  children,
}: {
  /** None while its services are read. */
  readonly rows: ReadonlyArray<BandServiceRow> | undefined;
  /** What its rows are, where they are not a place's: a Mate's own. */
  readonly help?: ReactElement | undefined;
  /** The place's last 30 days, in whole cents; none where billing named none. */
  readonly totalCents: number | undefined;
  /** A row's own press: *Delete* on a service HQ stopped that the setup no longer has. */
  readonly actionOf?: ((row: BandServiceRow) => ServiceRowAction | undefined) | undefined;
  /** Under the list: what of its services needs a person. */
  readonly children?: ReactNode;
}) {
  const phone = useIsMobile();
  const list =
    rows === undefined
      ? undefined
      : rows.map((row) => <ServiceRow action={actionOf?.(row)} key={row.serviceId} row={row} />);
  return (
    <Section
      action={
        totalCents === undefined ? undefined : (
          <Text data-place-spend="" render={<span />} variant="description">
            <span className="font-medium text-foreground tabular-nums">
              {formatCents(totalCents)}
            </span>{" "}
            in 30 days
          </Text>
        )
      }
      data-place-services=""
      help={help}
      title="Services"
    >
      {phone ? (
        <PageRows>{list ?? <Loading count={3} label="Reading services" shape="rows" />}</PageRows>
      ) : (
        <PageColumns columns={SERVICE_COLUMNS} tight={SERVICE_COLUMNS_TIGHT}>
          <ColumnHead>
            <span>Name</span>
            {RESOURCE_METRICS.map(({ label }) => (
              <span key={label}>{label}</span>
            ))}
            <span className="text-end">30 days</span>
          </ColumnHead>
          {list ?? <ColumnRowsLoading count={3} label="Reading services" />}
        </PageColumns>
      )}
      {children}
    </Section>
  );
}
