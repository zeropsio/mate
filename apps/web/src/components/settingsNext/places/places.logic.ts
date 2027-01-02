import type {
  PlaceResources,
  PlaceRowRead,
  PlaceSpendRead,
  ServiceMark,
  ServiceTrend,
} from "@t3tools/client-runtime/data/projections/place";
import type { ChangePartMark } from "@t3tools/client-runtime/zerops/changeSites";
import { RELEASE_DIDNT_GO_LIVE, type FlowReleaseRow } from "@t3tools/client-runtime/zerops";
import type { StopTierStop } from "@t3tools/client-runtime/zerops/flow";
import { becauseSaid } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";

import { RELEASE_ROW_WORDS } from "~/components/zerops/ZeropsReleaseRows";
import { releaseRowTone } from "~/components/zerops/ZeropsProjectRow.logic";

/**
 * What a place's Domains or Vault page stands on: the place's row and its Zerops project, or why
 * there is none to show. Its key is the place's page key or its HQ environment (`placeRowOf`). A
 * place that is not listed once the places are read (hidden, deleted, or a Git Stage with no Zerops
 * project) is not here; it never reads on.
 */
export function placeSubPage(
  read: "reading" | "known",
  rows: ReadonlyArray<PlaceRowRead>,
  place: string,
) {
  const { row, page } = placeRowOf(rows, place);
  if (row !== undefined && page !== undefined && row.git === undefined)
    return { kind: "known", row, projectId: page } as const;
  if (read === "reading" && row === undefined) return { kind: "reading" } as const;
  return { kind: "missing" } as const;
}

/** A page of a place, named whose it is: "Production’s domains", "Stage 2’s vault". */
export const placePageName = (name: string, page: string): string =>
  `${name}${/s$/iu.test(name) ? "’" : "’s"} ${page}`;

/**
 * The row a place's page key names, and the key its page stands at: its own (`placeAnswers`), or,
 * where a link knew only the place's HQ environment, that environment's place, whose page is then
 * opened at its own key. None where neither names a place with a page.
 */
export function placeRowOf(rows: ReadonlyArray<PlaceRowRead>, key: string) {
  const row =
    rows.find(({ page }) => page === key) ??
    rows.find(({ id, page }) => id === key && page !== undefined);
  return { row, page: row?.page };
}

/** One service as a Places list draws it, Dev's and every band's alike (`PlaceServiceList`). */
export interface ServiceLine {
  readonly serviceId: string;
  readonly name: string;
  readonly mark: ServiceMark;
  /** Its hostname and type, said only where the name is pointed at; none for the core. */
  readonly kind: string | undefined;
  /** The platform says it is stopped: its mark and word stand where its scaling would. */
  readonly stopped: boolean;
  /** How many containers it runs of what it may; none while it is stopped. */
  readonly scaling: string | undefined;
  /** It is set to run one container at most. */
  readonly single?: boolean;
  /** Why it runs one container, whole, in place of its scaling (`withContainersWhy`). */
  readonly why?: string;
  /** Its CPU, RAM and Disk, `waiting` while they are read; none where nobody read them. */
  readonly usage: ZeropsServiceUsage | "waiting" | undefined;
}

/** One row of a band's services list: a service, the project's core or the rest, where it costs. */
export interface BandServiceRow extends ServiceLine {
  /** Its whole cents of the place's total (`placeSpend`), where billing answered. */
  readonly cents: number | undefined;
  /**
   * HQ stopped it because the place's setup no longer has it (`withTierStops`): why, said in its
   * mark's tooltip, and whether a person's *Delete* removes it.
   */
  readonly tierStop?: Pick<StopTierStop, "why" | "deletable" | "deleting"> | undefined;
  /** Its technical name, said after the name a Mate's list gives it by role (`mateServiceLines`). */
  readonly detail?: string | undefined;
  /** How it stands, in the tiles' words, where a Mate's list says it for every row. */
  readonly standing?: { readonly mark: ChangePartMark; readonly words: string } | undefined;
  /** Its last day of use, hour by hour, once that read answers. */
  readonly trend?: ServiceTrend | undefined;
}

/** The row of what a place cost outside the services its owner lists: services gone since and rows with no service. */
const OTHER_SPEND = "other-spend";

/**
 * A band's services list: each metered service in the topology's order with its cents where
 * billing answered, then each billed service the topology meters nothing for (the project's core,
 * a service with no container such as a bucket or a shared disk) under its own mark, then what the
 * place cost outside its listed services; each of those only where it cost a cent, so the rows add
 * up to the band's total. Where billing refused, failed or is still read no row names a cost: never
 * a zero.
 */
