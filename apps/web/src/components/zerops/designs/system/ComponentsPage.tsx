/**
 * The design's components: each drawn live with its variants side by side. A press puts an
 * instance in (into the selected container, after the selected element, else at the end of the
 * screen); Make component turns the selected element into one and asks its name in place.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import type { ComposeLibrary } from "@t3tools/shared/design/compose";
import type { DesignPart } from "@t3tools/shared/design/model";
import { INSTANCE_PREFIX, partWords, readPart } from "@t3tools/shared/design/parts";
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

import { libraryStanding } from "../libraries/library.logic";
import { useDesignSession, useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { BringInFromApp } from "../code/BringInFromApp";
import { LinkLine } from "../code/LinkLine";
import { goToComponent } from "../libraries/goToComponent";
import { LibraryPress } from "../libraries/LibraryPress";
import { composeLibraryOf } from "../panel/designFiles";
import { ScreenPicture } from "../panel/ScreenPicture";
import {
  COMPONENT_TYPE,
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

/** The library's components the design has none of its own by: those it draws from the library. */
export function useLibraryParts(): ReadonlyArray<DesignPart> {
  const files = useDesignSession((s) => s.files);
  const library = useDesignSession((s) => s.library);
  return useMemo(
    () =>
      library === null
        ? []
        : [...library.files.values()]
            .filter((each) => designFileKind(each.file) === "part" && !files.has(each.file))
            .map((each) => readPart(each.file, each.text))
            .toSorted((a, b) => a.name.localeCompare(b.name)),
    [files, library],
  );
}

/** The library said by its own name; its folder's while that cannot be read. */
const libraryNameOf = (state: ReturnType<DesignSessionStore["getState"]>): string => {
  const standing = libraryStanding(state);
  return standing.kind === "none" ? (state.library?.name ?? "") : standing.name;
};

