/**
 * Asking somebody who may merge a change for its merge: whom the reader may ask, who is asked
 * already, and the words every surface of it says. HQ decides both from its own rows (`mergeAsks`,
 * `mergeCandidates`); an ask gives nobody a right.
 *
 * @module zerops/work/mergeAsk
 */
import type { HqChange, HqChangePress } from "@t3tools/shared/hqChanges";
import { listWords } from "@t3tools/shared/listWords";

import type { StandingReader } from "../standingReader.ts";
import type { ProcessPerson } from "./processSteps.ts";

/** Somebody the reader may ask, for a merge or a release, as the list offers them. */
export interface AskChoice {
  readonly id: string;
  readonly name: string;
  readonly picture: string | null;
  /** They did it here last: they are offered first. */
  readonly last: boolean;
  /** They answered not now: asked only when picked again, never suggested. */
  readonly declined: boolean;
}

/** Whom the list has ticked as it opens: the first offered, never somebody who said not now. */
export const suggestedChoice = (choices: ReadonlyArray<AskChoice>): AskChoice | undefined =>
  choices.find(({ declined }) => !declined);

/** Where a change stands with asking for its merge, for one reader. */
export interface ProcessMergeAsk {
  readonly offer?: import("./workDrop.ts").ChangeWrite | undefined;
  /** Whom the reader may ask now; nobody where HQ takes no ask of theirs. */
  readonly choices: ReadonlyArray<AskChoice>;
  /** Who owes an answer, whoever asked them. */
  readonly asked: ReadonlyArray<ProcessPerson>;
  /** One of the asks is the reader's: they may take it back. */
  readonly mine?: true | undefined;
}

/** Up to three people are named on a press or a line; more are counted. */
const NAMED_AT_MOST = 3;

const peopleWords = (names: ReadonlyArray<string>): string =>
  names.length <= NAMED_AT_MOST ? listWords(names) : `${String(names.length)} people`;

export const MERGE_ASK_WORDS = {
  /** Several can merge: the press opens the list to pick from. */
  open: "Ask for a merge…",
  /** One person can: one press asks them, with no list. */
  one: (name: string) => `Ask ${name} to merge`,
  oneAgain: (name: string) => `Ask ${name} again`,
  /** Somebody was asked already. */
  openMore: "Ask someone else…",
  oneMore: (name: string) => `Ask ${name} too`,
  who: "Who should merge it?",
  /** Beside whoever merged here last. */
  last: "Merged last time",
  takeBack: "Take back",
  /** Its line once somebody is asked. */
  waits: (names: ReadonlyArray<string>) => `Waits for ${peopleWords(names)}`,
  /** Beside its Merge step once somebody is asked; `names` where the step names nobody else. */
  asked: (names: ReadonlyArray<string>, mine: boolean) =>
    [
      ...(names.length === 0 ? [] : [peopleWords(names)]),
      mine ? "asked by you" : "already asked",
    ].join(", "),
  /** The asked reader's answer beside Merge: the ask goes, and nothing is held against it. */
  notNow: "Not now",
} as const;

/** What the list's confirm says, naming whom it asks. */
export const askConfirmWords = (names: ReadonlyArray<string>): string =>
  names.length === 0 ? "Choose who to ask" : `Ask ${peopleWords(names)}`;

/** The press that asks: it names the one person who can, or opens the list. */
export function mergeAskLabel({ choices, asked }: ProcessMergeAsk): string {
  const alone = choices.length === 1 ? choices[0] : undefined;
  const more = asked.length > 0;
  if (alone === undefined) return more ? MERGE_ASK_WORDS.openMore : MERGE_ASK_WORDS.open;
  if (alone.declined) return MERGE_ASK_WORDS.oneAgain(alone.name);
  return more ? MERGE_ASK_WORDS.oneMore(alone.name) : MERGE_ASK_WORDS.one(alone.name);
}

/**
 * The choices as the list offers them: those who said not now last, whoever merged here last
 * first, then by name.
 */
export const mergeAskOrder = (
  choices: ReadonlyArray<AskChoice>,
  lastMerger: string | undefined,
): ReadonlyArray<AskChoice> =>
  choices
    .map((choice) => ({ ...choice, last: choice.id === lastMerger }))
    .toSorted(
      (left, right) =>
        Number(left.declined) - Number(right.declined) ||
        Number(right.last) - Number(left.last) ||
        left.name.localeCompare(right.name),
    );

/**
 * Where the reader stands with asking for `change`'s merge; none where nobody is asked and they
 * may ask nobody. Somebody whose name isn't known is no choice: nobody can tell whom they'd ask.
 */
export function mergeAskOf(
  change: {
    readonly mergeAsks?: HqChange["mergeAsks"] | undefined;
    readonly mergeCandidates?: HqChange["mergeCandidates"] | undefined;
  },
  presses: ReadonlyArray<HqChangePress>,
  reader: Pick<StandingReader, "userId" | "person" | "picture">,
): ProcessMergeAsk | undefined {
  const asks = change.mergeAsks ?? [];
  const standing = asks.filter(({ declinedAt }) => declinedAt === undefined);
  const choices = (presses.includes("ask") ? (change.mergeCandidates ?? []) : []).flatMap((id) => {
    const name = reader.person(id);
    if (name === undefined || id === reader.userId) return [];
    if (standing.some(({ userId }) => userId === id)) return [];
    return [
      {
        id,
        name,
        picture: reader.picture?.(id) ?? null,
        last: false,
        declined: asks.some(({ userId }) => userId === id),
      },
    ];
  });
  if (standing.length === 0 && choices.length === 0) return undefined;
  return {
    choices: mergeAskOrder(choices, undefined),
    asked: standing.map(({ userId }) => ({
      id: userId,
      name: reader.person(userId) ?? "someone",
      picture: reader.picture?.(userId),
    })),
    ...(presses.includes("take-back") ? { mine: true as const } : {}),
  };
}
