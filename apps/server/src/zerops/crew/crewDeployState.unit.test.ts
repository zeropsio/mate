import { expect, it } from "vite-plus/test";

import { deployStateOf } from "./crewDeployState.ts";

// witness: apps/server/src/zerops/crew/crewDeployState.ts | return unread ? "unknown" : "settled"; → return "settled";
it("CM34: A crew host's deploy still runs while a platform process touching its service by id or by name has not ended; an ended or failed one settles it, and a process without a status is unknown, never settled", () => {
  const service = { host: "appdev", serviceId: "svc-app" };
  const state = (processes: ReadonlyArray<unknown>) => deployStateOf(processes, service);
  expect(state([{ serviceStackId: "svc-other", status: "RUNNING" }])).toBe("settled");
  expect(state([{ serviceStackId: "svc-app", status: "RUNNING" }])).toBe("running");
  expect(state([{ serviceStacks: [{ id: "svc-app" }], status: "PENDING" }])).toBe("running");
  expect(state([{ serviceStackId: "svc-app", status: "FINISHED" }])).toBe("settled");
  expect(state([{ serviceStackName: "appdev", status: "FAILED" }])).toBe("settled");
  expect(state([{ serviceStacks: [{ name: "appdev" }], status: "RUNNING" }])).toBe("running");
  expect(state([{ serviceStackId: "svc-app" }])).toBe("unknown");
});

// witness: apps/server/src/zerops/crew/crewDeployState.ts | if (status === undefined || !processEnded(status)) unread = true; → if (status === undefined) unread = true;
it("CM-UNKNOWNWORD: A process word this build does not know (CANCELLED is a version's word, not a process's) leaves a crew host's deploy unknown, neither running nor settled, and a running process beside it still runs; breaks: an unknown word read as an end lets the host's copies thaw under a deploy", () => {
  const service = { host: "appdev", serviceId: "svc-app" };
  const state = (processes: ReadonlyArray<unknown>) => deployStateOf(processes, service);
  expect(state([{ serviceStackId: "svc-app", status: "CANCELLED" }])).toBe("unknown");
  expect(state([{ serviceStackId: "svc-app", status: "PAUSED" }])).toBe("unknown");
  expect(state([{ serviceStackId: "svc-app", status: "CANCELED" }])).toBe("settled");
  expect(
    state([
      { serviceStackId: "svc-app", status: "PAUSED" },
      { serviceStackName: "appdev", status: "RUNNING" },
    ]),
  ).toBe("running");
});
