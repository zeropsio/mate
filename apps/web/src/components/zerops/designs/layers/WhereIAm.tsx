/**
 * Where the thing in hand stands, over its name at the head of the properties: its screen and
 * what it lies in, outermost first ("Home › Hero"). Each part is a press that selects it. One
 * line always: a long way is cut in its middle, the screen and the nearest two kept (on a phone
 * the nearest one).
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { Fragment } from "react";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

import { useDesignSession, useDesignSessionStore } from "../designSession";

/** The most parts shown: the screen, then the nearest. */
const MOST = 3;

export function WhereIAm() {
  const store = useDesignSessionStore();
  // One string, so it renders only when the way changes: `id\u0001name` per part, screen first.
  const way = useDesignSession((s): string | null => {
    const selection = s.selection;
    if (selection.kind !== "nodes" || selection.nodes.length !== 1) return null;
    const tree = s.tree(selection.screen);
    const node = tree?.nodes.get(selection.nodes[0]!);
    if (!tree || !node) return null;
    const parts: string[] = [];
    // A component's card and its root are called by one name (`titledCard`): said once, the card.
    const card = designFileKind(selection.screen) === "part";
    for (let at = node.parent; at !== null && at !== tree.body;) {
      const parent = tree.nodes.get(at);
      if (!parent) break;
      if (!(card && parent.parent === tree.body))
        parts.unshift(`${parent.id}\u0001${parent.label}`);
      at = parent.parent;
    }
    return [`\u0001${s.screenName(selection.screen)}`, ...parts].join("\u0000");
  });
  const screen = useDesignSession((s) =>
    s.selection.kind === "nodes" ? s.selection.screen : null,
  );
  if (way === null || screen === null) return null;
  const parts = way.split("\u0000").map((part) => {
    const [id, name] = part.split("\u0001") as [string, string];
    return { id, name };
  });
  const cut = parts.length > MOST;
  const shown = cut ? [parts[0]!, ...parts.slice(-(MOST - 1))] : parts;
  const select = (id: string) =>
    store
      .getState()
      .select(
        id === "" ? { kind: "screens", screens: [screen] } : { kind: "nodes", screen, nodes: [id] },
      );
  // On a phone the line is short: the screen and the nearest part only, each with room enough to
  // be read, never four crumbs of a letter each.
  const last = shown.length - 1;
  const between = (index: number) => (cut && index === 1 ? "› … ›" : "›");
  return (
    <nav aria-label="Where it stands" className="flex min-w-0 items-center gap-1 text-caption">
      {shown.map((part, index) => {
        const middle = index > 0 && index < last;
        return (
          <Fragment key={part.id}>
            {index > 0 ? (
              <Text
                aria-hidden
                className={`shrink-0 ${middle ? "pointer-coarse:max-sm:hidden" : ""}`}
                variant="meta"
              >
                {index === last && last > 1 ? (
                  <>
                    <span className="pointer-coarse:max-sm:hidden">{between(index)}</span>
                    <span className="hidden pointer-coarse:max-sm:inline">› … ›</span>
                  </>
                ) : (
                  between(index)
                )}
              </Text>
            ) : null}
            <InlineButton
              // Under a finger a part's target is 44 px tall and 4 px wider than its word to either side.
              className={`relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5 ${index === 0 ? "max-w-24 min-w-0 shrink-0" : "min-w-0 shrink"} ${middle ? "pointer-coarse:max-sm:hidden" : ""}`}
              onClick={() => select(part.id)}
              tone="muted"
            >
              <span className="min-w-0 truncate">{part.name}</span>
            </InlineButton>
          </Fragment>
        );
      })}
    </nav>
  );
}
