/**
 * A crew's run as its task's work: the moment `processSteps` draws in the task's card, the sheet's
 * Now and the Mate's popover alike. The lead writing its plan, the plan waiting for the person's
 * Accept, then Build with one row per piece (its builder's face and its title) and the lead's own
 * question at its top, and the Mate opening the Draft once every piece is in.
 *
 * Each piece stands where the run's standing places it (`crewRunStanding`): a question, a failed
 * check or a finished piece nobody reviews waits on the person; the rest build, wait their turn or
 * are in. Once every piece is in, Build is done and the run waits for its finish: its lead's, or
 * with no lead the person's (`opening`'s `finish`). A run anywhere else (starting, paused, at a limit, stopped, ended) is no moment of the
 * card: `null`, and its own card says it.
 */
import type { CrewRun, CrewSnapshot, Crewmate } from "@t3tools/contracts";

import type {
  ProcessCrew,
  ProcessMate,
  ProcessNeed,
  ProcessPerson,
  ProcessPiece,
  ProcessQuestion,
  WorkProcess,
} from "../work/processSteps.ts";
import { crewRunStanding } from "./crewRunStanding.ts";
import { crewBrokeWords, crewTaskName } from "./phrases.ts";

export interface CrewWorkFacts {
  /** The Mate's crew as its feed last said it. */
  readonly snapshot: CrewSnapshot;
  /** The card whose run it is; `null` for the crew's current run, whichever card named it. */
  readonly ask: string | null;
  /** The Mate whose crew it is: it opens the Draft once every piece is in. */
  readonly mate: ProcessMate;
  /** Who answers the crew and accepts its work. */
  readonly owner: ProcessPerson;
  /** The crewmates whose turn runs now, by handle. */
  readonly working: ReadonlySet<string>;
  readonly nowMs: number;
}

const processMate = (crewmate: Pick<Crewmate, "handle" | "displayName" | "tint">): ProcessMate => ({
  id: crewmate.handle,
  name: crewmate.displayName,
  tint: crewmate.tint,
});

/** The crew as a work's card heads it: its name, its lead and its builders. */
function crewOf(snapshot: CrewSnapshot): ProcessCrew {
  const lead = snapshot.crewmates.find((row) => row.kind === "lead");
  return {
    name: snapshot.crew?.name ?? "",
    lead: lead === undefined ? undefined : processMate(lead),
    builders: snapshot.crewmates.filter((row) => row.kind === "writer").map(processMate),
  };
}

/**
 * The crew that built a Draft: the one whose last run worked in it, by its repository and number;
 * `undefined` for a Draft no run of the crew names (a run that opened its own records none).
 */
export function crewOfDraft(
  snapshot: CrewSnapshot,
  draft: { readonly repo: string; readonly number: number },
): ProcessCrew | undefined {
  const worked = snapshot.run?.draft;
  return snapshot.crew === null ||
    worked === undefined ||
    worked.repo !== draft.repo ||
    worked.number !== draft.number
    ? undefined
    : crewOf(snapshot);
}

