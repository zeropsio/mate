import {
  overviewStandingLiterals,
  taskStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import type { BoardPage } from "~/components/zerops/projectAutomation/BoardPage";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./project-board.states";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";

export type ProjectBoardProps = ComponentProps<typeof BoardPage>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

const appId = "postcards";
const appName = "Postcards";
const detailScope = `hq:${projectFixtureOrg}:hq-app-detail:${appId}`;
const automation = { projectId: "pax", name: "Pax", owner: null };
const { author, colleague, readers, mates, merger, stuck, empty, legend } =
  overviewStandingLiterals;
const [, visibleToColleague] = colleague;
function board(
  viewerId: string,
  changes: ReadonlyArray<HqChange> | undefined,
  {
    automated = false,
    commits = [],
  }: {
    readonly automated?: boolean;
    readonly commits?: ReadonlyArray<Commit>;
  } = {},
): EvidenceFixture<ProjectBoardProps> {
  const members = automated ? [...mates, automation] : mates;
  return {
    kind: "evidence",
    props: { groupId: appId, task: null, onTask: () => {} },
    route: { path: "/group/$groupId/board", entry: "/group/postcards/board" },
    evidence: projectEvidence({
      viewerId,
      roleCode: "BASIC_USER",
      apps: [projectApp(appId, appName, { projectIds: members.map(({ projectId }) => projectId) })],
      placements: members.map(({ projectId, name, owner }) => {
        const placement = matePlacement(appId, projectId, `${appName} - ${name}`, {
          mine: owner === viewerId,
          entry: owner === viewerId ? "operates" : "read_only",
        });
        return owner === null
          ? { ...placement, mate: { ...placement.mate, automated: true } }
          : placement;
      }),
      projects: members.map(({ projectId, name }) =>
        zeropsProject(projectId, `${appName} - ${name}`, ["mate"]),
      ),
      commits: [
        ...(changes === undefined
          ? []
          : [projectDetail(appId, [{ kind: "changes", value: changes }])]),
        ...commits,
      ],
    }),
  };
}

const detailRefused: Commit = {
  kind: "stream",
  key: detailScope,
  now: 0,
  event: {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "authoritative-denial", message: "HQ refused the changes read." },
  },
};
const detailReading: Commit = {
  kind: "stream",
  key: detailScope,
  now: 0,
  event: { kind: "demand", demanded: true },
};

export const projectBoardFixtures = {
  "O-author": board("dana", author),
  "O-colleague": board("lee", [visibleToColleague]),
  "O-mateweb": board("dana", readers.author),
  "O-mateweb-bex": board("sam", readers.conflictAuthor),
  "O-mateweb-other": board("lee", readers.colleague),
  "O-merger": board("ada", merger),
  "O-automated": board("ada", [taskStandingLiterals.mergeableMerger], { automated: true }),
  "O-stuck": board("lee", stuck),
  "O-empty": board("lee", empty),
  "O-legend": board("dana", legend),
  "tea-asked": board("ada", merger),
  "tea-reading": board("ada", undefined, { commits: [detailReading] }),
  "changes-unread": board("lee", undefined),
  "changes-refused": board("lee", [visibleToColleague], { commits: [detailRefused] }),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<ProjectBoardProps>>;
