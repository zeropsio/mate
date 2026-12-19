/**
 * The follow settings' rows (After Accept, After merge to main) at one level, the organization's, a
 * project's or a Mate's: every choice with its effect, the value in force and where it comes from,
 * and the one press that moves between this level and the one above. Pure.
 */
import type { FollowRead } from "@t3tools/client-runtime/data";
import type {
  HqFollowFrom,
  HqFollowLevel,
  HqFollowRequest,
  HqFollowSetting,
  HqFollowSettingName,
  HqFollowValue,
} from "@t3tools/shared/hqFollow";

/** A level the settings are read at, a write to one of them and a value, as surfaces name them. */
export type FollowLevel = HqFollowLevel;
export type FollowRequest = HqFollowRequest;
export type FollowValue = HqFollowValue;
export type FollowLevelName = HqFollowLevel["level"];

export const FOLLOW_TITLES: { readonly [S in HqFollowSettingName]: string } = {
  afterAccept: "After Accept",
  afterMerge: "After merge to main",
};

export const FOLLOW_VALUE_WORDS: { readonly [V in HqFollowValue]: string } = {
  "build-once": "Build once",
  "follow-main": "Follow main",
  "every-push": "Every push",
  manual: "Only manually",
};

/** The block the two settings stand in, the same at every level: its title and what it decides there. */
export const FOLLOW_BLOCK_TITLE = "How changes move";

const FLOW = "A change goes Draft › Accept › Preview › Merge › main › Stage › Production.";

export const FOLLOW_BLOCK_LINES: { readonly [L in FollowLevelName]: string } = {
  organisation: `${FLOW} These rules say what happens by itself on the way, in every project. A project or a Mate can set its own.`,
  application: `${FLOW} These rules say what happens by itself on the way in this project. A Mate can set its own.`,
  mate: "This Mate's changes go Draft › Accept › Preview › Merge › main. These rules are for this Mate only: its Previews and its main's preview.",
};

/** What each setting asks, said at the level it is read at. */
const QUESTIONS: {
  readonly [L in FollowLevelName]: { readonly [S in HqFollowSettingName]: string };
} = {
  organisation: {
    afterAccept: "Main can change between Accept and Merge. What happens to the Preview then?",
    afterMerge: "When a change merges to main, when do the Mates' main previews get it?",
  },
  application: {
    afterAccept: "Main can change between Accept and Merge. What happens to the Preview then?",
    afterMerge: "When a change merges to main, when do this project's Mates' main previews get it?",
  },
  mate: {
    afterAccept:
      "Main can change between Accept and Merge. What happens to this Mate's Previews then?",
    afterMerge: "When a change merges to main, when does this Mate's main's preview get it?",
  },
};

/** HQ's own default for each setting, where no level sets one. */
export const FOLLOW_DEFAULTS: { readonly [S in HqFollowSettingName]: HqFollowValue } = {
  afterAccept: "build-once",
  afterMerge: "every-push",
};

/** The fold that holds How changes move on a project's and a Mate's page. */
export const FOLLOW_ADVANCED_TITLE = "Advanced";

/**
 * The Advanced fold's heading: each value in force that is not the built-in one, after " · ", so a
 * changed rule is never hidden by the closed fold.
 */
export function followAdvancedTitle(rows: FollowRows): string {
  if (rows.kind !== "shown") return FOLLOW_ADVANCED_TITLE;
  const changed = rows.rows
    .filter((row) => row.value !== FOLLOW_DEFAULTS[row.setting])
    .map((row) => FOLLOW_VALUE_WORDS[row.value]);
  return changed.length === 0
    ? FOLLOW_ADVANCED_TITLE
    : `${FOLLOW_ADVANCED_TITLE} · ${changed.join(", ")}`;
}

/** What a value does, in a line beside its choice. */
function effectOf(level: FollowLevelName, value: HqFollowValue): string {
  switch (value) {
    case "build-once":
      return "Nothing builds again by itself. When main changes, the passing Preview still counts for Merge.";
    case "follow-main":
      return "The Preview builds again each time main changes. Merge waits until it passes.";
    case "every-push":
      return "Right away, each time main changes.";
    case "manual":
      return level === "mate"
        ? "It stays on what it runs and shows Behind main until someone presses Update main's preview."
        : "They stay on what they run and show Behind main until someone presses Update main's preview.";
  }
}

/** The line under a setting's choices: what a change of it does now, and what it leaves alone. */
const AFTER: {
  readonly [L in FollowLevelName]: { readonly [S in HqFollowSettingName]: string };
} = {
  organisation: {
    afterAccept: "Changing this rechecks every accepted change open now.",
    afterMerge: "A Stage takes every push; a rule per Stage comes next.",
  },
  application: {
    afterAccept: "Changing this rechecks every accepted change open now.",
    afterMerge: "A Stage takes every push; a rule per Stage comes next.",
  },
  mate: {
    afterAccept: "Changing this rechecks every accepted change of this Mate open now.",
    afterMerge: "The project's Stage takes every push whatever this says.",
  },
};

