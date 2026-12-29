import { expect, it } from "vite-plus/test";

import { environmentFindings, problemSaid } from "./problems.ts";

const finding = (
  code: string,
  { projectId = "p-1", what = "HQ's sentence.", action = "HQ's step.", actor = "person" } = {},
) => ({
  code,
  what,
  where: { appId: "a-1", projectId, service: "api" },
  rule: { source: "hq" as const, code },
  next: { actor, action },
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts | |rollout_preparation_absent →
it("HQE-ENVIRONMENT-FINDINGS: An environment's page shows each finding HQ has about its services, whichever act it was, and that the setup files have no setup for it, and leaves another environment's, a deploy's and a release's to their own place; breaks: a service runs on without its new variable or a Stage nothing is deployed to, and the page says nothing", () => {
  const all = [
    finding("service_stop_unverified"),
    finding("service_restart_unverified"),
    finding("service_variables_unverified"),
    finding("service_restart_unverified", { projectId: "p-2" }),
    finding("rollout_preparation_absent", { actor: "application-mate" }),
    finding("rollout_preparation_absent", { projectId: "p-2", actor: "application-mate" }),
    finding("rollout_preparation_approval"),
    finding("deploy_failed"),
    finding("release_setup_missing"),
  ];
  expect(environmentFindings(all, "p-1").map(({ code }) => code)).toEqual([
    "service_stop_unverified",
    "service_restart_unverified",
    "service_variables_unverified",
    "rollout_preparation_absent",
  ]);
  expect(environmentFindings(undefined, "p-1")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts |     what: (s) => `${s} may still run: its stop isn't confirmed.`, →     what: () => "Stop not confirmed",
it("HQE-FINDING-SAID: A finding about a service says which service and what the person does: a failed restart in HQ's own sentence, which names the variables, a stop in the product's; breaks: the person reads that something failed and not what to press", () => {
  const restart = problemSaid(
    finding("service_restart_unverified", {
      what: "api still runs without GREETING: it was not restarted (Zerops refused it).",
      action: "Restart api in the Platform and it starts with GREETING.",
    }),
  );
  const stop = problemSaid(finding("service_stop_unverified"));
  expect([restart.what, restart.next, stop.what, stop.next]).toEqual([
    "api still runs without GREETING: it was not restarted (Zerops refused it).",
    "Next, for you: Restart api in the Platform and it starts with GREETING.",
    "api may still run: its stop isn't confirmed.",
    "Look at the service in the Platform, and stop it there if it still runs.",
  ]);
});
