/** Settings › Voice and pictures as its keys' half reads: one key per provider, what it pays for. */
import type { MediaProvider } from "@t3tools/contracts";
import type { KeyGiver } from "~/zerops/made/madeStanding";
import type { VoiceWords } from "./voice.logic";

/** What a key may pay for. */
export type KeyUse = "calls" | "pictures" | "videos";

export interface MediaKey {
  readonly giver: KeyGiver;
  /** When it was given, in words: `28 Dec`. */
  readonly on: string;
  readonly pays: ReadonlyArray<KeyUse>;
  /** What is wrong with it, in HQ's words; it stays the one used. */
  readonly trouble?: string;
  readonly month: { readonly spentUsd: number; readonly limitUsd: number };
  /** The organisation's key: what each person's Mates may spend of the month. */
  readonly personUsd?: number;
}

/** The keys of the person or of the organization, and the presses that set them. */
export interface MediaKeysRead {
  readonly whose: "organization" | "own";
  readonly organization: string;
  readonly keys: Partial<Record<MediaProvider, MediaKey>>;
  readonly onPays: (provider: MediaProvider, pays: ReadonlyArray<KeyUse>) => void;
  readonly onLimit: (provider: MediaProvider, limit: "month" | "person", usd: number) => void;
  readonly onSave: (provider: MediaProvider, key: string) => Promise<VoiceWords | null>;
  readonly onRemove: (provider: MediaProvider) => void;
}
