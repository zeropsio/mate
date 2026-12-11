import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { appPlaceStops, placeAddressLines } from "@t3tools/client-runtime/data";
import {
  deployedVersion,
  type GroupFlow,
  type GroupFlowStop,
} from "@t3tools/client-runtime/zerops";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { expect, it } from "vite-plus/test";

import { placeLines } from "./projects/projectCard.logic.ts";

const at = "2026-12-01T08:03:00.000Z";
const formatMoment = (moment: string | undefined, prefix = "") =>
  moment === undefined ? undefined : prefix + moment.slice(11, 16);
const activeSha = "13d1c00000000000000000000000000000000000";
const incomingSha = "e112af0000000000000000000000000000000000";
const stageId = HqEnvironmentId.make("env-sprig-stage");

// The Stage still serves the merge before while the next one builds.
const stop = {
  id: stageId,
  name: "stage",
  source: "main",
  state: "deploying",
  version: deployedVersion(incomingSha),
  activeWhileDeploying: { kind: "running", version: deployedVersion(activeSha), activatedAt: at },
  served: deployedVersion(activeSha),
  addresses: [
    {
      service: "web",
      url: "https://web-sprig-stage.example.test",
      host: "web-sprig-stage.example.test",
      ownDomain: false,
      state: "live",
      answers: "serves",
      open: true,
    },
  ],
} as const satisfies GroupFlowStop;
const groupFlow: GroupFlow = {
  groupId: "sprig",
  mates: [],
  pullRequests: [],
  main: { head: undefined, hasCode: true, notLive: 0, notLiveAtLeast: false },
  stages: [stop],
  creatingStages: [],
  production: { kind: "absent" },
  unreadStages: [],
};
const evidence = {
  environments: [
    { id: stageId, target: { kind: "zerops", projectId: ProjectId.make("sprig-stage") } },
  ],
  merged: [
    { repos: [{ repo: "web", mergedSha: incomingSha }], number: 2, mergedAt: at },
    { repos: [{ repo: "web", mergedSha: activeSha }], number: 1, mergedAt: at },
  ],
} as const;

// witness: packages/client-runtime/src/data/projections/place/placeVersion.ts | const version = stop.served; → const version = stop.activeWhileDeploying === undefined ? stop.served : undefined;
it("MN519: For one Stage still serving its previous merge while the next one builds, Places, the Overview and the project's addresses name the running merge and its one label, and Places and the Overview say the one standing the Stage standing owner gives; breaks: one surface names the building merge or commit, or words the Stage on its own", () => {
  const running = "13d1c00";
  const places = appPlaceStops(
    { groupFlow, flow: evidence, productionSince: undefined },
    () => "Stage",
  );
  // The project's addresses: the address line and the place's version line.
  const { addresses, versions } = placeAddressLines({
    places,
    mates: [],
    services: {},
    formatMoment,
  });
  expect(addresses.map(({ line }) => line[1])).toEqual([WORK_CARD_WORDS.change(1)]);
  expect(versions.map(({ label }) => label)).toEqual([running]);
  // The Overview's card line, which Places reads too.
  const [overview] = placeLines({ flow: groupFlow, addresses, versions });
  expect(overview?.addressVersion?.label).toBe(running);
  expect(overview?.words).toEqual([overview?.stageStanding?.text]);
});
