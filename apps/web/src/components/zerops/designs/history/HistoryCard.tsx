/**
 * A design's history, the fourth card under the canvas's left bar: one list, newest first, of what
 * happened to it. A row pressed is the design as it was then, on the canvas in its place for the
 * one who looks: a step of this sitting or a saved state alike, written for nobody until its line's
 * Bring it back. It stands over whichever state the canvas shows, so stepping through never takes
 * the list away.
 */
import { sittingWords, whereWords } from "@t3tools/client-runtime/zerops/designSitting";
import { changeWords } from "@t3tools/shared/design/changed";
import { designFileKind } from "@t3tools/shared/design/format";
import { fileWords } from "@t3tools/shared/design/naming";
import { pictureName } from "@t3tools/shared/design/pictures";
import { namesOfScreens } from "@t3tools/shared/design/tree";
import { agoWords } from "@t3tools/shared/timeWords";
import { createContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useStore } from "zustand";

import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useResizableWidth } from "~/hooks/useResizableWidth";
import type { DesignDrawer } from "~/zerops/designs/useDesign";

import { focusCanvas } from "../canvas/canvasFocus";
import { CanvasSheet } from "../canvas/CanvasSheet";
import { CARD_EDGE, CARD_TOP, canvasCardStanding, cardMost } from "../canvas/cards";
import { useSlide } from "../canvas/useSlide";
import {
  DesignSessionContext,
  type DesignChange,
  type DesignSession,
  type DesignSessionStore,
} from "../designSession";
import type { DesignHistoryRead } from "../panel/designData";
import { DesignDrawers } from "../panel/DesignDrawers";
import {
  designMoments,
  groupWord,
  momentHere,
  stepHand,
  stepLook,
  type DesignMoment,
} from "./historyRows";

type DesignSitting = Extract<DesignHistoryRead, { readonly state: "known" }>["sittings"][number];
type DesignBy = DesignSitting["by"][number];
type HistoryRow = DesignMoment<DesignSitting>;

/**
 * The history over a canvas, for the fit that keeps to the room it leaves (`LayersFloat`): `card`
 * at the left, or the sheet `foot` pixels over the foot; `session` is the design's own, whose
 * canvas the sheet tells itself.
 */
export const HistoryStands = createContext<{
  readonly card: boolean;
  readonly foot: number;
  readonly session: DesignSessionStore | undefined;
}>({ card: false, foot: 0, session: undefined });

/** The left card's own width, as the person dragged it: the history is as wide in the same place. */
const WIDTH = { least: 240, most: 560, first: 260 } as const;

interface HistoryOfDesign {
  /** The states the project saved; null for a design it does not hold. */
  readonly saved: DesignHistoryRead | null;
  /** Every saved state is in the merged code already; absent where that is not known. */
  readonly merged?: boolean | undefined;
  readonly faces: (by: ReadonlyArray<DesignBy>) => ReadonlyArray<DesignDrawer>;
  /** The person, as the one who drew their own steps. */
  readonly me: DesignBy | null;
  /** The Mate the design is with, by name: what its own agent wrote on disk is its hand. */
  readonly mate: string;
}

/** How the history stands over the design's canvases: closed, the card, or the sheet. */
export const historyStanding = (store: DesignSessionStore | undefined): "card" | "sheet" | null => {
  const state = store?.getState();
  if (state === undefined || !state.layersOpen || state.columnPage !== "history") return null;
  return standingOf(state);
};

/** As the left card stands: the properties are in front only while they are asked for. */
const standingOf = (state: DesignSession) =>
  canvasCardStanding(
    "left",
    state.viewport.width,
    { left: true, right: state.cardFront === "right" },
    state.cardFront,
  );

