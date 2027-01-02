/**
 * A project's Automation as one row in the menu, in the situations of its drawing: Kettle's Mates
 * people talk to (none, one, two), then its automated Mates and its sources as HQ's navigation
 * says them (`automationEvidence`), under a neighbour project with one Mate.
 */
import type { EvidenceFixture, FlowEvidence } from "./mount";
import {
  automatedBirth,
  automationEvidence,
  type AutomationSituation,
} from "./project-automation.fixtures";
import { overviewMateActivity } from "./project-home.fixtures";
import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";
import { minutesAgo } from "./time.fixtures";

export const AUTOMATION_APP = "kettle";
const NEIGHBOUR = "sprig";

export interface AutomationSample {
  readonly situation: AutomationSituation;
  /** The project's name. */
  readonly name?: string;
  /** The Mates people talk to in it. */
  readonly people?: ReadonlyArray<string>;
  /** Kit's task waits for a person's answer. */
  readonly asks?: true;
}

const personId = (name: string) => `${AUTOMATION_APP}-${name.toLowerCase()}`;

/** What each Mate people talk to last said. */
const SAID: Readonly<Record<string, string>> = {
  Amos: "The preview is ready.",
  Bea: "Checkout is faster.",
  Wren: "Stock counts are live.",
};

type Commit = ReturnType<typeof projectFixtureBaseline>;

/** HQ's Mates and their attention as one answer each: every Mate's rows under one baseline. */
function oneAnswer(commits: ReadonlyArray<Commit>): ReadonlyArray<Commit> {
  const scopes = new Map<Commit["scope"], Array<Commit["rows"][number]>>();
  for (const commit of commits)
    scopes.set(commit.scope, [...(scopes.get(commit.scope) ?? []), ...commit.rows]);
  return [...scopes].map(([scope, rows]) => projectFixtureBaseline(scope, rows));
}

/** The account's records for a sample: Sprig with Wren, and Kettle in its situation. */
export function automationSampleEvidence(sample: AutomationSample): FlowEvidence {
  const people = sample.people ?? ["Amos"];
  const automation = automationEvidence(sample.situation, AUTOMATION_APP, matePlacement);
  const placements = automation.placements.map((placement) =>
    sample.asks === true && placement.mate.task != null && placement.projectId === "kettle-kit"
      ? {
          ...placement,
          mate: {
            ...placement.mate,
            task: {
              ...placement.mate.task,
              waiting: true as const,
              askedAt: minutesAgo(25),
              putBy: "studio-viewer",
            },
          },
        }
      : placement,
  );
  return projectEvidence({
    roleCode: automation.member ? "READ_WRITE" : "OWNER",
    apps: [
      projectApp(NEIGHBOUR, "Sprig", { projectIds: ["sprig-wren"] }),
      projectApp(AUTOMATION_APP, sample.name ?? "Kettle", {
        births: automation.coming.map((each) => automatedBirth(...each)),
        projectIds: [...people.map(personId), ...automation.mates.map((each) => each.projectId)],
        intake: automation.intake,
      }),
    ],
    placements: [
      matePlacement(NEIGHBOUR, "sprig-wren", "Wren"),
      ...people.map((name) => matePlacement(AUTOMATION_APP, personId(name), name)),
      ...placements,
    ],
    projects: [
      zeropsProject("sprig-wren", "Wren", ["mate"]),
      ...people.map((name) => zeropsProject(personId(name), name, ["mate"])),
      ...automation.mates.map((each) => zeropsProject(each.projectId, each.name, ["mate"])),
    ],
    commits: [
      ...automation.commits,
      // Kit's question waits on the reader, who put its task on the Board: Needs you holds it.
      ...(sample.asks === true
        ? [
            projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-parts`, [
              {
                family: "mateParts",
                id: "kettle-kit",
                revision: { kind: "hq", incarnation: "fixture", revision: 1 },
                value: {
                  everSignedIn: {},
                  waitsOnViewer: true,
                  waits: [
                    { kind: "mate", key: "kettle-kit-main", need: "input", mate: "kettle-kit" },
                  ],
                },
              },
            ]),
          ]
        : []),
      ...oneAnswer([
        ...overviewMateActivity("sprig-wren", "Count the stock", SAID.Wren ?? null, 180),
        ...people.flatMap((name, at) =>
          overviewMateActivity(
            personId(name),
            "Look at checkout",
            SAID[name] ?? null,
            20 + at * 40,
          ),
        ),
        ...automation.mates.flatMap((each) =>
          overviewMateActivity(
            each.projectId,
            each.task?.title ?? null,
            null,
            each.minutes,
            undefined,
            // Kit asks its question of the reader, who put its task on the Board.
            sample.asks === true && each.projectId === "kettle-kit"
              ? "Should the total include the delivery fee?"
              : undefined,
            sample.asks === true ? undefined : each.working,
          ),
        ),
      ]),
    ],
  });
}

/** Kettle's Automation in the menu, the Automation page open beside it where `page` says. */
function sample(facts: AutomationSample, page = false): EvidenceFixture<Record<string, never>> {
  return {
    kind: "evidence",
    props: {},
    // The app's own route of a project's pages, whose match the menu reads for the page open.
    route: page
      ? {
          path: "/_chat/group/$groupId/settings",
          entry: `/_chat/group/${AUTOMATION_APP}/settings?tab=automation`,
        }
      : { path: "/zerops", entry: "/zerops" },
    evidence: automationSampleEvidence(facts),
  };
}

const TWO = ["Amos", "Bea"];

export const menuAutomationFixtures = {
  running: sample({ situation: "running" }),
  none: sample({ situation: "none" }),
  partly: sample({ situation: "partly" }),
  nokey: sample({ situation: "nokey" }),
  budget: sample({ situation: "budget" }),
  nomates: sample({ situation: "nomates" }),
  asks: sample({ situation: "running", asks: true }),
  idle: sample({ situation: "idle" }),
  nowork: sample({ situation: "nowork" }),
  member: sample({ situation: "member" }),
  selected: sample({ situation: "running" }, true),
  folded: sample({ situation: "running", people: TWO }),
  "folded-asks": sample({ situation: "running", people: TWO, asks: true }),
  only: sample({ situation: "running", people: [] }),
  long: sample({
    situation: "budget",
    name: "Greenhouse plant shop with weekly deliveries across the region",
  }),
};
