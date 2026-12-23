/**
 * The inspector on a canvas: reads the selection and its measured looks from the design session
 * and hands edits and previews back to it. The one place that knows the session; the inspector
 * itself stays on plain values, so its flow draws it with no canvas.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";
import { detachInstance, partWords, readPart } from "@t3tools/shared/design/parts";
import { readTokens } from "@t3tools/shared/design/tokens";
import { nodeSource } from "@t3tools/shared/design/tree";
import { useMemo } from "react";

import { LinkLine } from "../code/LinkLine";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { ExportSection } from "../io/ExportSection";
import { PressSection } from "../io/PressSection";
import { goToComponent } from "../libraries/goToComponent";
import { renamedProp, slotSuggestions } from "../system/components.logic";
import { DesignInspector, type InspectorSlot } from "./DesignInspector";
import { selectionFromCanvas, usedInDesign } from "./inspector.logic";

export function SessionInspector({ slot }: { readonly slot?: InspectorSlot } = {}) {
  const store = useDesignSessionStore();
  const selection = useDesignSession((s) => s.selection);
  const looks = useDesignSession((s) => s.looks);
  const files = useDesignSession((s) => s.files);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const cameFrom = useDesignSession((s) => s.cameFrom);
  const screen =
    selection.kind === "nodes"
      ? selection.screen
      : selection.kind === "screens" && selection.screens.length === 1
        ? (selection.screens[0] ?? null)
        : null;
  const text = screen === null ? undefined : files.get(screen)?.text;
  const tree = useDesignSession((s) => (screen === null ? null : s.tree(screen)));
  const selected = selection.kind === "nodes" ? selection.nodes : null;

  const design = useMemo(() => {
    const texts = [...files.values()];
    const theme = readTokens(files.get(THEME_FILE)?.text ?? "");
    const used = usedInDesign(
      texts.filter((each) => designFileKind(each.file) !== "manifest").map((each) => each.text),
    );
    return {
      parts: texts
        .filter((each) => designFileKind(each.file) === "part")
        .map((each) => readPart(each.file, each.text)),
      partTexts: new Map(texts.map((each) => [each.file, each.text])),
      tokens: theme.tokens,
      themes: theme.themes,
      assets: [...files.keys()].filter((file) => designFileKind(file) === "asset"),
      usedColors: used.colors,
      usedFonts: used.fonts,
    };
  }, [files]);

  const edit = (one: ScreenEdit | ReadonlyArray<ScreenEdit>) => {
    if (screen === null) return;
    store.getState().edit(screen, one);
    // A screen's or a component's own property (its name, a prop) leaves the screen selected.
    if (selected === null) store.getState().select({ kind: "screens", screens: [screen] });
  };

  return (
    <DesignInspector
      {...(slot === undefined ? {} : { slot })}
      partLink={(part) => <LinkLine part={part.file} />}
      assets={design.assets}
      exportSection={
        <>
          <PressSection />
          <ExportSection />
        </>
      }
      mayEdit={mayEdit}
      onDetach={(nodes: ReadonlyArray<NodeId>) => {
        if (tree === null || text === undefined) return;
        // Each instance in its place as plain elements: taken out, then its expansion put where
        // it stood. Its parent precedes it in reading order, so the parent's id still holds.
        for (const id of nodes.toReversed()) {
          const node = tree.nodes.get(id);
          const parent = node?.parent == null ? undefined : tree.nodes.get(node.parent);
          if (node === undefined || parent === undefined) continue;
          edit([
            { kind: "remove", nodes: [id] },
            {
              kind: "insert",
              parent: parent.id,
              index: parent.children.indexOf(id),
              html: detachInstance(nodeSource(text, tree, id), design.partTexts),
            },
          ]);
        }
      }}
      onEdit={edit}
      onBackFromCard={
        screen !== null && cameFrom.has(screen)
          ? (file) => store.getState().backFromPart(file)
          : null
      }
      onChange={(edits, files) => {
        if (screen === null) return;
        store.getState().changeDesign({
          screen: { file: screen, edits },
          ...(files === undefined ? {} : { files }),
        });
      }}
      onCloseCard={(file) => store.getState().closePart(file)}
      onRenameProp={(part, from, to) => {
        const state = store.getState();
        const changes = renamedProp({ part, from, to, files: state.files });
        if (changes === null) {
          state.say(
            `A prop of ${partWords(part.name)} is called that already, or the name is empty.`,
          );
          return;
        }
        state.changeDesign({ files: changes });
      }}
      onGoToComponent={(file) => goToComponent(store, file)}
      onPreview={(preview) => {
        if (screen !== null) store.getState().preview(screen, preview);
      }}
      onSelect={(nodes) => {
        if (screen !== null) store.getState().select({ kind: "nodes", screen, nodes });
      }}
      parts={design.parts}
      slotSuggestions={(part, slot) => slotSuggestions({ part, slot, parts: design.parts, files })}
      themeText={files.get(THEME_FILE)?.text ?? null}
      selection={selectionFromCanvas({
        tree,
        nodes: selected,
        looks,
        part: screen === null ? null : (design.parts.find((part) => part.file === screen) ?? null),
      })}
      themes={design.themes}
      tokens={design.tokens}
      usedColors={design.usedColors}
      usedFonts={design.usedFonts}
    />
  );
}
