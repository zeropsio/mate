/**
 * Each record's places as `placeRows` answers them: made-up projects of two organizations (one
 * holding Kanboard, Mate Web, xyz, Nursery Demo, Mosaic, Wiki; the other p2-red, p2-team,
 * p2-empty), written as the answer's own type. Flows import these; none computes a row.
 */
import type {
  PlaceRowRead,
  PlaceRowsRead,
  PlaceStateWord,
} from "@t3tools/client-runtime/data/projections/place";

const LIVE: PlaceStateWord = { word: "Live", tone: "success", moving: false };
const RUNNING: PlaceStateWord = { word: "Running", tone: "success", moving: false };

const row = (
  fields: Partial<PlaceRowRead> & Pick<PlaceRowRead, "id" | "kind" | "name">,
): PlaceRowRead => ({
  state: undefined,
  version: undefined,
  when: undefined,
  why: undefined,
  cause: undefined,
  raw: undefined,
  addresses: [],
  addressCount: 0,
  noAddress: undefined,
  unmarkedDoor: undefined,
  git: undefined,
  page: undefined,
  projectId: undefined,
  action: undefined,
  ...fields,
});

const site = (host: string) => ({ host, url: `https://${host}` });

const DEV_ROW: PlaceRowRead = row({ id: "dev", kind: "dev", name: "Dev" });

const NO_STAGE = row({
  id: "stage",
  kind: "stage",
  name: "Stage",
  state: { word: "No Stage", tone: "neutral", moving: false },
  why: "A copy of Production to try changes on before they go live",
  noStage: true,
});

const NOT_LIVE = row({
  id: "production",
  kind: "production",
  name: "Production",
  state: { word: "Not live yet", tone: "neutral", moving: false },
});

const rows = (...placeRows: ReadonlyArray<PlaceRowRead>): PlaceRowsRead => ({
  read: "known",
  rows: [...placeRows, DEV_ROW],
  failed: placeRows.some(({ state }) => state?.tone === "danger"),
});

/** p2-red's deploy error, as Zerops gave it for both places. */
const REFUSED =
  'Get "http://127.0.0.1:3000/": dial tcp 127.0.0.1:3000: connect: connection refused';

/** A place Zerops hides from the reader. */
const hidden = (kind: "stage" | "production", fields: Partial<PlaceRowRead>) =>
  row({
    id: `bakery-${kind}`,
    kind,
    name: kind === "stage" ? "Stage" : "Production",
    state: { word: "No access", tone: "neutral", moving: false },
    ...fields,
  });
const ASKS_FAILED = {
  cause: "HQ did not answer",
  action: { kind: "read-asks", label: "Try again", offered: true },
} as const;

