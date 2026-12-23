/**
 * The design's components: each drawn live with its variants side by side. A press puts an
 * instance in (into the selected container, after the selected element, else at the end of the
 * screen); Make component turns the selected element into one and asks its name in place.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignPart } from "@t3tools/shared/design/model";
import { partWords, readPart } from "@t3tools/shared/design/parts";
import { countWords } from "@t3tools/shared/listWords";
import { ComponentIcon, EllipsisIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { Kbd } from "~/components/ui/kbd";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useDesignSession, useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { COMPONENT_TYPE } from "../canvas/useCanvasHands";
import { ScreenPicture } from "../panel/ScreenPicture";
import {
  deletedComponent,
  instanceOf,
  instancePlace,
  madeComponent,
  renamedComponent,
  usesOf,
  variantsScreen,
} from "./components.logic";

const noAsset = () => null;

/** The design's components, read from its `parts/` files. */
export function useDesignParts(): ReadonlyArray<DesignPart> {
  const files = useDesignSession((s) => s.files);
  return useMemo(
    () =>
      [...files.values()]
        .filter((each) => designFileKind(each.file) === "part")
        .map((each) => readPart(each.file, each.text))
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    [files],
  );
}

/**
 * Makes a component of the one selected element: its file and the instance in its place, one
 * write and one undo step. Answers the new file, or null when the selection is not one element.
 */
export function makeComponent(store: DesignSessionStore): string | null {
  const state = store.getState();
  const { selection } = state;
  if (selection.kind !== "nodes" || selection.nodes.length !== 1) return null;
  const text = state.files.get(selection.screen)?.text;
  const tree = state.tree(selection.screen);
  const node = selection.nodes[0];
  if (text === undefined || tree === null || node === undefined) return null;
  const parts = [...state.files.values()]
    .filter((each) => designFileKind(each.file) === "part")
    .map((each) => readPart(each.file, each.text));
  const made = madeComponent({ screen: selection.screen, text, tree, node, parts });
  if (made === null) return null;
  const done = state.changeDesign({
    screen: { file: selection.screen, edits: made.edits },
    files: made.files,
  });
  if (done === null) return null;
  state.setColumnPage("components");
  return made.file;
}

