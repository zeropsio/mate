/** When a schedule runs, in words: every surface names its days the same. */
import type { HqWaitRule } from "./hqStream.ts";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The days it runs on, inside a line: "every Monday", "every weekday". */
export function scheduleDays({ every, day }: Pick<HqWaitRule, "every" | "day">): string {
  if (every === "day") return "every day";
  return every === "weekday" ? "every weekday" : `every ${DAYS[day ?? 1]}`;
}
