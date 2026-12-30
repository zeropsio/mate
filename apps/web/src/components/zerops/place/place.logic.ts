/**
 * A place's page — a project's Stage or Production — as words: its title, the one status line
 * under it, the address it stands for, its services as one table (the code services HQ deploys
 * joined with everything else the platform runs there), and who reaches it folded to faces.
 */
import type { StageNotCreated } from "@t3tools/client-runtime/zerops";
import type { StopServiceRow } from "@t3tools/client-runtime/zerops/flow";
import { jobInFlight } from "@t3tools/client-runtime/zerops/hq";
import type { ZeropsServiceRow } from "@t3tools/client-runtime/zerops/serviceMap";

/** The platform types that hold data without a container of their own to measure. */
const NO_COMPUTE = /^(?:object-storage|shared-storage)\b/u;

/** One service of a place's table: a code service HQ deploys, or anything else the place runs. */
export interface PlaceServiceRow {
  readonly hostname: string;
  /** Muted under the name: the repository a code service is built from, else its ports. */
  readonly under: string | undefined;
  /** What it is, `Node.js 22`, `PostgreSQL 17`, `Object storage`; none while unread. */
  readonly type: string | undefined;
  /** Whether it runs in a container whose CPU, RAM and disk can be metered. */
  readonly compute: boolean;
  /** HQ's row for a code service: what runs, its state, addresses and jobs. */
  readonly code: StopServiceRow | undefined;
  /** The platform's row: type, meters and the last day. */
  readonly platform: ZeropsServiceRow | undefined;
  /**
   * HQ deploys it and its setup files declare it, and Zerops lists no such service: whether *Add*
   * stands on it, which it does not while HQ's newest job for it runs or ended unresolved.
   */
  readonly absent?: { readonly add: boolean } | undefined;
}

/**
 * A place's services as one table: its code services first, in their order, each joined with the
 * platform's row of the same hostname; then every other service the platform lists there — a
 * database, a cache, a bucket — in the platform's order. The control plane is the Mate's, not the
 * place's: it stands only where the place is a Mate's own project (`mates`), as its computer.
 */
export function placeServiceRows(
  code: ReadonlyArray<StopServiceRow>,
  platform: ReadonlyArray<ZeropsServiceRow> | undefined,
  mates = false,
): ReadonlyArray<PlaceServiceRow> {
  const listed = (platform ?? []).filter((row) => mates || !row.isControlPlane);
  const byHost = new Map(listed.map((row) => [row.service.hostname, row]));
  const codeHosts = new Set(code.map((row) => row.hostname));
  const of = (hostname: string, row: ZeropsServiceRow | undefined, own?: StopServiceRow) => ({
    hostname,
    under: own?.repository ?? row?.portLabel,
    type: row?.typeShort ?? row?.typeLabel,
    compute: row === undefined || !NO_COMPUTE.test(row.service.type),
    code: own,
    platform: row,
  });
  return [
    ...code.map((row) => of(row.hostname, byHost.get(row.hostname), row)),
    ...listed
      .filter((row) => !codeHosts.has(row.service.hostname))
      .map((row) => of(row.service.hostname, row)),
  ];
}

/**
 * A place's services as one join of Zerops' list, the setup files and HQ's jobs, one entry per
 * hostname: `rows`, what HQ deploys or Zerops lists, a code service Zerops lacks marked `absent`;
 * and `slots`, what only the setup files name.
 */
export function placeServiceTable(input: {
  readonly code: ReadonlyArray<StopServiceRow>;
  readonly platform: ReadonlyArray<ZeropsServiceRow> | undefined;
  /** What the setup files declare and the stop's list lacks (`notInZerops`). */
  readonly notInZerops: ReadonlyArray<string>;
  /** The place is a Mate's own project (Dev), whose control plane is the Mate's computer. */
  readonly mates?: boolean;
}): {
  readonly rows: ReadonlyArray<PlaceServiceRow>;
  readonly slots: ReadonlyArray<string>;
} {
  const listed = new Set((input.platform ?? []).map((row) => row.service.hostname));
  const lacking = new Set(input.notInZerops.filter((hostname) => !listed.has(hostname)));
  const rows = placeServiceRows(input.code, input.platform, input.mates).map((row) => {
    if (!lacking.has(row.hostname)) return row;
    const state = row.code?.jobState;
    const open =
      state !== undefined &&
      (jobInFlight({ state }) || state === "unresolved" || state === "unknown");
    return { ...row, absent: { add: !open } };
  });
  const drawn = new Set(rows.map((row) => row.hostname));
  return { rows, slots: [...lacking].filter((hostname) => !drawn.has(hostname)) };
}

/** What a service the setup files declare, and Zerops did not get, says and offers on its row. */
export interface ServiceNotAdded {
  readonly line: string;
  readonly presses: ReadonlyArray<"ask" | "add">;
}

/**
 * Why a Stage's service was not added, and the step: HQ's answer to the last press on it, else how
 * its newest creation ended. None where neither says anything.
 */
export function serviceNotAdded(input: {
  readonly notCreated:
    | Pick<StageNotCreated, "state" | "refused" | "reason" | "setup" | "unread">
    | undefined;
  readonly refused: { readonly reason: string; readonly code?: string | undefined } | undefined;
  /** Whether the person may add a service here: without it the row says why and offers nothing. */
  readonly mayAdd: boolean;
  /** Whether the person has a Mate of their own to ask here. */
  readonly fixer: boolean;
}): ServiceNotAdded | undefined {
  const { notCreated, refused, fixer } = input;
  if (notCreated === undefined && refused === undefined) return undefined;
  const may = (...presses: ServiceNotAdded["presses"]): ServiceNotAdded["presses"] =>
    input.mayAdd ? presses.filter((press) => press === "add" || fixer) : [];
  const why = refused?.reason ?? notCreated?.reason ?? "No reason was recorded.";
  if (notCreated?.unread === true) return { line: why, presses: [] };
  // Adding it would be refused again until the setup files change.
  if (
    refused?.code === "service_not_buildable" ||
    (refused === undefined && notCreated?.setup === "same")
  )
    return { line: `Not added. ${why}`, presses: may("ask") };
  if (notCreated?.setup === "changed" && refused === undefined)
    return {
      line: "Not added yet. The setup files changed since Mate last tried.",
      presses: may("add"),
    };
  const presses =
    notCreated === undefined
      ? may("add")
      : notCreated.refused
        ? may("ask", "add")
        : may("add", "ask");
  const unknown = refused === undefined && notCreated?.state === "not-known";
  return { line: unknown ? why : `Not added. ${why}`, presses };
}
