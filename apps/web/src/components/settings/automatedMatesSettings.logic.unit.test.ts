import { HqSourceHealth } from "@t3tools/shared/hqIntake";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { readingWords, sourceReading } from "./automatedMatesSettings.logic";

const NOW = Date.parse("2026-12-20T10:00:00.000Z");
const down = (cause: string, since = "2026-12-13T10:00:00.000Z") =>
  readingWords(
    sourceReading({
      health: Schema.decodeUnknownSync(HqSourceHealth)({ state: "down", since, cause }),
    } as never),
    "24-hour",
    NOW,
  );

// witness: apps/web/src/components/settings/automatedMatesSettings.logic.ts |     "The repository's GitHub connection was removed. Connect it again under Repositories.", →     "The repository's GitHub connection was removed.",
it("TI-INTAKE-REMEDY: An issue intake down for its repository says why and what fixes it: unarchive it on GitHub, connect another repository or stop the intake, or connect it again under Repositories; breaks: Settings says the intake is down with no way to bring it back", () => {
  expect(down("repository-archived").line).toContain("Unarchive it there");
  expect(down("repository-gone").line).toContain("Connect another repository, or stop the intake");
  expect(down("disconnected").line).toContain("Connect it again under Repositories");
});

// witness: apps/web/src/components/settings/automatedMatesSettings.logic.ts | typeof down.cause === "string" ? HEALTH_CAUSE[down.cause] : "" → HEALTH_CAUSE[down.cause as "unreachable"]
it("TI-INTAKE-UNKNOWN: A source down for a cause this client does not know says since when it is down and no why; breaks: a new cause from HQ fails the record or shows a broken why", () => {
  const { label, line } = down("quota-exceeded");
  expect(label).toMatch(/^Down since Dec 13, \d\d:00$/u);
  expect(line).toBe("");
  expect(down("quota-exceeded", "2025-12-13T10:00:00.000Z").label).toContain("Dec 13, 2025");
});