export function bandServiceRows(
  resources: PlaceResources,
  spend: PlaceSpendRead | undefined,
): ReadonlyArray<BandServiceRow> {
  const read = spend?.kind === "read" ? spend : undefined;
  const costs = new Map(read?.services?.map(({ serviceId, cents }) => [serviceId, cents]));
  const rows = resources.services.map((service): BandServiceRow => ({
    serviceId: service.serviceId,
    name: service.hostname,
    mark: service.mark,
    kind: `${service.hostname} · ${service.type}`,
    stopped: service.stopped,
    scaling: "scaling" in service ? service.scaling : undefined,
    ...("single" in service && service.single ? { single: true } : {}),
    usage: "usage" in service ? service.usage : "waiting",
    ...("trend" in service && service.trend !== undefined ? { trend: service.trend } : {}),
    cents: costs.get(service.serviceId),
  }));
  if (read?.services === undefined) return rows;
  const shown = new Set(rows.map(({ serviceId }) => serviceId));
  const unmetered = (
    serviceId: string,
    name: string,
    mark: ServiceMark,
    cents: number,
  ): BandServiceRow => ({
    serviceId,
    name,
    mark,
    kind: undefined,
    stopped: false,
    scaling: undefined,
    usage: undefined,
    cents,
  });
  return [
    ...rows,
    ...read.services.flatMap((service) =>
      shown.has(service.serviceId) || service.cents === 0
        ? []
        : [
            // Once its use is read, the topology meters every service that holds a container
            // (`placeResourcesOf`): any other billed service is the core or a storage.
            unmetered(
              service.serviceId,
              service.name,
              service.core ? "core" : "storage",
              service.cents,
            ),
          ],
    ),
    // What no service of the owner's list holds opens nothing on Zerops, as the core does not.
    ...(read.otherCents === 0 ? [] : [unmetered(OTHER_SPEND, "Other", "core", read.otherCents)]),
  ];
}

/**
 * Production's services with why one runs a single container, where its setup says so (HQ's
 * `ReleaseRollout.containers`) and it is set to one now.
 */
export const withContainersWhy = (
  rows: ReadonlyArray<BandServiceRow>,
  containers:
    | ReadonlyArray<{
        readonly service: string;
        readonly containers: string;
        readonly because?: string;
      }>
    | undefined,
): ReadonlyArray<BandServiceRow> =>
  rows.map((row) => {
    if (row.single !== true || row.scaling === undefined) return row;
    const said = containers?.find(({ service }) => service === row.name);
    return said?.containers === "one" && said.because !== undefined
      ? { ...row, why: becauseSaid("1 container", said.because) }
      : row;
  });

/**
 * A place's services with what HQ stopped among them (`stopTierStops`): a stopped service's own row
 * says why and offers its *Delete*, so the fact stands once, on the service it is about. One the
 * list holds no row for (its use unread) gets a row of its own, with nothing to meter.
 */
export function withTierStops(
  rows: ReadonlyArray<BandServiceRow>,
  stops: ReadonlyArray<StopTierStop>,
): ReadonlyArray<BandServiceRow> {
  if (stops.length === 0) return rows;
  const said = (stop: StopTierStop) => ({
    stopped: true,
    tierStop: {
      why: stop.why,
      deletable: stop.deletable,
      ...(stop.deleting === undefined ? {} : { deleting: stop.deleting }),
    },
  });
  const stopOf = new Map(stops.map((stop) => [stop.serviceId, stop] as const));
  const listed = new Set(rows.map(({ serviceId }) => serviceId));
  return [
    ...rows.map((row) => {
      const stop = stopOf.get(row.serviceId);
      return stop === undefined ? row : { ...row, ...said(stop) };
    }),
    ...stops.flatMap((stop): ReadonlyArray<BandServiceRow> =>
      listed.has(stop.serviceId)
        ? []
        : [
            {
              serviceId: stop.serviceId,
              name: stop.hostname,
              mark: "runtime",
              kind: undefined,
              scaling: undefined,
              usage: undefined,
              cents: undefined,
              ...said(stop),
            },
          ],
    ),
  ];
}

/** The facts of one line that are there, between middle dots. */
export const saidFacts = (parts: ReadonlyArray<string | undefined>): string | undefined =>
  parts.filter((part) => part !== undefined && part !== "").join(" · ") || undefined;

/**
 * What a release's row says of it, and whether it failed with nothing live after it, which the row
 * says in red. `held` is how many changes it took, `by` who asked for a roll back. A roll back has
 * happened only once it went live.
 */
export function releaseRunSays(
  release: Pick<
    FlowReleaseRow,
    | "became"
    | "detail"
    | "failure"
    | "line"
    | "pushed"
    | "receipt"
    | "rollbackOf"
    | "standing"
    | "verdict"
    | "word"
  >,
  { held, by }: { readonly held: string | undefined; readonly by: string | undefined },
): { readonly words: string | undefined; readonly failed: boolean } {
  const tone = releaseRowTone(release);
  const over = release.failure?.over === true;
  const failed = tone === "failed" && !over;
  if (release.verdict === "refused" && release.detail !== undefined)
    return { words: release.detail, failed };
  const back = (act: string): string =>
    [act, release.rollbackOf, by === undefined ? undefined : RELEASE_ROW_WORDS.by(by)]
      .filter((part) => part !== undefined)
      .join(" ");
  const rollback = release.rollbackOf !== undefined;
  if (tone === "ok") {
    const took = release.became?.tone === "warning" ? release.line : held;
    return {
      words: saidFacts([
        release.receipt?.label,
        rollback ? back(RELEASE_ROW_WORDS.rolledBack) : took,
      ]),
      failed,
    };
  }
  if (tone === "busy")
    return { words: rollback ? back(RELEASE_ROW_WORDS.rollingBack) : release.word, failed };
  const word =
    over && tone === "failed" && release.pushed !== true ? RELEASE_DIDNT_GO_LIVE : release.word;
  return { words: rollback ? saidFacts([back(RELEASE_ROW_WORDS.rollBackTo), word]) : word, failed };
}
