import { expect, it } from "vite-plus/test";
import type { BackgroundJob } from "~/zerops/runSteps/steps";
import { jobsListStands } from "./backgroundLine.logic";

const job = (key: string, state: BackgroundJob["state"]): BackgroundJob => ({
  key,
  title: key,
  state,
  startedAt: "2026-12-09T10:00:00.000Z",
  endedAt: state === "running" ? null : "2026-12-09T10:02:00.000Z",
  report: null,
});

// witness: apps/web/src/components/chat/backgroundLine.logic.ts |     (row.jobs?.some((job) => job.state === "running") ?? false) || →     (row.jobs?.some((job) => job.state === "failed") ?? false) ||
it("CS35: A turn's background jobs stand as a list on its card folded to its line while one of them runs or a failure of theirs stands, and never on its card opened, whose commands say them; breaks: a job running after the turn is said nowhere once its card folds, or twice once it is opened", () => {
  const running = { jobs: [job("checks", "running"), job("home", "done")], failed: 0 };
  const ended = { jobs: [job("checks", "done"), job("home", "done")], failed: 0 };
  const failed = { jobs: [job("checks", "done"), job("image", "failed")], failed: 1 };
  expect(jobsListStands(running, "folded")).toBe(true);
  expect(jobsListStands(running, "open")).toBe(false);
  expect(jobsListStands(ended, "folded")).toBe(false);
  expect(jobsListStands(failed, "folded")).toBe(true);
  expect(jobsListStands({ ...failed, quiet: true }, "folded")).toBe(false);
});
