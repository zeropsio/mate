/**
 * Services by place: what each place of a project runs, side by side, decided over literals. The
 * project door's `servicesByPlace` feeds it from HQ's environments and Mates and each place's
 * Zerops services.
 */
import { MATE_COMPUTER } from "../../../zerops/serviceMap.ts";
import type { ServicesByPlace, ServicesByPlaceCell, ServicesByPlaceCost } from "./index.ts";

/** One service of a place's project as the table compares it. */
export interface PlaceTableService {
  readonly hostname: string;
  /** What it is, `Node.js 22`; none while unread. */
  readonly type: string | undefined;
  /** Whether it is a Mate's computer (the platform's control plane), not a service of the place. */
  readonly computer: boolean;
  /** How it scales (`serviceScaling`); none before the platform states it. */
  readonly scaling: string | undefined;
}

/** One Zerops project of a place: its services, or why there are none yet. */
export interface PlaceTableProject {
  readonly projectId: string;
  readonly services: ReadonlyArray<PlaceTableService> | "reading" | "unknown";
}

/** One place's column, in the order work moves: Dev, each Stage, Production. */
export interface PlaceTableColumn {
  readonly key: string;
  readonly title: string;
  /** Its Zerops projects: Dev's are its Mates'; none for a place not on Zerops. */
  readonly projects: ReadonlyArray<PlaceTableProject>;
  /** False for a place with no Zerops project (a Git Stage, production outside Mate). */
  readonly onZerops: boolean;
  readonly cost: ServicesByPlaceCost | undefined;
}

const servicesOf = (project: PlaceTableProject) =>
  typeof project.services === "string" ? [] : project.services;

/** What several of one service in a place say: `3 × 1 of 0–3`, else how many Mates run it. */
function manyLine(rows: ReadonlyArray<PlaceTableService>): string {
  const lines = new Set(rows.map(({ scaling }) => scaling ?? "Runs"));
  const [line] = lines;
  const count = String(rows.length);
  return lines.size === 1 && line !== undefined ? `${count} × ${line}` : `${count} Mates`;
}

/**
 * Services by place: one row per service, the application's own in its order and then the rest
 * in the order the places list them, then one row per Mate with its computer; one column per place
 * with what that place runs of each, a dash where it runs none. Only where two places run
 * something is there anything to set side by side.
 */
export function servicesByPlace(input: {
  /** The services the application declares, in its order. */
  readonly application: ReadonlyArray<string>;
  readonly columns: ReadonlyArray<PlaceTableColumn>;
  /** The application's Mates, in HQ's order. */
  readonly mates: ReadonlyArray<{ readonly projectId: string; readonly name: string }>;
}): ServicesByPlace | undefined {
  const runs = input.columns.map((column) =>
    column.projects.flatMap(servicesOf).filter(({ computer }) => !computer),
  );
  const running = input.columns.filter((column) =>
    column.projects.some((project) => servicesOf(project).length > 0),
  );
  if (running.length < 2) return undefined;
  const hostnames = [
    ...new Set([...input.application, ...runs.flat().map(({ hostname }) => hostname)]),
  ];
  const unread = (column: PlaceTableColumn): ServicesByPlaceCell => {
    const reads = column.projects.map(({ services }) => services);
    if (reads.includes("reading")) return { kind: "reading" };
    if (reads.includes("unknown")) return { kind: "unknown" };
    return { kind: "lacks" };
  };
  const cell = (column: PlaceTableColumn, at: number, hostname: string): ServicesByPlaceCell => {
    const found = (runs[at] ?? []).filter((service) => service.hostname === hostname);
    // Only Dev has several projects (its Mates'); a project's hostnames are unique.
    if (found.length > 1) return { kind: "runs", said: manyLine(found) };
    const [first] = found;
    if (first !== undefined) return { kind: "runs", said: first.scaling ?? "Runs" };
    return unread(column);
  };
  const mateCell = (column: PlaceTableColumn, projectId: string): ServicesByPlaceCell => {
    const project = column.projects.find((candidate) => candidate.projectId === projectId);
    if (project === undefined) return { kind: "lacks" };
    if (typeof project.services === "string") return { kind: project.services };
    const computer = project.services.some(({ computer }) => computer);
    const others = project.services.filter(({ computer }) => !computer).length;
    const said = [
      computer ? MATE_COMPUTER : undefined,
      others === 0 ? undefined : `${String(others)} ${others === 1 ? "service" : "services"}`,
    ].filter((part) => part !== undefined);
    return said.length === 0 ? { kind: "lacks" } : { kind: "runs", said: said.join(" and ") };
  };
  return {
    columns: input.columns.map(({ key, title, onZerops, cost }) => ({
      key,
      title,
      note: onZerops ? undefined : "Not on Zerops",
      cost,
    })),
    rows: [
      ...hostnames.map((hostname) => ({
        key: hostname,
        title: hostname,
        type: runs.flat().find((service) => service.hostname === hostname)?.type,
        mate: undefined,
        cells: input.columns.map((column, at) => cell(column, at, hostname)),
      })),
      ...input.mates.map(({ projectId, name }) => ({
        key: projectId,
        title: name,
        type: undefined,
        mate: projectId,
        cells: input.columns.map((column) => mateCell(column, projectId)),
      })),
    ],
  };
}
