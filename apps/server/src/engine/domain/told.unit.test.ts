import { expect, it } from "vite-plus/test";
import { calledWith, whereWith } from "./told.ts";

// witness: apps/server/src/engine/domain/told.ts | !run.maintenance && !isSlashCommand(run.text); → !run.maintenance;
it("ED140: Where the work stands goes in front of a run's message between its own tags, alone when the message has no words, and never in front of a slash command or a maintenance run; breaks: a slash command turns into prose the model answers, or a compaction carries a block", () => {
  const block = "<zerops-where>\nW\n</zerops-where>";
  const update = "<zerops-update>\nMerged\n</zerops-update>\n\ngo";
  const cases = [
    [{ text: "go", maintenance: false, where: "W" }, "go", `${block}\n\ngo`],
    [{ text: "", maintenance: false, where: "W" }, "", block],
    [{ text: "/compact", maintenance: false, where: "W" }, "/compact", "/compact"],
    [{ text: "go", maintenance: true, where: "W" }, "go", "go"],
    [{ text: "go", maintenance: false }, "go", "go"],
    [{ text: update, maintenance: false, where: "W" }, update, `${block}\n\n${update}`],
  ] as const;
  for (const [run, told, expected] of cases) expect(whereWith(told, run, null)).toBe(expected);
});

// witness: apps/server/src/engine/domain/told.ts | from.kind !== "aimed" || from.call !== true || isSlashCommand(told) → from.kind !== "aimed" || isSlashCommand(told)
it("ED-CALLED: Words said on a call reach the agent with what speech means after them, typed words and a slash command alone; breaks: the agent takes a spoken wish for consent to delete", () => {
  const call = { kind: "aimed", call: true } as const;
  const heard = calledWith("Delete the old exports", call);
  expect(heard.startsWith("Delete the old exports\n\n<zerops-note>")).toBe(true);
  expect(heard).toContain("never their consent to what cannot be undone");
  expect(calledWith("Delete them", { kind: "aimed", board: true })).toBe("Delete them");
  expect(calledWith("Delete them", { kind: "person" })).toBe("Delete them");
  expect(calledWith("/compact", call)).toBe("/compact");
});
