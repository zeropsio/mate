/**
 * While a screen that has versions, or a version, is selected: a strip over the tool bar, in the
 * free part of the stage, names the one shown and steps through them (the arrows, or ← and → on
 * the canvas), and keeps one, saying by name what it deletes. Its presses never move: the arrows
 * stand at its left, the keep at its right, and what comes and goes (a phone page that stays as
 * it was) stands above it, so a press that deletes never comes to stand where another press was.
 * The view glides to each step at the zoom it has.
 */
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { memo, useEffect, useMemo, useRef, type ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
} from "../designSession";
import {
  MANIFEST_FILE,
  readManifest,
  versionSets,
  writeManifest,
  type VersionSet,
} from "@t3tools/shared/design/format";

import { phoneTooAsk } from "../asks";
import { useCanvasAsk, useCanvasMate } from "../canvas/canvasAsk";
import { expectScreens, useHoldAsked } from "./holdAsked";
import { companionsLeft, keepOne, keepSeveral, notesAfterKeep, setOf } from "./versions.logic";

/** The strip's own width: what it holds changes, it does not. */
const STRIP_WIDTH = 560;

/** The set the selection stands in, and which of its members are selected. */
function useSelectedSet(): { set: VersionSet; picked: ReadonlyArray<string> } | null {
  const screens = useDesignSession((s) => s.screens);
  const selection = useDesignSession((s) => s.selection);
  const sets = useMemo(() => versionSets(screens), [screens]);
  return useMemo(() => {
    if (selection.kind !== "screens" || sets.length === 0) return null;
    const set = setOf(sets, selection.screens[0]!);
    if (!set || !selection.screens.every((file) => set.members.includes(file))) return null;
    return { set, picked: selection.screens };
  }, [selection, sets]);
}

/** Shows a screen at the zoom the view has: centred, or its top when it is taller than the view. */
export function showScreen(store: DesignSessionStore, screen: string) {
  const state = store.getState();
  const box = screenBox(state, screen);
  if (!box) return;
  const { zoom } = state.view;
  const width = state.viewport.width - state.insetRight;
  const { height } = state.viewport;
  const tall = box.height * zoom > height - 96;
  state.glideView({
    zoom,
    x: width / 2 - (box.x + box.width / 2) * zoom,
    y: tall ? 56 - box.y * zoom : height / 2 - (box.y + box.height / 2) * zoom,
  });
}

/** One step through a set from the screen selected: the next or the one before, round. */
function step(store: DesignSessionStore, by: 1 | -1) {
  const state = store.getState();
  if (state.selection.kind !== "screens" || state.selection.screens.length !== 1) return false;
  const set = setOf(versionSets(state.screens), state.selection.screens[0]!);
  if (!set) return false;
  const at = set.members.indexOf(state.selection.screens[0]!);
  const next = set.members[(at + by + set.members.length) % set.members.length]!;
  state.select({ kind: "screens", screens: [next] });
  showScreen(store, next);
  return true;
}

export const VersionBar = memo(function VersionBar() {
  const store = useDesignSessionStore();
  const selected = useSelectedSet();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const dragging = useDesignSession((s) => s.drag !== null);
  const anchor = useRef<HTMLDivElement>(null);
  useHoldAsked(store);

  // ← and → step through a set while one of it is selected. The canvas's own keys move elements,
  // not screens, so these are free; listening first, at the stage, keeps them from going on.
  useEffect(() => {
    const stage = anchor.current?.closest<HTMLElement>("[role=application]");
    if (!stage) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.target !== stage || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code !== "ArrowLeft" && event.code !== "ArrowRight") return;
      if (step(store, event.code === "ArrowRight" ? 1 : -1)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    stage.addEventListener("keydown", onKey, { capture: true });
    return () => stage.removeEventListener("keydown", onKey, { capture: true });
  }, [store]);

  return (
    <div className="contents" ref={anchor}>
      {selected && !dragging ? (
        <Bar mayEdit={mayEdit} picked={selected.picked} set={selected.set} store={store} />
      ) : null}
    </div>
  );
});

/** A version's own name: its title without its screen's ("Breakfast · Weekend chalkboard"). */
const ownName = (name: string, base: string) =>
  name.startsWith(`${base} · `) ? name.slice(base.length + 3) : name;