export const placeRowsFixtures = {
  hidden: rows(
    hidden("production", {
      why: "Dana said not now on Dec 30",
      action: {
        kind: "askRead",
        environmentId: "bakery-production",
        label: "Ask again",
        offered: true,
      },
    }),
    hidden("stage", { why: "Asked on Dec 30, an Owner or Admin answers" }),
  ),
  hiddenFailed: rows(hidden("production", ASKS_FAILED), hidden("stage", ASKS_FAILED)),
  shopdoor: rows(
    row({
      id: "shopdoor-production",
      kind: "production",
      name: "Production",
      state: LIVE,
      version: "v1.4.0",
      when: "2026-12-14T16:05:00Z",
      addresses: [site("api-965d-3000.prg1.zerops.app")],
      addressCount: 2,
      unmarkedDoor: { said: "Several parts answer: api, app" },
      action: { kind: "askFrontDoor", label: "Ask Nova to pick the front door", offered: true },
      page: "shopdoor-production",
    }),
    row({
      id: "shopdoor-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2026-12-14T15:40:00Z",
      addresses: [site("admin-93ad-3000.prg1.zerops.app")],
      addressCount: 2,
      unmarkedDoor: { said: "The front door, app, isn't public here", publish: "Publish it" },
      page: "shopdoor-stage",
    }),
  ),
  kanboard: rows(
    row({
      id: "kanboard-production",
      kind: "production",
      name: "Production",
      state: LIVE,
      version: "v0.1.0",
      when: "2026-12-02T10:12:00Z",
      addresses: [site("kanboard-84d8-4001.prg1.zerops.app")],
      addressCount: 1,
      page: "kanboard-production",
    }),
    row({
      id: "kanboard-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2026-12-02T09:40:00Z",
      addresses: [site("kanboard-7f49-4001.prg1.zerops.app")],
      addressCount: 1,
      page: "kanboard-stage",
    }),
  ),
  mateweb: rows(
    row({
      id: "production",
      kind: "production",
      name: "Production",
      state: { word: "Outside Mate", tone: "neutral", moving: false },
      why: "Mate puts nothing live here",
      addresses: [site("mate.zerops.io")],
      addressCount: 1,
    }),
    NO_STAGE,
  ),
  xyz: rows(
    row({
      id: "xyz-production",
      kind: "production",
      name: "Production",
      state: { word: "Release failed", tone: "danger", moving: false },
      version: "v1.0.7",
      when: "2026-11-07T14:20:00Z",
      cause: "Production couldn't deploy v1.0.7",
      addresses: [site("app-44f8-3000.prg1.zerops.app")],
      addressCount: 1,
      page: "xyz-production",
    }),
    row({
      id: "xyz-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2026-11-25T08:05:00Z",
      addresses: [site("app-4c20-3000.prg1.zerops.app")],
      addressCount: 1,
      page: "xyz-stage",
    }),
  ),
  nursery: rows(
    row({
      id: "nursery-production",
      kind: "production",
      name: "Production",
      state: LIVE,
      version: "v0.1.4",
      when: "2025-10-19T16:00:00Z",
      addresses: [site("shop.example")],
      addressCount: 2,
      page: "nursery-production",
    }),
    row({
      id: "nursery-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2025-10-20T09:00:00Z",
      addresses: [site("app-616b-3000.prg1.zerops.app")],
      addressCount: 1,
      page: "nursery-stage",
    }),
  ),
  wiki: rows(
    row({
      id: "wiki-production",
      kind: "production",
      name: "Production",
      state: { word: "No access", tone: "neutral", moving: false },
      action: {
        kind: "askRead",
        label: "Ask for read access",
        offered: true,
        environmentId: "wiki-production",
      },
    }),
    row({
      id: "wiki-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2025-09-25T12:00:00Z",
      why: "Runs what is merged",
      addresses: [site("grafana-36a5-3000.prg1.zerops.app")],
      addressCount: 3,
      page: "wiki-stage",
    }),
  ),
  p2red: rows(
    row({
      id: "p2red-production",
      kind: "production",
      name: "Production",
      state: { word: "Release failed", tone: "danger", moving: false },
      cause: "The app didn't answer on port 3000",
      raw: REFUSED,
      noAddress: "No public address yet",
      page: "p2red-production",
    }),
    row({
      id: "p2red-stage",
      kind: "stage",
      name: "Stage",
      state: { word: "Deploy failed", tone: "danger", moving: false },
      cause: "The app didn't answer on port 3000",
      raw: REFUSED,
      noAddress: "No public address yet",
      page: "p2red-stage",
    }),
  ),
  p2team: rows(
    row({
      id: "p2team-production",
      kind: "production",
      name: "Production",
      state: LIVE,
      version: "v0.1.1",
      when: "2026-12-04T11:30:00Z",
      addresses: [site("p2-team.example.com")],
      addressCount: 3,
      page: "p2team-production",
    }),
    row({
      id: "p2team-stage",
      kind: "stage",
      name: "Stage",
      state: { word: "Pushed", tone: "success", moving: false },
      git: {
        branch: "p2-stage",
        line: "Delivers to the p2-stage branch · not on Zerops: its host runs it",
      },
    }),
  ),
  p2empty: rows(NOT_LIVE, NO_STAGE),
  // A sample project whose Put live stopped at its deploy key after production was placed.
  teashop: rows(
    row({
      id: "teashop-production",
      kind: "production",
      name: "Production",
      state: { word: "Not released yet", tone: "neutral", moving: false },
      page: "teashop-production",
    }),
    NO_STAGE,
  ),
  mosaic: rows(NOT_LIVE, NO_STAGE),
} satisfies Readonly<Record<string, PlaceRowsRead>>;

export type PlaceRowsRecord = keyof typeof placeRowsFixtures;
