/**
 * Each record's places as `placeRows` answers them: the projects production showed on 2026-12-09
 * (Mate s.r.o.: Kanboard, Mate Web, xyz, Nebius Demo, Noibit, ZIT; KRLS: p2-red, p2-team, p2-empty),
 * rewritten as the answer's own type. Flows import these; none computes a row.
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
  change: undefined,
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

/** Dev's row: its line is Dev's work's (`devWork`). */
export const DEV_ROW: PlaceRowRead = row({ id: "dev", kind: "dev", name: "Dev" });

const NO_STAGE = row({
  id: "stage",
  kind: "stage",
  name: "Stage",
  state: { word: "No Stage", tone: "neutral", moving: false },
  why: "A copy of Production to try changes on before they go live",
  action: { kind: "addStage", label: "Add a Stage…", offered: true },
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

export const placeRowsFixtures = {
  shopdoor: rows(
    row({
      id: "shopdoor-production",
      kind: "production",
      name: "Production",
      state: LIVE,
      version: "v1.4.0",
      when: "2026-12-14T16:05:00Z",
      addresses: [site("api-41c2-3000.prg1.zerops.app")],
      addressCount: 2,
      unmarkedDoor: { said: "Several parts answer: api, app", publish: false },
      action: { kind: "askFrontDoor", label: "Ask Nova to pick the front door", offered: true },
      page: "shopdoor-production",
    }),
    row({
      id: "shopdoor-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2026-12-14T15:40:00Z",
      addresses: [site("admin-41c1-3000.prg1.zerops.app")],
      addressCount: 2,
      unmarkedDoor: { said: "The front door, app, isn't public here", publish: true },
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
      change: { titles: ["Build a simple Bun Kanban board"], more: 0 },
      when: "2026-12-02T10:12:00Z",
      addresses: [site("kanboard-3d97-4001.prg1.zerops.app")],
      addressCount: 1,
      page: "kanboard-production",
    }),
    row({
      id: "kanboard-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      change: { titles: ["Build a simple Bun Kanban board"], more: 0 },
      when: "2026-12-02T09:40:00Z",
      addresses: [site("kanboard-3d96-4001.prg1.zerops.app")],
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
      addresses: [site("app-2ffd-3000.prg1.zerops.app")],
      addressCount: 1,
      page: "xyz-production",
    }),
    row({
      id: "xyz-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      change: { titles: ["add sitemap.xml"], more: 0 },
      when: "2026-11-25T08:05:00Z",
      addresses: [site("app-30bb-3000.prg1.zerops.app")],
      addressCount: 1,
      page: "xyz-stage",
    }),
  ),
  nebius: rows(
    row({
      id: "nebius-production",
      kind: "production",
      name: "Production",
      state: LIVE,
      version: "v0.1.4",
      change: {
        titles: [
          "List the plant care tips under each product, with a picture of the grown plant",
          "Let shoppers save a basket for later and find it again from the menu",
          "Show opening hours on the shop page",
        ],
        more: 7,
      },
      when: "2025-10-19T16:00:00Z",
      addresses: [site("nbsmate.xyz")],
      addressCount: 2,
      page: "nebius-production",
    }),
    row({
      id: "nebius-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      change: { titles: ["Show the current year in the footer's copyright line"], more: 0 },
      when: "2025-10-20T09:00:00Z",
      addresses: [site("app-3847-3000.prg1.zerops.app")],
      addressCount: 1,
      page: "nebius-stage",
    }),
  ),
  zit: rows(
    row({
      id: "zit-production",
      kind: "production",
      name: "Production",
      state: { word: "No access", tone: "neutral", moving: false },
      why: "You have no access to it",
      action: {
        kind: "askRead",
        label: "Ask for read access",
        offered: true,
        environmentId: "zit-production",
      },
    }),
    row({
      id: "zit-stage",
      kind: "stage",
      name: "Stage",
      state: RUNNING,
      when: "2025-09-25T12:00:00Z",
      why: "Runs what is merged",
      addresses: [site("grafana-2ff2-3000.prg1.zerops.app")],
      addressCount: 3,
      page: "zit-stage",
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
      change: {
        titles: ["Add the Contact page", "Add the Pricing page", "Add the Team page"],
        more: 0,
      },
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
  // A sample project whose Put it live stopped at its deploy key after production was placed.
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
  noibit: rows(NOT_LIVE, NO_STAGE),
} satisfies Readonly<Record<string, PlaceRowsRead>>;

export type PlaceRowsRecord = keyof typeof placeRowsFixtures;

/** Moments as the reader's clock shows them, fixed so the flows read the same each run. */
export const placeRowsWhen = (at: string | undefined, prefix = ""): string | undefined =>
  at === undefined ? undefined : `${prefix}${at.slice(0, 10)}`;