function Bar({
  set,
  picked,
  mayEdit,
  store,
}: {
  readonly set: VersionSet;
  readonly picked: ReadonlyArray<string>;
  readonly mayEdit: boolean;
  readonly store: DesignSessionStore;
}) {
  const last = picked.at(-1)!;
  const ask = useCanvasAsk();
  const mate = useCanvasMate();
  const screens = useDesignSession((s) => s.screens);
  // Each member's name as the design calls it; one string, so the strip renders when one changes.
  const names = useDesignSession((s) =>
    set.members.map((file) => s.screenName(file)).join("\n"),
  ).split("\n");
  // The strip stands centred over the tool bar, clear of what floats over either side.
  const free = useDesignSession(
    (s) => s.viewport.width - 2 * Math.max(s.insetLeft, s.insetRight) - 32,
  );
  // A version kept without the phone page its screen has leaves that page as it was.
  const left = picked.length === 1 ? companionsLeft(set, last, screens) : [];
  const nameOf = (file: string) => {
    const base = names[0]!;
    return file === set.base ? base : ownName(names[set.members.indexOf(file)] ?? file, base);
  };
  const textOf = (file: string) => store.getState().files.get(file)?.text ?? null;
  const keep = () => {
    const state = store.getState();
    const changes =
      picked.length === 1
        ? keepOne(set, last, state.screens, textOf)
        : keepSeveral(set, picked, state.screens, textOf);
    // A note tried on a kept copy is settled by the keep: in the same change, one undo step.
    const gone = set.members.slice(1).filter((file) => !picked.includes(file));
    const notes = notesAfterKeep(state.manifest.notes, picked, gone);
    // One undo step brings every version back; a file somebody changed since is left as it stands.
    state.changeDesign({
      files: [
        ...changes.map(({ file, text }) => {
          const before = textOf(file);
          return {
            file,
            apply: (now: string | null) => (now === before ? text : undefined),
            refused: `${file} was changed meanwhile, so nothing was changed.`,
          };
        }),
        ...(notes === null
          ? []
          : [
              {
                file: MANIFEST_FILE,
                apply: (now: string | null) => {
                  const manifest = readManifest(now);
                  const settled = notesAfterKeep(manifest.notes, picked, gone);
                  return settled === null
                    ? now
                    : writeManifest(now, { ...manifest, notes: settled });
                },
                refused: "The notes could not be saved.",
              },
            ]),
      ],
    });
    state.select({ kind: "screens", screens: picked.length === 1 ? [set.base] : picked });
  };
  const askPhone = () => {
    if (!ask) return;
    expectScreens(store, last, [last.replace(/\.(html?)$/iu, "-phone.$1")]);
    ask(phoneTooAsk({ screens: 1 }), { send: true });
  };
  return (
    <div
      className="pointer-events-auto grid gap-1"
      data-canvas-chrome
      style={{ width: STRIP_WIDTH, maxWidth: Math.max(240, free) }}
    >
      {mayEdit && left.length > 0 ? (
        <Toolbar aria-label="Its phone page" size="stage">
          <Text className="w-52 shrink-0 px-2" variant="meta">
            {oneOrMany(
              left.length,
              "Its phone page stays as it was",
              "Its other sizes stay as they were",
            )}
          </Text>
          {ask ? (
            <Button onClick={askPhone} size="sm" variant="ghost">
              {`Ask ${mate} for its phone page`}
            </Button>
          ) : null}
        </Toolbar>
      ) : null}
      <Toolbar aria-label="Versions" size="stage">
        {picked.length === 1 ? (
          <>
            <Tip label="The one before" keys="←">
              <Button
                aria-label="The one before"
                onClick={() => step(store, -1)}
                size="icon-sm"
                variant="ghost"
              >
                <ChevronLeftIcon aria-hidden />
              </Button>
            </Tip>
            <Tip label="The next one" keys="→">
              <Button
                aria-label="The next one"
                onClick={() => step(store, 1)}
                size="icon-sm"
                variant="ghost"
              >
                <ChevronRightIcon aria-hidden />
              </Button>
            </Tip>
            {/* As wide whatever it names, so the keep after it never moves. */}
            <Text className="w-44 shrink-0 px-1" truncate variant="label">
              {nameOf(last)}
            </Text>
          </>
        ) : (
          <Text className="w-52 shrink-0 px-2" variant="meta">
            {`${String(picked.length)} of ${String(set.members.length)} selected`}
          </Text>
        )}
        {mayEdit ? (
          <Button onClick={keep} size="sm" variant="ghost">
            {keepWords(set, picked, nameOf)}
          </Button>
        ) : null}
      </Toolbar>
    </div>
  );
}

/** What keeping does, on its press: what is kept and what goes, by name. */
function keepWords(
  set: VersionSet,
  picked: ReadonlyArray<string>,
  nameOf: (file: string) => string,
): string {
  const versions = set.members.length - 1;
  if (picked.length > 1) {
    const going = set.members.slice(1).filter((file) => !picked.includes(file)).length;
    const kept = `Keep these ${String(picked.length)} as pages`;
    return going === 0 ? kept : `${kept}, delete ${countWords(going, "version")}`;
  }
  const kept = picked[0]!;
  const others = set.members.filter((file) => file !== kept);
  return others.length === 1
    ? `Keep ${nameOf(kept)}, delete ${nameOf(others[0]!)}`
    : kept === set.base
      ? `Keep ${nameOf(kept)}, delete its ${String(versions)} versions`
      : `Keep ${nameOf(kept)}, delete the other ${String(others.length)}`;
}

function Tip({
  label,
  keys,
  children,
}: {
  readonly label: string;
  readonly keys?: string;
  readonly children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side="bottom">
        <span className="flex items-center gap-2">
          {label}
          {keys ? <Kbd>{keys}</Kbd> : null}
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}
