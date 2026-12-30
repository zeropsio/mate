/**
 * The inspector on a canvas: reads the selection and its measured looks from the design session
 * and hands edits and previews back to it. The one place that knows the session; the inspector
 * itself stays on plain values, so its flow draws it with no canvas.
 */
import { applyEdit } from "@t3tools/shared/design/edit";
import { FONT_FILE } from "@t3tools/shared/design/fonts";
import { partPreview, partValueEdits, touchesParts } from "../paint/joins";
import { designFileKind, THEME_FILE, versionOfFile } from "@t3tools/shared/design/format";
import type { NodeId, ScreenEdit, ScreenTree } from "@t3tools/shared/design/model";
import {
  detachInstance,
  partFileOf,
  partNameOf,
  partWords,
  readPart,
} from "@t3tools/shared/design/parts";
import { propBindingsOf } from "@t3tools/shared/design/props";
import { drawnFrom } from "@t3tools/shared/design/system";
import { chosenAround, readTokens, themeAxes } from "@t3tools/shared/design/tokens";
import { elementOrder, followNodes, nodeSource, readScreen } from "@t3tools/shared/design/tree";
import { useMemo, useRef } from "react";

import { LinkLine } from "../code/LinkLine";
import { isPhotoTile } from "../photo/photoFolder.logic";
import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type DesignSession,
  type DesignSessionStore,
} from "../designSession";
import { stageOf } from "../canvas/canvasFocus";
import type { NodeLook } from "../frame/protocol";
import { ExportSection } from "../io/ExportSection";
import { PressSection } from "../io/PressSection";
import { goToComponent } from "../libraries/goToComponent";
import { showEveryState } from "../system/everyState";
import { editsForVariant, renamedProp, slotSuggestions } from "../system/components.logic";
import { paintSlot } from "../paint/paintSlot";
import { variableUses } from "../system/variables.logic";
import { dropAmong } from "../canvas/geometry";
import { loosePageOf } from "../canvas/loosePages";
import { withInnerNodes, wordsEverywhere } from "../canvas/instanceSets";
import { DesignInspector } from "./DesignInspector";
import { JoinSection } from "./JoinSection";
import { DesignLevel } from "./DesignLevel";
import { selectionFromCanvas, usedInDesign, type LayoutGap } from "./inspector.logic";

