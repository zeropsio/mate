import { defineRule, type ESTree } from "@oxlint/plugins";

type Child = ESTree.JSXElement["children"][number];

const plain = (text: string) => text.replaceAll(/\s+/gu, " ").trim().toLowerCase();

const elementName = (element: ESTree.JSXElement): string | undefined =>
  element.openingElement.name.type === "JSXIdentifier"
    ? element.openingElement.name.name
    : undefined;

const attribute = (element: ESTree.JSXElement, name: string) =>
  element.openingElement.attributes.find(
    (candidate): candidate is ESTree.JSXAttribute =>
      candidate.type === "JSXAttribute" &&
      candidate.name.type === "JSXIdentifier" &&
      candidate.name.name === name,
  );

/** Words only a screen reader reads (`sr-only` at every width): an icon press's name, not its label. */
const screenReaderOnly = (element: ESTree.JSXElement): boolean => {
  const className = attribute(element, "className")?.value;
  if (className?.type !== "Literal" || typeof className.value !== "string") return false;
  const classes = className.value.split(/\s+/u);
  return classes.includes("sr-only") && !classes.some((name) => name.endsWith("not-sr-only"));
};

/** A tooltip's trigger and popup; fragments are looked through, as a tooltip often holds one. */
const partsOf = (children: ReadonlyArray<Child>): ESTree.JSXElement[] =>
  children.flatMap((child) =>
    child.type === "JSXElement"
      ? [child]
      : child.type === "JSXFragment"
        ? partsOf(child.children)
        : [],
  );

/** The words a person reads, an expression kept as its source so the same value reads the same. */
const textOf = (children: ReadonlyArray<Child>, source: string): string =>
  children
    .map((child): string => {
      switch (child.type) {
        case "JSXText":
          return child.value;
        case "JSXElement":
          return screenReaderOnly(child) ? "" : textOf(child.children, source);
        case "JSXFragment":
          return textOf(child.children, source);
        case "JSXExpressionContainer": {
          const expression = child.expression;
          if (expression.type === "JSXEmptyExpression") return "";
          if (expression.type === "Literal" && typeof expression.value === "string")
            return expression.value;
          if (expression.type === "TemplateLiteral" && expression.expressions.length === 0)
            return expression.quasis[0]?.value.cooked ?? "";
          return `{${source.slice(expression.start, expression.end)}}`;
        }
        default:
          return "";
      }
    })
    .join("");

/** The trigger's visible words; `undefined` where its press comes from outside (`render={children}`). */
const triggerText = (trigger: ESTree.JSXElement, source: string): string | undefined => {
  const render = attribute(trigger, "render")?.value;
  if (render === undefined || render === null) return textOf(trigger.children, source);
  if (render.type !== "JSXExpressionContainer" || render.expression.type !== "JSXElement")
    return trigger.children.length === 0 ? undefined : textOf(trigger.children, source);
  return textOf([...trigger.children, render.expression], source);
};

/**
 * The popup of a `Tooltip` that only says its trigger's visible words again: a tooltip says where
 * the press leads or what it does, or the press has none. A popup that adds the press's key says
 * more; a tooltip its owner opens on a condition of its own (`open`) says words the press cannot
 * show whole then; words cut or folded away are the kit's `TooltipWhole`.
 */
export function repeatedTooltip(
  node: ESTree.JSXElement,
  source: string,
): ESTree.JSXElement | undefined {
  if (elementName(node) !== "Tooltip" || attribute(node, "open") !== undefined) return undefined;
  const parts = partsOf(node.children);
  const trigger = parts.find((part) => elementName(part) === "TooltipTrigger");
  const popup = parts.find((part) => elementName(part) === "TooltipPopup");
  if (trigger === undefined || popup === undefined) return undefined;
  if (attribute(popup, "shortcut") !== undefined) return undefined;
  const shows = triggerText(trigger, source);
  const says = plain(textOf(popup.children, source));
  return shows !== undefined && says !== "" && says === plain(shows) ? popup : undefined;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow a TooltipPopup whose text is its trigger's visible text: a tooltip says where the press leads or what it does.",
    },
  },
  create(context) {
    return {
      JSXElement(node: ESTree.JSXElement) {
        const popup = repeatedTooltip(node, context.sourceCode.text);
        if (popup === undefined) return;
        context.report({
          node: popup,
          message:
            "This tooltip says its press's visible text again. Say where the press leads or what it does, or give the press no tooltip; words cut or folded away are TooltipWhole's.",
        });
      },
    };
  },
});
