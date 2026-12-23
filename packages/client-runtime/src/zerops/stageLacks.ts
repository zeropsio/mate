/**
 * What a Stage lacks: the values its services read that its vault does not hold, which only a
 * person can give, and whether HQ restarts its readers now that one was given. Every surface says
 * it in these words, and says nothing of the Stage running meanwhile.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module stageLacks
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** A value a place lacks, as HQ names it: `scope` is `"shared"` or the service's id. */
export interface ValueGap {
  readonly id: string;
  readonly key: string;
  readonly scope: string;
  /** The service whose own vault it belongs to; `null` for the place's Shared. */
  readonly holder: string | null;
  readonly readers: ReadonlyArray<string>;
}

export interface StageLacks {
  readonly missing: ReadonlyArray<ValueGap>;
  /** HQ restarts the project's services after a value was saved. */
  readonly restarting: boolean;
}

/** `undefined` for a Stage that lacks nothing. */
export const stageLacksOf = (
  missing: ReadonlyArray<ValueGap> | undefined,
  restarting: boolean,
): StageLacks | undefined =>
  missing === undefined || missing.length === 0 ? undefined : { missing, restarting };

export const STAGE_RESTARTING = "Restarting";

/** Its state's word: "Missing a value". */
export const stageLacksState = ({ missing, restarting }: StageLacks): string =>
  restarting ? STAGE_RESTARTING : oneOrMany(missing.length, "Missing a value", "Missing values");

/** "SMTP_KEY, read by web"; past two keys, the first and how many more. */
export function missingValues(missing: ReadonlyArray<ValueGap>): string {
  const keys = [...new Set(missing.map(({ key }) => key))];
  const readers = [...new Set(missing.flatMap((gap) => gap.readers))];
  const named =
    keys.length > 2 ? `${keys[0] ?? ""} and ${String(keys.length - 1)} more` : listWords(keys);
  return readers.length === 0 ? named : `${named}, read by ${listWords(readers)}`;
}

/** Beside the Stage's name: "Missing SMTP_KEY, read by web". */
export const stageLacksWords = ({ missing, restarting }: StageLacks): string =>
  restarting ? STAGE_RESTARTING : `Missing ${missingValues(missing)}`;

/** Without its full stop: "Stage 2 is missing SMTP_KEY, read by web". */
export const stageLacksSentence = (name: string, { missing, restarting }: StageLacks): string =>
  restarting ? `${name} is restarting` : `${name} is missing ${missingValues(missing)}`;
