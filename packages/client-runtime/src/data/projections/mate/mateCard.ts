/**
 * `mate.card`: one Mate as every list on the project page draws it: whose it is, what it works on,
 * what it cost, what the reader may do on it, and, once its state is joined (`mateCardState`),
 * its state word, why it cannot work and its one fix with whether the reader may press it, or who
 * may. No surface words a Mate's owner, work, cost or fix itself.
 *
 * Pure: no network, no clock, no platform globals (rule R1). The projection (`mateCards`, on the
 * work door, which reads both Mates and Drafts) reads its inputs and calls `mateCardsOf`.
 *
 * @module data/projections/mate/mateCard
 */
import type { MateChip } from "./mateStatus.ts";

/** What HQ says of a Mate's person: the reader's own, another's by what they are called, nobody's. */
export interface MateCardPerson {
  readonly mine: boolean | undefined;
  readonly owned?: boolean | undefined;
  readonly owner: { readonly called: string } | null;
}

/** What the reader may do on a Mate (`readerReach`); none while HQ has not said its entry. */
export interface MateCardReach {
  /** Start and Restart: the reader's role works there. */
  readonly work: boolean;
  /** Its agents' sign-in: the reader operates it. */
  readonly operate: boolean;
}

/** One open Draft of a Mate, by its number and title (`openDrafts`). */
export interface MateCardDraft {
  readonly number: number;
  readonly title: string;
}

export interface MateCardFacts {
  readonly key: string;
  readonly projectId: string | null;
  readonly name: string;
  readonly automated: boolean;
  /** HQ lists it without read access: it opens no page. */
  readonly listed: boolean;
  readonly person: MateCardPerson | undefined;
  readonly reach: MateCardReach | undefined;
  /** Its open Drafts; none while HQ's Drafts are read. */
  readonly drafts: ReadonlyArray<MateCardDraft> | undefined;
  /** What its Zerops project cost over the last 30 days, in whole cents; none without billing. */
  readonly costCents: number | undefined;
}

export interface MateCardRead {
  readonly key: string;
  readonly projectId: string | null;
  /**
   * Whose it is: "Yours", "Alex’s", "Nobody’s", "Automated"; none while HQ has not said, or where
   * its own name already says it (a colleague's Mate named as they are called).
   */
  readonly whose: string | undefined;
  readonly automated: boolean;
  /** It has a page the reader may open. */
  readonly opens: boolean;
  /** What it works on: its Draft, how many, or none open; none while HQ's Drafts are read. */
  readonly work: string | undefined;
  /** Its last 30 days' cost in whole cents; none, never 0, without billing. */
  readonly costCents: number | undefined;
  readonly reach: MateCardReach | undefined;
  /** Who operates it, as a fix's "Only … can fix it" names them. */
  readonly operator: string | undefined;
}

export interface MateCardsRead {
  /** `reading` until HQ listed the application's Mates. */
  readonly read: "reading" | "known";
  readonly cards: ReadonlyArray<MateCardRead>;
  /** Whose every Mate is, said once above them, where there are several and all share it. */
  readonly whoseTogether: string | undefined;
}

/** A Mate's one fix, and whether the reader may press it, else who may. */
export interface MateFix {
  readonly verb:
    | "start"
    | "restart"
    | "signIn"
    | "topUp"
    | "replaceKey"
    | "replaceOwnKey"
    | "setUp";
  readonly label: string;
  readonly offered: boolean;
  /** Who may press it, where the reader may not. */
  readonly who: string | undefined;
}

/** A Mate's state as a card says it: its word and tone, its cause in red, its fix. */
export interface MateCardState {
  readonly word: string;
  readonly tone: MateChip["tone"];
  readonly cause: string | undefined;
  readonly fix: MateFix | undefined;
}

const MATE_CARD_WORDS = {
  yours: "Yours",
  nobodys: "Nobody’s",
  automated: "Automated",
  noDraft: "No Draft open",
  start: "Start",
  restart: "Restart",
  signIn: "Sign in",
  topUp: "Top up credit",
  replaceKey: "Replace API key",
  replaceOwnKey: "Replace API key",
  setUp: "Set up Mate",
  byDeveloper: "A Developer, Admin or Owner fixes it",
} as const;

/**
 * Whose a Mate is: the reader's own, a colleague's by what they are called (nothing where the Mate
 * bears that name, whose title already says it), nobody's once HQ says none owns it, and an
 * automated Mate as automated, never a person's. Nothing while HQ has not said.
 */
export function mateWhose(
  person: MateCardPerson | undefined,
  automated: boolean,
  name: string | undefined,
): string | undefined {
  if (automated) return MATE_CARD_WORDS.automated;
  if (person?.mine === true) return MATE_CARD_WORDS.yours;
  if (person?.owner != null) return colleaguesMate(person.owner.called, name);
  return person?.owned === false ? MATE_CARD_WORDS.nobodys : undefined;
}

