/**
 * What is selected, by the name the layers and the composer's chip give it: the element's own
 * name, the screen's title, or how many. It heads the inspector; beside another page's name
 * (Layers in the sheet) it is the press that opens its properties (`onOpen`).
 */
import { ownVersionName, versionOfFile } from "@t3tools/shared/design/format";
import type { DrawnMark } from "@t3tools/shared/design/model";
import { countWords } from "@t3tools/shared/listWords";

import { InlineButton } from "~/components/ui/button";
import { TooltipWhole } from "~/components/ui/tooltip";

import { innerElement } from "../canvas/instanceSets";
import { useDesignSession } from "../designSession";
import { KindMark, type MarkKind } from "./KindMark";
import { wordsShown } from "./wordsShown";

export function SelectionName({ onOpen }: { readonly onOpen?: () => void }) {
  const named = useDesignSession((s): string | null => {
    const selection = s.selection;
    if (selection.kind === "screens") {
      const [only, ...rest] = selection.screens;
      if (only === undefined) return null;
      if (rest.length > 0) return `several\u0000${countWords(selection.screens.length, "page")}`;
      // A version is called by what is its own, as its name line on the canvas calls it.
      const base = versionOfFile(only)?.base;
      return `screen\u0000${
        base !== undefined && s.files.has(base)
          ? ownVersionName(s.screenName(only), s.screenName(base))
          : s.screenName(only)
      }`;
    }
    if (selection.kind === "nodes") {
      const [only, ...rest] = selection.nodes;
      if (only === undefined) return null;
      if (rest.length > 0) {
        return `several\u0000${countWords(selection.nodes.length, "element")}`;
      }
      const node = s.tree(selection.screen)?.nodes.get(only);
      // A text whose words are a variable's is called by the words it shows.
      if (node !== undefined) {
        return `${node.layer.kind}\u0000${wordsShown(s, node) ?? node.label}\u0000${node.layer.drawn ?? ""}`;
      }
      // An element inside an instance is called as its component calls it.
      const inner = innerElement(s, selection.screen, only);
      const own = inner === null ? undefined : s.tree(inner.part)?.nodes.get(inner.partNode);
      return own === undefined ? null : `${own.layer.kind}\u0000${own.label}`;
    }
    return null;
  });
  if (named === null) return <span className="min-w-0 flex-1" />;
  const [kind, name, drawn = ""] = named.split("\u0000") as [
    MarkKind | "several",
    string,
    DrawnMark | "" | undefined,
  ];
  const shown = (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      {kind === "several" ? null : <KindMark drawn={drawn === "" ? null : drawn} kind={kind} />}
      <TooltipWhole
        render={
          <span
            className={`min-w-0 truncate font-semibold text-line ${kind === "component" ? "text-component" : "text-foreground"}`}
          />
        }
        whole={name}
      >
        {name}
      </TooltipWhole>
    </span>
  );
  if (onOpen === undefined) return shown;
  return (
    <span className="flex min-w-0 flex-1 items-center">
      <InlineButton className="min-w-0 shrink" onClick={onOpen} tone="plain">
        {shown}
      </InlineButton>
    </span>
  );
}
