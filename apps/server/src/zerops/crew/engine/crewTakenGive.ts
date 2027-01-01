/**
 * A person's Take onto a crew (Board protocol 6): HQ hands the Mate the taken task with the crew
 * the Take names (`HqTakeTaskRequest.crew`), and the Mate gives it to that crew itself, so a tab
 * that closes after its Take leaves nothing half: the crew's brief becomes the task, and its run
 * starts for it from the Mate's main conversation (`from.task`), its title the lead's goal, as one
 * crew-files put job (`writeThenPress`). While another crew works, the start waits as this
 * crew's Up next and holds the task as well.
 *
 * A Take the crew cannot start (its home unreadable, the crew gone, the start refused) has its
 * brief written back and is answered with why (`CrewTakeRefused`): the Mate then takes the task into
 * its main conversation as any Take, its card saying so, and a task HQ holds for this Mate is never
 * left unworked. A task being given is answered as held while its job runs: HQ tells the frame again
 * until the task starts.
 *
 * @module crew/engine/crewTakenGive
 */
import {
  CrewTake,
  type CrewCommandError,
  type CrewFiles,
  type CrewFilesPut,
  type CrewFilesSaved,
  type CrewTakeRefused,
  type TakenTaskBrief,
  type ZeropsUserId,
} from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseBrief,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { TurnPrincipal } from "../../ZeropsTurnAdmission.ts";
import type { BoardGiving } from "./placedFrom.ts";

/** The crew home's files a give writes: the brief, and the home that names its title. */
const BRIEF_FILES: ReadonlySet<string> = new Set([CREW_HOME_FILE, CREW_BRIEF_FILE]);

const decodeCrewTake = Schema.decodeUnknownOption(CrewTake);

export interface CrewTakenGiveDoors {
  readonly readFiles: (crewId: string) => Effect.Effect<CrewFiles, CrewCommandError>;
  readonly writeFiles: (
    files: CrewFilesPut,
    principal: TurnPrincipal,
    /** What HQ gave, for the start among the presses: no client's put names one. */
    giving?: BoardGiving,
  ) => Effect.Effect<CrewFilesSaved, CrewCommandError>;
}

/** A taken task HQ handed with the crew its Take names (`ZeropsTakenTasks.TakenCrewGiveInput`). */
export interface TakenCrewGiveInput {
  readonly task: TakenTaskBrief;
  /** The taken frame's `crew`, as HQ handed it. */
  readonly crew: unknown;
  /** The Mate's main conversation, where the crew's card stands. */
  readonly main: string;
  /** The Mate's owner, who took it: the run is theirs. */
  readonly startedBy: ZeropsUserId;
}

/** `null`: the crew holds the task, or is being given it; else why the Mate takes it itself. */
export type CrewTakenGive = (input: TakenCrewGiveInput) => Effect.Effect<CrewTakeRefused | null>;

const refusedBy = (
  named: Pick<CrewTakeRefused, "crewId" | "crew">,
  { reason, about }: Pick<CrewCommandError, "reason" | "about">,
): CrewTakeRefused => ({ ...named, reason, ...(about === undefined ? {} : { about }) });

export const makeCrewTakenGive = (doors: CrewTakenGiveDoors): CrewTakenGive => {
  const giving = new Set<string>();
  const give = ({ task, crew, main, startedBy }: TakenCrewGiveInput) =>
    Effect.gen(function* () {
      const take = Option.getOrUndefined(decodeCrewTake(crew));
      if (take === undefined) {
        yield* Effect.logWarning("crew: a take's crew could not be read", { taskId: task.id });
        return refusedBy({}, { reason: "wrong-state" });
      }
      const principal = { kind: "crew", startedBy, askedBy: startedBy } as const;
      const { crewId } = take;
      const had = yield* doors.readFiles(crewId).pipe(
        Effect.catchTags({
          CrewCommandError: (error) =>
            Effect.logWarning("crew: a taken task's crew could not be read", {
              taskId: task.id,
              reason: error.reason,
            }).pipe(Effect.as(refusedBy({ crewId }, error))),
        }),
      );
      if (!("files" in had)) return had;
      const definition = parseCrewHome("crew", had.files).definition;
      if (definition === undefined) {
        yield* Effect.logWarning("crew: a taken task's crew home is unreadable", {
          taskId: task.id,
          crewId,
        });
        return refusedBy(
          { crewId },
          { reason: had.files.length === 0 ? "no-crew" : "invalid-definition" },
        );
      }
      const title = task.source.title;
      const text = `${title}\n\n${task.body}`.trim();
      const files = renderCrewHome({ ...definition, brief: parseBrief(title, `${text}\n`) }).filter(
        (file) => BRIEF_FILES.has(file.path),
      );
      const from: BoardGiving = {
        conversationId: main,
        task: task.id,
        ...(task.take === undefined ? {} : { take: task.take }),
      };
      return yield* doors
        .writeFiles(
          {
            crewId: take.crewId,
            files,
            presses: [
              { _tag: "briefSave", apply: "nextTurn" },
              {
                _tag: "start",
                ...take.start,
                from,
                goal: title,
              },
            ],
          },
          principal,
          from,
        )
        .pipe(
          Effect.as(null),
          Effect.catchTags({
            CrewCommandError: (error) =>
              Effect.logWarning("crew: a taken task was not given to its crew", {
                taskId: task.id,
                crewId: take.crewId,
                reason: error.reason,
              }).pipe(
                // The brief it had is written back, so the crew never names a task it was not given.
                Effect.andThen(
                  doors.writeFiles(
                    {
                      crewId: take.crewId,
                      files: had.files.filter((file) => BRIEF_FILES.has(file.path)),
                      presses: [{ _tag: "briefSave", apply: "nextTurn" }],
                    },
                    principal,
                  ),
                ),
                Effect.ignore,
                Effect.as(refusedBy({ crewId, crew: definition.name }, error)),
              ),
          }),
        );
    });
  return (input) =>
    Effect.suspend(() => {
      if (giving.has(input.task.id)) return Effect.succeed(null);
      giving.add(input.task.id);
      // The give runs on its own: HQ's link closing while the crew's put still runs (a reconnect)
      // stops only the wait, and a frame told again meanwhile still finds the task being given,
      // so it starts no second run and is never the main conversation's as well.
      return Effect.forkDetach(
        give(input).pipe(Effect.ensuring(Effect.sync(() => giving.delete(input.task.id)))),
      ).pipe(Effect.flatMap(Fiber.join));
    });
};
