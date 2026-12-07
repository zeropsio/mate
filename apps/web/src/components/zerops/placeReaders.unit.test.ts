import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import {
  appAddresses,
  appPlaceStops,
  deployedVersion,
  type GroupFlow,
  type GroupFlowStop,
} from "@t3tools/client-runtime/zerops";
import { placeVersionLines } from "@t3tools/client-runtime/zerops/placeVersion";
import { expect, it } from "vite-plus/test";

import { settingsPlaceRow } from "../settingsNext/places/places.logic.ts";
import { placeLines } from "./projects/projectCard.logic.ts";
import { projectPlacesFacts } from "./projectPlacesFacts.logic.ts";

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
  addresses: [
    {
      service: "web",
      url: "https://web-sprig-stage.example.test",
      host: "web-sprig-stage.example.test",
      ownDomain: false,
      state: "live",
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
  nextStep: { kind: "none", text: "", verb: undefined, target: undefined },
};
const evidence = {
  environments: [
    { id: stageId, target: { kind: "zerops", projectId: ProjectId.make("sprig-stage") } },
  ],
  merged: [
    { kind: "code", title: "Next merge", mergeCommitSha: incomingSha, mergedAt: at },
    { kind: "code", title: "Show notes by tag", mergeCommitSha: activeSha, mergedAt: at },
  ],
} as const;

// witness: apps/web/src/components/zerops/projectPlacesFacts.logic.ts | runs: placeVersion(stop, { role: "stage" })?.label, → runs: stop.version?.label,
it("MN519: For one Stage still serving its previous merge while the next one builds, the popover, Places, the Overview and Sites write the running version's one label, and Places and the Overview say the one standing the Stage standing owner gives; breaks: one surface names the building commit or words the Stage on its own", () => {
  const running = "13d1c00";
  const places = appPlaceStops(
    { groupFlow, flow: evidence, productionSince: undefined },
    () => "Stage",
  );
  // Sites: the address line and the place's version line.
  const addresses = appAddresses({ places, mates: [], services: {}, formatMoment });
  const versions = placeVersionLines(places, formatMoment);
  expect(addresses.map(({ line }) => line[2])).toEqual([running]);
  expect(versions.map(({ label }) => label)).toEqual([running]);
  // The Overview's card line, which Places reads too.
  const [overview] = placeLines({ flow: groupFlow, addresses, versions });
  expect(overview?.addressVersion?.label).toBe(running);
  const places_ = settingsPlaceRow(overview!, {
    projectId: "sprig-stage",
    standing: overview?.stageStanding,
  });
  expect(places_.version).toBe(running);
  expect(places_.text).toBe(overview?.stageStanding?.text);
  expect(overview?.words).toEqual([overview?.stageStanding?.text]);
  // The project popover's chip.
  const popover = projectPlacesFacts({
    groupFlow,
    flow: undefined,
    addresses,
    productionChip: undefined,
    stageChips: new Map(),
    down: new Map(),
    work: { rows: new Map() },
    own: () => true,
  });
  expect(popover?.stages.map(({ runs }) => runs)).toEqual([running]);
});
