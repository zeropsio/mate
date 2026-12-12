/** One menu line directs people to all the kept-code questions. */
import { oneOrMany } from "@t3tools/shared/listWords";
export function keptCodeLine(count: number): string | undefined {
  if (count === 0) return undefined;
  return oneOrMany(
    count,
    "1 question about kept code",
    `${String(count)} questions about kept code`,
  );
}