export function HistoryCard(props: {
  readonly session: DesignSessionStore;
  readonly history: HistoryOfDesign;
  readonly now: number;
  /** The saved state asked for on the canvas; null: the design as it is. */
  readonly looked: string | null;
  /** That state is still being read: its row says so. */
  readonly reading: boolean;
  readonly onLook: (state: LookedState | null) => void;
}) {
  const { session } = props;
  const open = useStore(session, (s) => s.layersOpen && s.columnPage === "history");
  // Under the width a card stands from, it is the sheet at the foot, as the layers are; where one
  // card fits and two do not, it gives way to the properties asked for after it.
  const standing = useStore(session, standingOf);
  const sheet = standing === "sheet";
  const shown = open && standing === "card";
  // The sheet comes pulled up each time it is asked for.
  const [up, setUp] = useState(true);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) setUp(true);
  }
  const { width } = useResizableWidth({
    storageKey: "t3code:design-layers-width",
    defaultWidth: WIDTH.first,
    minWidth: WIDTH.least,
    maxWidth: WIDTH.most,
    edge: "right",
  });
  const most = useStore(session, cardMost);
  const slide = useSlide(shown, "left");
  if (open && sheet)
    return (
      <DesignSessionContext value={session}>
        <CanvasSheet
          closeLabel="Close history"
          label="History"
          line={<Text variant="heading">History</Text>}
          onClose={() => session.getState().setLayersOpen(false)}
          onUp={setUp}
          up={up}
        >
          <HistoryList {...props} />
        </CanvasSheet>
      </DesignSessionContext>
    );
  if (!slide.mounted) return null;
  return (
    <div
      className="absolute flex max-w-[calc(100%-1.5rem)] flex-col"
      data-canvas-chrome
      data-history
      inert={!shown}
      ref={slide.ref}
      style={{ top: CARD_TOP, left: CARD_EDGE, width, maxHeight: most, ...slide.style }}
    >
      <Card className="min-h-0" variant="float">
        <HistoryList {...props} />
      </Card>
    </div>
  );
}

