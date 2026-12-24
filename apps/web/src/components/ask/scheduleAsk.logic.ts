/**
 * A schedule a Mate proposes in its answer, as a `schedule-ask` fence: recurring work its
 * project's automated Mates get as a task each time it is due ("every night: update the
 * dependencies and run the tests"). The card reads it as HQ's schedule would hold it: a name, the
 * brief each task carries, and when it repeats. Its press makes that schedule through the
 * Automation section's own write (`schedule-make`), and the card reads the result back from the
 * project's schedules HQ lists, never from the press.
 */
import { agentCard, type ScheduleAsk } from "@t3tools/shared/agentCards";
import type { HqScheduleRequest, HqScheduleView } from "@t3tools/shared/hqIntake";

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

/** What the Mate is told of a Not now: the schedule it proposed, by its name. */
export function scheduleAskNotNowWords(ask: Pick<ScheduleAsk, "name">): string {
  return `Not now: no schedule for “${ask.name}”.`;
}

const FENCE = /```schedule-ask[^\n]*\n([\s\S]*?)```/gu;
const asked = new WeakMap<ChatMessage, ReadonlyArray<ScheduleAsk>>();

/** The schedule asks a Mate's message proposes. */
function asksIn(message: ChatMessage): ReadonlyArray<ScheduleAsk> {
  let asks = asked.get(message);
  if (asks === undefined) {
    asks = [...message.text.matchAll(FENCE)].flatMap((match) => {
      const ask = agentCard("schedule-ask", match[1] ?? "");
      return ask === null ? [] : [ask];
    });
    asked.set(message, asks);
  }
  return asks;
}

/**
 * The asks the person said Not now to: a message of theirs after the ask that opens with the words
 * the card sends (`scheduleAskNotNowWords`). Writing about anything else keeps an ask open.
 */
export function scheduleAsksSetAside(messages: ReadonlyArray<ChatMessage>): ReadonlySet<string> {
  const setAside = new Set<string>();
  const open = new Map<string, string>();
  for (const message of messages) {
    if (message.role === "assistant") {
      for (const ask of asksIn(message)) open.set(scheduleAskNotNowWords(ask), ask.key);
      continue;
    }
    if (message.role !== "user" || open.size === 0) continue;
    const key = open.get(message.text.trim().split("\n", 1)[0] ?? "");
    if (key !== undefined) setAside.add(key);
  }
  return setAside;
}
