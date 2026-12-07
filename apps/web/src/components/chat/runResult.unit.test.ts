import { baseNote, baseNoteSummary } from "@t3tools/client-runtime/zerops";
import {
  baseStandingLiterals,
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";
import { changeWorkProcess, workCardHead } from "@t3tools/client-runtime/zerops/work/workCard";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { changeRow, chatStandingRow, type ResultFacts } from "./runResult.logic";

const reader = { mateName: "Opal", userId: "ada", person: () => "Ada", clock: () => "15:19" };

// witness: apps/web/src/components/chat/runResult.logic.ts |         detail?.state === "merged" || (detail?.task == null && detail?.state === "closed") →         detail?.task == null && (detail?.state === "merged" || detail?.state === "closed")
it("CS8: A merged change navigation no longer lists keeps its row in the conversation when HQ links it to a Board task, so its card stands in the task's chapter, and a dropped task change has none; breaks: the work card vanishes from its chapter the moment Merge lands", () => {
  const merged = changeNoticeLiterals.merged;
  const task: NonNullable<HqChange["task"]> = {
    id: "t1",
    title: "Store a hidden flag",
    source: { kind: "board", putBy: "ada", title: "Store a hidden flag" },
  };
  const rowOf = (detail: HqChange) => {
    const changes: NonNullable<ResultFacts["changes"]> = {
      groupId: "app",
      rows: [],
      ended: [detail],
      reader,
    };
    return changeRow({ repository: detail.repo, number: detail.number }, changes) !== null;
  };
  expect([
    rowOf({ ...merged, task }),
    rowOf(merged),
    rowOf({ ...merged, state: "closed", task }),
  ]).toEqual([true, true, false]);
});

/** A Draft's card in the conversation, as Ada reads it: its head and its Accept step. */
function draftCard(change: HqNavigationChange, authorUserId: string) {
  const work = chatStandingRow({ ...change, authorUserId }, "app", reader)?.change?.work;
  if (work === undefined) throw new Error("no work card");
  const process = changeWorkProcess(
    { mate: { id: "opal", name: "Opal", tint: "violet" }, owner: work.owner },
    work.facts,
  );
  if (process === null) throw new Error("no moment");
  const cardReader = { person: work.reader, now: 0, clock: () => "15:19" };
  const head = workCardHead({ place: "chat", title: change.title, process }, cardReader).line;
  const accept = processSteps(process, cardReader).steps.at(-1);
  return { head, accept };
}

// witness: apps/web/src/components/chat/runResult.logic.ts |       ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }), →       ...(change.heldBy !== undefined ? {} : { heldBy: change.heldBy }),
it("CS19: A Draft another Draft holds stands on its author's card in the conversation as a waiting row that says the Draft holding it, naming nobody, with no Accept, and its head does not wait on the author; breaks: the author is drawn an Accept HQ refuses, on work that was combined into another Draft", () => {
  const [held] = baseStandingLiterals.combinedChildren;
  if (held === undefined) throw new Error("no held Draft");
  const { head, accept } = draftCard(held, "ada");
  expect({
    kind: accept?.kind,
    mark: accept?.kind === "step" ? accept.mark : undefined,
    act: accept?.kind === "step" ? accept.act : undefined,
    actor: accept?.kind === "step" ? accept.actor : undefined,
    presses: accept?.kind === "step" ? accept.presses : undefined,
    waits: head?.waits,
  }).toEqual({
    kind: "step",
    mark: "waiting",
    act: baseNoteSummary(baseNote({ heldBy: baseStandingLiterals.combinedDraft.number })),
    actor: undefined,
    presses: [],
    waits: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   if (work.accepts.length > 0) return { kind: "reader", accepts: work.accepts }; →   if (owns && work.accepts.length > 0) return { kind: "reader", accepts: work.accepts };
it("CS20: A reader HQ offers a Draft's Accept who did not author it gets the Accept on its card in the conversation, their own step with Accept as its filled press, and its head waits on them; breaks: the reader HQ asks to accept sees only a row waiting on the author", () => {
  const { head, accept } = draftCard(
    navigationStandingLiteral(31, "Phone menu", standingLiterals.ready),
    "sam",
  );
  expect({
    kind: accept?.kind,
    filled:
      accept?.kind === "person" ? accept.presses.filter(({ look }) => look === "primary") : [],
    waits: head?.waits,
  }).toMatchObject({ kind: "person", filled: [{ act: "accept-draft" }], waits: true });
});

// witness: apps/web/src/components/chat/runResult.logic.ts |       }).slice(0, 1), →       }).slice(1, 2),
it("CS21: The author of a Draft HQ offers Accept and merge before Accept gets one Accept on its card in the conversation, HQ's first, with Drop quiet after asking the Mate to change it; breaks: the card's one Accept is not the one HQ puts first, or a second Accept crowds the card the sheet holds both on", () => {
  const { accept } = draftCard(
    navigationStandingLiteral(32, "Phone taps", standingLiterals.readyMergeFirst),
    "ada",
  );
  expect(
    accept?.kind === "person"
      ? {
          presses: accept.presses.map(({ act, look }) => [act, look]),
          quiet: accept.quiet?.map(({ act }) => act),
        }
      : accept?.kind,
  ).toEqual({ presses: [["accept-merge", "primary"]], quiet: ["ask-to-change", "drop"] });
});
