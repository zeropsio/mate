import { expect, it } from "vite-plus/test";
import { againWith, calledWith, whereWith } from "./told.ts";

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

// witness: apps/server/src/engine/domain/told.ts | from.call === true ? saidOnCall(told) : told; → saidOnCall(told);
it("ED-CALLED: Words said on a call reach the agent with what speech means after them, typed words and a slash command alone; breaks: the agent takes a spoken wish for consent to delete", () => {
  const call = { kind: "aimed", call: true } as const;
  const heard = calledWith("Delete the old exports", call);
  expect(heard.startsWith("Delete the old exports\n\n<zerops-note>")).toBe(true);
  expect(heard).toContain("never their consent to what cannot be undone");
  expect(calledWith("Delete them", { kind: "aimed", board: true })).toBe("Delete them");
  expect(calledWith("Delete them", { kind: "person" })).toBe("Delete them");
  expect(calledWith("/compact", call)).toBe("/compact");
});

// witness: apps/server/src/engine/domain/told.ts | about === undefined ? called : `${called}\n\n${aimNote(about.number)}` → called
it("ED-HEARSAIM: A message aimed at a Draft tells the agent the Draft's number once, after its words and beside what a call or the Board asks; a slash command goes alone, and an aim that names no Draft says nothing; breaks: the person asks about Draft #11 and the agent answers about #12", () => {
  const about = { kind: "change", appId: "app-a", number: 11 } as const;
  const numbers = (told: string) => told.match(/Draft #\d+/g);
  const heard = calledWith("Is it done?", { kind: "aimed", about });
  expect(heard.startsWith("Is it done?\n\n<zerops-note>")).toBe(true);
  expect(numbers(heard)).toEqual(["Draft #11"]);
  const again = againWith("Is it done?", { kind: "aimed", about, board: true, call: true });
  expect(numbers(again)).toEqual(["Draft #11"]);
  expect(again).toContain("<zerops-update>");
  expect(again).toContain("They said this on a voice call");
  expect(calledWith("/compact", { kind: "aimed", about })).toBe("/compact");
  expect(calledWith("go", { kind: "aimed", about: { kind: "change", number: 11 } })).toBe("go");
});