/** The level above, as the source line names it. */
const ABOVE = { application: "organization", mate: "project" } as const;
const HERE = { application: "this project", mate: "this Mate" } as const;

const FROM: { readonly [F in Exclude<HqFollowFrom, "default">]: string } = {
  organisation: "the organization",
  application: "the project",
  mate: "this Mate",
  environment: "this Stage",
};

export const FOLLOW_NOT_WRITER: { readonly [L in FollowLevelName]: string } = {
  organisation: "Owners and Admins change these rules.",
  application: "Owners and Admins change these rules.",
  mate: "Whoever may edit this Mate changes these rules.",
};

/**
 * Where the value in force comes from, said at the level it is read at: "Using the default",
 * "From the organization · set by Jana", "Set on this project by Karlos".
 */
export function followFromWords(
  level: FollowLevelName,
  setting: Pick<HqFollowSetting, "from" | "setBy">,
  nameOf: (userId: string) => string | undefined,
): string {
  if (setting.from === "default") return "Using the default";
  const name = setting.setBy === null ? undefined : nameOf(setting.setBy);
  const own = setting.from === level;
  if (own) {
    const where = level === "organisation" ? "Set" : `Set on ${HERE[level]}`;
    return name === undefined ? where : `${where} by ${name}`;
  }
  return name === undefined
    ? `From ${FROM[setting.from]}`
    : `From ${FROM[setting.from]} · set by ${name}`;
}

export interface FollowChoice {
  readonly value: HqFollowValue;
  readonly label: string;
  /** What choosing it does, in one line. */
  readonly effect: string;
  /** HQ's own default, tagged Built-in. */
  readonly builtIn: boolean;
  /** The value in force here. */
  readonly checked: boolean;
}

/** The one press beside the source line: back to the level above, or keep its value here on purpose. */
export interface FollowSourcePress {
  readonly label: string;
  /** The value written, `null` for "as the level above". */
  readonly value: HqFollowValue | null;
}

export interface FollowRow {
  readonly setting: HqFollowSettingName;
  readonly title: string;
  readonly question: string;
  /** Where the value in force comes from. */
  readonly source: string;
  readonly press: FollowSourcePress | null;
  readonly value: HqFollowValue;
  /** Every choice, shown in place; a reader who may not set this level sees them unpressable. */
  readonly choices: ReadonlyArray<FollowChoice>;
  readonly after: string;
}

export type FollowRows =
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly words: string }
  | {
      readonly kind: "shown";
      readonly rows: ReadonlyArray<FollowRow>;
      /** The reader may set this level, and none of their writes is on its way. */
      readonly editable: boolean;
      readonly saving: boolean;
      /** Why it is read-only, or that the read is old; `null` for none. */
      readonly note: string | null;
      /** How the last write ended, where it did not. */
      readonly alert: string | null;
    };

function pressOf(level: FollowLevelName, held: HqFollowSetting): FollowSourcePress | null {
  const words = FOLLOW_VALUE_WORDS[held.value];
  if (level === "organisation")
    return held.set === null ? null : { label: "Use the default", value: null };
  if (held.set === null) return { label: `Keep ${words} for ${HERE[level]}`, value: held.value };
  return { label: `Use the ${ABOVE[level]}'s`, value: null };
}

export function followRows(
  read: FollowRead,
  level: FollowLevelName,
  nameOf: (userId: string) => string | undefined,
): FollowRows {
  const { follow, action } = read;
  if (follow.state === "failed") return { kind: "failed", words: follow.words };
  if (follow.state === "withheld")
    return { kind: "failed", words: "HQ does not show you these rules." };
  if (follow.state !== "known") return { kind: "reading" };
  const writer = follow.follow.may.includes("set");
  const saving = action.kind === "working";
  const row = (setting: HqFollowSettingName): FollowRow => {
    const held = follow.follow[setting];
    return {
      setting,
      title: FOLLOW_TITLES[setting],
      question: QUESTIONS[level][setting],
      source: followFromWords(level, held, nameOf),
      press: writer ? pressOf(level, held) : null,
      value: held.value,
      choices: held.choices.map((value) => ({
        value,
        label: FOLLOW_VALUE_WORDS[value],
        effect: effectOf(level, value),
        builtIn: value === FOLLOW_DEFAULTS[setting],
        checked: held.value === value,
      })),
      after: AFTER[level][setting],
    };
  };
  return {
    kind: "shown",
    rows: [row("afterAccept"), row("afterMerge")],
    editable: writer && !saving,
    saving,
    note: !writer
      ? FOLLOW_NOT_WRITER[level]
      : follow.stale
        ? "HQ is not answering right now: this is what it said before."
        : null,
    alert: action.kind === "failed" || action.kind === "unresolved" ? action.words : null,
  };
}

/**
 * Whether a pick in a setting's choices is the person's: a pointer press or Space. The arrow keys
 * only move the focus, so walking the choices saves nothing.
 */
export function pickIsChosen(event: { readonly type: string; readonly key?: string }): boolean {
  return event.type === "pointerdown" || (event.type === "keydown" && event.key === " ");
}
