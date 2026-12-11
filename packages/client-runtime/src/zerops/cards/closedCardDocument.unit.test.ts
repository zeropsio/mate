import { expect, it } from "vite-plus/test";

import { bootstrapDecodedPlanTargetHostnames } from "../model/builders/bootstrap.ts";
import { closedCardDocument, decodeZeropsCard } from "./payloads.ts";

const server = (name: string, port: number) => ({
  name,
  port,
  status: "running",
  readAt: "2026-12-11T10:00:00Z",
});

const envelope = {
  project: { id: "p1", name: "gallery" },
  services: [
    { hostname: "app", devServers: [server("web", 8000), server("worker", 0)] },
    { hostname: "db", devServers: [] },
  ],
  leases: [
    { alias: "pool-1", pool: "pool", state: "held", devServers: [server("web", 8000)] },
    { alias: "pool-2", pool: "pool", state: "held", devServers: [server("a", 1), server("b", 2)] },
  ],
  guide: "g".repeat(9_000),
};

const card = (toolName: string, document: Record<string, unknown>) =>
  decodeZeropsCard({ toolName, document, failed: false });

// witness: packages/client-runtime/src/zerops/cards/payloads.ts | ? [{ hostname, devServers: entry.devServers }] → ? [{ hostname }]
it("CRD-FACTS: A closed card reads its result without zcp's envelope and a workflow step's guidance, and draws the card the whole result draws: a dev server's own servers, a lease's, a bootstrap's plan; breaks: a dev server run as two named servers closes as one", () => {
  for (const hostname of ["app", "pool-1", "pool-2", "db"]) {
    const document = {
      action: "start",
      hostname,
      running: true,
      port: 8000,
      logTail: "ready",
      envelope,
    };
    const facts = closedCardDocument("zerops_dev_server", document);
    expect(card("zerops_dev_server", facts)).toEqual(card("zerops_dev_server", document));
    expect(JSON.stringify(facts)).not.toContain("ggg");
  }

  const plan = {
    targets: [{ runtime: { devHostname: "appdev", isExisting: false } }],
  };
  const workflow = {
    kind: "session-active",
    sessionId: "s1",
    intent: "gallery",
    progress: { total: 3, completed: 1, steps: [{ name: "discover", status: "complete" }] },
    current: {
      name: "provision",
      guidance: "x".repeat(9_000),
      tools: ["zerops_import"],
      priorContext: { plan, attestations: { discover: "planned" }, notes: "n".repeat(2_000) },
    },
    availableStacks: "s".repeat(2_000),
    envelope,
  };
  const facts = closedCardDocument("zerops_workflow", workflow);
  expect(card("zerops_workflow", facts)).toEqual(card("zerops_workflow", workflow));
  expect(bootstrapDecodedPlanTargetHostnames(facts)).toEqual(["appdev"]);
  expect(facts.current).toEqual({ priorContext: { plan, attestations: { discover: "planned" } } });
  expect(JSON.stringify(facts).length).toBeLessThan(1_000);

  // A step with nothing left to act on stays one: no `current` is made up.
  const closed = { ...workflow, current: undefined };
  expect(closedCardDocument("zerops_workflow", closed).current).toBeUndefined();
});
