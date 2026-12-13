import { HqSourceHealth } from "@t3tools/shared/hqIntake";
import * as Schema from "effect/Schema";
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

// witness: apps/web/src/components/settings/automatedMatesSettings.logic.ts |   const why = typeof down.cause === "string" ? ` — ${HEALTH_CAUSE[down.cause]}` : ""; →   const why = down.cause !== null ? ` — ${HEALTH_CAUSE[down.cause as "unreachable"]}` : "";
it("TI-INTAKE-UNKNOWN: A source down for a cause this client does not know still decodes as down since then, keeps HQ's word, and Settings says it is down with no cause words; breaks: a new cause from HQ fails the record or shows a broken why", () => {
  const health = Schema.decodeUnknownSync(HqSourceHealth)({
    state: "down",
    since: "2026-12-13T10:00:00.000Z",
    cause: "quota-exceeded",
  });
  const down = health.state === "down" ? { since: health.since, cause: health.cause } : null;
  expect({ cause: down?.cause, line: sourceDownLine(down, () => "Dec 13, 2026") }).toEqual({
    cause: { unknown: "quota-exceeded" },
    line: "Down since Dec 13, 2026.",
  });
});
