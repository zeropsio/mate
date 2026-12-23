/**
 * Versions of a screen are chosen on the canvas itself: they stand beside their screen, each under
 * its own name, and the one in hand carries Keep this one at the head of the properties, as every other
 * act of a screen stands there. Keeping takes the others away at once and says so in a notice whose
 * Undo brings them back: the press needs no sentence and asks nothing. ← and → on the canvas walk
 * from one to the next, the view gliding to each at the zoom it has.
 */
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  MANIFEST_FILE,
  ownVersionName,
  readManifest,
  versionSets,
  writeManifest,
  type VersionSet,
} from "@t3tools/shared/design/format";
import { CheckIcon } from "lucide-react";
import { useEffect, useMemo } from "react";

import { Button } from "~/components/ui/button";

import { Tip } from "../canvas/Tip";
import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
} from "../designSession";
import { keepOne, keepSeveral, notesAfterKeep, setOf } from "./versions.logic";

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
function showScreen(store: DesignSessionStore, screen: string) {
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

/**
 * ← and → step through a set while one of it is selected. The canvas's own keys move elements,
 * not screens, so these are free; listening first, at the stage, keeps them from going on.
 */
export function useVersionSteps(store: DesignSessionStore, stage: HTMLElement | null) {
  useEffect(() => {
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
  }, [stage, store]);
}

/** Whether what is selected is one or more of a screen's versions, the screen itself included. */
export function useVersionsSelected(): boolean {
  return useSelectedSet() !== null;
}

/**
 * Keep this one: the one act of a version in hand. With several in hand, each becomes a page of
 * its own. What goes is said under the pointer before and in the notice after, never on the press.
 */
export function KeepVersion({ solid = false }: { readonly solid?: boolean }) {
  const store = useDesignSessionStore();
  const selected = useSelectedSet();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  // Each member's name as the design calls it; one string, so it renders when one changes.
  const named = useDesignSession((s) =>
    selected === null ? "" : selected.set.members.map((file) => s.screenName(file)).join("\n"),
  );
  if (selected === null || !mayEdit) return null;
  const { set, picked } = selected;
  const names = named.split("\n");
  const nameOf = (file: string) => {
    const base = names[0]!;
    return file === set.base
      ? base
      : ownVersionName(names[set.members.indexOf(file)] ?? file, base);
  };
  const keep = () => {
    const state = store.getState();
    const textOf = (file: string) => state.files.get(file)?.text ?? null;
    const last = picked.at(-1)!;
    const changes =
      picked.length === 1
        ? keepOne(set, last, state.screens, textOf)
        : keepSeveral(set, picked, state.screens, textOf);
    // A note tried on a kept copy is settled by the keep: in the same change, one undo step.
    const gone = set.members.slice(1).filter((file) => !picked.includes(file));
    const before = state.undo.at(-1)?.id;
    // One undo step brings every version back; a file somebody changed since is left as it stands.
    state.changeDesign({
      files: [
        ...changes.map(({ file, text }) => {
          const was = textOf(file);
          return {
            file,
            apply: (now: string | null) => (now === was ? text : undefined),
            refused: `${file} was changed meanwhile, so nothing was changed.`,
          };
        }),
        ...(notesAfterKeep(state.manifest.notes, picked, gone) === null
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
    const made = store.getState().undo.at(-1);
    if (made === undefined || made.id === before) return;
    state.select({ kind: "screens", screens: picked.length === 1 ? [set.base] : picked });
    state.say(keptWords(set, picked, nameOf), { takesBack: made.id });
  };
  return (
    <Tip label={keepWords(set, picked, nameOf)}>
      {/* At the head of the properties it is the thing's one solid press; in a sheet's line, quiet. */}
      <Button onClick={keep} size={solid ? "sm" : "xs"} variant={solid ? "primary" : "ghost"}>
        <CheckIcon aria-hidden />
        {oneOrMany(picked.length, "Keep this one", `Keep these ${String(picked.length)}`)}
      </Button>
    </Tip>
  );
}

/** What keeping does, under the pointer: what is kept and what goes, by name. */
function keepWords(
  set: VersionSet,
  picked: ReadonlyArray<string>,
  nameOf: (file: string) => string,
): string {
  const versions = set.members.length - 1;
  if (picked.length > 1) {
    const going = set.members.slice(1).filter((file) => !picked.includes(file)).length;
    const kept = `Keeps these ${String(picked.length)} as pages`;
    return going === 0 ? kept : `${kept}, removes ${countWords(going, "version")}`;
  }
  const kept = picked[0]!;
  const others = set.members.filter((file) => file !== kept);
  return others.length === 1
    ? `Keeps ${nameOf(kept)}, removes ${nameOf(others[0]!)}`
    : kept === set.base
      ? `Keeps ${nameOf(kept)}, removes its ${String(versions)} versions`
      : `Keeps ${nameOf(kept)}, removes the other ${String(others.length)}`;
}

/** The same once it is done, for the notice that carries its Undo. */
const keptWords = (
  set: VersionSet,
  picked: ReadonlyArray<string>,
  nameOf: (file: string) => string,
): string =>
  keepWords(set, picked, nameOf)
    .replace(/^Keeps/u, "Kept")
    .replace(", removes", ", removed");