export function SessionInspector() {
  const store = useDesignSessionStore();
  // The sheet's session shows a choice once its looks are measured (`useSheetSession`).
  const selection = useDesignSession((s) => s.selection);
  const looks = useDesignSession((s) => s.looks);
  const files = useDesignSession((s) => s.files);
  const assets = useDesignSession((s) => s.assets);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const screen =
    selection.kind === "nodes"
      ? selection.screen
      : selection.kind === "screens" && selection.screens.length === 1
        ? (selection.screens[0] ?? null)
        : null;
  const text = screen === null ? undefined : files.get(screen)?.text;
  const tree = useDesignSession((s) => (screen === null ? null : s.tree(screen)));
  const selected = selection.kind === "nodes" ? selection.nodes : null;
  // The choice by its elements' ids, which a change by somebody else leaves alone: named anew, it
  // is the same choice, and a value pulled in its fields goes on (`DesignInspector`'s key).
  const choice = useDesignSession((s) => {
    if (selected === null || screen === null) return null;
    const ids = s.files.get(screen)?.ids;
    const order = tree === null ? [] : elementOrder(tree);
    if (ids === undefined || ids.length !== order.length) return null;
    return selected
      .map((node) => {
        const [own = node] = node.split("/");
        const at = order.indexOf(own);
        return at < 0 ? node : `${ids[at]!}${node.slice(own.length)}`;
      })
      .join(" ");
  });
  // A loose thing stands where its page stands: its X and Y are the page's on the canvas.
  const looseAt = (axis: "x" | "y") => (s: DesignSession) => {
    const page = loosePageOf(s, selection.kind === "nodes" ? selection : null);
    return page === null ? null : (screenBox(s, page)?.[axis] ?? null);
  };
  const looseX = useDesignSession(looseAt("x"));
  const looseY = useDesignSession(looseAt("y"));
  const versionOf = useDesignSession((s) => {
    const base = screen === null ? undefined : versionOfFile(screen)?.base;
    return base !== undefined && s.files.has(base) ? s.screenName(base) : null;
  });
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
      axes: themeAxes(theme.themes).map((each) => each.axis),
      // The design's pictures: its font files are no picture to fill with (1.11).
      // Nor a photo's tiles: only its editor reads them.
      assets: [...assets.keys()]
        .filter((file) => !FONT_FILE.test(file) && !isPhotoTile(file))
        .toSorted(),
      usedColors: used.colors,
      usedFonts: used.fonts,
    };
  }, [files, assets]);

  // What the chosen thing is drawn in: the page, or an element inside a component's use, by the
  // nearest element around it that sets a theme, else what the canvas shows.
  const screenTheme = useDesignSession((s) => s.screenTheme);
  const screenAxes = useDesignSession((s) => s.screenAxes);
  const drawnIn = useMemo(() => {
    if (tree === null) return undefined;
    const [first] = selected ?? [];
    const node = first === undefined ? tree.body : (first.split("/")[0] ?? tree.body);
    return chosenAround(tree, node, { ...screenAxes, theme: screenTheme }, design.axes);
  }, [tree, selected, screenTheme, screenAxes, design.axes]);

  // The newest value pulled in a field: a part's preview answered late for an older one is dropped.
  const previewsAsked = useRef(0);
  const edit = (one: ScreenEdit | ReadonlyArray<ScreenEdit>, run?: string) => {
    if (screen === null) return;
    const edits: ReadonlyArray<ScreenEdit> = Array.isArray(one) ? one : [one as ScreenEdit];
    // A joined shape's part takes a value as its own numbers, and its shape the box its outline
    // covers then: one change, written once the shape's box on the page is known.
    if (tree !== null && touchesParts(tree, edits)) {
      void partValueEdits(store, screen, edits).then((placed) => {
        if (placed !== null) store.getState().edit(screen, placed, run);
      });
      return;
    }
    store
      .getState()
      .edit(
        screen,
        shownVariant === null || tree === null || text === undefined
          ? edits
          : editsForVariant(edits, tree, text, shownVariant),
        run,
      );
    // A screen's or a component's own property (its name, a prop) leaves the screen selected.
    if (selected === null) store.getState().select({ kind: "screens", screens: [screen] });
  };

  return (
    <DesignInspector
      choice={choice}
      design={<DesignLevel />}
      drawn={selection.kind === "screens" && text !== undefined && drawnFrom(text) !== null}
      joinSection={<JoinSection />}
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
      {...(drawnIn === undefined ? {} : { drawnIn })}
      looseAt={looseX === null || looseY === null ? null : { x: looseX, y: looseY }}
      onDetach={(nodes: ReadonlyArray<NodeId>) => {
        if (screen === null || tree === null || text === undefined) return;
        // Each instance in its place as plain elements: taken out, then its expansion put where
        // it stood. Its parent precedes it in reading order, so the parent's id still holds; the
        // last first, so what is detached renames nothing before it. All of them one change.
        const reading = [...tree.nodes.keys()];
        const edits = nodes
          .toSorted((a, b) => reading.indexOf(b) - reading.indexOf(a))
          .flatMap((id): ReadonlyArray<ScreenEdit> => {
            const node = tree.nodes.get(id);
            const parent = node?.parent == null ? undefined : tree.nodes.get(node.parent);
            if (node === undefined || parent === undefined) return [];
            return [
              { kind: "remove", nodes: [id] },
              {
                kind: "insert",
                parent: parent.id,
                index: parent.children.indexOf(id),
                html: detachInstance(nodeSource(text, tree, id), design.partTexts),
              },
            ];
          });
        // What each put in, followed through the ones put in before it: all of them stay chosen.
        const theme = files.get(THEME_FILE)?.text ?? null;
        let now = text;
        let made: ReadonlyArray<NodeId> = [];
        for (const one of edits) {
          const next = applyEdit(now, one, theme);
          if (next === null) break;
          const moved = followNodes(readScreen(now), readScreen(next.text), made);
          made = [
            ...made.flatMap((node) => moved.get(node) ?? []),
            ...(one.kind === "insert" ? next.selection : []),
          ];
          now = next.text;
        }
        edit(edits);
        if (made.length > 0)
          store.getState().select({ kind: "nodes", screen, nodes: made.toReversed() });
      }}
      onEdit={edit}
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
      versionOf={versionOf}
      seenAt={() => seenAtOf(store)}
      gapWhereTheyStand={async () => {
        if (screen === null || selected === null || tree === null) return null;
        return gapWhereTheyStand(store, screen, tree, selected, looks);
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
      onEveryState={(name) => showEveryState(store, name)}
      onPreview={(preview) => {
        if (screen === null) return;
        const asked = ++previewsAsked.current;
        // A part of a joined shape shows its value by its own numbers and the outline they make.
        if (preview !== null && tree !== null && touchesParts(tree, [preview])) {
          void partPreview(store, screen, preview).then((attributes) => {
            if (attributes === null || asked !== previewsAsked.current) return;
            store
              .getState()
              .frame(screen)
              ?.post({ kind: "preview", nodes: [], set: {}, attributes });
          });
          return;
        }
        store.getState().preview(screen, preview);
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

/**
 * The gap of their parent's layout where elements stand now, as a drop there would find it: among
 * what the layout places, by where the first of them stands along its way. Null for elements of
 * several parents.
 */
/** Where what is chosen stands in the window: the union of its frames, as the canvas shows them. */
function seenAtOf(store: DesignSessionStore): DOMRect | null {
  const state = store.getState();
  const { selection, view } = state;
  const stage = stageOf(store);
  if (selection.kind !== "nodes" || !stage) return null;
  const page = screenBox(state, selection.screen);
  const boxes = selection.nodes.flatMap((node) => state.boxes.get(selection.screen)?.[node] ?? []);
  if (!page || boxes.length === 0) return null;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const at = stage.getBoundingClientRect();
  return new DOMRect(
    at.left + view.x + (page.x + left) * view.zoom,
    at.top + view.y + (page.y + top) * view.zoom,
    (right - left) * view.zoom,
    (bottom - top) * view.zoom,
  );
}

async function gapWhereTheyStand(
  store: DesignSessionStore,
  screen: string,
  tree: ScreenTree,
  nodes: ReadonlyArray<NodeId>,
  looks: ReadonlyArray<NodeLook>,
): Promise<LayoutGap | null> {
  const parent = tree.nodes.get(nodes[0] ?? "")?.parent ?? null;
  const children = parent === null ? undefined : tree.nodes.get(parent)?.children;
  const own = looks.filter((look) => nodes.includes(look.node));
  const around = own[0]?.parent;
  if (parent === null || !children || !around) return null;
  if (nodes.some((node) => tree.nodes.get(node)?.parent !== parent)) return null;
  const others = children.filter((child) => !nodes.includes(child));
  const measured = (await (await store.getState().wake(screen))?.looks(others)) ?? [];
  const row =
    (/flex/u.test(around.display) && !around.flexDirection.startsWith("column")) ||
    /grid/u.test(around.display);
  const along = (look: NodeLook) => (row ? look.box.x : look.box.y);
  const first = own.toSorted((a, b) => along(a) - along(b))[0]!;
  const gap = dropAmong(
    measured
      .filter((look) => !/^(?:absolute|fixed)$/u.test(look.position))
      .map((look) => ({ index: children.indexOf(look.node), box: look.box }))
      .toSorted((a, b) => a.index - b.index),
    row ? "row" : "column",
    { x: first.box.x + first.box.width / 2, y: first.box.y + first.box.height / 2 },
    around.box,
  );
  return { parent, index: gap.index };
}
