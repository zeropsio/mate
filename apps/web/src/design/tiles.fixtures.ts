/**
 * Rows of tiles for `tiles.flow.tsx`: a made-up application's Production with up to twelve parts,
 * one of them answering at seven addresses, and a Draft's copy of a change on them, in each state a
 * part's tile has.
 */
import type { ChangePart, ChangePlace } from "@t3tools/client-runtime/zerops/changeSites";
import { ZeropsUserId } from "@t3tools/contracts";

import type { CopyStartView } from "~/components/zerops/addresses/partMark.logic";

import type { EvidenceFixture } from "./mount";
import { minutesAgo } from "./time.fixtures";

const groupId = "almanac";
const projectId = "almanac-production";

export interface TilesRow {
  /** Where the row's parts run. */
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<ChangePart & { readonly changed?: boolean }>;
  readonly open?: "more" | "addresses";
  /** How each part's start stands, where it was pressed. */
  readonly start?: CopyStartView;
}

const NAMES = [
  "app",
  "api",
  "admin",
  "docs",
  "auth",
  "billing",
  "search",
  "mail",
  "media",
  "reports",
  "status",
  "webhooks",
] as const;

/** The app's own domains and the platform's addresses: seven a browser opens. */
const APP_HOSTS = [
  "almanac.example",
  "www.almanac.example",
  "almanac.app",
  "www.almanac.app",
  "get.almanac.example",
  "app-1f2e.prg1.zerops.app",
  "app-1f2e-8080.prg1.zerops.app",
] as const;

const served = (host: string) => ({ url: `https://${host}`, host });

/** Production's part by name: running at its own address, the app at all seven of its own. */
const production = (name: string): ChangePart => {
  const all = name === "app" ? APP_HOSTS.map(served) : [served(`${name}.almanac.example`)];
  const [door = served(`${name}.almanac.example`)] = all;
  return {
    key: name,
    name,
    mark: "running",
    words: "Running",
    address: { ...door, groupId },
    addresses: { all, projectId },
  };
};

const productionRow = (count: number, open?: TilesRow["open"]): TilesRow => ({
  place: "production",
  parts: NAMES.slice(0, count).map(production),
  ...(open === undefined ? {} : { open }),
});

/** A Draft's dev copy's part: running at its generated host, opened beside the chat. */
const draft = (name: string, changed: boolean): ChangePart & { readonly changed: boolean } => {
  const host = `${name}dev-32-a1b2.prg1.zerops.app`;
  return {
    key: name,
    name,
    mark: "running",
    words: "Running",
    address: { url: `https://${host}`, host, groupId, mateProjectId: "mate-axel" },
    changed,
  };
};

const ROWS = {
  "one-part": productionRow(1),
  "three-parts": productionRow(3),
  "four-parts": productionRow(4),
  "twelve-parts": productionRow(12, "more"),
  "change-twelve": {
    place: "draft",
    parts: NAMES.map((name) => draft(name, ["app", "api", "billing"].includes(name))),
    open: "more",
  },
  "seven-addresses": productionRow(3, "addresses"),
  building: {
    place: "preview",
    parts: [
      {
        key: "app",
        name: "app",
        mark: "busy",
        words: "Building",
        build: { since: minutesAgo(1.5), at: 1, steps: 3, usualMs: 240_000 },
        changed: true,
      },
      { key: "api", name: "api", mark: "busy", words: "Building", changed: true },
    ],
  },
  asleep: {
    place: "draft",
    parts: [
      { ...draft("app", true), mark: "asleep", words: "Asleep" },
      { ...draft("api", true), mark: "asleep", words: "Asleep" },
    ],
  },
  "start-refused": {
    place: "draft",
    parts: [{ ...draft("app", true), mark: "stopped", words: "Stopped" }],
    start: {
      mark: "stopped",
      words: "Didn't start",
      action: "Start",
      reason: "Zerops isn't answering. Try again in a minute.",
    },
  },
  "didnt-build": {
    place: "preview",
    parts: [
      { key: "app", name: "app", mark: "unknown", changed: true },
      { key: "api", name: "api", mark: "failed", words: "Didn't build", changed: true },
    ],
  },
} as const satisfies Record<string, TilesRow>;

/** A row as a signed-in viewer sees it: a tile opens beside the conversation for them. */
const seen = (row: TilesRow): EvidenceFixture<TilesRow> => ({
  kind: "evidence",
  props: row,
  evidence: {
    viewer: {
      user: { id: ZeropsUserId.make("u-harness"), email: "viewer@example.test" },
      activeOrganization: {
        id: "tiles-fixture",
        name: "Acme",
        membershipId: "tiles-member",
        roleCode: "BASIC_USER",
        canCreateProjects: false,
      },
    },
  },
});

export const TILES_ROWS = Object.fromEntries(
  Object.entries(ROWS).map(([id, row]) => [id, seen(row)]),
) as Readonly<Record<keyof typeof ROWS, EvidenceFixture<TilesRow>>>;
