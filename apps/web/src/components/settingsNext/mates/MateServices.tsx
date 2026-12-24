/**
 * A Mate's services: what its own Zerops project runs, what each holds and used over the last day,
 * and what each cost over the last 30 days. The same rows in two places, the Mate's page and the
 * Services tab beside its conversation, so the two never read apart.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { ServerIcon } from "lucide-react";
import type { ReactNode } from "react";

import { formatCents } from "@t3tools/shared/usageFormat";
import { Card } from "~/components/ui/card";
import { Sparkline } from "~/components/ui/chart";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import {
  PanelEmpty,
  PanelGroup,
  PanelPageBody,
  PanelReading,
  PanelRowEnd,
  PanelRows,
} from "~/components/sidePanel/PanelPageParts";
import { PartMark } from "~/components/zerops/addresses/PartMark";
import { PlatformLink } from "~/components/zerops/primitives/PlatformLink";
import {
  mateMainPreviewHosts,
  matePage,
  type MatePageFacts,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateServices, type MateService } from "@t3tools/client-runtime/data/projections/place";
import type { MainPreviewHost } from "@t3tools/client-runtime/zerops/changeSites";
import { serviceDashboardUrl, zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { Atom } from "effect/reactivity";
import { cn } from "~/lib/utils";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateRow } from "~/zerops/useMateRow";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";

import { usePlaceFacts } from "../places/PlacePage";
import { ServiceMarkTile } from "../places/PlaceServiceList";
import { bandServiceRows, type BandServiceRow } from "../places/places.logic";
import { RESOURCE_METRICS } from "../resources.logic";
import { mateServiceLines } from "./mateServices.logic";

const NO_MAIN_PREVIEW = Atom.make<ReadonlyArray<MainPreviewHost> | undefined>(undefined);
const NO_PAGE = Atom.make<MatePageFacts>({ version: undefined });
const NO_ROLES = Atom.make<ReadonlyArray<MateService> | undefined>(undefined);

/** A Mate's services as its list draws them; none while its project's services are not read. */
export interface MateServicesView {
  readonly rows: ReadonlyArray<BandServiceRow>;
  /** The project's last 30 days, in whole cents; none where billing named none. */
  readonly cents: number | undefined;
  /** The Mate's name, as the list's head says whose project they live in. */
  readonly mate: string;
  /** The Mate's project on Zerops, where these services live. */
  readonly projectUrl: string;
}

/**
 * The list's rows of a Mate's own Zerops project, read while a surface draws them, each named by
 * what it is for the Mate (`mateServiceLines`): its name and version, its main's previews.
 */
export function useMateServices(projectId: string | undefined): MateServicesView | undefined {
  const facts = usePlaceFacts(projectId);
  const orgId = useAccountOrgId();
  const { name } = useMateRow(projectId);
  const key = orgId === null || projectId === undefined ? null : { orgId, projectId };
  const { version } = useProjection(matePage, key, NO_PAGE);
  const viewer = useAccountDataOptional()?.viewer;
  const roles = useProjection(mateServices, key === null ? null : { ...key, viewer }, NO_ROLES);
  const mainPreview = useProjection(mateMainPreviewHosts, projectId ?? null, NO_MAIN_PREVIEW);
  return facts.resources === undefined || projectId === undefined
    ? undefined
    : {
        rows: mateServiceLines(bandServiceRows(facts.resources, facts.spend), {
          mate: name,
          version,
          mainPreview,
          roles,
        }),
        cents: facts.spend.kind === "read" ? facts.spend.totalCents : undefined,
        mate: name,
        projectUrl: zeropsProjectUrl(projectId),
      };
}

/** A figure as Settings meters write it: two decimals at most, a sum's float noise dropped. */
const figure = (value: number): string => String(Number(value.toFixed(2)));

/**
 * One resource on a service's second line: its name, what the service holds of it now, and its
 * last day of use beside it; how much of that it uses now is the tooltip's. While its use is read
 * the figure and the line hold their room; a day not read yet keeps the line's room empty.
 */
function ServiceResource({
  metric,
  usage,
  trend,
}: {
  readonly metric: (typeof RESOURCE_METRICS)[number];
  readonly usage: Exclude<BandServiceRow["usage"], undefined>;
  readonly trend: BandServiceRow["trend"];
}) {
  const values = trend?.[metric.key];
  const resource = (
    <>
      <Text variant="label">{metric.label}</Text>
      {usage === "waiting" ? (
        // No wider than the figure it stands for ("1", "2 GB"): the three stay on one line.
        <Skeleton className={cn("h-3 self-center", metric.units === "" ? "w-2" : "w-7")} />
      ) : (
        <span className="text-caption font-medium text-foreground tabular-nums">
          {figure(usage[metric.key].limit)}
          {metric.units === "" ? null : (
            <span className="font-normal text-muted-foreground">{metric.units}</span>
          )}
        </span>
      )}
      {values === undefined ? (
        <span aria-hidden="true" className="h-3.5 w-12 shrink-0" />
      ) : (
        <Sparkline values={values} />
      )}
    </>
  );
  if (usage === "waiting")
    return <span className="inline-flex min-w-0 items-center gap-1.5">{resource}</span>;
  const pair = usage[metric.key];
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className="relative z-10 inline-flex min-w-0 items-center gap-1.5" />}
      >
        {resource}
      </TooltipTrigger>
      <TooltipPopup>
        {`${metric.label}: ${figure(pair.used)} of ${figure(pair.limit)}${metric.units} in use now. The line is the last 24 hours.`}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * A service's second line: CPU, RAM and Disk where it runs; how it stands where it does not
 * (asleep, stopped); nothing for a row that runs nothing (the core, what no service holds).
 */
