import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeReviewTarget, type ChangeVerb } from "../../zerops/flowVerbs";
import type { ReviewTarget } from "../../zerops/review";

type NumberedChange = Pick<HqNavigationChange, "repo" | "number" | "standing" | "may" | "asks">;
type ChangeTarget = Extract<ReviewTarget, { kind: "change" }>;
type ChangeNumbers = ReadonlyMap<string, ReadonlyMap<string, NumberedChange>>;

/** Read current changes from navigation, with past endings from held history. */
export function indexChangeNumbers(
  listed: ReadonlyArray<HqNavigationChange> | undefined,
  history?: ReadonlyArray<HqChange>,
): ChangeNumbers {
  const endings = (history ?? []).filter((change) => {
    const kind = change.standing?.change?.kind;
    return kind === "merged" || kind === "dropped";
  });
  const indexed = new Map<string, Map<string, NumberedChange>>();
  for (const change of [...endings, ...(listed ?? [])]) {
    const number = String(change.number);
    const matches = indexed.get(number) ?? new Map<string, NumberedChange>();
    matches.set(change.repo, change);
    indexed.set(number, matches);
  }
  return indexed;
}

/** The chat-script names of a change's two presses (Draft and Add to your app) in a Mate's prose. */
const CHANGE_ACTIONS: ReadonlyMap<string, ChangeVerb> = new Map([
  ["open draft", "draft"],
  ["add to your app", "add"],
]);

/** The press a bold label names, by the chat script's words in any case; none for other words. */
export const changeActionOf = (label: string): ChangeVerb | undefined =>
  CHANGE_ACTIONS.get(label.trim().toLowerCase());

export function turnChangeTarget(
  groupId: string,
  changes: ChangeNumbers,
  change: { readonly repository: string; readonly number: number },
  verb: ChangeVerb,
): ChangeTarget | undefined {
  return changeReviewTarget(
    groupId,
    changes.get(String(change.number))?.get(change.repository),
    verb,
  );
}

export interface ChangeNumberPart {
  readonly text: string;
  readonly target?: ChangeTarget;
}

// Do not take a suffix from a longer word, identifier, or number.
const CHANGE_NUMBER = /(^|[^\p{L}\p{N}_#])#([1-9][0-9]*)(?![\p{L}\p{N}_])/gu;

/** The known, unambiguous change numbers in prose; all other words stay as written. */
export function resolveChangeNumbers(
  text: string,
  groupId: string,
  changes: ChangeNumbers,
): ReadonlyArray<ChangeNumberPart> {
  const parts: ChangeNumberPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(CHANGE_NUMBER)) {
    const matches = changes.get(match[2] ?? "");
    if (matches === undefined || matches.size !== 1) continue;
    const target = changeReviewTarget(groupId, matches.values().next().value);
    if (target === undefined) continue;
    const start = match.index + (match[1]?.length ?? 0);
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    const end = match.index + match[0].length;
    parts.push({ text: text.slice(start, end), target });
    cursor = end;
  }
  if (cursor < text.length || parts.length === 0) parts.push({ text: text.slice(cursor) });
  return parts;
}
