/**
 * The fields and buttons of a design a press's condition can name (`conditionFields`), as the
 * properties offer them and the player says why a press stayed.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import {
  conditionFields,
  conditionOf,
  conditionPhrase,
  FORM_CONDITION,
  otherwiseOf,
  type ConditionField,
  type PlayCondition,
} from "@t3tools/shared/design/io/conditions";
import { pressesOf, pressOf, screenOf } from "@t3tools/shared/design/io/play";
import type { ScreenTree } from "@t3tools/shared/design/model";

import type { DesignSession } from "../designSession";

/**
 * What a condition on `here` can name: the design's named fields, and the unnamed ones of `here`
 * and of every screen a way leads from to it, near or far (a press, or its otherwise).
 */
export function designFields(
  session: Pick<DesignSession, "screens" | "tree">,
  here: string,
): ReadonlyArray<ConditionField> {
  const screens = session.screens.filter((file) => designFileKind(file) === "screen");
  const trees = screens.flatMap((screen) => {
    const tree: ScreenTree | null = session.tree(screen);
    return tree === null ? [] : [{ screen, tree }];
  });
  const leadsTo = new Map<string, Set<string>>();
  for (const { screen, tree } of trees) {
    for (const { node, press } of pressesOf(tree, screens)) {
      const attributes = tree.nodes.get(node)!.attributes;
      const otherwise =
        conditionOf(attributes) === null
          ? null
          : otherwiseOf(attributes, (way) => screenOf(way, screens));
      for (const target of [
        press.kind === "go" || press.kind === "open" ? press.screen : null,
        otherwise?.kind === "go" || otherwise?.kind === "open" ? otherwise.screen : null,
      ]) {
        if (target === null || target === screen) continue;
        const from = leadsTo.get(target) ?? new Set<string>();
        from.add(screen);
        leadsTo.set(target, from);
      }
    }
  }
  const before = new Set<string>();
  for (let next = [here]; next.length > 0;) {
    next = next.flatMap((screen) =>
      [...(leadsTo.get(screen) ?? [])].filter((from) => {
        if (from === here || before.has(from)) return false;
        before.add(from);
        return true;
      }),
    );
  }
  return conditionFields(
    trees,
    here,
    (node) => pressOf(node.tag, node.attributes, screens) !== null,
    before,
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
