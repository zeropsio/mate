import { EnvironmentId, type CrewCommand } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { BoardTaskWrites } from "../useTaskSourceSettings";
import { giveCrewTask, type CrewGiveTo } from "./useCrewGive";

const start = {
  _tag: "start",
  stopAtUsagePercent: 80,
  landing: "lead",
  devGrant: true,
} as Extract<CrewCommand, { readonly _tag: "start" }>;

/** A Give onto a Mate that starts a Take's crew itself, HQ answering every take with `answer`. */
const giveTo = (answer: Awaited<ReturnType<BoardTaskWrites["take"]>>) => {
  const takes: Array<ReadonlyArray<unknown>> = [];
  const crewRequests: Array<unknown> = [];
  const record = (request: unknown) => {
    crewRequests.push(request);
    return Promise.resolve(true);
  };
  const to = {
    environmentId: EnvironmentId.make("env-1"),
    crewId: "crew2",
    requests: { send: record, writeFiles: record, readFiles: record, lastFailure: () => null },
    tasks: [{ id: "task-1", title: "Fix the footer", startedAt: null }],
    writes: {
      take: (...args: ReadonlyArray<unknown>) => {
        takes.push(args);
        return Promise.resolve(answer);
      },
    },
    mateProjectId: "mate-project",
    mateTakesCrew: true,
    main: undefined,
    readRun: () => Promise.reject(new Error("no run is read")),
  } as unknown as CrewGiveTo;
  return { to, takes, crewRequests };
};

// witness: apps/web/src/zerops/crew/useCrewGive.ts | if (to.mateTakesCrew) { → if (false) {
it("CW-TAKE-CREW: A Give onto a Mate that starts a Take's crew itself is one HQ Take naming the crew and its start, and nothing to the crew from the tab; a refused Take shows HQ's words and one never answered says the crew starts once the Board shows it taken; breaks: a tab closed between the Take and the crew's start leaves the task taken with nobody on it", async () => {
  const given = giveTo({ kind: "done" } as Awaited<ReturnType<BoardTaskWrites["take"]>>);
  expect(await giveCrewTask(given.to, "task-1", start)).toEqual({ given: true });
  expect(given.takes).toEqual([
    [
      "task-1",
      "mate-project",
      { crewId: "crew2", start: { stopAtUsagePercent: 80, landing: "lead", devGrant: true } },
    ],
  ]);
  expect(given.crewRequests).toEqual([]);
  const refused = giveTo({ kind: "refused", words: "Taken already." } as Awaited<
    ReturnType<BoardTaskWrites["take"]>
  >);
  expect(await giveCrewTask(refused.to, "task-1", start)).toEqual({
    given: false,
    why: { kind: "board", words: "Taken already." },
  });
  const unanswered = giveTo({ kind: "unanswered" } as unknown as Awaited<
    ReturnType<BoardTaskWrites["take"]>
  >);
  expect(await giveCrewTask(unanswered.to, "task-1", start)).toEqual({
    given: false,
    why: { kind: "take-unanswered" },
  });
  expect([refused.crewRequests, unanswered.crewRequests]).toEqual([[], []]);
});