/** Where a crew's run stands as its task's work; `null` for a run the card does not draw. */
export function crewWorkProcess(facts: CrewWorkFacts): WorkProcess | null {
  const { snapshot, mate, owner } = facts;
  const run: CrewRun | null = snapshot.run;
  const standing = crewRunStanding(
    {
      snapshot,
      ...(facts.ask === null ? {} : { card: { ask: facts.ask, proposes: false } }),
      mateName: mate.name,
      nowMs: facts.nowMs,
      working: facts.working,
      meter: "unknown",
      // Every piece placed as it waits on whoever runs the crew; whose step it is, `owner` says.
      acts: true,
      canFix: () => true,
    },
    run,
  );
  const crew = crewOf(snapshot);
  const work = { process: "work", mate, owner, crew } as const;
  const builderOf = (handle: string): ProcessMate => {
    const row = snapshot.crewmates.find((crewmate) => crewmate.handle === handle);
    return row === undefined ? { id: handle, name: handle, tint: "slate" } : processMate(row);
  };
  const leadRow = snapshot.crewmates.find((row) => row.kind === "lead");
  const leadAsks = snapshot.attention.find(
    (row) => row.kind === "question" && row.taskId === null && row.handle === leadRow?.handle,
  );
  const needs: ReadonlyArray<ProcessNeed> =
    leadRow === undefined || leadAsks === undefined
      ? []
      : [
          {
            kind: "question",
            id: leadAsks.id,
            asker: processMate(leadRow),
            question: {
              id: leadAsks.id,
              text: leadAsks.text ?? "",
              choices: leadAsks.choices ?? [],
            },
            since: leadAsks.at,
          },
        ];
  const onPlan = standing.pieces.filter((piece) => piece.lane !== "off");
  const pieceOf = (placed: (typeof onPlan)[number]): ProcessPiece => {
    const { task, need } = placed;
    // The last question the person answered on it: its answered line stands while the piece builds on.
    const answered: ReadonlyArray<ProcessQuestion> =
      task.answered === undefined
        ? []
        : [
            {
              id: `answered:${task.id}`,
              text: task.answered.question,
              choices: [],
              answer: { choice: task.answered.answer, at: task.answered.at },
            },
          ];
    const base = {
      id: task.id,
      title: crewTaskName(task.title),
      builder: builderOf(task.owner),
      ...(answered.length === 0 ? {} : { questions: answered }),
    };
    const since = need?.at ?? task.createdAt;
    switch (placed.kind) {
      case "added":
        return {
          ...base,
          state: "done",
          tookMs:
            task.startedAt === undefined || task.landedAt === null
              ? undefined
              : Date.parse(task.landedAt) - Date.parse(task.startedAt),
        };
      case "next":
        return { ...base, state: "queued" };
      case "asks":
        return {
          ...base,
          state: "asks",
          since,
          questions: [
            ...answered,
            {
              id: need?.id ?? task.id,
              text: need?.text ?? task.question ?? "",
              choices: need?.choices ?? [],
            },
          ],
        };
      case "ready":
        return { ...base, state: "review", since };
      case "broke": {
        const { word, detail } = crewBrokeWords(need, task, snapshot, mate.name);
        return { ...base, state: "failed", since, word, reason: detail };
      }
      default:
        return { ...base, state: "running" };
    }
  };
  // The plan stands from when the person accepted it, else from the newest piece its lead proposed.
  const planned = onPlan
    .filter((piece) => piece.task.source === "lead")
    .map((piece) => piece.task.acceptedAt ?? piece.task.createdAt)
    .sort()
    .at(-1);
  const plan = planned === undefined ? undefined : { at: planned };
  switch (standing.phase) {
    case "planning":
      return { ...work, at: "planning", needs };
    case "running": {
      const proposed = onPlan.filter((piece) => piece.task.state === "proposed");
      const built = onPlan.filter((piece) => piece.task.state !== "proposed").map(pieceOf);
      if (proposed.length > 0)
        return {
          ...work,
          at: "plan",
          pieces: proposed.map(({ task }) => ({
            id: task.id,
            title: crewTaskName(task.title),
            builder: builderOf(task.owner),
          })),
          built,
          needs,
        };
      if (standing.allIn)
        return {
          ...work,
          at: "opening",
          plan,
          finish: crew.lead === undefined ? "person" : "lead",
        };
      return { ...work, at: "building", plan, pieces: built, needs };
    }
    case "finishing":
      return { ...work, at: "opening", plan };
    default:
      return null;
  }
}

/**
 * The quiet presses behind a crew work card's ···, for what this reader may do: Finish while a
 * lead is to finish a run whose pieces are all in, the person's way out should the lead not, then
 * the run's Stop. With no lead, Finish is the person's step itself, not a quiet press.
 */
export function crewWorkMenu(
  process: WorkProcess | null,
  may: { readonly stop: boolean; readonly finish: boolean },
): ReadonlyArray<"stop" | "finish"> {
  const finishes = may.finish && process?.at === "opening" && process.finish === "lead";
  return [...(finishes ? ["finish" as const] : []), ...(may.stop ? ["stop" as const] : [])];
}