/** Every component name the design can draw: its own and its library's, for a new name to keep clear of. */
const takenParts = (state: ReturnType<DesignSessionStore["getState"]>): ReadonlyArray<DesignPart> =>
  [...state.files.values(), ...(state.library?.files.values() ?? [])]
    .filter((each) => designFileKind(each.file) === "part")
    .map((each) => readPart(each.file, each.text));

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
  if (tree.nodes.get(node)?.tag.startsWith(INSTANCE_PREFIX)) {
    state.say("It is a component already.");
    return null;
  }
  // Its name keeps clear of the library's too: an own file of the same name would hide that one.
  const made = madeComponent({
    screen: selection.screen,
    text,
    tree,
    node,
    parts: takenParts(state),
  });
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
  const libraryParts = useLibraryParts();
  const files = useDesignSession((s) => s.files);
  const library = useDesignSession((s) => s.library);
  const libraryInput = useMemo(() => composeLibraryOf(library), [library]);
  // Its library said by its own name, as the library press says it: "Fernwood brand", not "brand".
  const libraryName = useDesignSession((s) => {
    const standing = libraryStanding(s);
    return standing.kind === "none" ? null : standing.name;
  });
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const oneElement = useDesignSession(
    (s) => s.selection.kind === "nodes" && s.selection.nodes.length === 1,
  );
  // An instance is a component already: a component of it alone would only wrap it.
  const anInstance = useDesignSession((s) => {
    if (s.selection.kind !== "nodes" || s.selection.nodes.length !== 1) return false;
    const node = s.tree(s.selection.screen)?.nodes.get(s.selection.nodes[0]!);
    return node?.tag.startsWith(INSTANCE_PREFIX) === true;
  });
  // A component the person just made asks its name, until they give one or leave it. Each making
  // asks once: it is known by its change, never by its file, which a later one may be named again.
  const made = useDesignSession((s) => {
    const last = s.undo.at(-1);
    if (last?.by !== "You") return null;
    const file = last.files.find(
      (each) => each.before === null && designFileKind(each.file) === "part",
    )?.file;
    return file === undefined ? null : `${String(last.id)} ${file}`;
  });
  const justMade = made === null ? null : made.slice(made.indexOf(" ") + 1);
  const madeChange = made === null ? null : made.slice(0, made.indexOf(" "));
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const answer = (file: string) => {
    if (madeChange !== null) setAnswered((before) => new Set(before).add(`${madeChange} ${file}`));
  };
  const [renaming, setRenaming] = useState<string | null>(null);
  const naming = renaming ?? (made !== null && !answered.has(made) ? justMade : null);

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
    answer(part.file);
    const state = store.getState();
    const renamed = renamedComponent({ part, to, files: state.files });
    if (renamed === null) return;
    if (state.library?.files.has(renamed.file)) {
      state.say(
        `${libraryNameOf(state)} has a ${partWords(renamed.name)} already: pick another name.`,
      );
      return;
    }
    // The name asked of a component just made is part of making it: one undo step. A renamed tag
    // stands where it stood, under the same node, so what was selected stays selected.
    const selected = state.selection;
    state.changeDesign({ files: renamed.files, join: part.file === justMade });
    if (selected.kind === "nodes") store.getState().select(selected);
    // The name it was given is its answer too: it asks no more. Joined, it keeps its change.
    answer(renamed.file);
  };

  const make = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-disabled={!mayEdit || !oneElement || anInstance || undefined}
            className="w-full"
            onClick={() => {
              if (mayEdit && oneElement && !anInstance) makeComponent(store);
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
          : anInstance
            ? "It is a component already"
            : oneElement
              ? "The selected element becomes a component, and an instance of it takes its place"
              : "Select one element on a screen first"}
      </TooltipPopup>
    </Tooltip>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border p-3">
        {make}
        <LibraryPress />
        <BringInFromApp />
      </div>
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
                <ComponentPicture
                  library={libraryInput}
                  mayEdit={mayEdit}
                  onPut={() => putIn(part)}
                  part={part}
                  parts={partTexts}
                  theme={theme}
                />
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
                          answer(part.file);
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
                      <MenuItem onClick={() => goToComponent(store, part.file)}>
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
                <LinkLine part={part.file} />
              </li>
            );
          })}
        </ul>
      )}
      {library === null || libraryParts.length === 0 ? null : (
        <section
          aria-label={`From ${libraryName ?? library.name}`}
          className="flex flex-col gap-4 border-t border-border p-3"
        >
          <Text variant="label">From {libraryName ?? library.name}</Text>
          {libraryParts.map((part) => {
            const uses = usesOf(part, files).reduce((sum, use) => sum + use.count, 0);
            return (
              <div className="flex flex-col gap-1.5" key={part.file}>
                <ComponentPicture
                  library={libraryInput}
                  mayEdit={mayEdit}
                  onPut={() => putIn(part)}
                  part={part}
                  parts={partTexts}
                  theme={theme}
                />
                <div className="flex min-h-7 items-center gap-1.5">
                  <Text className="min-w-0 flex-1" truncate variant="heading">
                    {partWords(part.name)}
                  </Text>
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
                      <MenuItem onClick={() => goToComponent(store, part.file)}>
                        Go to component in {libraryName ?? library.name}
                      </MenuItem>
                      <MenuItem
                        disabled={!mayEdit}
                        onClick={() => {
                          const text = library.files.get(part.file)?.text;
                          if (text === undefined) return;
                          // The same tag: every instance draws the design's own copy from now on.
                          store.getState().changeDesign({
                            files: [
                              {
                                file: part.file,
                                apply: (now) => (now === null ? text : undefined),
                                refused: `The design has its own ${partWords(part.name)} already.`,
                              },
                            ],
                          });
                        }}
                      >
                        Take in as its own
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

/** A component drawn live with its variants: dragged onto a screen, or pressed, it puts one in. */
function ComponentPicture({
  part,
  parts,
  theme,
  library,
  mayEdit,
  onPut,
}: {
  readonly part: DesignPart;
  readonly parts: ReadonlyMap<string, string>;
  readonly theme: string | null;
  readonly library: ComposeLibrary | null;
  readonly mayEdit: boolean;
  readonly onPut: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`Put ${partWords(part.name)} in`}
            disabled={!mayEdit}
            draggable={mayEdit}
            onClick={onPut}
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
          library={library}
          parts={parts}
          text={variantsScreen(part)}
          theme={theme}
          title={partWords(part.name)}
        />
      </TooltipTrigger>
      <TooltipPopup>Drag it onto a screen, or press to put one in the selected place</TooltipPopup>
    </Tooltip>
  );
}
