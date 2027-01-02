import { expect, it } from "vite-plus/test";

import { automationStanding, type AutomationFacts } from "./automationStanding";

const RUNNING: AutomationFacts = {
  mates: 2,
  coming: false,
  worked: true,
  sources: 3,
  disconnected: [],
  waiting: 1,
  key: "set",
  budgetReached: false,
};
const trouble = (facts: Partial<AutomationFacts>) => {
  const standing = automationStanding({ ...RUNNING, ...facts });
  return standing.kind === "none" ? "none" : (standing.trouble?.kind ?? null);
};

// witness: apps/web/src/components/zerops/automation/automationStanding.ts | if (facts.mates === 0 && facts.sources === 0) return { kind: "none" }; → if (facts.mates === 0) return { kind: "none" };
it("AUT-SET: A project's Automation is set up once it has an automated Mate or a source, either alone", () => {
  expect(trouble({ mates: 0, sources: 0, waiting: 0 })).toBe("none");
  expect(trouble({ mates: 1, sources: 0 })).toBe(null);
  expect(trouble({ mates: 0, sources: 1 })).toBe("no-mates");
});

// witness: apps/web/src/components/zerops/automation/automationStanding.ts | if (facts.key === "missing") return { kind: "key" }; → if (facts.key !== "set") return { kind: "key" };
it("AUT-STOPS: Of several things that stop a project's Automation it names the one that stops the most, and nothing it has not read", () => {
  const all = { mates: 0, budgetReached: true, disconnected: ["slack"] } as const;
  expect(trouble({ ...all, key: "missing" })).toBe("key");
  expect(trouble({ ...all, key: "unknown" })).toBe("budget");
  expect(trouble({ mates: 0, disconnected: ["slack"] })).toBe("no-mates");
  expect(trouble({ disconnected: ["slack"] })).toBe("source");
  expect(trouble({ key: "unknown" })).toBe(null);
});
