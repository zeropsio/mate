import {
  bareChangeNumbers,
  changeOfNumber,
  changesByNumber,
  type ChangesByNumber,
} from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeReviewTarget, type ChangeVerb } from "../../zerops/flowVerbs";
import type { ReviewTarget } from "../../zerops/review";

type NumberedChange = Pick<HqNavigationChange, "repo" | "number" | "standing" | "may" | "asks">;
type ChangeTarget = Extract<ReviewTarget, { kind: "change" }>;
type ChangeNumbers = ChangesByNumber<NumberedChange>;

/** Read current changes from navigation, with past endings from held history. */
export function indexChangeNumbers(
  listed: ReadonlyArray<HqNavigationChange> | undefined,
  history?: ReadonlyArray<HqChange>,
): ChangeNumbers {
  const endings = (history ?? []).filter((change) => {
    const kind = change.standing?.change?.kind;
    return kind === "merged" || kind === "dropped";
  });
  return changesByNumber([...endings, ...(listed ?? [])]);
}

/** Named actions in a Mate's prose that can open a change's review. */
const CHANGE_ACTIONS: ReadonlyMap<string, ChangeVerb> = new Map([
  ["open draft", "draft"],
  ["accept", "accept"],
  ["merge", "merge"],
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

/** The known, unambiguous change numbers in prose; all other words stay as written. */
export function resolveChangeNumbers(
  text: string,
  groupId: string,
  changes: ChangeNumbers,
): ReadonlyArray<ChangeNumberPart> {
  const parts: ChangeNumberPart[] = [];
  let cursor = 0;
  for (const { number, start, end } of bareChangeNumbers(text)) {
    const target = changeReviewTarget(groupId, changeOfNumber(changes, number));
    if (target === undefined) continue;
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({ text: text.slice(start, end), target });
    cursor = end;
  }
  if (cursor < text.length || parts.length === 0) parts.push({ text: text.slice(cursor) });
  return parts;
}
