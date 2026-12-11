import type { ServerConfig, ServerConfigWireEvent } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { serverConfigHoldOf } from "./session.ts";

// The hold reads the config only as a value, so a field stands for the whole of it.
const later = { cwd: "/var/www" } as unknown as ServerConfig;
const whole = { cwd: "/var/www", keybindings: [] } as unknown as ServerConfig;
const withSources = { ...whole, usageLimitSources: [] } as unknown as ServerConfig;

const snapshot = (config: ServerConfig, revision: string, isLater?: true) =>
  ({
    version: 1,
    type: "snapshot",
    config,
    revision,
    ...(isLater ? { later: true } : {}),
  }) as unknown as ServerConfigWireEvent;
const catalogs = { version: 1, type: "catalogs" } as unknown as ServerConfigWireEvent;

// witness: packages/client-runtime/src/rpc/session.ts | ? { awaiting: wire.revision, hold: undefined } → ? { awaiting: wire.revision, hold: { revision: wire.revision, config: wire.config } }
it("SCH-HOLD: A Mate's config is held for its next dial only whole, so a snapshot sent without its catalogs is not held and the config once they came is, under that snapshot's revision and without the usage sources", () => {
  const first = serverConfigHoldOf(undefined, snapshot(later, "r1", true), undefined, {
    type: "snapshot",
    config: later,
  });
  expect(first).toEqual({ awaiting: "r1", hold: undefined });

  const after = serverConfigHoldOf(first.awaiting, catalogs, undefined, {
    type: "catalogs",
    config: withSources,
  });
  expect(after).toEqual({ awaiting: undefined, hold: { revision: "r1", config: whole } });

  // A change after the catalogs is not the config the revision names.
  expect(
    serverConfigHoldOf(after.awaiting, catalogs, undefined, { type: "catalogs", config: whole }),
  ).toEqual({ awaiting: undefined, hold: undefined });

  // A whole snapshot is held as it came; one the server says this socket holds is held again.
  expect(serverConfigHoldOf("r1", snapshot(whole, "r2"), undefined, undefined)).toEqual({
    awaiting: undefined,
    hold: { revision: "r2", config: whole },
  });
  const held = { revision: "r2", config: whole };
  expect(
    serverConfigHoldOf(
      undefined,
      { version: 1, type: "snapshotHeld" } as ServerConfigWireEvent,
      held,
      { type: "snapshot", config: whole },
    ),
  ).toEqual({ awaiting: undefined, hold: held });
});
