import { ConversationId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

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
const bindings = [
  { kind: "lease", alias: lease.alias, branch: lease.branch, conversationId },
] as const;
const held = { ...lease, holder: { conversationId } };
const crew = {
  kind: "worktree",
  repo: "app",
  host: "webdev",
  branch: "crew/builder",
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
it("HI+1: A lease's running chat writes that lease's branch; breaks: a described Draft offers Accept while the turn works on it", () => {
  expect(
    composeInventory(observed(lease), {
      ...noWriters,
      bindings,
      runs: [{ conversationId, running: true, helpers: [] }],
    }),
  ).toEqual({ at: readAt, lines: [{ ...held, writes: "navigation" }], unobserved: [] });
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | run?.running || helperOnPiece → run !== undefined || helperOnPiece
it("HI+2: An idle chat still holds its lease with no writer; breaks: the Draft stays working after the turn settled", () => {
  expect(
    composeInventory(observed(lease), {
      ...noWriters,
      bindings,
      runs: [{ conversationId, running: false, helpers: [] }],
    }).lines,
  ).toEqual([held]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | { writes: run.piece.branch } → { writes: line.branch }
it("HI+3: A helper with its own branch writes the piece of the chat that launched it; breaks: a helper's work holds another Draft", () => {
  const helper = { ...crew, branch: "navigation-helper", kind: "branch" } as const;
  const otherDraft = { ...helper, branch: "colours" };
  expect(
    composeInventory(observed(lease, helper, otherDraft), {
      ...noWriters,
      bindings,
      runs: [
        {
          conversationId,
          running: false,
          piece: { repo: "app", branch: "navigation" },
          helpers: [{ branch: "navigation-helper", running: true }],
        },
      ],
    }).lines,
  ).toEqual([
    held,
    { ...helper, kind: "helper", holder: { conversationId }, writes: "navigation" },
    otherDraft,
  ]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | { writes: copy.pieceBranch } → { writes: line.branch }
it("HI+4: A crewmate's copy names its task and writes the piece while its turn runs; breaks: HQ reads its crew branch as the Draft's writer", () => {
  expect(composeInventory(observed(crew), { ...noWriters, crew: [crewCopy] }).lines).toEqual([
    { ...heldCrew, writes: "navigation" },
  ]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | copy.running && copy.pieceBranch !== undefined → copy.pieceBranch !== undefined
it("HI+5: An idle crewmate's copy still lists its unsaved files with no writer; breaks: the rest of the team cannot see work the crewmate left in the copy", () => {
  expect(
    composeInventory(observed(crew), {
      ...noWriters,
      crew: [{ ...crewCopy, running: false }],
    }).lines,
  ).toEqual([heldCrew]);
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | filter(({ answered }) => !answered) → filter(({ answered }) => answered)
it("HI+6: A host that did not answer is unobserved in the report; breaks: HQ removes the host's last known lines", () => {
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
  ).toEqual({ at: readAt, lines: [lease], unobserved: ["devpool-2"] });
});

// witness: apps/server/src/zerops/hqInventory/composeInventory.ts | branch === undefined || branch === line.branch → branch === line.branch
it("HI+7: A helper with no separate branch writes its chat's worktree after the turn ends; breaks: a Draft offers Accept while the helper still works in its copy", () => {
  const worktree = { ...crew, branch: "navigation", path: "/tmp/wt-navigation" };
  expect(
    composeInventory(observed(worktree), {
      ...noWriters,
      bindings: [
        {
          kind: "worktree",
          host: worktree.host,
          path: worktree.path,
          branch: worktree.branch,
          conversationId,
        },
      ],
      runs: [
        {
          conversationId,
          running: false,
          piece: { repo: "app", branch: "navigation" },
          helpers: [{ running: true }],
        },
      ],
    }).lines,
  ).toEqual([{ ...worktree, holder: { conversationId }, writes: "navigation" }]);
});