function serviceLine(row: BandServiceRow): ReactNode {
  const { usage, standing } = row;
  if (usage !== undefined && !row.stopped)
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1" data-service-use="">
        {RESOURCE_METRICS.map((metric) => (
          <ServiceResource key={metric.key} metric={metric} trend={row.trend} usage={usage} />
        ))}
      </span>
    );
  return standing === undefined ? undefined : <ServiceStanding standing={standing} />;
}

/** How a service stands, in the tiles' mark and words: *Asleep*, *Stopped*, *Building*. */
function ServiceStanding({
  standing,
}: {
  readonly standing: NonNullable<BandServiceRow["standing"]>;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" data-service-standing="">
      <PartMark mark={standing.mark} />
      {standing.words}
    </span>
  );
}

/**
 * One service: its mark, its name with its technical name after it (how it stands before that,
 * where it runs but not plainly), what it cost over the last 30 days at the row's end, and its
 * second line (`serviceLine`). The row opens the service on Zerops, marked at its end; the core
 * and the rest of the cost open nothing and hold that column empty, so every cost ends on one edge.
 */
function MateServiceRow({ row }: { readonly row: BandServiceRow }) {
  const standingFirst =
    row.standing !== undefined && row.standing.mark !== "running" && !row.stopped;
  const badges =
    row.detail === undefined && !standingFirst ? undefined : (
      <Text className="flex min-w-0 items-center gap-2" render={<span />} variant="meta">
        {standingFirst && row.standing !== undefined ? (
          <ServiceStanding standing={row.standing} />
        ) : null}
        {row.detail === undefined ? null : <span className="truncate">{row.detail}</span>}
      </Text>
    );
  const cost =
    row.cents === undefined ? undefined : (
      <span className="text-foreground tabular-nums" data-mate-service-spend="">
        {formatCents(row.cents)}
      </span>
    );
  const shared = {
    badges,
    lead: <ServiceMarkTile mark={row.mark} size="md" />,
    line: serviceLine(row),
    meta: cost,
    size: "md",
    title: row.name,
    "data-mate-service": row.serviceId,
  } as const;
  return row.kind === undefined || row.mark === "core" ? (
    <Row {...shared} control={<PanelRowEnd does="none" />} />
  ) : (
    <Row {...shared} externalHref={serviceDashboardUrl(row.serviceId)} />
  );
}

/** The head over a Mate's services on its page: their cost over the last 30 days, and its project on Zerops. */
function MateServicesHead({
  cents,
  projectUrl,
}: {
  readonly cents: number | undefined;
  readonly projectUrl: string | undefined;
}) {
  return (
    <div
      className="flex min-h-6 min-w-0 items-center justify-between gap-3 ps-1"
      data-mate-services-head=""
    >
      <Text className="min-w-0" render={<p />} variant="meta">
        {cents === undefined ? null : (
          <>
            <span className="text-foreground tabular-nums">{formatCents(cents)}</span> in the last
            30 days
          </>
        )}
      </Text>
      {projectUrl === undefined ? null : <PlatformLink href={projectUrl} marked />}
    </div>
  );
}

/**
 * A Mate's services on its page: a head with their cost over the last 30 days and the link to its
 * project on Zerops, then one row per service in its card, the same rows as its Services tab.
 * While they are read the head holds its line and the card three rows' room.
 */
export function MateServiceList({ services }: { readonly services: MateServicesView | undefined }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-mate-services="">
      <MateServicesHead cents={services?.cents} projectUrl={services?.projectUrl} />
      <Card size="rows">
        {services === undefined ? (
          <Loading count={3} label="Reading services" shape="rows" />
        ) : (
          <List>
            {services.rows.map((row) => (
              <MateServiceRow key={row.serviceId} row={row} />
            ))}
          </List>
        )}
      </Card>
    </div>
  );
}

/**
 * The Services tab beside a Mate's conversation, read while it is open: its services under their
 * cost over the last 30 days, its project on Zerops at the group's end.
 */
export function MateServicesPanel({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const project = useZeropsEnvironmentProject(environmentId);
  const services = useMateServices(project?.projectId);
  const platform =
    project === undefined ? undefined : (
      <PlatformLink href={zeropsProjectUrl(project.projectId)} marked />
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-mate-services-panel="">
      {services === undefined ? (
        <PanelReading label="Reading services" />
      ) : services.rows.length === 0 ? (
        <PanelEmpty action={platform} mark={<ServerIcon />} title="No services yet">
          {`What ${services.mate} runs shows here, with what it costs.`}
        </PanelEmpty>
      ) : (
        <PanelPageBody>
          <PanelGroup
            action={platform}
            count={services.cents === undefined ? undefined : formatCents(services.cents)}
            data-mate-services=""
            title="Last 30 days"
          >
            <PanelRows>
              {services.rows.map((row) => (
                <MateServiceRow key={row.serviceId} row={row} />
              ))}
            </PanelRows>
          </PanelGroup>
        </PanelPageBody>
      )}
    </div>
  );
}
