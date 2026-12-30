/**
 * Usage › Pictures and videos: HQ's rows (`GET /api/made/usage`), each a day's makes of one payer,
 * project, Mate, person, kind and model, summed and split as the page shows them.
 */
import { countWords, listWords } from "@t3tools/shared/listWords";

export interface MadeUsageRow {
  readonly day: string;
  readonly payer: "organization" | "own";
  readonly project: string;
  readonly mate: string;
  /** Who asked: a person by name, or none for an agent's own make in an automated Mate. */
  readonly person: string | null;
  readonly kind: "picture" | "video";
  readonly model: string;
  readonly made: number;
  readonly failed: number;
  readonly seconds: number;
  readonly usd: number;
}

export type MadeSplit = "project" | "mate" | "person" | "model";

export interface MadeSum {
  readonly usd: number;
  readonly pictures: number;
  readonly videos: number;
  readonly failed: number;
}

export function sumMade(rows: ReadonlyArray<MadeUsageRow>): MadeSum {
  let usd = 0;
  let pictures = 0;
  let videos = 0;
  let failed = 0;
  for (const row of rows) {
    usd += row.usd;
    failed += row.failed;
    if (row.kind === "picture") pictures += row.made;
    else videos += row.made;
  }
  return { usd, pictures, videos, failed };
}

/** `214 pictures and 9 videos`; a failure, which costs nothing, is not counted here. */
export const madeWords = ({ pictures, videos }: Pick<MadeSum, "pictures" | "videos">): string =>
  listWords(
    [
      pictures > 0 ? countWords(pictures, "picture") : "",
      videos > 0 ? countWords(videos, "video") : "",
    ].filter((each) => each !== ""),
  ) || "Nothing made";

export function splitMade(
  rows: ReadonlyArray<MadeUsageRow>,
  by: MadeSplit,
): ReadonlyArray<{ readonly key: string; readonly name: string; readonly sum: MadeSum }> {
  const parts = new Map<string, MadeUsageRow[]>();
  for (const row of rows) {
    const key = (by === "person" ? row.person : row[by]) ?? "Its agent";
    parts.set(key, [...(parts.get(key) ?? []), row]);
  }
  return [...parts]
    .map(([key, part]) => ({ key, name: key, sum: sumMade(part) }))
    .toSorted((a, b) => b.sum.usd - a.sum.usd);
}

/** A member's month by who paid: the organisation's key, then their own. */
export const whoPaidMade = (rows: ReadonlyArray<MadeUsageRow>, organization: string) =>
  (["organization", "own"] as const).flatMap((payer) => {
    const part = rows.filter((row) => row.payer === payer);
    return part.length === 0
      ? []
      : [{ name: payer === "own" ? "Your own key" : organization, sum: sumMade(part) }];
  });
