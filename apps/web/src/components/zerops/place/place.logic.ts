/**
 * A place's page — a project's Stage or Production — as words: its title, the one status line
 * under it, the address it stands for, its services as one table (the code services HQ deploys
 * joined with everything else the platform runs there), and who reaches it folded to faces.
 */
import type { GroupEnvironmentTier, GroupRowTone } from "@t3tools/client-runtime/zerops";
import {
  NOTHING_DEPLOYED,
  type StopServiceRow,
  type StopView,
} from "@t3tools/client-runtime/zerops/flow";
import { jobInFlight } from "@t3tools/client-runtime/zerops/hq";
import type { ZeropsServiceRow } from "@t3tools/client-runtime/zerops/serviceMap";

import type { ChipLabel } from "@t3tools/client-runtime/data/projections/place";
import { placeStateWord } from "../SidebarProductionChip.logic";

const plural = (count: number, one: string, many: string) =>
  `${String(count)} ${count === 1 ? one : many}`;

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
    const job = row.code?.job;
    const open = job !== undefined && (jobInFlight(job) || job.state === "unresolved");
    return { ...row, absent: { add: !open } };
  });
  const drawn = new Set(rows.map((row) => row.hostname));
  return { rows, slots: [...lacking].filter((hostname) => !drawn.has(hostname)) };
}

const CHIP_LABEL: Record<GroupEnvironmentTier, ChipLabel> = { production: "prod", stage: "stage" };

/**
 * An environment's row in its project's page column: what runs there in its version column, and its
 * state in the words its card and Sites say it (`placeStateWord`) — its dot's tone beside them, none
 * where the word is only that its answer is not in yet.
 */
export function stopRowSays(
  tier: GroupEnvironmentTier,
  view: Pick<StopView, "tone" | "word" | "line"> & { readonly version?: StopView["version"] },
): {
  readonly version: string | undefined;
  readonly word: string;
  readonly tone: GroupRowTone | undefined;
} {
  const label = CHIP_LABEL[tier];
  switch (view.tone) {
    case "good":
      return { version: view.line, word: placeStateWord(label, "ok"), tone: "good" };
    case "pending": {
      const word = placeStateWord(label, "releasing");
      return { version: view.line === view.word ? undefined : view.line, word, tone: "pending" };
    }
    case "bad":
      return { version: view.line, word: placeStateWord(label, "failed"), tone: "bad" };
    case "neutral":
      if (view.line === NOTHING_DEPLOYED)
        return { version: undefined, word: placeStateWord(label, "empty"), tone: "neutral" };
      // The platform says what runs; its HQ row, which says how it does, is not read yet.
      if (view.version !== undefined)
        return { version: view.line, word: placeStateWord(label, "ok"), tone: "neutral" };
      return { version: undefined, word: view.line, tone: undefined };
  }
}

/** How many faces a place's access card stacks before "+N". */
export const ACCESS_FACES = 5;

const ACCESS_WORDS: ReadonlyArray<{
  readonly level: "owner" | "full" | "basic" | "read";
  readonly one: string;
  readonly many: string;
}> = [
  { level: "owner", one: "owner", many: "owners" },
  { level: "full", one: "with full access", many: "with full access" },
  { level: "basic", one: "can edit", many: "can edit" },
  { level: "read", one: "can read", many: "can read" },
];

/**
 * Who reaches a place, in two lines: "16 people" and how they split — "15 with full access, 1 can
 * edit". Every level said once, the most access first.
 */
export function accessBreakdown(
  people: ReadonlyArray<{ readonly level: "owner" | "full" | "basic" | "read" }>,
): { readonly count: string; readonly split: string } {
  const split = ACCESS_WORDS.flatMap(({ level, one, many }) => {
    const count = people.filter((person) => person.level === level).length;
    return count === 0 ? [] : [`${String(count)} ${count === 1 ? one : many}`];
  }).join(", ");
  return { count: plural(people.length, "person", "people"), split };
}
