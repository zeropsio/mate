import type { ScheduleAsk } from "@t3tools/shared/agentCards";
import {
  scheduleAsksIn,
  type ScheduleAsksRead,
  withPersonsWords,
  withScheduleAsks,
} from "@t3tools/shared/scheduleAsks";

import type { ChatMessage } from "~/types";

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
