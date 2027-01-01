import { ConversationId, type CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { MateEngineService } from "../../engine/MateEngine.ts";
import { inventoryWritersOf } from "../engineOverview.ts";
import type { ZcpInventory } from "../ZeropsCli.ts";
import {
  composeInventory,
  type InventoryCrewCopy,
  type InventoryWriters,
} from "./composeInventory.ts";

const conversationId = ConversationId.make("chat-navigation");
const lease = {
  kind: "lease",
  repo: "app",
  host: "devpool-1",
  alias: "devpool-1",
  branch: "navigation",
  head: "1111111111111111111111111111111111111111",
  unsaved: 0,
  unpushed: 2,
} as const;
const bindings = [{ alias: lease.alias, branch: lease.branch, conversationId }] as const;
const held = { ...lease, holder: { conversationId } };
const crew = {
  kind: "worktree",
  repo: "app",
  host: "webdev",
  branch: "crew/tea-builder",
  head: "2222222222222222222222222222222222222222",
  path: "/workspace/.crew/builder",
  unsaved: 3,
  unpushed: 1,
} as const;
const crewCopy: InventoryCrewCopy = {
  host: crew.host,
  branch: crew.branch,
  handle: "builder",
  name: "Builder",
  taskId: "task-12",
  pieceBranch: "navigation",
  running: true,
};
const heldCrew = {
  ...crew,
  kind: "crew-copy",
  holder: { crewmate: { handle: "builder", name: "Builder" }, taskId: "task-12" },
};
const readAt = "2026-11-29T10:00:00Z";
const observed = (...lines: ZcpInventory["lines"]): ZcpInventory => ({
  readAt,
  lines,
  hosts: lines.map(({ host }) => ({ host, answered: true })),
});
const noWriters: InventoryWriters = { bindings: [], runs: [], crew: [] };

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | ? { writes: line.branch } : {} → ? { writes: line.head } : {}
it("HI1: A lease's running chat writes that lease's branch; breaks: a described Draft offers Accept while the turn works on it", () => {
  expect(
    composeInventory(observed(lease), {
      ...noWriters,
      bindings,
      runs: [{ conversationId, running: true, helpersOnDraft: false }],
    }),
  ).toEqual({ lines: [{ ...held, writes: "navigation" }], unobserved: [] });
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | run?.running || run?.helpersOnDraft → run !== undefined || run?.helpersOnDraft
it("HI2: An idle chat still holds its lease with no writer; breaks: the Draft stays working after the turn settled", () => {
  expect(
    composeInventory(observed(lease), {
      ...noWriters,
      bindings,
      runs: [{ conversationId, running: false, helpersOnDraft: false }],
    }).lines,
  ).toEqual([held]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | { writes: copy.pieceBranch } → { writes: line.branch }
it("HI4: A crewmate's copy names its task and writes the piece while its turn runs; breaks: HQ reads its crew branch as the Draft's writer", () => {
  expect(composeInventory(observed(crew), { ...noWriters, crew: [crewCopy] }).lines).toEqual([
    { ...heldCrew, writes: "navigation" },
  ]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | copy.running && copy.pieceBranch !== undefined → copy.pieceBranch !== undefined
it("HI5: An idle crewmate's copy still lists its unsaved files with no writer; breaks: the rest of the team cannot see work the crewmate left in the copy", () => {
  expect(
    composeInventory(observed(crew), {
      ...noWriters,
      crew: [{ ...crewCopy, running: false }],
    }).lines,
  ).toEqual([heldCrew]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | filter(({ answered }) => !answered) → filter(({ answered }) => answered)
it("HI6: A host that did not answer is unobserved in the report; breaks: HQ removes the host's last known lines", () => {
  expect(
    composeInventory(
      {
        ...observed(lease),
        hosts: [
          { host: lease.host, answered: true },
          { host: "devpool-2", answered: false },
        ],
      },
      noWriters,
    ),
  ).toEqual({ lines: [lease], unobserved: ["devpool-2"] });
});

// witness: apps/server/src/zerops/engineOverview.ts | ).size === 1 → ).size >= 1
it.effect(
  "HI7: A live helper keeps its chat's one bound Draft working after the turn ends. With several bound Drafts and no live turn, inventory leaves the writer unknown.",
  () =>
    Effect.gen(function* () {
      const other = { ...lease, alias: "devpool-2", host: "devpool-2", branch: "colours" };
      const chatLeases = [lease, other].map(({ repo, alias, branch }) => ({
        alias,
        pool: "devpool",
        repo,
        branch,
      }));
      const writersFor = (leases: typeof chatLeases) => {
        const engine = {
          conversations: Effect.succeed({
            complete: true,
            views: [{ conversationId, activeRun: null, hasLiveHelpers: true, leases }],
          }),
        } as unknown as Pick<MateEngineService, "conversations">;
        return inventoryWritersOf(engine, Effect.succeed([]));
      };
      const single = yield* writersFor(chatLeases.slice(0, 1));
      expect(composeInventory(observed(lease), single!).lines).toEqual([
        { ...held, writes: "navigation" },
      ]);
      const multiple = yield* writersFor(chatLeases);
      expect(composeInventory(observed(lease, other), multiple!).lines).toEqual([
        held,
        { ...other, holder: { conversationId } },
      ]);
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | view.leases.flatMap((lease): ReadonlyArray<InventoryBinding> => → (view.archived ? [] : view.leases).flatMap((lease): ReadonlyArray<InventoryBinding> =>
it.effect(
  "HI-LISTED: The list of chats alone says which chat holds a copy, an archived chat's too; breaks: every report of the copies loads each chat's record for what the list already holds",
  () =>
    Effect.gen(function* () {
      const { repo, alias, branch } = lease;
      const leases = [{ alias, pool: "devpool", repo, branch }];
      const engine = {
        conversations: Effect.succeed({
          complete: true,
          views: [
            { conversationId, archived: true, activeRun: null, hasLiveHelpers: false, leases },
          ],
        }),
        // Every chat's record, unread: the report does not wait on it.
        leases: Effect.succeed({ complete: false, leases: [] }),
      } as unknown as Pick<MateEngineService, "conversations">;
      const writers = yield* inventoryWritersOf(engine, Effect.succeed([]));
      expect(writers?.bindings).toEqual(bindings);
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | ...(pieceBranch === undefined ? {} : { pieceBranch }), → ...(pieceBranch === undefined ? {} : {}),
it.effect(
  "HI8: A crewmate's running copy writes the Draft its run works in; breaks: a Draft offers Accept while the crew builds on it",
  () =>
    Effect.gen(function* () {
      const writes = (state: string, draft?: object) => {
        const conversations = {
          complete: true,
          views: [{ conversationId, activeRun: {}, hasLiveHelpers: false, leases: [] }],
        };
        const engine = {
          conversations: Effect.succeed(conversations),
        } as unknown as Pick<MateEngineService, "conversations">;
        const snapshot = {
          run: { state, options: { landing: "person" }, ...(draft === undefined ? {} : { draft }) },
          crewmates: [
            {
              handle: "builder",
              displayName: "Builder",
              host: crew.host,
              lane: { branch: crew.branch },
              conversationId,
              currentThreadId: null,
              openTaskId: "task-12",
            },
          ],
        } as unknown as CrewSnapshot;
        return Effect.map(inventoryWritersOf(engine, Effect.succeed([snapshot])), (writers) =>
          composeInventory(observed(crew), writers!).lines.map((line) => line.writes),
        );
      };
      const draft = { repo: "app", number: 3, branch: "first-page" };
      expect([
        yield* writes("running", draft),
        yield* writes("stopped", draft),
        yield* writes("running"),
      ]).toEqual([["first-page"], [undefined], [undefined]]);
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | return snapshot.crewId === FIRST_CREW_ID && member.lane.state === "missing" → return snapshot.crewId === FIRST_CREW_ID && member.lane.state === "lost"
it.effect(
  "HI-OLDCOPY: A copy the Mate's first crew made before branches named their crew is still its crewmate's; breaks: HQ says nobody holds a copy with work that went in nowhere",
  () =>
    Effect.gen(function* () {
      const engine = {
        conversations: Effect.succeed({ complete: true, views: [] }),
      } as unknown as Pick<MateEngineService, "conversations">;
      const old = { ...crew, branch: "crew/builder" };
      const holderOf = (crewId: string, state: string) => {
        const snapshot = {
          crewId,
          run: null,
          crewmates: [
            {
              handle: "builder",
              displayName: "Builder",
              host: crew.host,
              lane: { branch: `crew/${crewId}-builder`, state },
              conversationId: null,
              currentThreadId: null,
              openTaskId: null,
            },
          ],
        } as unknown as CrewSnapshot;
        return Effect.map(inventoryWritersOf(engine, Effect.succeed([snapshot])), (writers) =>
          composeInventory(observed(old), writers!).lines.map((line) => line.holder),
        );
      };
      expect([
        yield* holderOf("main", "missing"),
        yield* holderOf("main", "ready"),
        yield* holderOf("crew3", "missing"),
      ]).toEqual([
        [{ crewmate: { handle: "builder", name: "Builder" } }],
        [undefined],
        [undefined],
      ]);
    }),
);
