/**
 * The design's components: each drawn live with its variants, as many to a row as the column has
 * room for at 140 px (one under about 300 px), a wide one (a bar) across it. A press puts an instance in (into the selected container,
 * after the selected element, else at the end of the screen); Make component, in the head's one +
 * menu, turns the selected element into one and asks its name in place.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import type { ComposeLibrary, DesignPageFiles } from "@t3tools/shared/design/compose";
import type { DesignPart } from "@t3tools/shared/design/model";
import {
  INSTANCE_PREFIX,
  partFileOf,
  partNameOf,
  partWords,
  readPart,
} from "@t3tools/shared/design/parts";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  ChevronDownIcon,
  ComponentIcon,
  DownloadIcon,
  EllipsisIcon,
  LibraryBigIcon,
  Link2Icon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { FieldBar } from "~/components/ui/field-bar";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { Kbd } from "~/components/ui/kbd";
import {
  Menu,
  MenuItem,
  MenuItemText,
  MenuPopup,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { pageFilesOf } from "../panel/designFiles";
import { libraryStanding } from "../libraries/library.logic";
import { useDesignSession, useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { BringInFromApp } from "../code/BringInFromApp";
import { LinkLine, useLinkState } from "../code/LinkLine";
import { useDesignApp } from "../app/DesignApp";
import { useCanvasAsk } from "../canvas/canvasAsk";
import { goToComponent } from "../libraries/goToComponent";
import { showEveryState } from "./everyState";
import { takeablePart, takeInPart } from "../libraries/takeIn";
import { LibraryMenuItems, useLibraryWords } from "../libraries/LibraryPress";
import { focusCanvas } from "../canvas/canvasFocus";
import { composeLibraryOf } from "../panel/designFiles";
import { ScreenPicture } from "../panel/ScreenPicture";
import {
  combinedComponents,
  COMPONENT_TYPE,
  deletedComponent,
  instanceOf,
  instancePlace,
  madeComponent,
  partIsWide,
  renamedComponent,
  usesOf,
  VARIANTS_HEIGHT,
  variantsScreen,
  WIDE_PAGE_WIDTH,
} from "./components.logic";

/** A wide component's card stands at most this tall in page pixels, then fades; this tall at first. */
const WIDE_MOST_HEIGHT = 720;
const WIDE_FIRST_HEIGHT = 240;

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
    theme: state.files.get(THEME_FILE)?.text ?? null,
  });
  if (made === null) return null;
  const done = state.changeDesign({
    screen: { file: selection.screen, edits: made.edits },
    files: made.files,
  });
  if (done === null) return null;
  // What was chosen is now its instance, standing where it stood: chosen, it copies, moves and
  // takes a look as any element does.
  const after = store.getState().tree(selection.screen);
  const instance = after?.nodes.get(made.parent)?.children[made.index];
  if (instance !== undefined && after?.nodes.get(instance)?.tag.startsWith(INSTANCE_PREFIX))
    store.getState().select({ kind: "nodes", screen: selection.screen, nodes: [instance] });
  state.setColumnPage("components");
  return made.file;
}

/**
 * The design's own components the selection takes together: those its selected instances are of,
 * and those whose cards are the selected screens, each once, as they were selected.
 */
export function selectedComponents(
  state: ReturnType<DesignSessionStore["getState"]>,
): ReadonlyArray<DesignPart> {
  const { selection } = state;
  const files =
    selection.kind === "screens"
      ? selection.screens
      : selection.kind === "nodes"
        ? selection.nodes.flatMap((id) => {
            const name = partNameOf(state.tree(selection.screen)?.nodes.get(id)?.tag ?? "");
            return name === null ? [] : [partFileOf(name)];
          })
        : [];
  return [...new Set(files)].flatMap((file) => {
    const text = designFileKind(file) === "part" ? state.files.get(file)?.text : undefined;
    return text === undefined ? [] : [readPart(file, text)];
  });
}

