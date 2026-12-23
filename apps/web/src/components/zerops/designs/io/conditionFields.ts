/**
 * The fields and buttons of a design a press's condition can name (`conditionFields`), as the
 * properties offer them and the player says why a press stayed.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import {
  conditionFields,
  conditionPhrase,
  FORM_CONDITION,
  type ConditionField,
  type PlayCondition,
} from "@t3tools/shared/design/io/conditions";
import { pressOf } from "@t3tools/shared/design/io/play";
import type { ScreenTree } from "@t3tools/shared/design/model";

import type { DesignSession } from "../designSession";

export function designFields(
  session: Pick<DesignSession, "screens" | "tree">,
  here: string,
): ReadonlyArray<ConditionField> {
  const screens = session.screens.filter((file) => designFileKind(file) === "screen");
  const trees = screens.flatMap((screen) => {
    const tree: ScreenTree | null = session.tree(screen);
    return tree === null ? [] : [{ screen, tree }];
  });
  return conditionFields(
    trees,
    here,
    (node) => pressOf(node.tag, node.attributes, screens) !== null,
  );
}

/** The field a condition names, null for the form's and for one the design no longer has. */
export const fieldOf = (fields: ReadonlyArray<ConditionField>, condition: PlayCondition) =>
  condition.name === FORM_CONDITION
    ? null
    : (fields.find((field) => field.name === condition.name) ?? null);

/** Why a press stayed, as the player says it: "Goes on only if Add to cart was pressed". */
export const stayedWords = (fields: ReadonlyArray<ConditionField>, condition: PlayCondition) =>
  `Goes on only if ${conditionPhrase(condition, fieldOf(fields, condition)).replace(/^The /u, "the ")}`;
