import { expect, it } from "vite-plus/test";

import { sourceDownLine } from "./automatedMatesSettings.logic";

// witness: apps/web/src/components/settings/automatedMatesSettings.logic.ts |     "the repository's GitHub connection was removed. Connect it again under Repositories", →     "the repository's GitHub connection was removed",
it("TI-INTAKE-REMEDY: An issue intake down for its repository says why and what fixes it: unarchive it on GitHub, connect another repository or stop the intake, or connect it again under Repositories; breaks: Settings says the intake is down with no way to bring it back", () => {
  const day = () => "Dec 13, 2026";
  const line = (cause: "repository-archived" | "repository-gone" | "disconnected") =>
    sourceDownLine({ since: "2026-12-13T10:00:00.000Z", cause }, day);
  expect([
    line("repository-archived")?.includes("Unarchive it there"),
    line("repository-gone")?.includes("Connect another repository, or stop the intake"),
    line("disconnected")?.includes("Connect it again under Repositories"),
  ]).toEqual([true, true, true]);
});