/**
 * Combines the selected components into one with a variant each (`combinedComponents`): one
 * write and one undo step, the new one's name asked as a made component's is. Says why where it
 * cannot.
 */
export function combineComponents(store: DesignSessionStore): void {
  const state = store.getState();
  const combined = combinedComponents({
    parts: selectedComponents(state),
    files: state.files,
    taken: takenParts(state),
  });
  if (combined.kind === "refused") {
    state.say(combined.why);
    return;
  }
  const selected = state.selection;
  // A combined component's card open on the canvas closes with its file, as a deleted one's does.
  for (const part of selectedComponents(state))
    if (part.file !== combined.file) state.closePart(part.file);
  // Files alone answer no applied screen edit (null) even when written: the act is offered only to
  // one who may edit.
  store.getState().changeDesign({ files: combined.files });
  // An instance keeps its place under its new tag; a card that was combined is gone.
  if (selected.kind === "nodes") store.getState().select(selected);
  store.getState().setColumnPage("components");
}

export function ComponentsPage() {
  const store = useDesignSessionStore();
  const parts = useDesignParts();
  const libraryParts = useLibraryParts();
  const files = useDesignSession((s) => s.files);
  const library = useDesignSession((s) => s.library);
  const libraryInput = useMemo(() => composeLibraryOf(library), [library]);
  // Its library said by its own name, as the library menu says it: "Fernwood brand", not "brand".
  const libraryName = useDesignSession((s) => {
    const standing = libraryStanding(s);
    return standing.kind === "none" ? null : standing.name;
  });
  const mayEdit = useDesignSession((s) => s.mayEdit);
  // Make component is offered while one element that is no instance is selected: an instance is
  // a component already, and a component of it alone would only wrap it.
  const mayMake = useDesignSession((s) => {
    if (!s.mayEdit || s.selection.kind !== "nodes" || s.selection.nodes.length !== 1) return false;
    const node = s.tree(s.selection.screen)?.nodes.get(s.selection.nodes[0]!);
    return node !== undefined && !node.tag.startsWith(INSTANCE_PREFIX);
  });
  // A component the person just made asks its name, until they give one or leave it. Each making
  // asks once: it is known by its change, never by its file, which a later one may be named again.
  const made = useDesignSession((s) => {
    const last = s.undo.at(-1);
    if (last?.by !== "You") return null;
    // A rename writes the component anew under its new name and takes the old one away: it made
    // nothing, and asks nothing (the field stayed open after Enter, 2/34).
    if (last.files.some((each) => each.after === null && designFileKind(each.file) === "part"))
      return null;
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
  const [find, setFind] = useState("");
  const [bringing, setBringing] = useState(false);
  const head = useRef<HTMLSpanElement>(null);

  const pageFiles = useMemo(() => pageFilesOf(files), [files]);
  const partTexts = pageFiles.parts;
  const libraryTexts = library?.files;
  const found = (part: DesignPart) =>
    find.trim() === "" || partWords(part.name).toLowerCase().includes(find.trim().toLowerCase());
  const own = parts.filter(found);
  const fromLibrary = libraryParts.filter(found);

  const putIn = (part: DesignPart) => {
    const state = store.getState();
    const place = instancePlace(state.selection, state.screens, state.tree);
    if (place === null) {
      state.say("Add a page first: a component goes into one.");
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
    // What was put in is chosen on the canvas: its keys go there too (⎋ goes to its parent, 2.22).
    focusCanvas(store);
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
    // A renamed tag stands where it stood, under the same node, so what was selected stays selected.
    const selected = state.selection;
    state.changeDesign({ files: renamed.files });
    if (selected.kind === "nodes") store.getState().select(selected);
    // The name it was given is its answer too: it asks no more.
    answer(renamed.file);
  };

  const card = (part: DesignPart, fromIt: boolean) => {
    const uses = usesOf(part, files).reduce((sum, use) => sum + use.count, 0);
    const text = (fromIt ? libraryTexts?.get(part.file)?.text : partTexts.get(part.file)) ?? "";
    return (
      <ComponentCard
        key={part.file}
        library={libraryInput}
        linked={!fromIt}
        mayEdit={mayEdit}
        menu={
          fromIt && library !== null ? (
            <>
              <MenuItem onClick={() => goToComponent(store, part.file)}>
                Go to component in {libraryName ?? library.name}
              </MenuItem>
              <MenuItem
                disabled={!mayEdit || takeablePart(store.getState(), part.file) === null}
                onClick={() => void takeInPart(store, part.file)}
              >
                Take in as its own
              </MenuItem>
            </>
          ) : (
            <>
              <MenuItem onClick={() => goToComponent(store, part.file)}>Go to component</MenuItem>
              <MenuItem onClick={() => showEveryState(store, part.name)}>Every state</MenuItem>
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
                {uses === 0 ? (
                  "Delete"
                ) : (
                  <MenuItemText
                    description={`Its ${countWords(uses, "use")} ${oneOrMany(uses, "keeps", "keep")} what ${oneOrMany(uses, "it shows", "they show")}`}
                    descriptionId={`${part.file}-delete`}
                    label="Delete"
                  />
                )}
              </MenuItem>
            </>
          )
        }
        naming={
          naming === part.file ? (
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
              size="sm"
            />
          ) : null
        }
        onPut={() => putIn(part)}
        part={part}
        design={pageFiles}
        uses={uses}
        wide={partIsWide(text)}
      />
    );
  };

  const nothing = parts.length === 0 && libraryParts.length === 0;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FieldBar className="mx-3 mt-1.5 mb-2 w-auto shrink-0" holds="find" ref={head}>
        <SearchIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
        <Input
          aria-label="Find a component"
          className="min-w-0 flex-1"
          onChange={(event) => setFind(event.target.value)}
          onKeyDown={(event) => {
            // Typed words stay in the field: the canvas's keys are letters too.
            event.stopPropagation();
            if (event.key === "Escape") setFind("");
          }}
          placeholder="Find a component"
          size="field"
          type="search"
          unstyled
          value={find}
        />
        {/* One who only looks has nothing to add: no press stands there dead. */}
        {mayEdit ? (
          <span className="ms-auto flex shrink-0">
            <AddMenu
              answersLibrary={!nothing}
              mayMake={mayMake}
              onBring={() => setBringing(true)}
            />
          </span>
        ) : null}
      </FieldBar>
      <BringInFromApp anchor={head} onOpenChange={setBringing} open={bringing} />
      {nothing ? (
        <NoComponents mayEdit={mayEdit} mayMake={mayMake} onBring={() => setBringing(true)} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pt-1 pb-3">
          {own.length === 0 && fromLibrary.length === 0 ? (
            <EmptyState size="line">No component is called that.</EmptyState>
          ) : null}
          {own.length === 0 ? null : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-2 gap-y-3">
              {own.map((part) => card(part, false))}
            </ul>
          )}
          {library === null || fromLibrary.length === 0 ? null : (
            <section
              aria-label={`From ${libraryName ?? library.name}`}
              className="flex flex-col gap-1"
            >
              <div className="flex h-7 items-center">
                <Text variant="label">From {libraryName ?? library.name}</Text>
              </div>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-2 gap-y-3">
                {fromLibrary.map((part) => card(part, true))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Whether the menu that chooses the library is open: it opens by its press, and by "Use a
 * library…" from anywhere (`libraryAsked`), which it answers once it stands.
 */
function useLibraryAsked(answers: boolean) {
  const store = useDesignSessionStore();
  const asked = useDesignSession((s) => answers && s.libraryAsked);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!asked) return;
    setOpen(true);
    store.getState().askLibrary(false);
  }, [asked, store]);
  return [open, setOpen] as const;
}

/** The head's one +: make a component of the selection, choose a library, bring the app's in. */
function AddMenu(props: {
  readonly mayMake: boolean;
  readonly onBring: () => void;
  /** Where no components stand, their empty state's own library menu answers "Use a library…". */
  readonly answersLibrary: boolean;
}) {
  const store = useDesignSessionStore();
  const libraryWords = useLibraryWords();
  const ask = useCanvasAsk();
  const [open, setOpen] = useLibraryAsked(props.answersLibrary);
  return (
    <Menu onOpenChange={setOpen} open={open}>
      <MenuTrigger render={<Button aria-label="Add components" size="icon-xs" variant="ghost" />}>
        <PlusIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end" side="bottom">
        {props.mayMake ? (
          <MenuItem onClick={() => makeComponent(store)}>
            <ComponentIcon aria-hidden />
            Make component
            <MenuShortcut>⌥⌘K</MenuShortcut>
          </MenuItem>
        ) : null}
        <MenuSub>
          <MenuSubTrigger>
            <LibraryBigIcon aria-hidden />
            {libraryWords}
          </MenuSubTrigger>
          <MenuSubPopup>
            <LibraryMenuItems />
          </MenuSubPopup>
        </MenuSub>
        {ask === undefined ? null : (
          <MenuItem onClick={props.onBring}>
            <DownloadIcon aria-hidden />
            Bring in from the app
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}

/** A design with no components says what one is for, and offers the head's three ways in. */
function NoComponents(props: {
  readonly mayEdit: boolean;
  readonly mayMake: boolean;
  readonly onBring: () => void;
}) {
  const store = useDesignSessionStore();
  const libraryWords = useLibraryWords();
  const ask = useCanvasAsk();
  const [libraryOpen, setLibraryOpen] = useLibraryAsked(true);
  return (
    <div className="flex flex-col gap-3 px-3 pt-1 pb-3">
      {/* What is there, to one who only looks; the ways in, to one who may make them. */}
      <EmptyState size="line">
        {props.mayEdit
          ? "No components yet. A component is drawn once and stands in every page: make one of an element, use a library's, or bring the app's in."
          : "No components in this design."}
      </EmptyState>
      {props.mayEdit ? (
        <div className="flex flex-col items-start gap-1">
          {/* Why it cannot be pressed yet stands beside it, not only under a pointer. */}
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Button
              disabled={!props.mayMake}
              onClick={() => makeComponent(store)}
              size="xs"
              variant="ghost"
            >
              <ComponentIcon aria-hidden />
              Make component
              <Kbd size="sm">⌥⌘K</Kbd>
            </Button>
            {props.mayMake ? null : <Text variant="note">Select one element on a page first</Text>}
          </span>
          <Menu onOpenChange={setLibraryOpen} open={libraryOpen}>
            <MenuTrigger render={<Button size="xs" variant="ghost" />}>
              <LibraryBigIcon aria-hidden />
              {libraryWords}
              <ChevronDownIcon aria-hidden />
            </MenuTrigger>
            <MenuPopup align="start">
              <LibraryMenuItems />
            </MenuPopup>
          </Menu>
          {ask === undefined ? null : (
            <Button onClick={props.onBring} size="xs" variant="ghost">
              <DownloadIcon aria-hidden />
              Bring in from the app
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A component's card: drawn live with its variants, filling its ground; dragged onto a screen, or
 * pressed, it puts one in. Its name under it with how often it is used, its menu on hover. A link
 * to the app in step is a mark on the picture's corner; words and a press only when something is
 * to be done.
 */
function ComponentCard(props: {
  readonly part: DesignPart;
  readonly design: DesignPageFiles;
  readonly library: ComposeLibrary | null;
  readonly mayEdit: boolean;
  readonly wide: boolean;
  readonly uses: number;
  /** Its own, linkable to the app; a library's is not. */
  readonly linked: boolean;
  readonly naming: ReactNode;
  readonly menu: ReactNode;
  readonly onPut: () => void;
}) {
  const { part } = props;
  const words = partWords(part.name);
  // Its pictures load from the design's own addresses, as a screen's do.
  const assetUrl = useDesignSession((s) => s.assetUrl);
  // A wide one stands at the height its page says it is drawn at, scaled to the card's width.
  const word = useId();
  const [drawnHeight, setDrawnHeight] = useState<number | null>(null);
  useEffect(() => {
    if (!props.wide) return;
    const heard = (event: MessageEvent) => {
      const said = event.data as { readonly word?: unknown; readonly [VARIANTS_HEIGHT]?: unknown };
      if (said?.word === word && typeof said[VARIANTS_HEIGHT] === "number") {
        setDrawnHeight(said[VARIANTS_HEIGHT]);
      }
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [props.wide, word]);
  const cut = drawnHeight !== null && drawnHeight > WIDE_MOST_HEIGHT;
  const ground = props.wide
    ? {
        aspectRatio: `${WIDE_PAGE_WIDTH} / ${Math.min(drawnHeight ?? WIDE_FIRST_HEIGHT, WIDE_MOST_HEIGHT)}`,
      }
    : undefined;
  return (
    <li className={`group/card flex min-w-0 flex-col ${props.wide ? "col-span-full" : ""}`}>
      <div className="relative grid">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={`Put ${words} in`}
                disabled={!props.mayEdit}
                draggable={props.mayEdit}
                onClick={props.onPut}
                // Dragged onto the canvas, it goes where a moved element would land.
                onDragStart={(event) => {
                  event.dataTransfer.setData(COMPONENT_TYPE, `x-${part.name}`);
                  event.dataTransfer.effectAllowed = "copy";
                }}
                variant="bare"
              />
            }
          >
            <PictureFrame
              className={props.wide ? "w-full" : "aspect-[2/1] w-full"}
              cut={cut}
              size="control"
              style={ground}
            >
              <ScreenPicture
                assetUrl={assetUrl}
                className="size-full"
                library={props.library}
                design={props.design}
                text={variantsScreen(part, props.wide, word)}
                title={words}
              />
            </PictureFrame>
          </TooltipTrigger>
          <TooltipPopup>
            Drag it onto a screen, or press to put one in the selected place
          </TooltipPopup>
        </Tooltip>
        {props.linked ? <InStepMark part={part.file} /> : null}
      </div>
      <div className="flex h-7 min-w-0 items-center gap-1.5">
        {props.naming ?? (
          <>
            <ComponentIcon aria-hidden className="size-3 shrink-0 text-component" />
            <span className="min-w-0 truncate text-caption font-medium text-component">
              {words}
            </span>
            <Text variant="meta">{props.uses === 0 ? "unused" : String(props.uses)}</Text>
            <span className="ms-auto flex opacity-0 transition-opacity duration-150 group-hover/card:opacity-100 group-focus-within/card:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
              <Menu>
                <MenuTrigger
                  render={<Button aria-label={`${words}: more`} size="icon-xs" variant="ghost" />}
                >
                  <EllipsisIcon />
                </MenuTrigger>
                <MenuPopup align="end">{props.menu}</MenuPopup>
              </Menu>
            </span>
          </>
        )}
      </div>
      {props.linked ? <LinkLine part={part.file} quiet /> : null}
    </li>
  );
}

/** On the picture's corner while the component is the same as its file in the app. */
function InStepMark({ part }: { readonly part: string }) {
  const state = useLinkState(part);
  const app = useDesignSession((s) => s.manifest.links[part]?.app ?? null);
  const page = useDesignSession(
    (s) => s.manifest.live.find((each) => each.screen === part) ?? null,
  );
  const design = useDesignApp();
  if (state !== "in-step" || app === null) return null;
  const file = app.slice(app.lastIndexOf("/") + 1);
  const compare = design !== null && page !== null ? () => design.compare(page) : undefined;
  return (
    <span className="absolute end-1 top-1 flex">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={`Same as ${file} in the app`}
              onClick={compare}
              size="icon-2xs"
              variant="secondary"
            />
          }
        >
          <Link2Icon aria-hidden />
        </TooltipTrigger>
        <TooltipPopup>
          {compare === undefined
            ? `Same as ${file} in the app`
            : `Same as ${file}: press to compare with the app`}
        </TooltipPopup>
      </Tooltip>
    </span>
  );
}