/** A colleague's Mate by what they are called; nothing where the Mate bears that name. */
export function colleaguesMate(called: string, name: string | undefined): string | undefined {
  const same = called.trim().toLocaleLowerCase() === name?.trim().toLocaleLowerCase();
  return same ? undefined : `${called}’s`;
}

/** What a Mate works on, in one line: its Draft, or how many. */
function workLine(drafts: ReadonlyArray<MateCardDraft> | undefined): string | undefined {
  if (drafts === undefined) return undefined;
  const [first] = drafts;
  if (first === undefined) return MATE_CARD_WORDS.noDraft;
  if (drafts.length === 1) return `#${first.number} ${first.title}`;
  return `${drafts.length} Drafts open`;
}

/** Whose every card is, where there are several and each says the same: "All yours". */
function together(cards: ReadonlyArray<MateCardRead>): string | undefined {
  const [first] = cards;
  if (first === undefined || cards.length < 2) return undefined;
  const { whose } = first;
  if (whose === undefined || cards.some((card) => card.whose !== whose)) return undefined;
  const person =
    whose !== MATE_CARD_WORDS.yours &&
    whose !== MATE_CARD_WORDS.nobodys &&
    whose !== MATE_CARD_WORDS.automated;
  return `All ${person ? whose : whose.toLocaleLowerCase()}`;
}

/** Every Mate of an application as its card says it, in the order given. */
export function mateCardsOf(facts: ReadonlyArray<MateCardFacts> | undefined): MateCardsRead {
  if (facts === undefined) return { read: "reading", cards: [], whoseTogether: undefined };
  const cards = facts.map((mate): MateCardRead => ({
    key: mate.key,
    projectId: mate.projectId,
    whose: mate.listed ? undefined : mateWhose(mate.person, mate.automated, mate.name),
    automated: mate.automated,
    opens: !mate.listed,
    work: mate.listed ? undefined : workLine(mate.drafts),
    costCents: mate.costCents,
    reach: mate.listed ? undefined : mate.reach,
    operator: mate.person?.mine === true ? "you" : (mate.person?.owner?.called ?? undefined),
  }));
  return { read: "known", cards, whoseTogether: together(cards) };
}

/** The verb that fixes a Mate that cannot work, by its state's kind; none where nobody's press does. */
const FIX_VERBS: Readonly<Record<NonNullable<MateChip["kind"]>, MateFix["verb"] | undefined>> = {
  stopped: "start",
  "sign-in": "signIn",
  "out-of-credit": "topUp",
  "key-refused": "replaceKey",
  "own-key-refused": "replaceOwnKey",
  "not-answering": "restart",
  "no-container": "setUp",
  "moved-away": undefined,
  "zerops-key-refused": undefined,
  "restart-failed": "restart",
  "update-failed": "restart",
  "work-stopped": "restart",
  "needs-you": undefined,
  "waits-on": undefined,
};

/** The fixes made elsewhere in Settings, which no press here offers: who makes them, or where. */
const MADE_ELSEWHERE: Readonly<Partial<Record<MateFix["verb"], string>>> = {
  topUp: "An Owner or Admin fixes it",
  replaceKey: "An Owner or Admin replaces it in Settings › Automation",
  replaceOwnKey: "Replace it in the Mate's settings, under Agents",
};

function fixVerb(chip: MateChip): MateFix["verb"] | undefined {
  return chip.kind === undefined ? undefined : FIX_VERBS[chip.kind];
}

/**
 * A card's state from the Mate's one state (`mateStateChip`'s `canWork`, SNM26/34): its word and
 * tone, why it cannot work, and its fix, offered where HQ's reach lets the reader press it (Start
 * and Restart to whom the role works there, Sign in to its operator alone); else who may press it.
 * Top up credit is the organization's billing's and an API key is replaced in Settings, a Mate's own
 * by its operator alone, which no answer here offers. Nothing is offered or named while HQ has not said the reader's reach.
 */
export function mateCardState(card: MateCardRead, chip: MateChip): MateCardState {
  const verb = fixVerb(chip);
  const reason = chip.stoppedReason ?? chip.detail;
  const cause =
    chip.cannotWork !== true
      ? undefined
      : reason === undefined
        ? chip.row !== undefined && chip.row.text !== chip.label
          ? chip.row.text
          : undefined
        : `${reason.charAt(0).toLocaleUpperCase()}${reason.slice(1)}`;
  const base = { word: chip.label, tone: chip.tone, cause };
  if (verb === undefined || card.reach === undefined) return { ...base, fix: undefined };
  const elsewhere = MADE_ELSEWHERE[verb];
  const offered =
    verb === "signIn" ? card.reach.operate : elsewhere !== undefined ? false : card.reach.work;
  const operators = verb === "signIn" || verb === "replaceOwnKey";
  const who = offered
    ? undefined
    : operators && !card.reach.operate
      ? `Only ${card.operator ?? "its operator"} can fix it`
      : (elsewhere ?? MATE_CARD_WORDS.byDeveloper);
  return { ...base, fix: { verb, label: MATE_CARD_WORDS[verb], offered, who } };
}
