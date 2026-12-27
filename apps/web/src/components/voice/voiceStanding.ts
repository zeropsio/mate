/** Whose OpenAI key a person's calls run on, and what is wrong with it. */
import { listSome, oneOrMany } from "@t3tools/shared/listWords";

/** What OpenAI answered a kept key last. */
export type VoiceTrouble = "refused" | "limit";

export interface VoiceStanding {
  /** The organization's name. */
  readonly organization: string;
  /** Who can set the organization's key: its Owners and Admins. */
  readonly admins: ReadonlyArray<string>;
  /** The person is one of them. */
  readonly admin: boolean;
  /** Nobody else is in the organization. */
  readonly alone: boolean;
  /** The organization's key; anybody in it calls their own Mates on it. */
  readonly shared: {
    readonly by: string;
    readonly on: string;
    readonly trouble?: VoiceTrouble;
  } | null;
  /** The person's own key, seen by nobody else. It goes before the organization's. */
  readonly own: { readonly trouble?: VoiceTrouble } | null;
}

/** Who pays for the person's calls. */
export const voicePayer = ({ own, shared }: VoiceStanding): "own" | "shared" | null =>
  own !== null ? "own" : shared !== null ? "shared" : null;

/** A key in trouble stays the one used: the bill never moves to the other by itself. */
export const voiceTrouble = ({ own, shared }: VoiceStanding): VoiceTrouble | undefined =>
  (own ?? shared)?.trouble;

export const adminNames = ({ admins }: VoiceStanding): string => listSome(admins);

export function voiceTroubleWords(standing: VoiceStanding, trouble: VoiceTrouble): string {
  const own = voicePayer(standing) === "own";
  const whose = `${standing.organization}’s key`;
  return trouble === "refused"
    ? `OpenAI refused ${own ? "your key" : whose}.`
    : `${own ? "Your key" : whose} reached its monthly limit at OpenAI.`;
}

export const voiceAskWords = (people: ReadonlyArray<string>): string =>
  `${listSome(people)} ${oneOrMany(people.length, "wants to talk with their Mate", "want to talk with their Mates")}.`;
