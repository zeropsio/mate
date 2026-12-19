/**
 * A turn's result beside the parts a Draft's card draws: the store a signed-in reader holds for
 * Wren, a Mate of a made-up shop, whose runs report, application detail and running builds the
 * card and the result read (`changeCardLinksOf`, `turnPartsOf`).
 */
import { automaticChangeRecords } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import type { TurnReport } from "~/components/chat/TurnReport";
import { handedChanges } from "./handed-work.fixtures";
import type { EvidenceFixture } from "./mount";
import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";
import { minutesAgo } from "./time.fixtures";

const SHOP = "shop";
const WREN = "p-wren";
const hqRevision = { kind: "hq", incarnation: "result-parts-fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;

/** Draft #5, merged a minute ago: its parts build onto the next release. */
const merged: HqChange = {
  ...automaticChangeRecords.merged,
  appId: SHOP,
  number: 5,
  title: "Add a cart",
  mateProjectId: WREN,
  repos: automaticChangeRecords.merged.repos.map((repo) => ({ ...repo, repo: SHOP })),
};

const run = (part: string, host: string, patch: Partial<HqRun>): HqRun => ({
  slot: "main",
  repo: SHOP,
  part,
  host,
  commit: null,
  state: "building",
  ...patch,
});

/** How a service of Wren's project faces the internet: its ports, and its zerops.app switch. */
interface Facing {
  readonly ports?: ReadonlyArray<{ readonly port: number; readonly scheme?: "http" }>;
  readonly subdomainAccess?: boolean;
}

/** A service of Wren's project, by its hostname. */
const service = (name: string, facing: Facing = {}) => ({
  id: `${WREN}-${name}`,
  projectId: WREN,
  name,
  status: "ACTIVE" as const,
  base: "nodejs@22",
  ...facing,
});

/** A build the platform runs on a service now, `minutes` in, past its build container. */
const building = (name: string, minutes: number) => ({
  family: "process" as const,
  id: `build-${name}`,
  revision: zeropsRevision,
  value: {
    id: `build-${name}`,
    projectId: WREN,
    serviceStackIds: [`${WREN}-${name}`],
    status: "RUNNING" as const,
    actionName: "stack.build",
    created: minutesAgo(minutes),
    appVersion: {
      id: `version-${name}`,
      status: "BUILDING" as const,
      build: { pipelineStart: minutesAgo(minutes), startDate: minutesAgo(minutes) },
    },
  },
});

function evidence(
  runs: ReadonlyArray<HqRun>,
  builds: ReadonlyArray<string>,
  facings: Readonly<Record<string, Facing>> = {},
) {
  const hosts = [...new Set([...runs.map(({ host }) => host), ...builds, "mailpit"])];
  return projectEvidence({
    apps: [projectApp(SHOP, "Shop", { projectIds: [WREN] })],
    placements: [matePlacement(SHOP, WREN, "Wren")],
    // Its zerops.app subdomain, which a service with its switch on and a web port is reached at.
    projects: [
      {
        ...zeropsProject(WREN, "Wren", ["mate"]),
        publicZone: "a001.prg1-zerops.zone",
        zeropsSubdomainHost: "a001",
      },
    ],
    commits: [
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-parts`, [
        {
          family: "mateParts",
          id: WREN,
          revision: hqRevision,
          value: { everSignedIn: {} },
        },
      ]),
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-detail:${WREN}/${SHOP}`, [
        {
          family: "hqMateDetail",
          id: WREN,
          revision: hqRevision,
          value: {
            parts: { everSignedIn: {}, runs: { at: minutesAgo(1), runs } },
            inventory: { work: null },
            health: null,
            stage: null,
          },
        },
      ]),
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-detail:${SHOP}`, [
        {
          family: "hqAppDetail",
          id: `${SHOP}/changes`,
          revision: hqRevision,
          value: { kind: "changes", value: [merged], unread: 0 },
        },
      ]),
      projectFixtureBaseline(
        `zerops:${projectFixtureOrg}:project-services:${WREN}`,
        hosts.map((name) => ({
          family: "service",
          id: `${WREN}-${name}`,
          value: service(name, facings[name]),
          revision: zeropsRevision,
        })),
      ),
      projectFixtureBaseline(
        `zerops:${projectFixtureOrg}:running`,
        builds.map((name, index) => building(name, 3 + index)),
      ),
    ],
  });
}

const NOTHING_LATER = {
  services: [],
  tasks: [],
  pages: [],
  views: [],
  files: [],
  answered: false,
};

const outcome = {
  live: [],
  landed: [],
  checks: null,
  pictures: [],
  created: ["mailpit"],
  notDone: [],
  planLeft: [],
  changes: [],
  crewTask: null,
  activity: [],
  later: NOTHING_LATER,
} satisfies Omit<ComponentProps<typeof TurnReport>["outcome"], "key" | "turnKey">;

/** A service the turn deployed: the platform builds it still. */
const deploying = (hostname: string) => ({
  hostname,
  tone: "ok" as const,
  word: "Deployed",
  url: null,
  at: minutesAgo(3),
  failure: null,
});

const PARTS = ["api", "worker", "app"] as const;

/**
 * The turn merged Draft #5 and created a mail catcher: the card under it draws the three parts
 * building onto the next release, the result only the service no card draws.
 */
export const mergedBesideCardReport: EvidenceFixture<ComponentProps<typeof TurnReport>> = {
  kind: "evidence",
  evidence: evidence(
    PARTS.map((name) => run(`${name}stage`, `${name}stage`, {})),
    PARTS.map((name) => `${name}stage`),
  ),
  props: {
    onOpenImage: () => {},
    facts: {
      mate: { projectId: WREN, groupId: SHOP },
      changes: handedChanges({
        groupId: SHOP,
        rows: [],
        ended: [merged],
        mate: { id: "wren", name: "Wren", tint: "slate", shape: "squircle" },
        userId: "dana",
        people: { ada: "Ada K." },
      }),
    },
    outcome: {
      ...outcome,
      key: "outcome:merged-beside-card",
      turnKey: "merged-beside-card",
      live: PARTS.map((name) => deploying(`${name}stage`)),
      changes: [{ number: merged.number }],
      cards: [{ number: merged.number }],
    },
  },
};

/**
 * A turn with no Draft deployed Wren's own dev services and created a mail catcher: the result's
 * tiles, one building with its meter and clock, one ready to open, the new service as one more.
 */
export const draftlessDeployReport: EvidenceFixture<ComponentProps<typeof TurnReport>> = {
  kind: "evidence",
  evidence: evidence(
    [
      run("appstage", "appdev", { slot: "dev" }),
      run("apistage", "apidev", {
        slot: "dev",
        state: "running",
        address: "https://apidev-a001-3000.prg1.zerops.app",
      }),
    ],
    ["appdev"],
  ),
  props: {
    onOpenImage: () => {},
    facts: { mate: { projectId: WREN, groupId: SHOP } },
    outcome: {
      ...outcome,
      key: "outcome:draftless-deploy",
      turnKey: "draftless-deploy",
      live: [
        deploying("appdev"),
        { ...deploying("apidev"), url: "https://apidev-a001-3000.prg1.zerops.app" },
      ],
    },
  },
};

/**
 * Wren's stage halves as they face the internet: the app serves the public at its zerops.app
 * address, the api serves HTTP inside the project with its switch off, the worker serves no HTTP.
 */
const STAGE_FACINGS: Readonly<Record<string, Facing>> = {
  appstage: { ports: [{ port: 3000, scheme: "http" }], subdomainAccess: true },
  apistage: { ports: [{ port: 3000, scheme: "http" }], subdomainAccess: false },
};

const APP_ADDRESS = "https://appstage-a001-3000.prg1.zerops.app";

/** The turn merged Draft #5 and its builds ended, the app's address `reported` or not yet. */
function mergedBuilt(
  key: string,
  reported: boolean,
): EvidenceFixture<ComponentProps<typeof TurnReport>> {
  return {
    ...mergedBesideCardReport,
    evidence: evidence(
      PARTS.map((name) =>
        run(`${name}stage`, `${name}stage`, {
          state: "running",
          ...(name === "app" && reported ? { address: APP_ADDRESS } : {}),
        }),
      ),
      [],
      STAGE_FACINGS,
    ),
    props: {
      ...mergedBesideCardReport.props,
      outcome: { ...mergedBesideCardReport.props.outcome, key: `outcome:${key}`, turnKey: key },
    },
  };
}

/**
 * Its builds ended: the card's internal worker and api say they run, with no address line, and
 * the public app opens at its address, saying it runs.
 */
export const mergedBuiltReport = mergedBuilt("merged-built", true);

/** Its builds ended before zcp reported the public app's address: the app alone says it has none yet. */
export const mergedBuiltAwaitingReport = mergedBuilt("merged-built-awaiting", false);
