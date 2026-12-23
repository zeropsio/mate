/**
 * What is selected, by the name the layers and the composer's chip give it: the element's own
 * label, the screen's title, or how many. It heads the inspector.
 */
import { countWords } from "@t3tools/shared/listWords";

import { TooltipWhole } from "~/components/ui/tooltip";

import { useDesignSession } from "../designSession";
import { KindMark, layerKindOf, type LayerKind } from "./KindMark";

export function SelectionName() {
  const named = useDesignSession((s): string | null => {
    const selection = s.selection;
    if (selection.kind === "screens") {
      const [only, ...rest] = selection.screens;
      if (only === undefined) return null;
      if (rest.length > 0) return `several\u0000${countWords(selection.screens.length, "screen")}`;
      return `screen\u0000${s.tree(only)?.head.title ?? only}`;
    }
    if (selection.kind === "nodes") {
      const [only, ...rest] = selection.nodes;
      if (only === undefined) return null;
      if (rest.length > 0) {
        return `several\u0000${countWords(selection.nodes.length, "element")}`;
      }
      const node = s.tree(selection.screen)?.nodes.get(only);
      return node === undefined ? null : `${layerKindOf(node)}\u0000${node.label}`;
    }
    return null;
  });
  if (named === null) return <span className="min-w-0 flex-1" />;
  const [kind, name] = named.split("\u0000") as [LayerKind | "several", string];
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      {kind === "several" ? null : <KindMark kind={kind} />}
      <TooltipWhole
        render={<span className="min-w-0 truncate font-semibold text-foreground text-line" />}
        whole={name}
      >
        {name}
      </TooltipWhole>
    </span>
  );
}
