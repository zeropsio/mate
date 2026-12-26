/**
 * A schedule a Mate proposes in its answer, as a `schedule-ask` fence: recurring work its
 * project's automated Mates get as a task each time it is due ("every night: update the
 * dependencies and run the tests"). The card reads it as HQ's schedule would hold it: a name, the
 * brief each task carries, and when it repeats. Its press makes that schedule through the
 * Automation section's own write (`schedule-make`), and the card reads the result back from the
 * project's schedules HQ lists, never from the press.
 */
import type { ScheduleAsk } from "@t3tools/shared/agentCards";
import type { HqScheduleRequest, HqScheduleView } from "@t3tools/shared/hqIntake";
import {
  scheduleAsksIn,
  type ScheduleAsksRead,
  withPersonsWords,
  withScheduleAsks,
} from "@t3tools/shared/scheduleAsks";

import type { ChatMessage } from "~/types";

/** The schedule as HQ takes it: in the Mate's zone, else the zone of the person who presses. */
export function scheduleAskRequest(ask: ScheduleAsk, localZone: string): HqScheduleRequest {
  return {
    name: ask.name,
    brief: ask.brief,
    rule: { ...ask.rule, timeZone: ask.timeZone ?? localZone },
  };
}

/** The schedule HQ lists for it: the one by its name, the person's own edit of the brief kept. */
export function scheduleAskMade(
  ask: Pick<ScheduleAsk, "name">,
  schedules: ReadonlyArray<HqScheduleView>,
): HqScheduleView | undefined {
  const name = ask.name.toLowerCase();
  return schedules.find((schedule) => schedule.name.trim().toLowerCase() === name);
}

const asked = new WeakMap<ChatMessage, ReadonlyArray<ScheduleAsk>>();

/** The schedule asks a Mate's message proposes. */
function asksIn(message: ChatMessage): ReadonlyArray<ScheduleAsk> {
  let asks = asked.get(message);
  if (asks === undefined) {
    asks = scheduleAsksIn(message.text);
    asked.set(message, asks);
  }
  return asks;
}

/** The asks the person said Not now to, by key. */
export function scheduleAsksSetAside(messages: ReadonlyArray<ChatMessage>): ReadonlySet<string> {
  let read: ScheduleAsksRead<ScheduleAsk> = { open: [], setAside: [] };
  for (const message of messages) {
    if (message.role === "assistant") read = withScheduleAsks(read, asksIn(message));
    else if (message.role === "user") read = withPersonsWords(read, message.text);
  }
  return new Set(read.setAside);
}
