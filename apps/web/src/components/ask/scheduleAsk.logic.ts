/**
 * A schedule a Mate proposes in its answer, as a `schedule-ask` fence: recurring work its
 * project's automated Mates get as a task each time it is due ("every night: update the
 * dependencies and run the tests"). The card reads it as HQ's schedule would hold it: a name, the
 * brief each task carries, and when it repeats. Its press makes that schedule through the
 * Automation section's own write (`schedule-make`).
 */
import type { TaskSourceSettingValue } from "@t3tools/client-runtime/data";
import type { ScheduleAsk } from "@t3tools/shared/agentCards";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { HqScheduleRequest, HqScheduleView } from "@t3tools/shared/hqIntake";

import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import { useProposalDecision } from "~/zerops/proposalRecord";
import { useScheduleCard } from "~/zerops/useTaskSourceSettings";

/** The schedule as HQ takes it: in the Mate's zone, else the zone of the person who presses. */
export function scheduleAskRequest(
  ask: ScheduleAsk,
  localZone: string,
  projectId: string,
  threadId: string,
) {
  return {
    card: `schedule:${projectId}:${threadId}:${ask.key}`,
    name: ask.name,
    brief: ask.brief,
    rule: { ...ask.rule, timeZone: ask.timeZone ?? localZone },
  };
}

/** The feedback that the card draws under its own press. */
export type SchedulePress =
  | { readonly kind: "idle" }
  | { readonly kind: "working" }
  | { readonly kind: "refused"; readonly words: string };

export type ScheduleAskEnd = HqScheduleView | "deleted" | "created" | null | undefined;

declare const read: unique symbol;
type Word =
  | "listed"
  | "working"
  | "refused"
  | "unresolved"
  | "deleted"
  | "created"
  | "absent"
  | "not-known";
type Standing = {
  [W in Word]: {
    readonly word: W;
    readonly [read]: W;
    readonly made: ScheduleAskEnd;
    readonly press: SchedulePress;
  };
}[Word];

function standing(
  word: Word,
  made: Standing["made"],
  press: SchedulePress = { kind: "idle" },
): Standing {
  return { word, made, press } as Standing;
}

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * How the card's schedule stands. A schedule HQ bound to no card may be this one's from before the
 * binding, but only under the card's own name: the form then kept it.
 */
export function scheduleAskStanding(
  request: HqScheduleRequest,
  { setting, action }: TaskSourceSettingValue<"hqAppSchedules">,
  {
    answered,
    lists,
    after,
  }: { readonly answered: boolean | null; readonly lists: boolean; readonly after: number | null },
): Standing {
  if (!lists)
    return answered === true ? standing("created", "created") : standing("not-known", undefined);
  if (setting.state === "known" && request.card !== null) {
    const listed = setting.held.find((schedule) => schedule.card === request.card);
    if (listed !== undefined) return standing("listed", listed);
    if (
      answered &&
      after !== null &&
      setting.sequence !== undefined &&
      setting.sequence > after &&
      !setting.stale &&
      !setting.unread &&
      setting.held.every(
        (schedule) => schedule.card != null || nameKey(schedule.name) !== nameKey(request.name),
      )
    )
      return standing("deleted", "deleted");
  }
  if (answered || (action.kind === "done" && action.verb === "schedule-make"))
    return standing("created", "created");
  if (action.kind === "working" && action.verb === "schedule-make")
    return standing("working", undefined, { kind: "working" });
  if (action.verb === "schedule-make" && (action.kind === "failed" || action.kind === "unresolved"))
    return standing(action.kind === "failed" ? "refused" : "unresolved", undefined, {
      kind: "refused",
      words: action.words,
    });
  if (setting.state === "known" && !setting.stale) {
    if (answered === null) return standing("not-known", null);
    return standing("absent", undefined);
  }
  return standing(
    "not-known",
    setting.state === "unread" || setting.state === "reading" ? null : undefined,
  );
}

export function useScheduleAsk(
  ask: ScheduleAsk,
  {
    appId,
    lists,
    projectId,
    threadRef,
    zone,
  }: {
    readonly appId: string | null;
    readonly lists: boolean;
    readonly projectId: string | undefined;
    readonly threadRef: ScopedThreadRef;
    readonly zone: string;
  },
) {
  const request = scheduleAskRequest(ask, zone, projectId ?? "", threadRef.threadId);
  const kept = useProposalDecision(request.card, projectId);
  const answered =
    kept.known || kept.unread || kept.unreachable ? kept.decision?.state === "done" : null;
  const { controls, after } = useScheduleCard(
    appId,
    request.card,
    answered === true,
    kept.readAgain,
  );
  const person = useRecordedPerson(kept.decision?.by ?? null);
  const result = scheduleAskStanding(request, controls.read, { answered, lists, after });
  return {
    ...result,
    answeredBy: result.made
      ? person === "you"
        ? "You"
        : (person ??
          (controls.read.action.kind === "done" && controls.read.action.verb === "schedule-make"
            ? "You"
            : "An Owner or Admin"))
      : undefined,
    request,
    controls,
    create: () => controls.write({ kind: "schedule-make", request }),
  };
}