function HistoryList(props: {
  readonly session: DesignSessionStore;
  readonly history: HistoryOfDesign;
  readonly now: number;
  readonly looked: string | null;
  readonly reading: boolean;
  readonly onLook: (state: LookedState | null) => void;
}) {
  const { session, history, looked, onLook } = props;
  const { saved } = history;
  const undo = useStore(session, (s) => s.undo);
  const redo = useStore(session, (s) => s.redo);
  const nameOf = useStore(session, (s) => s.screenName);
  // When the design was opened here, by the clock every age in the list is read on.
  const [opened] = useState(props.now);
  const sittings = saved?.state === "known" ? saved.sittings : NO_SITTINGS;
  const rows = useMemo(
    () => designMoments({ undo, redo, sittings, opened }),
    [undo, redo, sittings, opened],
  );
  const at = momentHere(rows, looked);
  const steps = rows.some((row) => row.kind === "step");

  /**
   * The row's press: the design as it was then, shown to the one who looks and written for
   * nobody; only its line's Bring it back makes it so. The newest step not taken back is the
   * design as it is.
   */
  const goTo = (row: HistoryRow): (() => void) => {
    if (row.kind === "step") {
      const made = new Date(row.change.was?.at ?? row.change.at).toISOString();
      const isNow = !row.undone && undo.at(-1)?.id === row.change.id;
      return () => onLook(isNow ? null : { id: stepLook(row.change.id), at: made });
    }
    if (!row.ground) return () => onLook(row.sitting);
    return () => onLook(steps ? { id: stepLook(null), at: row.sitting.at } : null);
  };

  const list = useRef<HTMLDivElement>(null);
  const step = (by: 1 | -1) => {
    const pressed = rows.map((row) => ({ key: row.key, go: goTo(row) }));
    const from = pressed.findIndex((row) => row.key === at?.key);
    pressed[from === -1 ? (by === 1 ? 0 : -1) : from + by]?.go();
  };
  // Once a row was pressed the list has the arrow keys and Escape, wherever a step leaves the
  // focus (an undo hands it to the canvas, a redo to the page), until a press lands elsewhere or
  // the keys are typed into a field.
  const inHand = useRef(false);
  // Escape with nothing looked at leads out of the list to the canvas.
  const leave = () => focusCanvas(session);
  const keys = useRef({ step, looked, onLook, leave });
  useEffect(() => {
    keys.current = { step, looked, onLook, leave };
  });
  useEffect(() => {
    const card = list.current;
    const ground = card?.ownerDocument;
    if (!card || !ground) return;
    const pressed = (event: PointerEvent) => {
      inHand.current = event.target instanceof Node && card.contains(event.target);
    };
    const key = (event: KeyboardEvent) => {
      if (!inHand.current || event.metaKey || event.ctrlKey || event.altKey) return;
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(event.target.tagName));
      if (typing) return;
      const now = keys.current;
      if (event.key === "ArrowDown" || event.key === "ArrowUp")
        now.step(event.key === "ArrowDown" ? 1 : -1);
      else if (event.key === "Escape" && now.looked !== null) {
        now.onLook(null);
        // The canvas looked at goes, and the keys with it unless the list takes them.
        card.querySelector<HTMLElement>("[data-here] button")?.focus({ preventScroll: true });
      } else if (event.key === "Escape") now.leave();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    ground.addEventListener("pointerdown", pressed, true);
    ground.addEventListener("keydown", key, true);
    return () => {
      ground.removeEventListener("pointerdown", pressed, true);
      ground.removeEventListener("keydown", key, true);
    };
  }, []);
  // Opened, the list has the keys at the row the design stands at, as Layers has them at its own:
  // ↑ ↓ walk at once, opened by the clock or by ⌥4.
  useEffect(() => {
    const card = list.current;
    if (!card) return;
    inHand.current = true;
    (
      card.querySelector<HTMLElement>("[data-here] button") ??
      card.querySelector<HTMLElement>("button")
    )?.focus({ preventScroll: true });
  }, []);
  // The row the design stands at is in view as the keys walk the list.
  const here = at?.key;
  useEffect(() => {
    if (here === undefined || !inHand.current) return;
    const row = list.current?.querySelector("[data-here]");
    row?.scrollIntoView({ block: "nearest" });
    // The keys follow the row walked to, so they never stand on a row the list no longer holds.
    if (list.current?.contains(document.activeElement))
      row?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [here]);

  // What the project saved, in the list's own place whatever is known of it: read, unread, none.
  const behind = saved?.state === "known" && saved.behind === true;
  const [stood, setStood] = useState(!behind);
  if (!stood && !behind) setStood(true);
  const unread = saved?.state === "reading" || (behind && !stood);

  let headed: string | null = null;
  const lines: ReactNode[] = [];
  for (const row of rows) {
    const made = row.kind === "step" ? null : Date.parse(row.sitting.at);
    const group = made === null ? "This sitting" : groupWord(made, props.now);
    if (group !== headed) {
      lines.push(
        <GroupLine
          first={headed === null}
          key={`group:${group}`}
          merged={history.merged === true && made !== null && rows.find(isSaved) === row}
          word={group}
        />,
      );
      headed = group;
    }
    const isHere = row.key === here;
    const go = goTo(row);
    lines.push(
      row.kind === "step" ? (
        <StepLine
          faces={history.faces}
          go={go}
          key={row.key}
          mate={history.mate}
          me={history.me}
          nameOf={nameOf}
          now={props.now}
          row={row}
          sittings={sittings}
          here={isHere}
        />
      ) : (
        <SavedLine
          all={sittings}
          faces={history.faces}
          go={go}
          key={row.key}
          now={props.now}
          reading={isHere && props.reading}
          sitting={row.sitting}
          here={isHere}
        />
      ),
    );
  }
  return (
    <div
      aria-label="History"
      className="flex min-h-0 flex-col overflow-y-auto overscroll-contain p-1.5"
      ref={list}
      role="list"
    >
      {lines}
      {saved === null ? null : unread ? (
        <div className="px-1 pt-1.5">
          <Loading count={3} label="The saved states" shape="rows" />
        </div>
      ) : saved.state === "failed" ? (
        <div className="p-1">
          <Failure cause="The saved states could not be read." details={saved.message} />
        </div>
      ) : null}
      {rows.length === 0 && (saved === null || (saved.state === "known" && !unread)) ? (
        <div className="flex min-h-12 items-center px-2.5">
          <Text variant="note">Nothing was changed yet</Text>
        </div>
      ) : null}
    </div>
  );
}

const NO_SITTINGS: ReadonlyArray<DesignSitting> = [];

/** A state of the design to look at: a saved one, or one of this sitting's steps (`stepLook`). */
interface LookedState {
  readonly id: string;
  /** ISO time it is of. */
  readonly at: string;
}

const isSaved = (row: HistoryRow) => row.kind === "saved";

/** A group's word over its rows; where the merged code begins, a hairline to its word. */
function GroupLine(props: {
  readonly word: string;
  readonly first: boolean;
  readonly merged: boolean;
}) {
  return (
    <div
      className={
        props.first
          ? "flex h-7 shrink-0 items-center gap-2 px-2.5"
          : "mt-2 flex h-7 shrink-0 items-center gap-2 px-2.5"
      }
    >
      <Text variant="label">{props.word}</Text>
      {props.merged ? (
        <>
          <span className="min-w-0 flex-1">
            <Separator />
          </span>
          <Text variant="label">Merged</Text>
        </>
      ) : null}
    </div>
  );
}

const ago = (at: number, now: number) =>
  agoWords(new Date(Math.min(at, now)).toISOString(), now, { style: "bare" });

function Line(props: {
  readonly by: ReadonlyArray<DesignDrawer>;
  readonly what: string;
  readonly where: string;
  readonly when: ReactNode;
  readonly here: boolean;
  /** Taken back: it is there to be made again. */
  readonly quiet?: boolean;
  readonly go: () => void;
}) {
  const said = {
    holdLine: true,
    lead: <DesignDrawers by={props.by} fit />,
    line: props.where === "" ? undefined : props.where,
    meta: props.when,
    picked: props.here,
    // One line at the card's width, its pages on the line under it.
    title: props.what,
  } as const;
  return (
    <div
      className={props.quiet ? "shrink-0 opacity-50" : "shrink-0"}
      data-here={props.here ? "" : undefined}
      role="listitem"
    >
      <Row
        {...said}
        onClick={props.go}
        pressable
        render={<button aria-current={props.here ? "step" : undefined} type="button" />}
      />
    </div>
  );
}

/** A change the session holds: what it changed, whose hand, when. */
function StepLine(props: {
  readonly row: Extract<HistoryRow, { readonly kind: "step" }>;
  readonly sittings: ReadonlyArray<DesignSitting>;
  readonly faces: HistoryOfDesign["faces"];
  readonly me: DesignBy | null;
  readonly mate: string;
  readonly nameOf: (file: string) => string;
  readonly now: number;
  readonly here: boolean;
  readonly go: () => void;
}) {
  const { change, undone } = props.row;
  const { what, where } = stepWords(change, undone, props.nameOf);
  const first = change.was ?? change;
  // A hand the session names is whoever saved under that name before, else a Mate.
  const called = stepHand(change, props.mate);
  // Whose hands the source named, from the first moment; else a hand found by its name among who
  // saved, else a Mate.
  const by =
    called === "You"
      ? props.me === null
        ? []
        : [props.me]
      : (first.who ??
        (called === null
          ? []
          : [
              props.sittings
                .flatMap((sitting) => sitting.by)
                .find((one) => one.name === called) ?? {
                kind: "mate" as const,
                id: called,
                name: called,
              },
            ]));
  return (
    <Line
      by={props.faces(by)}
      go={props.go}
      quiet={undone}
      here={props.here}
      what={what}
      when={ago(first.at, props.now)}
      where={what === where ? "" : where}
    />
  );
}

/** A state the project saved: what stands different after it, who drew, when. */
function SavedLine(props: {
  readonly sitting: DesignSitting;
  readonly all: ReadonlyArray<DesignSitting>;
  readonly faces: HistoryOfDesign["faces"];
  readonly now: number;
  readonly here: boolean;
  readonly reading: boolean;
  readonly go: () => void;
}) {
  const { sitting } = props;
  const what = sittingWords(sitting, props.all, props.now);
  const where = whereWords(sitting);
  // Its screens, where the title says what was changed in them and does not name them itself.
  const line = [
    ...(sitting.back === undefined &&
    !what.includes(where) &&
    sitting.files.some((file) => designFileKind(file) === "screen")
      ? [where]
      : []),
    ...(sitting.beside === true ? ["set aside"] : []),
  ].join(" · ");
  return (
    <Line
      by={props.faces(sitting.by)}
      go={props.go}
      here={props.here}
      what={what}
      when={props.reading ? <Spinner size="xs" /> : ago(Date.parse(sitting.at), props.now)}
      where={line}
    />
  );
}

const told = new WeakMap<DesignChange, { readonly what: string; readonly where: string }>();

/**
 * What a step changed and where, in the words a saved state is told by (`changeWords`). A step
 * taken back holds its files the other way round: what it made is what it would make again.
 */
function stepWords(
  change: DesignChange,
  undone: boolean,
  nameOf: (file: string) => string,
): { readonly what: string; readonly where: string } {
  const known = told.get(change);
  if (known !== undefined) return known;
  const side = (which: "before" | "after") =>
    new Map(
      change.files.flatMap((one) => {
        const text = one[(which === "before") !== undone ? "before" : "after"];
        return text === null ? [] : [[one.file, text] as const];
      }),
    );
  const files = change.files.map(({ file }) => file);
  // A page the design no longer has is called by the title its text held, never its file in words.
  const held = namesOfScreens(
    change.files.flatMap(({ file, before, after }) => {
      const text = after ?? before;
      return text === null ? [] : [{ file, text }];
    }),
  );
  // A picture is called as pictures are shown, never by a page's rule.
  const names = Object.fromEntries(
    files.map((file) => {
      if (designFileKind(file) === "asset") return [file, pictureName(file)];
      const said = nameOf(file);
      return [file, said === fileWords(file) ? (held.get(file) ?? said) : said];
    }),
  );
  const where = whereWords({ files, names });
  const words = { what: changeWords(side("before"), side("after"), files, names) ?? where, where };
  told.set(change, words);
  return words;
}
