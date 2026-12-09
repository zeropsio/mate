/**
 * Whether a task source is down, from HQ's health of its last delivery attempt (`SourceHealth`):
 * a GitHub issue source's (`intake.health`) or a Discord channel's (`DiscordChannelView.health`).
 *
 * @module data/projections/project/sourceDown
 */
import type { HqSourceHealth } from "@t3tools/shared/hqIntake";

import type { SourceDown } from "./index.ts";

/** `null` while it delivers and before its first attempt (no health, or one HQ does not send). */
export function sourceDownOf(health: HqSourceHealth | null | undefined): SourceDown | null {
  return health == null || health.state === "ok"
    ? null
    : { since: health.since, cause: health.cause };
}
