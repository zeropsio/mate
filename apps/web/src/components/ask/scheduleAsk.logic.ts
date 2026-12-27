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
import { useId, useState } from "react";

import { useProposalDecision } from "~/zerops/proposalRecord";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";

/** The schedule as HQ takes it: in the Mate's zone, else the zone of the person who presses. */
export function scheduleAskRequest(ask: ScheduleAsk, localZone: string): HqScheduleRequest {
  return {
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

/**
 * What became of the ask: the rule HQ lists or accepted, else, by HQ's record that it was answered,
 * `deleted`, or `created` for a reader HQ lists no schedules to. `null` while either is read,
 * `undefined` for an ask nobody answered.
 */
export type ScheduleAskEnd =
  | Pick<HqScheduleView, "rule">
  | "deleted"
  | "created"
  | null
  | undefined;

declare const read: unique symbol;
type Word =
  | "listed"
  | "accepted"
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

/**
 * The listed rule includes edits. Only this card's own acceptance can stand in for a failed read.
 * `answered`: whether HQ holds the ask as answered, `null` while that is read. `lists`: whether HQ
 * lists the project's schedules to the reader.
 */
export function scheduleAskStanding(
  ask: Pick<ScheduleAsk, "name">,
  { setting, action }: TaskSourceSettingValue<"hqAppSchedules">,
  { answered, lists }: { readonly answered: boolean | null; readonly lists: boolean },
): Standing {
  if (!lists)
    return answered === true ? standing("created", "created") : standing("not-known", undefined);
  if (setting.state === "known") {
    const name = ask.name.toLowerCase();
    const listed = setting.held.find((schedule) => schedule.name.trim().toLowerCase() === name);
    if (listed !== undefined) return standing("listed", listed);
  }
  if (action.acceptedSchedule !== undefined)
    return standing("accepted", { rule: action.acceptedSchedule });
  if (action.kind === "working") return standing("working", undefined, { kind: "working" });
  if (action.kind === "failed" || action.kind === "unresolved")
    return standing(action.kind === "failed" ? "refused" : "unresolved", undefined, {
      kind: "refused",
      words: action.words,
    });
  if (setting.state === "known" && !setting.stale) {
    if (answered === null) return standing("not-known", null);
    return answered ? standing("deleted", "deleted") : standing("absent", undefined);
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
  const card = useId();
  // A press the person left for the form is over: the next one is a request of its own.
  const [round, setRound] = useState(0);
  const schedules = useAppTaskSource("hqAppSchedules", appId, `${card}:${ask.key}:${round}`);
  const request = scheduleAskRequest(ask, zone);
  // HQ keeps what became of the ask under this id, whoever made or deleted its schedule.
  const kept = useProposalDecision(
    `schedule:${projectId ?? ""}:${threadRef.threadId}:${ask.key}`,
    projectId,
  );
  const answered =
    kept.known || kept.unread || kept.unreachable ? kept.decision?.state === "done" : null;
  return {
    ...scheduleAskStanding(ask, schedules.read, { answered, lists }),
    request,
    create: () => schedules.write({ kind: "schedule-make", request }),
    forget: () => setRound((current) => current + 1),
  };
}
