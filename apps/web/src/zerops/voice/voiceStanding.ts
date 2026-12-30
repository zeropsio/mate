/** Whose OpenAI key a person's calls run on, and what is wrong with it. */
import { listSome, oneOrMany } from "@t3tools/shared/listWords";

import { keyTroubleWords, type VoiceTrouble } from "./voice.logic";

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
  readonly own: {
    readonly trouble?: VoiceTrouble;
    /** The Mate it was kept on before, by name. */
    readonly movedFrom?: string;
  } | null;
}

/** A member's ask for the organization's voice. */
export type VoiceAsk =
  | { readonly state: "asked"; readonly at: string }
  | { readonly state: "not-now"; readonly by: string; readonly on: string };

/** Who pays for the person's calls. */
export const voicePayer = ({ own, shared }: VoiceStanding): "own" | "shared" | null =>
  own !== null ? "own" : shared !== null ? "shared" : null;

/** A key in trouble stays the one used: the bill never moves to the other by itself. */
export const voiceTrouble = ({ own, shared }: VoiceStanding): VoiceTrouble | undefined =>
  (own ?? shared)?.trouble;

/**
 * The first call was explained: what is spoken, who pays and what leaves. On the organization's key
 * a language chosen on a page is not that; a key of one's own is kept beside its bill. Somebody who
 * left and came back has no language, and is told again.
 */
export const knowsTheCall = ({
  own,
  language,
  called,
}: {
  readonly own: object | null;
  readonly language: string | null;
  readonly called: boolean;
}): boolean => language !== null && (own !== null || called);

export const adminNames = ({ admins }: VoiceStanding): string => listSome(admins);

/** The admins know of a key in trouble: it stands in their Needs you. */
export const adminsTold = (standing: VoiceStanding): string =>
  `${adminNames(standing)} ${oneOrMany(standing.admins.length, "has", "have")} been told.`;

export const voiceTroubleWords = (standing: VoiceStanding, trouble: VoiceTrouble): string =>
  keyTroubleWords(
    voicePayer(standing) === "own" ? "your key" : `${standing.organization}’s key`,
    trouble,
  );

export const voiceAskWords = (people: ReadonlyArray<string>): string =>
  `${listSome(people)} ${oneOrMany(people.length, "wants to talk with their Mate", "want to talk with their Mates")}.`;

/** The organization's key in trouble, as its Owners and Admins are told. */
export const voiceKeyWords = (organization: string, trouble: VoiceTrouble): string =>
  `${keyTroubleWords(`${organization}’s voice key`, trouble)} Nobody can call on it.`;
