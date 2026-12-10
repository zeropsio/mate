import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { changeStandingLine } from "../mateNextStep.ts";
import {
  overviewStandingLiterals,
  readyDraftReader,
  standingLiterals,
} from "../standingLiterals.ts";
import { changeRowState, rowStateView, taskRowState, type TaskRowFacts } from "./rowState.ts";

const names: Record<string, string> = { dana: "Dana", ada: "Ada" };
const readerOf = (userId: string) => ({
  mateName: "Wren",
  userId,
  person: (id: string) => names[id],
  clock: (at: string) => at,
});
const [draft, accepted] = overviewStandingLiterals.author;

/** What a row says of an open change, for the reader `userId`. */
function said(change: HqChange, userId: string, acceptedBy?: string) {
  const reader = readerOf(userId);
  const line = changeStandingLine(change, reader);
  if (line === undefined) throw new Error("No standing line");
  const view = rowStateView(
    changeRowState(
      line,
      change.standing,
      {
        may: change.may,
        ...(acceptedBy === undefined ? {} : { acceptedBy }),
      },
      reader,
    ),
    userId,
  );
  return { word: view.word, tone: view.tone, pulse: view.pulse };
}

// witness: packages/client-runtime/src/zerops/work/rowState.ts |     tone: you ? "warning" : "neutral", →     tone: "warning",
it("WSA179: A ready Draft waits on its author: by their name, quietly, for a colleague, and as you, in amber, for the author; breaks: a colleague reads a Draft as waiting on them, or the author's own wait reads as someone else's", () => {
  expect({
    author: said({ ...draft!, ...standingLiterals.ready }, "dana"),
    colleague: said({ ...draft!, ...readyDraftReader }, "lee"),
  }).toEqual({
    author: { word: "Waits on you", tone: "warning", pulse: false },
    colleague: { word: "Waits on Dana", tone: "neutral", pulse: false },
  });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |         return { s: "merge", of: line.people.merger }; →         return { s: "merge", of: { kind: "person", person: line.people.owner } };
it("WSA180: An accepted change waits to merge on the merger HQ names, by name, and on a merger where HQ names the role; breaks: a change ready to merge reads as waiting on its author", () => {
  expect({
    named: said({ ...accepted!, ...standingLiterals.mergeableAuthorWaitsForSoleMerger }, "dana")
      .word,
    role: said({ ...accepted!, ...standingLiterals.mergeableReader }, "lee").word,
  }).toEqual({ named: "Waits on Ada to merge", role: "Waits on a merger to merge" });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |         return { s: "failed", why: "main" }; →         return { s: "failed", why: "check" };
it("WSA181: An accepted change that no longer builds on main says so, and one whose check failed says its check didn't pass, both in the failure's ink; breaks: a change main has moved past reads as a failed check its Mate cannot fix by trying again", () => {
  expect({
    main: said({ ...accepted!, ...standingLiterals.rebuildFailedReader }, "lee"),
    check: said({ ...accepted!, ...standingLiterals.notMergedCheck }, "dana"),
  }).toEqual({
    main: { word: "No longer builds on main", tone: "danger", pulse: false },
    check: { word: "Check didn't pass", tone: "danger", pulse: false },
  });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |           ? { s: "merging" } →           ? { s: "checking", by }
it("WSA182: A Draft accepted to merge after its check reads Merging after its check, and one accepted alone reads Accepted by its accepter · checking, both breathing; breaks: a Draft that merges by itself reads as waiting for someone to merge it", () => {
  expect({
    merges: said({ ...draft!, ...standingLiterals.acceptingThenMerges }, "dana", "ada"),
    alone: said({ ...draft!, ...standingLiterals.acceptingBuilding }, "dana", "ada"),
  }).toEqual({
    merges: { word: "Merging after its check", tone: "info", pulse: true },
    alone: { word: "Accepted by Ada · checking", tone: "info", pulse: true },
  });
});

/** A Board task as HQ records it, before anyone took it. */
const backlog: TaskRowFacts = {
  status: "queued",
  work: "notStarted",
  drafted: false,
  atWork: false,
  answered: null,
  waitsFor: [],
  waitsOn: null,
  endedAt: null,
  why: null,
  forMate: null,
};

/** What a task's row says of it, for the reader `lee`. */
const taskSaid = (task: Partial<TaskRowFacts>) => {
  const state = taskRowState({ ...backlog, ...task });
  return state === null ? null : rowStateView(state, "lee").word;
};

// witness: packages/client-runtime/src/zerops/work/rowState.ts |       return task.waitsFor.length === 0 ? null : { s: "held", on: task.waitsFor }; →       return task.waitsFor.length === 0 ? null : { s: "queued", forMate: null };
it("WSA183: A queued task says nothing beyond its Backlog, a held one names the tasks it waits for, and a taken one whose Mate made nothing yet says No Draft yet; breaks: a task that cannot start reads like one anyone may take", () => {
  expect({
    queued: taskSaid({}),
    held: taskSaid({ status: "held", waitsFor: ["Sign-up form", "Billing page"] }),
    taken: taskSaid({ status: "taken", work: "making" }),
    working: taskSaid({ status: "taken", work: "making", atWork: true }),
  }).toEqual({
    queued: null,
    held: "Waits for “Sign-up form” and “Billing page”",
    taken: "No Draft yet",
    working: "Working",
  });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |       return quiet(state.forMate === null ? null : `For ${state.forMate}`); →       return quiet(null);
it("WSA195: A queued task its put or a hand named for one Mate says For that Mate; breaks: a task only one Mate may take reads like one any Mate takes next", () => {
  expect({ named: taskSaid({ forMate: "p2-git" }), any: taskSaid({}) }).toEqual({
    named: "For p2-git",
    any: null,
  });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |       return task.status === "done" →       return task.status !== "stopped"
it("WSA184: An ended task says Done with the day it ended, and a stopped or dropped one says Stopped with why; breaks: a task someone stopped reads as done", () => {
  const ended = { work: "ended", endedAt: "2026-11-28T12:00:00Z" } as const;
  expect({
    done: taskSaid({ ...ended, status: "done" }),
    stopped: taskSaid({ ...ended, status: "stopped", why: "its Mate ran 0.16.439" }),
    dropped: taskSaid({ ...ended, status: "closed", why: null }),
  }).toEqual({
    done: "Done · Nov 28",
    stopped: "Stopped · its Mate ran 0.16.439",
    dropped: "Stopped",
  });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |         return { s: "blocked" }; →         return cell();
it("WSA188: An accepted change GitHub's lost connection holds says nothing on its row, quietly, since its phase's heading and the blocker band say it once; breaks: every held row repeats the blocker", () => {
  expect(said({ ...accepted!, ...standingLiterals.blockedGitHubDisconnected }, "dana")).toEqual({
    word: null,
    tone: "neutral",
    pulse: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/rowState.ts |   if (task.status === "failed") return { s: "runFailed", why: task.why }; →   if (task.status === "failed" && !task.drafted) return { s: "runFailed", why: task.why };
it("WSA191: A task whose run failed says Failed and why in the failure's ink, also where it made a Draft; breaks: a run that ended in failure reads as its Draft at work, or as waiting on the reader", () => {
  const failed = rowStateView(
    taskRowState({
      status: "failed",
      work: "making",
      drafted: true,
      atWork: false,
      answered: null,
      waitsFor: [],
      waitsOn: null,
      endedAt: null,
      why: "It reached its $1 limit.",
      forMate: null,
    }) ?? { s: "queued", forMate: null },
    "u1",
  );
  expect(failed).toEqual({
    word: "Failed · It reached its $1 limit.",
    tone: "danger",
    pulse: false,
  });
});
