/**
 * What the one button that opens an app is given, for `open-app.flow.tsx`: a made-up application's Production with up to twelve parts,
 * one of them answering at seven addresses, and a Draft's copy of a change on them, in each state a
 * part has.
 */
import type { ChangePlace } from "@t3tools/client-runtime/zerops/changeSites";
import { ZeropsUserId } from "@t3tools/contracts";

import type { AppPart } from "~/components/zerops/addresses/openApp.logic";
import type { CopyStartView } from "~/components/zerops/addresses/partMark.logic";

import type { EvidenceFixture } from "./mount";
import { minutesAgo } from "./time.fixtures";

const groupId = "almanac";
const projectId = "almanac-production";

export interface OpenAppRow {
  /** Where its parts run. */
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<AppPart>;
  /** Its list stands open. */
  readonly open?: boolean;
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
const production = (name: string): AppPart => {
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

const productionRow = (count: number, open = true): OpenAppRow => ({
  place: "production",
  parts: NAMES.slice(0, count).map(production),
  open,
});

/** A Draft's dev copy's part: running at its generated host, opened beside the chat. */
const draft = (name: string, changed: boolean): AppPart => {
  const host = `${name}dev-32-a1b2.prg1.zerops.app`;
  return {
    key: name,
    name,
    mark: "running",
    words: "Running",
    address: { url: `https://${host}`, host, groupId, mateProjectId: "mate-otto" },
    changed,
  };
};

const ROWS = {
  "one-app": {
    ...productionRow(1),
    parts: [{ ...production("api"), key: "app", name: "app" }],
  },
  "twelve-apps": productionRow(12),
  "change-twelve": {
    place: "draft",
    parts: NAMES.map((name) => draft(name, ["app", "api", "billing"].includes(name))),
    open: true,
  },
  "seven-addresses": productionRow(3),
  "main-beside": {
    place: "draft",
    parts: [
      { ...draft("app", true), changed: undefined },
      { ...draft("api", true), changed: undefined, main: true },
      { ...draft("admin", true), changed: undefined, main: true },
    ],
    open: true,
  },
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
    open: true,
  },
  asleep: {
    place: "draft",
    parts: [
      { ...draft("app", true), mark: "asleep", words: "Asleep" },
      { ...draft("api", true), mark: "asleep", words: "Asleep" },
    ],
    open: true,
  },
  stopped: {
    place: "draft",
    parts: [
      {
        key: "app",
        name: "app",
        mark: "stopped",
        words: "Stopped",
        changed: true,
        start: { appId: groupId, number: 32 },
      },
    ],
    open: true,
    start: { mark: "stopped", words: "Stopped", action: "Start" },
  },
  "start-refused": {
    place: "draft",
    parts: [
      {
        key: "app",
        name: "app",
        mark: "stopped",
        words: "Stopped",
        changed: true,
        start: { appId: groupId, number: 32 },
      },
    ],
    open: true,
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
      draft("app", true),
      { key: "api", name: "api", mark: "failed", words: "Didn't build", changed: true },
    ],
    open: true,
  },
  failed: {
    place: "preview",
    parts: [
      { key: "app", name: "app", mark: "failed", words: "Didn't build", changed: true },
      draft("api", true),
    ],
    open: true,
  },
} as const satisfies Record<string, OpenAppRow>;

/** A row as a signed-in viewer sees it: an address opens beside the conversation for them. */
const seen = (row: OpenAppRow): EvidenceFixture<OpenAppRow> => ({
  kind: "evidence",
  props: row,
  evidence: {
    viewer: {
      user: { id: ZeropsUserId.make("u-harness"), email: "viewer@example.test" },
      activeOrganization: {
        id: "open-app-fixture",
        name: "Acme",
        membershipId: "open-app-member",
        roleCode: "BASIC_USER",
        canCreateProjects: false,
      },
    },
  },
});

export const OPEN_APP_ROWS = Object.fromEntries(
  Object.entries(ROWS).map(([id, row]) => [id, seen(row)]),
) as Readonly<Record<keyof typeof ROWS, EvidenceFixture<OpenAppRow>>>;
