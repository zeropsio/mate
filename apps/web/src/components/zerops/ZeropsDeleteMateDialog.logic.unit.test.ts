import { expect, it } from "vite-plus/test";
import {
  confirmNameWords,
  deleteMateConfirmed,
  deleteMateWords,
  deletePressOpen,
  mateDeletionInFlightWords,
} from "./ZeropsDeleteMateDialog.logic.ts";

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts |     input.held === undefined && (!input.asksName → (!input.asksName
it("MN-DELETE-HELD: A removal's one press stays shut while another change holds the application, its name typed or not, and opens once the name is typed and nothing else runs; breaks: the dialog lets the person type and press, then says another change is running", () => {
  const typed = { typed: "txt - production", name: "txt - production", asksName: true };
  expect({
    held: deletePressOpen({ ...typed, held: "Removing Stage 2 is under way on this project." }),
    free: deletePressOpen({ ...typed, held: undefined }),
    untyped: deletePressOpen({ ...typed, typed: "", held: undefined }),
  }).toEqual({ held: false, free: true, untyped: false });
});

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts |     input.stage === undefined → input.stage !== undefined
it("MN-STAGE-MATE: Deleting a Stage's own Mate says in one sentence that the Stage goes with it, named as its page names it; breaks: the dialog of a Stage's Mate says nothing of the Stage", () => {
  const base = { name: "Rye", environment: "rye", services: 2, owner: undefined };
  expect(deleteMateWords({ ...base, stage: "stage" }).body).toContain(
    "This Mate is the Stage's own, so deleting it removes the Stage from this project too.",
  );
  expect(deleteMateWords(base).body).not.toContain("Stage");
});

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts | return trimmed.length > 0 && trimmed === name; → return trimmed.length > 0 && trimmed.replace(/\s+/gu, "") === name.replace(/\s+/gu, "");
it("MN8: Deleting a Mate is confirmed only by its name typed as spelled, spaces inside included", () => {
  expect(deleteMateConfirmed("Rye Two", "Rye Two")).toBe(true);
  expect(deleteMateConfirmed("  Rye Two ", "Rye Two")).toBe(true);
  expect(deleteMateConfirmed("RyeTwo", "Rye Two")).toBe(false);
  expect(deleteMateConfirmed("Rye  Two", "Rye Two")).toBe(false);
  expect(deleteMateConfirmed("rye two", "Rye Two")).toBe(false);
  expect(deleteMateConfirmed("   ", "Rye Two")).toBe(false);
});

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts | const matches = deleteMateConfirmed(input.typed, input.name); → const matches = deleteMateConfirmed(input.typed.toLowerCase(), input.name.toLowerCase());
it("MN94: The field that asks a name typed is pressed by 'Type <name> to confirm', and says it matches only for the name spelled the same, spaces around it aside; breaks: a name with a different capital readies Delete, or the journeys find no field.", () => {
  const cases = [
    { typed: "", matches: false },
    { typed: "sample", matches: false },
    { typed: "Sample-name", matches: false },
    { typed: "  sample-name  ", matches: true },
  ] as const;
  for (const { typed, matches } of cases) {
    const words = confirmNameWords({ name: "sample-name", typed });
    expect(words.state === "matches").toBe(matches);
    expect(words.label).toBe("Type sample-name to confirm");
  }
});

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts | if (input.hold != null) → if (input.hold != null && input.typed === "")
it("MN106: The name block says exactly one state: nothing typed, not the same yet, matching but held by what else is missing, or matching; breaks: the block reads Matches while Delete is closed, or the hold is said twice.", () => {
  const cases = [
    {
      typed: "",
      hold: "Slide Production live to confirm it goes.",
      state: "empty",
      line: "Capitals, spaces and dashes count.",
    },
    {
      typed: "sample",
      hold: null,
      state: "differs",
      line: "Not the same yet: capitals, spaces and dashes count.",
    },
    {
      typed: "sample-name",
      hold: "Slide Production live to confirm it goes.",
      state: "held",
      line: "Slide Production live to confirm it goes.",
    },
    { typed: "sample-name", hold: null, state: "matches", line: "Matches" },
  ] as const;
  for (const { typed, hold, state, line } of cases) {
    expect(confirmNameWords({ name: "sample-name", typed, hold })).toEqual({
      label: "Type sample-name to confirm",
      state,
      line,
    });
  }
});

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts | if (noun === "deletion") → if (noun !== "")
it("MN-INFLIGHT: A deletion refused for another operation says it is already being deleted only when a deletion runs, and a stopped one differs from a running one", () => {
  const deleting = mateDeletionInFlightWords({ kind: "mate_deletion", stopped: false });
  expect(mateDeletionInFlightWords({ kind: "birth_deletion", stopped: false })).toBe(deleting);
  for (const operation of [
    { kind: "mate_deletion", stopped: true },
    { kind: "project_move", stopped: false },
    { kind: "project_move", stopped: true },
    { kind: "mate_restart", stopped: false },
    { kind: "something_new", stopped: false },
    undefined,
  ])
    expect(mateDeletionInFlightWords(operation)).not.toBe(deleting);
  expect(mateDeletionInFlightWords({ kind: "project_move", stopped: true })).not.toBe(
    mateDeletionInFlightWords({ kind: "project_move", stopped: false }),
  );
});
