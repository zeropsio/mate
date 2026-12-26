import { expect, it } from "vite-plus/test";
import type { Item } from "@t3tools/contracts";

import { conversationHands } from "./designHandsTold.ts";

const at = { conversationId: "c1", rev: 1, at: 1 } as const;
const items = [
  {
    ...at,
    kind: "person",
    id: "p",
    runId: "r1",
    seq: 1,
    by: { kind: "person" },
    text: "Design: app-designs/design/fernwood\nRewrite the pitch for Northwind",
    attachments: [],
    sendId: "s",
    from: { kind: "person" },
    delivery: { state: "delivered", at: 1 },
  },
  {
    ...at,
    kind: "work",
    id: "w",
    runId: "r1",
    seq: 2,
    by: { kind: "mate" },
    work: "h1",
    workKind: "helper",
    status: "running",
    title: "Rewrite the pitch for Northwind",
  },
  {
    ...at,
    kind: "call",
    id: "c",
    runId: "r1",
    seq: 3,
    by: { kind: "helper", helperId: "h1" },
    step: "edit",
    tool: { name: "Write" },
    words: "Northwind pitch",
    state: "running",
    endedAt: null,
    input: "app-designs/design/fernwood/home.html Northwind",
    shows: { changes: [{ path: "app-designs/design/fernwood/home.html" }] },
  },
] as unknown as ReadonlyArray<Item>;

// witness: apps/server/src/zerops/design/designHandsTold.ts | helper: helper !== null, → helper: helper !== null, task: helper?.words ?? null,
it("DSG-HANDSPRIVATE: The hands a Mate tells of a design say whose they are, where they draw and the kind of call they run, and no word of its conversations: not a subagent's task, not a call's text; breaks: everybody who opens the design reads what only the Mate's own people could read", () => {
  const told = conversationHands({
    conversationId: "c1",
    row: { activeRunId: "r1", state: { kind: "working", waitsOnHelpers: true } } as never,
    items,
    crewmate: null,
    root: "/var/www",
  });
  const json = JSON.stringify([...told.values()]);
  expect(json).toContain("home.html");
  expect(json).not.toMatch(/northwind|pitch|rewrite/iu);
});
