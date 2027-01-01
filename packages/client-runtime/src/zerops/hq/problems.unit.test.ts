import { expect, it } from "vite-plus/test";

import { environmentFindings, problemSaid, problemsFix } from "./problems.ts";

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

// witness: packages/client-runtime/src/zerops/hq/problems.ts | (absent|unreadable|refused) → absent
it("HQE-ENVIRONMENT-FINDINGS: A place shows its service warnings and missing, unreadable or refused setup while jobs and releases show their own findings", () => {
  const all = [
    finding("service_stop_unverified"),
    finding("service_restart_unverified"),
    finding("service_variables_unverified"),
    finding("service_restart_unverified", { projectId: "p-2" }),
    finding("rollout_preparation_absent", { actor: "application-mate" }),
    finding("rollout_preparation_absent", { projectId: "p-2", actor: "application-mate" }),
    finding("rollout_preparation_unreadable"),
    finding("rollout_preparation_refused"),
    { ...finding("rollout_preparation_refused"), where: { appId: "a-1", tier: "stage" } },
    finding("rollout_preparation_approval"),
    finding("deploy_failed"),
    finding("deploy_refused"),
    finding("deploy_approval"),
    finding("release_setup_missing"),
  ];
  expect(environmentFindings(all, "p-1").map(({ code }) => code)).toEqual([
    "service_stop_unverified",
    "service_restart_unverified",
    "service_variables_unverified",
    "rollout_preparation_absent",
    "rollout_preparation_unreadable",
    "rollout_preparation_refused",
  ]);
  expect(environmentFindings(undefined, "p-1")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts | |deploy_landed_late →
it("HQE-LATE-DEPLOY: A place shows HQ's service warning when a deployment lands late", () => {
  const late = finding("deploy_landed_late", { what: "An earlier build of api went live late." });
  const [warning] = environmentFindings(
    [{ ...late, where: { ...late.where, operationId: "deploy:job-a" } }],
    "p-1",
  );
  expect(warning && problemSaid(warning).what).toBe(late.what);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts | service_\w+_unverified → service_(stop|start|restart|variables)_unverified
it("HQE-FINDINGS-REPLACED: Each tab shows only the current findings even after HQ misses a reading or clears the list", () => {
  const before = [finding("service_observation_unverified")];
  const after = [finding("service_start_unverified")];
  expect(environmentFindings(before, "p-1")).toEqual(before);
  expect(environmentFindings(undefined, "p-1")).toEqual([]);
  expect(environmentFindings(after, "p-1")).toEqual(after);
  expect(environmentFindings([], "p-1")).toEqual([]);
  expect(environmentFindings(after, "p-1")).toEqual(after);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts | where.projectId === projectId → where.projectId?.startsWith(projectId)
it("HQE-FINDINGS-PROJECT: A service with the same name in another project never inherits an unconfirmed restart", () => {
  const restart = finding("service_restart_unverified", { projectId: "p-10" });
  expect(environmentFindings([restart], "p-1")).toEqual([]);
  expect(environmentFindings([restart], "p-10")).toEqual([restart]);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts | ["author", "application-mate"] → ["person", "author", "application-mate"]
it("HQE-FINDINGS-FIX: The place sends only current author and application Mate work to the composer", () => {
  const people = ["person", "administrator", "hq-operator"].map((actor) =>
    finding("service_restart_unverified", { actor }),
  );
  const work = ["author", "application-mate"].map((actor) =>
    finding("rollout_preparation_absent", { actor }),
  );
  for (const snapshot of [[...people, ...work], people]) {
    const findings = environmentFindings(snapshot, "p-1");
    const fix = problemsFix(findings.filter((problem) => problemSaid(problem).asksMate));
    expect(fix?.problem.problems).toEqual(snapshot === people ? undefined : work);
  }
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
