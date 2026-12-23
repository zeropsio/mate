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
  afterMerge: "After Merge",
};

export const FOLLOW_VALUE_WORDS: { readonly [V in HqFollowValue]: string } = {
  "build-once": "Check once",
  "follow-main": "Check after every merge",
  "every-push": "Every merge",
  "own-merges": "Only its own merges",
  manual: "Only by hand",
};

/** HQ's own default for each setting, where no level sets one. */
export const FOLLOW_DEFAULTS: { readonly [S in HqFollowSettingName]: HqFollowValue } = {
  afterAccept: "build-once",
  afterMerge: "every-push",
};

/** The fold that holds the two on a project's and a Mate's page. */
export const FOLLOW_ADVANCED_TITLE = "Advanced";

/** What a value does, in the one line its choice says; the choice's picture says the order. */
const EFFECTS: { readonly [V in HqFollowValue]: string } = {
  "build-once": "Only a clash with main checks it again.",
  "follow-main": "Merge waits until it passes again.",
  "every-push": "Also a push on GitHub.",
  "own-merges": "Everything else waits for Update.",
  manual: "It says Out of date till then.",
};

/**
 * The line under a setting's title, at the level it is read at: what a change of After Accept does
 * to the work open now, and what After Merge brings up to date.
 */
const LINES: {
  readonly [S in HqFollowSettingName]: { readonly [L in FollowLevelName]: string };
} = {
  afterAccept: {
    organisation: "Changing this rechecks every accepted change open now.",
    application: "Changing this rechecks every accepted change open now.",
    mate: "Changing this rechecks every accepted change of this Mate open now.",
  },
  afterMerge: {
    organisation: "When a Mate's own copy of the merged app is brought up to date.",
    application: "When a Mate's own copy of the merged app is brought up to date.",
    mate: "When its own copy of the merged app is brought up to date.",
  },
};

export const followLine = (setting: HqFollowSettingName, level: FollowLevelName): string =>
  LINES[setting][level];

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
  /** What it is about, or what changing it does to the work open now. */
  readonly line: string;
  /** Where the value in force comes from. */
  readonly source: string;
  readonly press: FollowSourcePress | null;
  readonly value: HqFollowValue;
  /** Every choice, shown in place; a reader who may not set this level sees them unpressable. */
  readonly choices: ReadonlyArray<FollowChoice>;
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
  if (level === "organisation")
    return held.set === null ? null : { label: "Use the default", value: null };
  if (held.set === null) return { label: `Keep for ${HERE[level]}`, value: held.value };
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
      line: followLine(setting, level),
      source: followFromWords(level, held, nameOf),
      press: writer ? pressOf(level, held) : null,
      value: held.value,
      choices: held.choices.map((value) => ({
        value,
        label: FOLLOW_VALUE_WORDS[value],
        effect: EFFECTS[value],
        builtIn: value === FOLLOW_DEFAULTS[setting],
        checked: held.value === value,
      })),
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