export function ComponentsPage() {
  const store = useDesignSessionStore();
  const parts = useDesignParts();
  const files = useDesignSession((s) => s.files);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const oneElement = useDesignSession(
    (s) => s.selection.kind === "nodes" && s.selection.nodes.length === 1,
  );
  // A component the person just made asks its name, until they give one or leave it.
  const justMade = useDesignSession((s) => {
    const last = s.undo.at(-1);
    if (last?.by !== "You") return null;
    const made = last.files.find(
      (each) => each.before === null && designFileKind(each.file) === "part",
    );
    return made?.file ?? null;
  });
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const naming = renaming ?? (justMade !== null && !answered.has(justMade) ? justMade : null);

  const theme = files.get(THEME_FILE)?.text ?? null;
  const partTexts = useMemo(
    () =>
      new Map(
        [...files.values()]
          .filter((each) => designFileKind(each.file) === "part")
          .map((each) => [each.file, each.text]),
      ),
    [files],
  );

  const putIn = (part: DesignPart) => {
    const state = store.getState();
    const place = instancePlace(state.selection, state.screens, state.tree);
    if (place === null) {
      state.say("Add a screen first: a component goes into one.");
      return;
    }
    if (place.screen === part.file) {
      state.say(`${partWords(part.name)} cannot hold itself: pick a place on a screen.`);
      return;
    }
    state.changeDesign({
      screen: {
        file: place.screen,
        edits: [
          { kind: "insert", parent: place.parent, index: place.index, html: instanceOf(part) },
        ],
      },
    });
  };

  const rename = (part: DesignPart, to: string) => {
    setRenaming(null);
    setAnswered((before) => new Set(before).add(part.file));
    const state = store.getState();
    const renamed = renamedComponent({ part, to, files: state.files });
    if (renamed === null) return;
    // The name asked of a component just made is part of making it: one undo step.
    state.changeDesign({ files: renamed.files, join: part.file === justMade });
    // The name it was given is its answer too: it asks no more.
    setAnswered((before) => new Set(before).add(renamed.file));
  };

  const make = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-disabled={!mayEdit || !oneElement || undefined}
            className="w-full"
            onClick={() => {
              if (mayEdit && oneElement) makeComponent(store);
            }}
            size="xs"
            variant="secondary"
          />
        }
      >
        <ComponentIcon />
        Make component
        <Kbd size="sm">⌥⌘K</Kbd>
      </TooltipTrigger>
      <TooltipPopup>
        {!mayEdit
          ? "You may only look at this design"
          : oneElement
            ? "The selected element becomes a component, and an instance of it takes its place"
            : "Select one element on a screen first"}
      </TooltipPopup>
    </Tooltip>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border p-3">{make}</div>
      {parts.length === 0 ? (
        <div className="p-3">
          <EmptyState size="line">
            No components yet. Select an element and make one, and it can stand in every screen.
          </EmptyState>
        </div>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
          {parts.map((part) => {
            const uses = usesOf(part, files).reduce((sum, use) => sum + use.count, 0);
            return (
              <li className="flex flex-col gap-1.5" key={part.file}>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        aria-label={`Put ${partWords(part.name)} in`}
                        disabled={!mayEdit}
                        draggable={mayEdit}
                        onClick={() => putIn(part)}
                        // Dragged onto the canvas, it goes where a moved element would land.
                        onDragStart={(event) => {
                          event.dataTransfer.setData(COMPONENT_TYPE, `x-${part.name}`);
                          event.dataTransfer.effectAllowed = "copy";
                        }}
                        variant="bare"
                      />
                    }
                  >
                    <ScreenPicture
                      assetUrl={noAsset}
                      className="h-24 w-full rounded-control bg-muted/40"
                      parts={partTexts}
                      text={variantsScreen(part)}
                      theme={theme}
                      title={partWords(part.name)}
                    />
                  </TooltipTrigger>
                  <TooltipPopup>
                    Drag it onto a screen, or press to put one in the selected place
                  </TooltipPopup>
                </Tooltip>
                <div className="flex min-h-7 items-center gap-1.5">
                  {naming === part.file ? (
                    <Input
                      aria-label="Component name"
                      autoFocus
                      defaultValue={partWords(part.name)}
                      onBlur={(event) => rename(part, event.currentTarget.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                        if (event.key === "Escape") {
                          event.stopPropagation();
                          setRenaming(null);
                          setAnswered((before) => new Set(before).add(part.file));
                        }
                      }}
                      size="field"
                    />
                  ) : (
                    <Text className="min-w-0 flex-1" truncate variant="heading">
                      {partWords(part.name)}
                    </Text>
                  )}
                  <Text variant="meta">
                    {uses === 0 ? "Not used" : `${countWords(uses, "instance")}`}
                  </Text>
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          aria-label={`${partWords(part.name)}: more`}
                          size="icon-xs"
                          variant="ghost"
                        />
                      }
                    >
                      <EllipsisIcon />
                    </MenuTrigger>
                    <MenuPopup align="end">
                      <MenuItem onClick={() => store.getState().openPart(part.file)}>
                        Go to component
                      </MenuItem>
                      <MenuItem disabled={!mayEdit} onClick={() => setRenaming(part.file)}>
                        Rename
                      </MenuItem>
                      <MenuItem
                        disabled={!mayEdit}
                        onClick={() => {
                          const state = store.getState();
                          state.closePart(part.file);
                          state.changeDesign({ files: deletedComponent(part, state.files) });
                        }}
                        variant="destructive"
                      >
                        {uses === 0
                          ? "Delete"
                          : `Delete: ${countWords(uses, "instance")} become plain elements`}
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
