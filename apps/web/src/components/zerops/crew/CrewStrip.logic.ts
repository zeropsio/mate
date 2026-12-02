/**
 * The crew on the conversation's line (the owner, 2026-12-02: "it has extremely little
 * information value", then "this is a huge mess, it needs to be simplified"): each crewmate's
 * face and mark, then one item — how far the crew's plan is, marked while anything waits on the
 * person — whose popover holds what waits on them, what is being built, what is next, and where
 * the run stands against its limits.
 *
 * A crewmate's face and mark are its Crew tab row's (`crewRowModel`): one place decides them, so a
 * crewmate looks the same on the line, in the tab and in the menu. The mark keeps `MateDot`'s
 * meanings: amber while it needs the person, red while something of it is broken.
 *
 * The crew's plan is its pieces by where they stand: a piece the person is asked
 * about waits on them (its crewmate's need says it) and is not being built; one being made,
 * checked or reviewed is being built;
 * queued ones are next, in the order they start. A piece the lead proposed and nobody started, or
 * one dropped, is not on the plan.
 *
 * Pure: the threads' facts and the clock are handed in.
 */
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewAfterWord,
  crewNeedSentence,
  crewRunLimitsWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewRun, CrewSnapshot, CrewTask } from "@t3tools/contracts";
import type { MateMarkState } from "@t3tools/shared/brand";

import { crewPlanProgress, crewRunStanding } from "./CrewHead.logic";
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
  /** The piece it is on; `null` while it is on none. */
  readonly piece: string | null;
  readonly line: CrewRowLine;
  /** The finished work its *Review* opens; `null` where what it needs is not a review. */
  readonly review: string | null;
}

/** A piece on the crew's plan, and where it stands. */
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
  readonly building: ReadonlyArray<CrewStripPiece>;
  /** The first queued pieces, in the order they start. */
  readonly next: ReadonlyArray<CrewStripPiece>;
  /** Queued past those. */
  readonly moreNext: number;
}

export interface CrewStripStanding {
  /** One per crewmate that needs the person, in the crew's order. */
  readonly needs: ReadonlyArray<CrewStripNeed>;
  /** `null` while the plan holds no piece. */
  readonly plan: CrewStripPlan | null;
  /**
   * While the crew works on its own, where it stands against its limits: money where its logins
   * cost money, its plan's usage where a plan limits it, its hours (`crewRunLimitsWords`).
   */
  readonly run: string | null;
}

/** The line's one item after the faces: how far the plan is, and whether anything waits on you. */
export interface CrewStripItem {
  /** `null` while the plan holds no piece. */
  readonly plan: { readonly done: number; readonly total: number } | null;
  /** Something of the crew waits on the person: the item's amber dot. */
  readonly waits: boolean;
}

/** The item, or `null` while the crew has no plan and nothing waits on the person. */
export function crewStripItem(standing: CrewStripStanding): CrewStripItem | null {
  const waits = standing.needs.length > 0;
  if (standing.plan === null && !waits) return null;
  return {
    plan: standing.plan === null ? null : { done: standing.plan.done, total: standing.plan.total },
    waits,
  };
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
  /** Whether the crew's run costs money or a plan's usage, and that plan (`crewMetered`). */
  readonly meter: CrewMeter;
  readonly plan: string;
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
  const progress = crewPlanProgress(snapshot.board.tasks);
  return {
    needs,
    plan:
      progress === null
        ? null
        : {
            ...progress,
            building: open
              .filter((task) => BUILDING.has(task.state) && !waits(task))
              .map((task) => piece(task, standingOf(task))),
            next: queued.slice(0, NEXT_SHOWN).map((task) => piece(task, afterOf(task))),
            moreNext: Math.max(0, queued.length - NEXT_SHOWN),
          },
    run:
      run === null
        ? null
        : crewRunLimitsWords(
            run,
            crewRunStanding(run, {
              workingCount: input.workingCount,
              tasks: snapshot.board.tasks,
              waitsOnYou,
              nowMs: input.nowMs,
            }).elapsedMs,
            input.meter,
            input.plan,
          ),
  };
}
