import { ThreadId } from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import { expect, it } from "vite-plus/test";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import {
  EMPTY_JUMP_INDEX,
  jumpGroups,
  jumpWritePlan,
  type JumpMate,
  type SidebarJumpIndex,
} from "./JumpBox.logic.ts";
import { mateFaceView, type MateFaceCandidate } from "./mateFaceLine.logic.ts";

function mate(projectId: string, name: string, owner: JumpMate["owner"]): JumpMate {
  return {
    projectId,
    name,
    tint: "sky",
    shape: MATE_SHAPE_OF_TINT.sky,
    face: "idle",
    projectName: "Shop",
    subject: undefined,
    snippet: undefined,
    environmentId: `env-${projectId}`,
    connected: true,
    conversation: { threadId: `thread-${projectId}`, kind: "idle" },
    owner,
    pausedUntil: undefined,
  };
}

const nova = mate("p-nova", "Nova", { called: "you", isViewer: true });
const noel = mate("p-noel", "Noel", { called: "Ada", isViewer: false });
const index: SidebarJumpIndex = {
  ...EMPTY_JUMP_INDEX,
  mates: [nova, noel],
  projects: [{ groupId: "g-shop", name: "Shop", mates: 2 }],
};
const othersSignedIn = new Set([noel.projectId]);

const itemsOf = (groups: ReturnType<typeof jumpGroups>) =>
  groups.flatMap((group) => group.items.map((item) => item.value));

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | (mate) => !readOnly.has(mate.projectId) && contains(mate.name, query.name), → (mate) => contains(mate.name, query.name),
it("MN5: The jump box finds but never offers writing to a Mate somebody else signed in, and offers a new project only where the viewer's role offers one", () => {
  expect(itemsOf(jumpGroups(index, "No", othersSignedIn))).toContain("mate:p-noel");
  const writable = itemsOf(jumpGroups(index, "@No", othersSignedIn));
  expect(writable).toContain("write:p-nova");
  expect(writable).not.toContain("write:p-noel");
  expect(
    jumpWritePlan({
      name: noel.name,
      owner: noel.owner,
      conversation: { threadId: "thread-p-noel", kind: "idle" },
      pausedUntilLabel: undefined,
      started: true,
      readOnly: true,
      decision: undefined,
    }).action,
  ).toBe("none");

  expect(itemsOf(jumpGroups(index, "", othersSignedIn, true))).toContain("new-project");
  expect(itemsOf(jumpGroups(index, "", othersSignedIn, false))).not.toContain("new-project");
  expect(itemsOf(jumpGroups(index, "new", othersSignedIn, false))).not.toContain("new-project");
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | view: mateWithCrews(mateLifeRowView(read, life, facts.coming), facts.crew, known, life), → view: mateWithCrews(read, facts.crew, known, life),
it("MN62: A Mate's find in the jump box wears the face its menu row wears for its life: one coming up, stopped or on its way off Zerops wears that life's pose over its conversation and a change waiting on its review; breaks: the viewer's Mate being deleted, with its change waiting for review, reads needs-you in the jump box while its menu row sleeps", () => {
  const activity = (kind: "idle" | "working"): ZeropsAgentActivity => ({
    threadId: ThreadId.make("thread-nova"),
    threadKey: "env-p-nova:thread-nova",
    kind,
    status: null,
    face: kind,
    subject: undefined,
    task: undefined,
    at: "2026-11-21T15:24:00.000Z",
    unread: false,
    snippet: undefined,
    pausedUntil: undefined,
  });
  const coming = { kind: "coming", line: "Setting up…" } as const;
  const failed = { kind: "failed", line: "It did not come.", verb: "try-again" } as const;
  const rows = [
    { life: "up", status: "ACTIVE", coming: undefined, kind: "idle", face: "needs" },
    { life: "deleting", status: "DELETING", coming: undefined, kind: "idle", face: "sleep" },
    { life: "deleting", status: "DELETING", coming: undefined, kind: "working", face: "sleep" },
    { life: "coming", status: "ACTIVE", coming, kind: "idle", face: "waking" },
    { life: "failed", status: "ACTIVE", coming: failed, kind: "idle", face: "sleep" },
  ] as const;
  for (const row of rows) {
    const candidate = {
      group: "connected",
      project: { id: "p-nova", name: "Nova", status: row.status, hq: undefined },
    } as unknown as MateFaceCandidate;
    const { view } = mateFaceView({
      row: { up: true, deleting: row.status === "DELETING", actsForViewer: true },
      activity: activity(row.kind),
      stopPress: null,
      candidate,
      nowMs: 0,
      coming: row.coming,
      reviewWaits: true,
    });
    expect({ life: row.life, face: view.face }).toEqual({ life: row.life, face: row.face });
  }
});
