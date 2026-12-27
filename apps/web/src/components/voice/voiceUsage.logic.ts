/** What voice cost, from one row per day, Mate and person: every figure on the page is a sum of these. */

export interface VoiceCalls {
  readonly day: string;
  /** Null: the Mate is in no project (a Chief). */
  readonly project: string | null;
  readonly mate: string;
  readonly person: string;
  readonly minutes: number;
  readonly calls: number;
  /** The live voice, billed by the minute. */
  readonly voiceUsd: number;
  /** The model's own requests during the call. */
  readonly modelUsd: number;
  /** What those requests took and gave. */
  readonly tokens: number;
}

export type VoiceSplit = "project" | "mate" | "person";

export interface VoiceSum {
  readonly minutes: number;
  readonly calls: number;
  readonly voiceUsd: number;
  readonly modelUsd: number;
  readonly tokens: number;
  readonly usd: number;
}

export function sumCalls(rows: ReadonlyArray<VoiceCalls>): VoiceSum {
  const sum = { minutes: 0, calls: 0, voiceUsd: 0, modelUsd: 0, tokens: 0 };
  for (const row of rows) {
    sum.minutes += row.minutes;
    sum.calls += row.calls;
    sum.voiceUsd += row.voiceUsd;
    sum.modelUsd += row.modelUsd;
    sum.tokens += row.tokens;
  }
  return { ...sum, usd: sum.voiceUsd + sum.modelUsd };
}

export interface VoicePart {
  readonly name: string;
  /** The Mate's project, or nothing where the part is one. */
  readonly of: string | undefined;
  readonly sum: VoiceSum;
}

export const NO_PROJECT = "No project";

/** The parts of the calls by one dimension, the dearest first. */
export function splitCalls(
  rows: ReadonlyArray<VoiceCalls>,
  by: VoiceSplit,
): ReadonlyArray<VoicePart> {
  const parts = new Map<string, VoiceCalls[]>();
  for (const row of rows) {
    const name = row[by] ?? NO_PROJECT;
    const held = parts.get(name);
    if (held === undefined) parts.set(name, [row]);
    else held.push(row);
  }
  return [...parts]
    .map(([name, held]) => ({
      name,
      of: by === "mate" ? (held[0]?.project ?? NO_PROJECT) : undefined,
      sum: sumCalls(held),
    }))
    .sort((a, b) => b.sum.usd - a.sum.usd);
}
