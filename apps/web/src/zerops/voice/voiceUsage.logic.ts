/** What voice cost, from one row per day, Mate and person: every figure on the page is a sum of these. */
import type { HqVoiceUsage, HqVoiceUsageRow } from "@t3tools/shared/hqVoice";
import { countWords } from "@t3tools/shared/listWords";

export interface VoiceCalls {
  readonly day: string;
  /** Whose key paid. */
  readonly payer?: HqVoiceUsageRow["payer"];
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
  /** What tells two of one name apart. */
  readonly ids?: Readonly<Record<VoiceSplit, string>>;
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

/** A call of a few seconds is a minute, never none. */
const minutesSaid = (minutes: number): number =>
  minutes === 0 ? 0 : Math.max(1, Math.round(minutes));

export const howMuch = ({ minutes, calls }: Pick<VoiceSum, "minutes" | "calls">): string =>
  `${String(minutesSaid(minutes))} min · ${countWords(calls, "call")}`;

export interface VoicePart {
  readonly key: string;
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
    const key = row.ids?.[by] ?? row[by] ?? NO_PROJECT;
    const held = parts.get(key);
    if (held === undefined) parts.set(key, [row]);
    else held.push(row);
  }
  return [...parts]
    .map(([key, held]) => ({
      key,
      name: held[0]?.[by] ?? NO_PROJECT,
      of: by === "mate" ? (held[0]?.project ?? NO_PROJECT) : undefined,
      sum: sumCalls(held),
    }))
    .sort((a, b) => b.sum.usd - a.sum.usd);
}

export interface VoicePaid {
  readonly name: string;
  readonly line: string;
  readonly usd: number;
}

export interface VoiceMonth {
  readonly calls: ReadonlyArray<VoiceCalls>;
  readonly tokens: { readonly input: number; readonly cached: number; readonly output: number };
  readonly unfinished: number;
  /** The organization beside the reader as who paid their calls; none where the figures are everyone's. */
  readonly organization: string | undefined;
  /** An admin's calls on a key of their own, beside everyone's on the organization's. */
  readonly besides: ReadonlyArray<VoiceCalls>;
}

/** Who paid for the calls shown: the organization and the reader, each with a part in them. */
export function whoPaid(
  calls: ReadonlyArray<VoiceCalls>,
  organization: string,
): ReadonlyArray<VoicePaid> {
  const paid = (
    name: string,
    of: (call: VoiceCalls) => boolean,
    then = "",
  ): ReadonlyArray<VoicePaid> => {
    const sum = sumCalls(calls.filter(of));
    return sum.calls === 0 ? [] : [{ name, line: `${howMuch(sum)}${then}`, usd: sum.usd }];
  };
  return [
    ...paid(organization, ({ payer }) => payer !== "own"),
    ...paid("You", ({ payer }) => payer === "own", ", on your own key"),
  ];
}

/** A Chief of somebody else has no name the reader may know. */
const A_CHIEF = "A Chief Mate";

export const voiceCallsOf = (
  rows: ReadonlyArray<HqVoiceUsageRow>,
  person: (userId: string) => string,
): ReadonlyArray<VoiceCalls> =>
  rows.map((row) => ({
    day: row.day,
    payer: row.payer,
    project: row.appName,
    mate: row.mate ?? A_CHIEF,
    person: person(row.userId),
    minutes: row.seconds / 60,
    calls: row.calls,
    voiceUsd: row.voiceUsd,
    modelUsd: row.modelUsd,
    tokens: row.tokensIn + row.tokensOut,
    ids: {
      project: row.appId ?? NO_PROJECT,
      mate: row.projectId ?? `chief:${row.userId}`,
      person: row.userId,
    },
  }));

/**
 * A month as its reader sees it: everyone's calls on the organization's key where HQ gave them
 * whole, else the reader's own calls by who paid. Two bills are never one sum for everyone.
 */
export function voiceMonth(
  { whole, rows }: HqVoiceUsage,
  names: { readonly organization: string; readonly person: (userId: string) => string },
): VoiceMonth {
  const callsOf = (some: ReadonlyArray<HqVoiceUsageRow>) => voiceCallsOf(some, names.person);
  const shared = rows.filter(({ payer }) => payer === "organisation");
  const own = rows.filter(({ payer }) => payer === "own");
  const everyone = whole && shared.length > 0;
  const counted = everyone ? shared : rows;
  const total = (of: (row: HqVoiceUsageRow) => number) =>
    counted.reduce((sum, row) => sum + of(row), 0);
  return {
    calls: callsOf(counted),
    tokens: {
      input: total((row) => row.tokensIn),
      cached: total((row) => row.tokensCached),
      output: total((row) => row.tokensOut),
    },
    unfinished: total((row) => row.unfinished),
    organization: everyone ? undefined : names.organization,
    besides: everyone ? callsOf(own) : [],
  };
}
