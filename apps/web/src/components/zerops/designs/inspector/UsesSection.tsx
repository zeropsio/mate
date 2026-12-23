/**
 * One element of a component's own card: what of it each use may change. A switch per thing it
 * has (its words, its picture, its colour, whether it shows) makes that a choice of every use,
 * named by itself after the element, with what it shows now as what a use shows by default.
 */
import { partWords } from "@t3tools/shared/design/parts";
import {
  bindingEdits,
  boundPropOf,
  type PropKind,
  unbindingEdits,
} from "@t3tools/shared/design/props";
import { readScreen } from "@t3tools/shared/design/tree";

import { formatColor, parseColor } from "~/components/ui/color.logic";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";

import { InspectorRow, InspectorSection, type InspectorHands } from "./InspectorParts";
import { variableOf, type InspectedElement } from "./inspector.logic";

const KIND_WORDS: Readonly<Record<PropKind, string>> = {
  words: "Words",
  picture: "Picture",
  colour: "Colour",
  shown: "Showing",
};

/** What of an element a use may change: words only where it holds nothing else. */
const kindsOf = (element: InspectedElement, root: boolean): ReadonlyArray<PropKind> => [
  ...(element.node.text !== null && element.node.children.length === 0 ? (["words"] as const) : []),
  ...(element.node.tag === "img" ? (["picture"] as const) : []),
  "colour",
  ...(root ? [] : (["shown"] as const)),
];

const isWords = (element: InspectedElement) =>
  /^(?:h[1-6]|p|span|a|strong|em|small|label|li|blockquote)$/u.test(element.node.tag);

/** What the element shows now, kept as what every use shows until it sets its own. */
function currentOf(element: InspectedElement, kind: PropKind, hands: InspectorHands): string {
  if (kind === "words") return element.node.text ?? "";
  if (kind === "picture") return element.node.attributes.get("src") ?? "";
  if (kind === "shown") return "";
  const property = isWords(element) ? "color" : "background-color";
  // The design's own colour stays a variable: a use that sets none follows it.
  const variable = variableOf(element, property);
  if (variable !== null && hands.tokens.some((token) => token.name === variable)) {
    return `var(${variable})`;
  }
  const parsed = parseColor(element.computed[property] ?? "");
  return parsed === null ? "" : formatColor(parsed, "hex");
}

export function UsesSection({
  hands,
  card,
}: {
  readonly hands: InspectorHands;
  readonly card: { readonly text: string };
}) {
  const element = hands.elements[0];
  if (element === undefined) return null;
  const tree = readScreen(card.text);
  const root = tree.nodes.get(tree.body)?.children[0] === element.node.id;
  return (
    <InspectorSection title="Each use can change">
      {kindsOf(element, root).map((kind) => {
        const bound = boundPropOf(card.text, tree, element.node.id, kind);
        return (
          <InspectorRow key={kind} label={KIND_WORDS[kind]}>
            <Text className="min-w-0 flex-1" truncate variant="meta">
              {bound === null ? "The same in every use" : `As ${partWords(bound)}`}
            </Text>
            <Switch
              aria-label={KIND_WORDS[kind]}
              checked={bound !== null}
              disabled={!hands.mayEdit}
              onCheckedChange={(checked) => {
                const edits = checked
                  ? (bindingEdits(card.text, element.node.id, kind, currentOf(element, kind, hands))
                      ?.edits ?? null)
                  : unbindingEdits(card.text, element.node.id, kind);
                if (edits !== null && edits.length > 0) hands.edit(edits);
              }}
            />
          </InspectorRow>
        );
      })}
    </InspectorSection>
  );
}
