/**
 * The inspector on a canvas: reads the selection and its measured looks from the design session
 * and hands edits and previews back to it. The one place that knows the session; the inspector
 * itself stays on plain values, so its flow draws it with no canvas.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";
import {
  detachInstance,
  partFileOf,
  partNameOf,
  partWords,
  readPart,
} from "@t3tools/shared/design/parts";
import { propBindingsOf } from "@t3tools/shared/design/props";
import { readTokens, themeAxes } from "@t3tools/shared/design/tokens";
import { nodeSource, readScreen } from "@t3tools/shared/design/tree";
import { use, useMemo, useState } from "react";

import { LinkLine } from "../code/LinkLine";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { ExportSection } from "../io/ExportSection";
import { PressSection } from "../io/PressSection";
import { goToComponent } from "../libraries/goToComponent";
import { editsForVariant, renamedProp, slotSuggestions } from "../system/components.logic";
import { paintSlot } from "../paint/paintSlot";
import { variableUses } from "../system/variables.logic";
import { withInnerNodes, wordsEverywhere } from "../canvas/instanceSets";
import { DesignInspector } from "./DesignInspector";
import { DesignLevel } from "./DesignLevel";
import { InspectorOnBar } from "./InspectorParts";
import { selectionFromCanvas, usedInDesign } from "./inspector.logic";

export function SessionInspector() {
  const store = useDesignSessionStore();
  const bar = use(InspectorOnBar);
  // The selection shown is the one its looks were measured for: walking from one thing to the next,
  // the last stays until the next one's looks are there, never "Select a screen…" in between.
  const live = useDesignSession((s) => s.selection);
  const measured = useDesignSession((s) => {
    const now = s.selection;
    const has = (node: NodeId) => s.looks.some((look) => look.node === node);
    if (now.kind === "nodes") return now.nodes.every(has);
    if (now.kind === "screens" && now.screens.length === 1) {
      const body = s.tree(now.screens[0]!)?.body;
      return body !== undefined && has(body);
    }
    return true;
  });
  const [selection, setSelection] = useState(live);
  if (selection !== live && measured) setSelection(live);
  const looks = useDesignSession((s) => s.looks);
  const files = useDesignSession((s) => s.files);
  const assets = useDesignSession((s) => s.assets);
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
  const shownVariant = useDesignSession((s) =>
    screen === null ? null : (s.cardVariants[screen] ?? null),
  );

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
      // The light and dark theme's values: another axis's (brand=kiln) is chosen in Variables.
      themes: themeAxes(theme.themes).find((each) => each.axis === "theme")?.values ?? [],
      assets: [...assets.keys()].toSorted(),
      usedColors: used.colors,
      usedFonts: used.fonts,
    };
  }, [files, assets]);

  const edit = (one: ScreenEdit | ReadonlyArray<ScreenEdit>) => {
    if (screen === null) return;
    const edits: ReadonlyArray<ScreenEdit> = Array.isArray(one) ? one : [one as ScreenEdit];
    // On a card drawing one variant, its looks are written for that variant alone.
    store
      .getState()
      .edit(
        screen,
        shownVariant === null || tree === null || text === undefined
          ? edits
          : editsForVariant(edits, tree, text, shownVariant),
      );
    // A screen's or a component's own property (its name, a prop) leaves the screen selected.
    if (selected === null) store.getState().select({ kind: "screens", screens: [screen] });
  };

  return (
    <DesignInspector
      bar={bar}
      design={<DesignLevel />}
      slot={paintSlot}
      partLink={(part) => <LinkLine part={part.file} />}
      assets={design.assets}
      texts={design.partTexts}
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
      onWordsEverywhere={(instance, line) => {
        if (screen === null || tree === null) return;
        const name = partNameOf(tree.nodes.get(instance)?.tag ?? "");
        const partText = name === null ? undefined : files.get(partFileOf(name))?.text;
        if (partText === undefined) return;
        // The line in the component: the element its prop's words stand in, or the one so named.
        const node =
          "prop" in line
            ? propBindingsOf(partText).get(line.prop)?.node
            : [...readScreen(partText).nodes.values()].find(
                (each) => each.attributes.get("data-name") === line.name,
              )?.id;
        if (node !== undefined) wordsEverywhere(store, screen, `${instance}/${node}`);
      }}
      usesOf={(variable) =>
        variableUses(variable, files).reduce((sum, each) => sum + each.count, 0)
      }
      onCloseCard={(file) => store.getState().closePart(file)}
      onShowVariant={(file, value) => store.getState().chooseCardVariant(file, value)}
      shownVariant={shownVariant}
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
        // An element inside an instance stands in the tree as its component draws it.
        tree:
          tree === null || screen === null || selected === null
            ? tree
            : withInnerNodes(store, screen, tree, selected),
        nodes: selected,
        looks,
        part: screen === null ? null : (design.parts.find((part) => part.file === screen) ?? null),
        partText: text ?? null,
      })}
      themes={design.themes}
      tokens={design.tokens}
      usedColors={design.usedColors}
      usedFonts={design.usedFonts}
    />
  );
}
