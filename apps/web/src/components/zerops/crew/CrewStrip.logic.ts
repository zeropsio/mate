/**
 * The crew on the conversation's line (the owner, 2026-12-02: "it has extremely little
 * information value"): each crewmate's face and mark, what needs the person, how far the crew's
 * plan is and what its run spent against its limits.
 *
 * A crewmate's face and mark are its Crew tab row's (`crewRowModel`): one place decides them, so a
 * crewmate looks the same on the line, in the tab and in the menu. The mark keeps `MateDot`'s
 * meanings: amber while it needs the person, red while something of it is broken.
 *
 * The crew's plan is its board's pieces of work by where they stand: a piece the person is asked
 * about waits on them and stands nowhere else; one being made, checked or reviewed is being built;
 * queued ones are next, in the order they start. A piece the lead proposed and nobody started, or
 * one dropped, is not on the plan.
 *
 * Pure: the threads' facts and the clock are handed in.
 */
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import {
  crewAfterWord,
  crewNeedSentence,
  crewRunLimitsWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewRun, CrewSnapshot, CrewTask } from "@t3tools/contracts";
import type { MateMarkState } from "@t3tools/shared/brand";

import { crewModeLine, crewRunStanding } from "./CrewHead.logic";
import {
  crewNeedsByHandle,
  crewRowModel,
  type CrewRowLine,
  type CrewRowModel,
  type CrewRowThread,
} from "./CrewRows.logic";

/** A crewmate's corner mark: amber while it needs the person, red while something of it is broken. */
export type CrewStripMark = "attention" | "failed";

/** Each crewmate's Crew tab row, by handle: what its face, its mark and its needs are read from. */
export function crewStripModels(input: {
  readonly snapshot: CrewSnapshot;
  readonly view: Pick<CrewView, "crewmates" | "lead" | "personLands">;
  readonly threadOf: (handle: string) => CrewRowThread;
  readonly mateName: string;
}): ReadonlyMap<string, CrewRowModel> {
  const needs = crewNeedsByHandle(input.snapshot.attention, input.snapshot.crewmates);
  return new Map(
    input.view.crewmates.map((row) => [
      row.crewmate.handle,
      crewRowModel({
        row,
        snapshot: input.snapshot,
        view: input.view,
        thread: input.threadOf(row.crewmate.handle),
        attention: needs.get(row.crewmate.handle) ?? [],
        mateName: input.mateName,
      }),
    ]),
  );
}

/** A crewmate's face on the line, and its mark: its row's face, red over amber. */
export function crewStripFace(model: CrewRowModel): {
  readonly face: MateMarkState;
  readonly mark: CrewStripMark | null;
} {
  const lines = [model.line3, ...model.needs.map((need) => need.line)];
  const broken = lines.some((line) => line?.tone === "failed");
  return {
    face: model.pose,
    mark: broken ? "failed" : model.needsYou ? "attention" : null,
  };
}

/** One crewmate that needs the person: what it is on, what it needs, and its review when it has one. */
export interface CrewStripNeed {
  readonly handle: string;
  /** The piece of work it is on; `null` while it is on none. */
  readonly piece: string | null;
  readonly line: CrewRowLine;
  /** The finished work its *Review* opens; `null` where what it needs is not a review. */
  readonly review: string | null;
}

/** A piece of work on the crew's plan, and where it stands. */
export interface CrewStripPiece {
  readonly id: string;
  readonly title: string;
  readonly handle: string;
  readonly note: CrewRowLine | null;
}

export interface CrewStripPlan {
  /** In the Mate's code. */
  readonly done: number;
  /** Every piece on the plan. */
  readonly total: number;
  readonly waiting: ReadonlyArray<CrewStripPiece>;
  readonly building: ReadonlyArray<CrewStripPiece>;
  /** The first queued pieces, in the order they start. */
  readonly next: ReadonlyArray<CrewStripPiece>;
  /** Queued past those. */
  readonly moreNext: number;
}

export interface CrewStripStanding {
  /** One per crewmate that needs the person, in the crew's order. */
  readonly needs: ReadonlyArray<CrewStripNeed>;
  /** `null` while the plan holds no piece of work. */
  readonly plan: CrewStripPlan | null;
  /** While the crew works on its own: what it spent against its limits, and the tab's line for it. */
  readonly run: { readonly limits: string; readonly words: string } | null;
}

/** The queued pieces the plan's popover names; the rest are "and N more". */
const NEXT_SHOWN = 3;

