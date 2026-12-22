/**
 * Whether a part of an application may run in several containers, as the comment above its setup in
 * `zerops.yaml` says it (`# containers: …`), kept true by the Mate that changes the code. One rule
 * sets the number for real customers: only a part that says `several` gets more than one; the
 * person may change any number before the press.
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** The four things a part's comment can say; no comment, or one nobody can read, is `not-known`. */
export type ContainerNote =
  | { readonly kind: "several" }
  /** One is right for good; `why` in the Mate's words. */
  | { readonly kind: "one-fine"; readonly why: string }
  /** One until a Mate changes the code; `why` is what people would notice on several, as the comment
   * has it: "people would miss each other's messages." */
  | { readonly kind: "one-for-now"; readonly why: string }
  | { readonly kind: "not-known" };

const NOT_KNOWN = "Not known yet whether it can run on more.";

/** Why the part runs on one: the comment's own words, or that nobody knows; none on several. */
export function whyOne(note: ContainerNote): string | undefined {
  switch (note.kind) {
    case "several":
      return undefined;
    case "one-fine":
      return note.why;
    // Said without "On several", it reads as what one container does to people.
    case "one-for-now":
      return `On several, ${note.why}`;
    case "not-known":
      return NOT_KNOWN;
  }
}

/** Whether a Mate can get the part onto several: not where one is right for good. */
export const mayBecomeReady = (note: ContainerNote) =>
  note.kind === "one-for-now" || note.kind === "not-known";

/** What the Mate is asked for, and what the parts risk until it is done. */
export const READY_WORDS = {
  tick: (mate: string, parts: ReadonlyArray<string>) =>
    `${mate} gets ${listWords(parts)} ready for more containers`,
  until: (count: number) =>
    `Until then ${oneOrMany(count, "it goes", "they go")} down for a while when a server fails or Zerops does maintenance.`,
  runs: (parts: ReadonlyArray<string>) =>
    `${listWords(parts)} ${oneOrMany(parts.length, "runs", "run")} on 1 container`,
  risk: (count: number) =>
    `${oneOrMany(count, "It goes", "They go")} down for a while when a server fails or Zerops does maintenance.`,
  ask: (mate: string) => `Ask ${mate}`,
  working: (mate: string) => `${mate} is on it`,
  signedOut: (mate: string) => `${mate} starts once you sign it in`,
} as const;

/** A part whose containers the release changes, or one it brings, with why. */
export type ContainerMove =
  | {
      readonly kind: "moves";
      readonly hostname: string;
      readonly from: string;
      readonly to: string;
      readonly why: string;
    }
  | { readonly kind: "new"; readonly hostname: string; readonly why: string };

const containers = (count: string) => `${count} ${count === "1" ? "container" : "containers"}`;

/** A move's title: "app: 1 → 2–4 containers", "jobs is new: 1 container for now". */
export const moveWords = (move: ContainerMove, kept: boolean): string =>
  move.kind === "new"
    ? `${move.hostname} is new: 1 container for now`
    : kept
      ? `${move.hostname} stays on ${containers(move.from)}`
      : `${move.hostname}: ${move.from} → ${containers(move.to)}`;
