import { expect, it } from "@effect/vitest";

import { summarizeToolRequest } from "./ClaudeToolItems.ts";

// witness: apps/server/src/provider/claude/ClaudeToolItems.ts | length === "whole" ? command.trim() : → length === "whole" ? command.trim().slice(0, 400) :
it("PV-CLAUDEWHOLE: Who approves Claude's command reads all of it, while its step's row keeps the start; breaks: a person approves a command whose end they never saw", () => {
  const command = `echo ${"a".repeat(500)} && rm -rf build`;
  expect(summarizeToolRequest("Bash", { command }, "whole")).toBe(`Bash: ${command}`);
  expect(summarizeToolRequest("Bash", { command })).toHaveLength("Bash: ".length + 400);
});
