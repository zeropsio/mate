import { expect, it } from "vite-plus/test";

import { releaseJobsOf, releaseMeter, releaseStepFacts } from "./releaseSteps.ts";

const job = (
  kind: "deploy" | "delta",
  service: string | null,
  state:
    | "queued"
    | "submitting"
    | "building"
    | "live"
    | "failed"
    | "refused"
    | "skipped"
    | "unresolved"
    | "superseded",
  ref = "v0.4.2",
  more: { readonly services?: ReadonlyArray<string>; readonly reason?: string } = {},
) => ({
  kind,
  service,
  state,
  cause: "release" as const,
  ref,
  at: "2026-12-06T16:38:00Z",
  endedAt: state === "live" || state === "failed" ? "2026-12-06T16:39:44Z" : null,
  ...more,
});

// witness: packages/client-runtime/src/zerops/work/releaseSteps.ts | (job) => job.cause === "release" && job.ref === tag && !NOT_RUN.has(job.state), → (job) => job.cause === "release" && job.ref === tag,
it("WSA127: A release's steps are a creation per service it creates, a deploy per service in its plan's order, each as that release's newest job of it stands, then production answering; jobs never run and another release's jobs stand nowhere; breaks: a superseded deploy or an older release's job shows as this release's step", () => {
  const jobs = releaseJobsOf(
    [
      job("deploy", "api", "failed", "v0.4.2", { reason: "Health check: no answer after 60 s" }),
      job("deploy", "search", "skipped"),
      job("deploy", "web", "live"),
      job("delta", null, "live", "v0.4.2", { services: ["cache"] }),
      job("deploy", "web", "building", "v0.4.1"),
    ],
    "v0.4.2",
  );
  const steps = releaseStepFacts({
    jobs,
    planned: { creates: [], deploys: ["web", "api", "worker"] },
    live: false,
    host: "plantshop.example",
  });
  expect(steps.map((step) => (step.kind === "live" ? "live" : `${step.id}:${step.state}`))).toEqual(
    ["create cache:done", "deploy web:done", "deploy api:failed", "deploy worker:queued", "live"],
  );
  expect(steps.find((step) => step.id === "deploy api")).toMatchObject({
    reason: "Health check: no answer after 60 s",
  });
});

// witness: packages/client-runtime/src/zerops/work/releaseSteps.ts | done: 1 + own.filter((step) => step.state === "done").length, → done: own.filter((step) => step.state === "done").length,
it("WSA128: A release on its way is measured by its press and each step before production answers, done of all, and not at all before it has a step of its own; breaks: the pill, the release's line and its sheet count its progress differently", () => {
  const steps = releaseStepFacts({
    jobs: [job("deploy", "api", "building"), job("deploy", "web", "live")],
    live: false,
  });
  expect(releaseMeter(steps)).toEqual({ done: 2, total: 3 });
  expect(releaseMeter(releaseStepFacts({ jobs: [], live: false }))).toBeNull();
});
