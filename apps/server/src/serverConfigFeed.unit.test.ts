import type { ServerConfig } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { openingConfigEvent } from "./serverConfigFeed.ts";

// The revision reads the config only as JSON, so two fields stand for the whole snapshot.
const config = { cwd: "/var/www", hostname: "mate" } as unknown as ServerConfig;
const changed = { cwd: "/var/www", hostname: "mate-2" } as unknown as ServerConfig;

// witness: apps/server/src/serverConfigFeed.ts | heldRevision === revision → heldRevision !== revision
it("AW-HELD: A config subscription that names the revision of the current config is told it holds it instead of being sent the snapshot again, and a changed config is sent whole under a new revision", () => {
  const first = openingConfigEvent(config, undefined);
  if (first.type !== "snapshot" || first.revision === undefined) {
    throw new Error(`expected a snapshot with its revision, got ${first.type}`);
  }
  expect(first.config).toBe(config);

  expect(openingConfigEvent(config, first.revision)).toEqual({ version: 1, type: "snapshotHeld" });

  const next = openingConfigEvent(changed, first.revision);
  expect(next).toMatchObject({ type: "snapshot", config: changed });
  expect(next.type === "snapshot" && next.revision).not.toBe(first.revision);
});
