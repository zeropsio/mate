/**
 * An ask: one thing a Mate needs from a person, raised in the conversation — approve a prepared
 * change, provide a value only they have, connect a sign-in, reveal what the agent cannot see,
 * choose an answer. Every kind maps its own source (the vault, the engine's request record, HQ's
 * decision record, the MCP list) onto these eight states, so every card says a state in the same
 * words, and a reload draws what the source says: nothing here is remembered by a card.
 */

import { listWords } from "@t3tools/shared/listWords";

/**
 * The only states an ask stands in, with the words its footer says. `waiting`: the main action
 * and "Not now". `working`: the press under way, as the pressed control (`main`, `notNow`), or as
 * a line while something outside the card finishes (`null`: a device to confirm on, a sign-in
 * tab), counting up from `since` where the wait has no step to show. `done`: the real result and who; `told` is what the Mate hears of it. `notNow`: who and
 * when. `failed`: the source's own sentence. `othersToAnswer`: who can, by name. `replaced`: what
 * took its place. `reading`: its source has not answered yet, so it offers nothing and says nothing.
 */
export type AskState =
  | { readonly kind: "reading" }
  | { readonly kind: "waiting" }
  | {
      readonly kind: "working";
      readonly words: string;
      readonly pressed: "main" | "notNow" | null;
      /** When the press began: the line counts up from it, so a long wait shows it is alive. */
      readonly since?: string;
    }
  | { readonly kind: "done"; readonly words: string; readonly told: string | null }
  | { readonly kind: "notNow"; readonly words: string }
  | { readonly kind: "failed"; readonly words: string }
  | { readonly kind: "othersToAnswer"; readonly words: string }
  | { readonly kind: "replaced"; readonly words: string };

export type AskStateKind = AskState["kind"];

/**
 * How an ask stands in the conversation, by its state (the conversation grammar's rule 4: a box
 * means it wants you): `asking`, the card in the wash of what waits on the reader, while it waits
 * on them or their press works; `open`, the plain card while it still wants someone but not the
 * reader's press as it stands (it failed and says why, or someone else answers it); `told`, a line
 * that says what became of it once it is answered, put off or replaced, where the card stood.
 */
export type AskStanding = "asking" | "open" | "told";

export function askStanding(state: AskStateKind): AskStanding {
  switch (state) {
    case "waiting":
    case "working":
      return "asking";
    case "reading":
    case "failed":
    case "othersToAnswer":
      return "open";
    case "done":
    case "notNow":
    case "replaced":
      return "told";
  }
}

/** A short name for an ask a Mate set up in its words (a fence's), the same each time they are read. */
export function askKeyOf(source: string): string {
  let hash = 5381;
  for (let index = 0; index < source.length; index++) {
    hash = ((hash << 5) + hash + source.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/** The second button of every ask: the Mate can ask again. Never Decline or Dismiss. */
export const NOT_NOW = "Not now";

/**
 * The second press of an ask that cannot come back and whose closing tells its Mate nothing (the
 * start card): it says the question is not needed, never that it is put off.
 */
export const NOT_NEEDED = "Not needed";

/** What an ask's second press is called: Not now, or Not needed where it cannot come back. */
export type AskSecondPress = typeof NOT_NOW | typeof NOT_NEEDED;

/** The word for a value the vault does not show: never "secret". */
export const KEEP_HIDDEN = "Keep hidden";

/**
 * Where an ask acts, as its chip names it: this Mate, Stage, Production, the project or the
 * organization, and the service or name inside it (`detail`).
 */
export interface AskWhere {
  /** `otherMate`: another Mate, named by `detail` alone ("Rossy", "Your Chief"). */
  readonly scope: "mate" | "otherMate" | "stage" | "production" | "project" | "organization";
  readonly detail: string | null;
}

const SCOPE_WORDS: Readonly<Record<Exclude<AskWhere["scope"], "otherMate">, string>> = {
  mate: "This Mate",
  stage: "Stage",
  production: "Production",
  project: "Project",
  organization: "Organization",
};

/** The chip's words: "Production · api", "This Mate · every app", "Stage", "Rossy". */
export function askWhereWords(where: AskWhere): string {
  if (where.scope === "otherMate") return where.detail ?? "Another Mate";
  const scope = SCOPE_WORDS[where.scope];
  return where.detail === null ? scope : `${scope} · ${where.detail}`;
}

/** Production is the only risk colour: its main button. */
export function isProduction(where: AskWhere): boolean {
  return where.scope === "production";
}

/**
 * An ask on production says so once, in words before its why, never as a chip: "In production
 * on api.", or "In production." where its title already names the place ("…for every app"). None
 * where its title already says production, nor for any other place.
 */
export function productionWords(where: AskWhere | null, title: string): string | null {
  if (where === null || !isProduction(where) || /\bproduction\b/iu.test(title)) return null;
  return where.detail === null || saysWord(title, where.detail)
    ? "In production."
    : `In production on ${where.detail}.`;
}

/** Whether `text` holds `words` whole, in any case: "api" in "Restart api", never in "rapid". */
function saysWord(text: string, words: string): boolean {
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(`(^|\\W)${escaped}(\\W|$)`, "iu").test(text);
}

/**
 * A settled line with who and when, as much as the source records: "Restarted api · Dana, 15:02".
 */
export function answeredWords(words: string, by: string | null, at: string | null): string {
  const when = [by, at].filter((part): part is string => part !== null).join(", ");
  return when === "" ? words : `${words} · ${when}`;
}

/** "Not now · Dana, 15:04": who said it and when, as much as the source records. */
export function notNowWords(by: string | null, at: string | null): string {
  return answeredWords(NOT_NOW, by, at);
}

/** Someone else's ask: the rule, then who can by name — "… Petr and Jana can." */
export function authorityWords(rule: string, names: ReadonlyArray<string>): string {
  return names.length === 0 ? rule : `${rule} ${listWords(names)} can.`;
}

/** The press that hands it on: "Ask Petr", the first who can; none when nobody is named. */
export function askWhomWords(names: ReadonlyArray<string>): string | null {
  return names[0] === undefined ? null : `Ask ${names[0]}`;
}