const OFF_THE_PLAN: ReadonlySet<CrewTask["state"]> = new Set(["proposed", "discarded"]);
const WAITS: ReadonlySet<CrewTask["state"]> = new Set([
  "ready",
  "waiting-on-you",
  "blocked",
  "parked",
]);
const BUILDING: ReadonlySet<CrewTask["state"]> = new Set([
  "working",
  "rework",
  "merging",
  "checking",
  "review",
  "landing",
]);

/** The run while the crew works on its own; a finished or stopped one says nothing on the line. */
function runOnItsOwn(run: CrewRun | null): CrewRun | null {
  return run !== null && (run.state === "running" || run.state === "paused") ? run : null;
}

export function crewStripStanding(input: {
  readonly snapshot: CrewSnapshot;
  readonly models: ReadonlyMap<string, CrewRowModel>;
  /** The crew's order, the lead first. */
  readonly handles: ReadonlyArray<string>;
  readonly workingCount: number;
  readonly mateName: string;
  readonly nowMs: number;
}): CrewStripStanding {
  const { snapshot, models } = input;
  const attention = snapshot.attention;

  const needs = input.handles.flatMap((handle): ReadonlyArray<CrewStripNeed> => {
    const model = models.get(handle);
    if (model === undefined || !model.needsYou) return [];
    const first = model.needs[0];
    const plan = attention.find((row) => row.kind === "plan" && row.handle === handle);
    const line: CrewRowLine | null =
      first?.line ??
      (plan === undefined
        ? null
        : { text: crewNeedSentence(plan, snapshot, input.mateName), tone: "ink" });
    if (line === null) return [];
    const review = first?.actions.find((action) => action.kind === "review");
    return [
      {
        handle,
        piece: model.line2?.tone === "ink-2" ? model.line2.text : null,
        line,
        review: review?.kind === "review" ? review.taskId : null,
      },
    ];
  });

  const tasks = snapshot.board.tasks
    .filter((task) => !OFF_THE_PLAN.has(task.state))
    .toSorted((left, right) => left.number - right.number);
  const asked = new Set(attention.flatMap((row) => (row.taskId === null ? [] : [row.taskId])));
  const open = tasks.filter((task) => task.state !== "landed");
  const waits = (task: CrewTask) => WAITS.has(task.state) || asked.has(task.id);
  const needOf = (task: CrewTask): CrewRowLine | null => {
    const row = attention.find((entry) => entry.taskId === task.id);
    if (row === undefined) return null;
    return models.get(task.owner)?.needs.find((need) => need.id === row.id)?.line ?? null;
  };
  const standingOf = (task: CrewTask): CrewRowLine | null => {
    const model = models.get(task.owner);
    return model?.line2?.text === task.title ? model.line3 : null;
  };
  const afterOf = (task: CrewTask): CrewRowLine | null => {
    const waitingFor = task.dependsOn
      .map((id) => snapshot.board.tasks.find((entry) => entry.id === id))
      .find((entry) => entry !== undefined && entry.state !== "landed");
    return waitingFor === undefined
      ? null
      : { text: crewAfterWord(waitingFor.title), tone: "muted" };
  };
  const piece = (task: CrewTask, note: CrewRowLine | null): CrewStripPiece => ({
    id: task.id,
    title: task.title,
    handle: task.owner,
    note,
  });
  const queued = open.filter((task) => task.state === "queued" && !waits(task));

  const run = runOnItsOwn(snapshot.run);
  const waitsOnYou = attention.length > 0;
  return {
    needs,
    plan:
      tasks.length === 0
        ? null
        : {
            done: tasks.length - open.length,
            total: tasks.length,
            waiting: open.filter(waits).map((task) => piece(task, needOf(task))),
            building: open
              .filter((task) => BUILDING.has(task.state) && !waits(task))
              .map((task) => piece(task, standingOf(task))),
            next: queued.slice(0, NEXT_SHOWN).map((task) => piece(task, afterOf(task))),
            moreNext: Math.max(0, queued.length - NEXT_SHOWN),
          },
    run:
      run === null
        ? null
        : {
            limits: crewRunLimitsWords(
              run,
              crewRunStanding(run, {
                workingCount: input.workingCount,
                tasks: snapshot.board.tasks,
                waitsOnYou,
                nowMs: input.nowMs,
              }).elapsedMs,
            ),
            words: crewModeLine({
              run,
              workingCount: input.workingCount,
              tasks: snapshot.board.tasks,
              waitsOnYou,
              nowMs: input.nowMs,
            }).words,
          },
  };
}
