import { expect, it } from "@effect/vitest";
import { McpServersError, type McpServersList } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { makeMcpAdds, type McpAddsFile } from "./mcp/mcpAdds.ts";

const CARD = "3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b";
const LIST: McpServersList = { servers: [], agents: [] };
const LINEAR = [{ name: "linear" }];
const listed = Effect.succeed(LIST);

/** The state directory's file, held across two runs of the Mate. */
const fileOf = () => {
  let held: Readonly<Record<string, unknown>> = {};
  const file: McpAddsFile = {
    read: Effect.sync(() => held),
    write: (adds) => Effect.sync(() => void (held = adds)),
  };
  return file;
};

// witness: apps/server/src/zerops/mcp/mcpAdds.ts | Effect.andThen(Effect.forkDetach(carried), Deferred.await(end)) → carried
it.effect(
  "RH-MCPADDENDS: A card's add goes on once the press that asked for it is gone, a second press while it runs adds nothing twice, and a list waits for its end and says it, a failure in its own words until it is pressed again; breaks: the tab is closed and the card says Adding for good, or the tool is added twice",
  () =>
    Effect.gen(function* () {
      const adds = yield* makeMcpAdds(fileOf());
      const entered = yield* Deferred.make<void>();
      const written = yield* Deferred.make<void>();
      let count = 0;
      const refused = Effect.gen(function* () {
        count += 1;
        yield* Deferred.succeed(entered, undefined);
        yield* Deferred.await(written);
        return yield* new McpServersError({ operation: "add", detail: "Its config is broken." });
      });
      const press = yield* Effect.forkChild(adds.run(CARD, "linear", refused, listed));
      yield* Deferred.await(entered);
      yield* Fiber.interrupt(press);
      const second = yield* Effect.forkChild(
        Effect.exit(adds.run(CARD, "linear", refused, listed)),
        { startImmediately: true },
      );
      const read = yield* Effect.forkChild(
        Effect.map(adds.settled, () => adds.shown([])),
        { startImmediately: true },
      );
      expect(adds.shown([])).toEqual([]);
      yield* Deferred.succeed(written, undefined);
      expect(yield* Fiber.join(read)).toEqual([
        { proposal: CARD, state: "failed", message: "Its config is broken." },
      ]);
      expect((yield* Fiber.join(second))._tag).toBe("Failure");
      expect(count).toBe(1);

      yield* adds.run(CARD, "linear", listed, listed);
      expect(adds.shown(LINEAR)).toEqual([{ proposal: CARD, state: "added" }]);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpAdds.ts | return servers.some((server) => server.name === name) → return servers.length === 0
it.effect(
  "RH-MCPADDCUT: After the Mate's restart in the middle of a card's add, its list says added where the server was written and failed where it was not, with nothing the person typed kept; breaks: the card says Adding for good after a restart, or a key lies in the Mate's state",
  () =>
    Effect.gen(function* () {
      const file = fileOf();
      const before = yield* makeMcpAdds(file);
      yield* Effect.forkChild(before.run(CARD, "linear", Effect.never, listed), {
        startImmediately: true,
      });
      yield* Effect.yieldNow;
      expect(yield* file.read).toEqual({ [CARD]: { name: "linear", state: "adding" } });

      const after = yield* makeMcpAdds(file);
      expect(after.shown([])).toEqual([
        { proposal: CARD, state: "failed", message: "The Mate restarted before it was added." },
      ]);
      expect(after.shown(LINEAR)).toEqual([{ proposal: CARD, state: "added" }]);
    }),
);
