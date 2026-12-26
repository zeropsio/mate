/**
 * Notes on the canvas, kept in `design.json`: a person's or a Mate's words beside the screens or
 * pinned to one, in the colour their writer picked. A note can be asked of the Mate (it and what it
 * is pinned to become the composer's chip), answered in its replies (by people here, by a Mate in
 * the file) and marked done, which folds it to one line. A note written here goes into the file
 * when its field is left.
 */
import { ArrowUpIcon, CheckIcon, EllipsisIcon, XIcon } from "lucide-react";
import {
  createContext,
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { designFileKind, versionOfFile } from "@t3tools/shared/design/format";
import type { Box, DesignNote, Point } from "@t3tools/shared/design/model";
import { failureWords } from "@t3tools/shared/failureWords";
import { preferredMateTint, readMateFace } from "@t3tools/shared/mateFaces";
import { agoWords } from "@t3tools/shared/timeWords";

import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Dot } from "~/components/ui/dot";
import { Card, CARD_PAINTS, type CardPaint } from "~/components/ui/card";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { RadioSwatch, RadioSwatchGroup } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
import { Sheet, SheetPopup } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";
import type { DesignRoom } from "~/zerops/designs/designRoom";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { neededFile } from "~/lib/staleChunk";
import { useNowMs } from "~/zerops/useNowMs";

import { screenBox, useDesignSession, useDesignSessionStore, useScreenBox } from "../designSession";
import {
  markDesignVisited,
  markNoteRead,
  noteNewest,
  useDesignVisitedAt,
  useNoteReadAt,
} from "./designVisits";
import { heldToAxis } from "./geometry";
import { DrawnLines } from "./DrawnLines";
import { elementsUnder } from "./drawMark";
import { linesBox } from "./markerLines";
import { anchoredNode, noteAnchorAt } from "./noteAnchor";
import { pointedBy } from "../panel/designPointing";
import type { PointedDesign } from "../pointed";
import { noteOnCopyAsk, type PreparedAsk } from "../asks";
import { Tip } from "./Tip";
import { nextVersionFiles } from "../versions/versions.logic";

export interface CanvasNotesProps {
  /** The Mate the canvas asks, by name; absent where no Mate stands beside the canvas. */
  readonly mate?: string | undefined;
  /** Puts a note and what it is pinned to in the composer as its chip. */
  readonly onAsk?:
    | ((ask?: PreparedAsk, about?: PointedDesign, how?: { readonly picture?: File }) => void)
    | undefined;
  /** The design's pictures as the canvas loads them, for a note's picture. */
  readonly assets?: ReadonlyMap<string, { readonly url: string }> | undefined;
  /** The design's room: a writer's picture, as everywhere else (5.15). */
  readonly room?: DesignRoom | undefined;
}

/** A person's picture by their id, from the design's room; none without one. */
const PictureOf = createContext<(id: string) => string | null>(() => null);

/**
 * A note stands at its world point at its own size, whatever the zoom: its words are never smaller
 * on the screen than the app's own.
 */
const noteAt = (x: number, y: number): CSSProperties => ({
  translate: `calc(var(--vx) * 1px + ${x}px * var(--vz)) calc(var(--vy) * 1px + ${y}px * var(--vz))`,
});

/** How far beside what it speaks about an open note stands, in the stage's pixels. */
const NOTE_BESIDE_PX = 28;
/** The pin's width, for where the line from it starts. */
const MARK_PX = 30;
/** What an open note takes down to its press before it is measured. */
const NOTE_REACH_PX = 280;
/** The bars at the canvas's foot, which an open note's own foot stays clear of. */
const NOTE_FOOT_PX = 104;
/** The longest line from a pin to its note: past it the note is too far for a line to help. */
const NOTE_LINE_MOST_PX = 160;
/** An open note's width (`w-72`). */
const NOTE_WIDTH_PX = 288;

const boxAt = (box: Box, at: Point): Box => ({ ...box, x: box.x + at.x, y: box.y + at.y });

/** Whether words call a Mate by name: "@Juno". */
const named = (words: string, mate: string) =>
  new RegExp(
    `(?:^|\\s)@${mate.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?:$|[\\s,.:;!?])`,
    "iu",
  ).test(words);

const paintOf = (color: string | null): CardPaint =>
  CARD_PAINTS.find((paint) => paint === color) ?? "amber";

export const CanvasNotes = memo(function CanvasNotes({ room, ...props }: CanvasNotesProps) {
  const notes = useDesignSession((s) => s.manifest.notes);
  const path = useDesignSession((s) => s.path);
  // Leaving the design is the visit the next one is told against, notes and screens alike.
  useEffect(() => {
    const leave = () => markDesignVisited(path, new Date().toISOString());
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [path]);
  const pictureOf = useCallback((id: string) => room?.pictureOf(id) ?? null, [room]);
  return (
    <PictureOf value={pictureOf}>
      {notes.map((note) => (
        <NoteCard key={note.id} note={note} {...props} />
      ))}
    </PictureOf>
  );
});

/**
 * Where a note pinned to an element stands now: at the element as this text of its screen draws it
 * (`anchoredNode`), asked again at each change the frame draws; null where it has no element or the
 * element is gone, so it stands at its own place.
 */
function useAnchoredAt(note: DesignNote): {
  readonly x: number;
  readonly y: number;
  /** The element's box on its screen. */
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
} | null {
  const store = useDesignSessionStore();
  const screen = note.screen;
  const anchor = note.anchor;
  const drawn = useDesignSession((s) => (screen === null ? 0 : (s.drawn.get(screen) ?? 0)));
  // A page that is its picture keeps its note where it was put; once live, at its element.
  const awake = useDesignSession((s) => screen !== null && s.painted.has(screen));
  const node = useDesignSession((s) => {
    if (screen === null || anchor === undefined) return null;
    const tree = s.tree(screen);
    return tree === null ? null : anchoredNode(tree, anchor);
  });
  const [at, setAt] = useState<{
    x: number;
    y: number;
    box: { x: number; y: number; width: number; height: number };
  } | null>(null);
  useEffect(() => {
    if (screen === null || node === null || anchor === undefined) {
      setAt(null);
      return;
    }
    if (!awake) return;
    let live = true;
    void store
      .getState()
      .frame(screen)
      ?.looks([node])
      .then((looks) => {
        const box = looks[0]?.box;
        if (live) setAt(box ? { x: box.x + anchor.dx, y: box.y + anchor.dy, box } : null);
      });
    return () => {
      live = false;
    };
  }, [anchor, awake, drawn, node, screen, store]);
  return at;
}

/** What the Mate is told of a drawing, behind the chip; without a picture it reads the lines. */
const drawnForMate = (pictured: boolean) =>
  `The note is drawn by hand: ${
    pictured
      ? "the picture shows the drawing on its screen"
      : "design.json's `drawings` holds its lines, by the note's id"
  }. A loop is about what it goes round, an arrow goes from what moves to where it goes, a line through something takes it out. The drawing is no part of the design: never draw it into the screen.`;

/** How long after the last key a note's words are saved while it is still being written. */
const NOTE_SAVE_MS = 900;

function NoteCard({ note, mate, onAsk, assets }: { readonly note: DesignNote } & CanvasNotesProps) {
  const path = useDesignSession((s) => s.path);
  // A note with no word read is read as far as the person's last visit of the design: the first
  // visit finds nothing unread, a word since their last one is.
  const noteReadAt = useNoteReadAt(path, note.id);
  const designReadAt = useDesignVisitedAt(path);
  const readAt = noteReadAt ?? designReadAt;
  const pinned = useScreenBox(note.screen);
  const person = useDesignSession((s) => s.person);
  const personId = useDesignSession((s) => s.personId);
  /** A writer as this person reads it: their own notes say You, by who they are, else by name. */
  const whoWrote = (by: string, who: DesignNote["who"]) =>
    who !== undefined
      ? who.kind === "person" && who.id === personId
        ? "You"
        : by || "Someone"
      : by === ""
        ? "Someone"
        : by === person
          ? "You"
          : by;
  const mine = (who: DesignNote["who"], by: string) =>
    who !== undefined ? who.kind === "person" && who.id === personId : by !== "" && by === person;
  const writer = personId === null ? undefined : ({ kind: "person", id: personId } as const);
  // Unread: a word since the newest this person read, not their own.
  const newest = noteNewest(note);
  const unread =
    newest.at !== "" &&
    readAt !== undefined &&
    newest.at > readAt &&
    !mine(newest.who as DesignNote["who"], newest.by);
  const read = () => {
    if (unread) markNoteRead(path, note.id, newest.at);
  };
  const anchored = useAnchoredAt(note);
  const open = useDesignSession((s) => s.openNote === note.id);
  const phone = useMediaQuery("(pointer: coarse) and (max-width: 640px)");
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const changeManifest = useDesignSession((s) => s.changeManifest);
  const store = useDesignSessionStore();
  // The note this person just put down takes their keys at once, so what they type is the note's,
  // never the composer's; a note somebody else puts down takes nothing.
  const field = useRef<HTMLTextAreaElement>(null);
  const writeNow = useDesignSession((s) => s.writeNote === note.id && s.mayEdit);
  useEffect(() => {
    if (!writeNow || !field.current) return;
    field.current.focus({ preventScroll: true });
    store.getState().setWriteNote(null);
  });
  // What this person writes now; null while they do not, and the note shows its words as they
  // arrive, another's too.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? note.text;
  // The words as they stood when this person began writing, then as last saved: only what they
  // changed is written, so somebody else's words that arrived meanwhile are never put back.
  const base = useRef<string | null>(null);
  /** The words when the note was opened for writing: whether it newly names the Mate. */
  const opened = useRef<string | null>(null);
  const [reply, setReply] = useState("");
  const [asking, setAsking] = useState(false);
  // Dragged by its head: shown where the hand is, written where it lets go.
  const [moved, setMoved] = useState<{ x: number; y: number } | null>(null);
  const x = (pinned?.x ?? 0) + (anchored?.x ?? note.x) + (moved?.x ?? 0);
  const y = (pinned?.y ?? 0) + (anchored?.y ?? note.y) + (moved?.y ?? 0);
  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!mayEdit || event.button !== 0) return;
    const head = event.currentTarget;
    // Only the head's own ground drags: a press in it (the note's menu) and its menu's popup, whose
    // events React brings up through the portal, keep their presses.
    const target = event.target as Element;
    if (!head.contains(target) || target.closest("button, [role=menu], [role=menuitem]")) return;
    event.stopPropagation();
    head.setPointerCapture(event.pointerId);
    const from = { x: event.clientX, y: event.clientY };
    const zoom = store.getState().view.zoom;
    let by = { x: 0, y: 0 };
    const move = (next: PointerEvent) => {
      // ⇧ holds it to the axis it went further along, as an element's move.
      by = heldToAxis(
        { x: (next.clientX - from.x) / zoom, y: (next.clientY - from.y) / zoom },
        next.shiftKey,
      );
      setMoved(by);
    };
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      head.removeEventListener("pointercancel", up);
      setMoved(null);
      if (Math.abs(by.x) + Math.abs(by.y) < 2) return;
      // Pinned to the screen it is let go on, else to the canvas.
      const state = store.getState();
      const world = { x: x + by.x - (moved?.x ?? 0), y: y + by.y - (moved?.y ?? 0) };
      const on = state.screens.findLast((file) => {
        const box = screenBox(state, file);
        return (
          box !== null &&
          world.x >= box.x &&
          world.x <= box.x + box.width &&
          world.y >= box.y &&
          world.y <= box.y + box.height
        );
      });
      const box = on === undefined ? null : screenBox(state, on);
      const local = {
        x: Math.round(world.x - (box?.x ?? 0)),
        y: Math.round(world.y - (box?.y ?? 0)),
      };
      // Let go on an element, it is pinned to it: a redrawn screen carries it along.
      void (on === undefined ? Promise.resolve(null) : noteAnchorAt(store, on, local)).then(
        (anchor) =>
          change((n) => {
            const { anchor: _was, ...rest } = n;
            return {
              ...rest,
              screen: on ?? null,
              ...local,
              ...(anchor === null ? {} : { anchor }),
            };
          }),
      );
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
  };
  const change = (next: (note: DesignNote) => DesignNote | null) =>
    changeManifest((manifest) => ({
      ...manifest,
      notes: manifest.notes.flatMap((n) => {
        if (n.id !== note.id) return [n];
        const changed = next(n);
        return changed === null ? [] : [changed];
      }),
    }));
  /** Writes what this person changed of the words; true when it wrote. */
  const write = (words: string) => {
    const was = base.current ?? note.text;
    if (words === was || words === note.text) return false;
    base.current = words;
    change((n) => ({ ...n, text: words }));
    return true;
  };
  // What stands is saved a moment after the last key and when the page goes, not only on leaving
  // the note: a closed tab loses nothing.
  useEffect(() => {
    if (draft === null || draft === (base.current ?? note.text)) return;
    const timer = setTimeout(() => write(draft), NOTE_SAVE_MS);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    const leave = () => {
      if (draft !== null) write(draft);
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  });
  const save = (words: string) => {
    const before = opened.current ?? note.text;
    write(words);
    // "@Juno, do it" in the person's own note hands it to their Mate as the composer's chip.
    if (mate && onAsk && named(words, mate) && !named(before, mate)) void ask(words);
  };
  const addPicture = (file: File) => {
    void store
      .getState()
      .putAsset(file)
      .then(
        (picture) => change((n) => ({ ...n, picture })),
        (error: unknown) => store.getState().say(failureWords(error, "The picture was not added.")),
      );
  };
  const pictureUrl = note.picture === null ? null : (assets?.get(note.picture)?.url ?? null);
  const answer = () => {
    const words = reply.trim();
    if (words === "") return;
    setReply("");
    const at = new Date().toISOString();
    change((n) => ({
      ...n,
      replies: [
        ...n.replies,
        {
          by: store.getState().person ?? "Someone",
          ...(writer === undefined ? {} : { who: writer }),
          at,
          text: words,
        },
      ],
    }));
  };

  // A note on a screen can be tried on a copy of it, the screen's next version, which stays beside it.
  const copy = useDesignSession((s) => {
    const screen = note.screen;
    if (screen === null || designFileKind(screen) !== "screen") return null;
    const base = versionOfFile(screen)?.base ?? screen;
    const [file] = nextVersionFiles(base, s.screens, 1);
    // As one string, so the note redraws only when its copy's ask changes.
    return file === undefined
      ? null
      : JSON.stringify(
          noteOnCopyAsk({
            note: note.id,
            screen: base,
            title: s.tree(base)?.head.title ?? base,
            copy: file,
          }),
        );
  });

  /** The note, and the element under it on its screen (else the screen), as the composer's chip. */
  const ask = async (words?: string, prepared?: PreparedAsk) => {
    if (!onAsk || asking) return;
    const state = store.getState();
    const screen = note.screen;
    const lines = note.lines;
    const place = { x: anchored?.x ?? note.x, y: anchored?.y ?? note.y };
    // A drawing is asked about with its picture, which takes a moment to draw.
    setAsking(lines !== undefined);
    let picture: File | undefined;
    let at: PointedDesign["at"] = [];
    if (screen !== null) {
      const under =
        lines === undefined
          ? [(await (await state.wake(screen))?.hit({ x: note.x, y: note.y }))?.[0]?.node]
          : await elementsUnder(store, screen, place, lines);
      const marked = under.filter((node) => node !== undefined);
      const read = (file: string) => {
        const now = store.getState();
        const fileText = now.files.get(file)?.text;
        const tree = now.tree(file);
        return fileText === undefined || tree === null
          ? null
          : { text: fileText, tree, name: now.screenName(file) };
      };
      at =
        pointedBy(
          state.path,
          marked.length === 0
            ? { kind: "screens", screens: [screen] }
            : { kind: "nodes", screen, nodes: marked },
          read,
        )?.at ?? [];
      if (lines !== undefined) {
        try {
          const { markedPicture } = await neededFile(import("../io/markedPicture"));
          picture = await markedPicture(store.getState(), { screen, at: place, lines });
        } catch (error) {
          // Its words, its elements and its lines still say what is meant.
          store.getState().say(failureWords(error, "The drawing goes without its picture."));
        }
      }
    }
    setAsking(false);
    const said = words ?? (text || note.text);
    onAsk(
      prepared,
      {
        design: state.path,
        note: {
          id: note.id,
          by: note.by || "Someone",
          text: said === "" && lines !== undefined ? "No words: the drawing says it." : said,
        },
        at,
        ...(lines === undefined ? {} : { forMate: drawnForMate(picture !== undefined) }),
      },
      picture === undefined ? undefined : { picture },
    );
    // Asked, the drawing is whole: the next line begins another.
    if (lines !== undefined) fold();
  };

  const opening = () => {
    read();
    store.getState().setOpenNote(note.id);
  };
  const fold = () => store.getState().setOpenNote(null);
  // Escape folds the open note from anything of it, and the keys go back to its pin.
  const pin = useRef<HTMLDivElement>(null);
  const leave = () => {
    fold();
    pin.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus({ preventScroll: true });
  };
  const escape = (event: ReactKeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.stopPropagation();
    leave();
  };
  const initials = whoWrote(note.by, note.who);

  // Folded, the note is a pin where it stands: its writer's face on the colour they picked, a dot
  // on its corner for words unread, a tick once done. Under the pointer it says its first words;
  // a press opens it. So many notes are a few faces on the design, never a wall over it.
  const firstWords = note.text.trim() === "" ? "Note" : note.text.trim().split("\n")[0];
  const mark = (
    <div
      className="group/note absolute top-0 left-0 w-fit transition-opacity duration-150 ease-out-strong hover:z-10 data-open:z-10 data-settled:opacity-60 data-settled:hover:opacity-100 motion-reduce:transition-none"
      data-canvas-chrome="design"
      data-open={open ? "" : undefined}
      // The mark alone only says something; the open card beside it is there to be pressed,
      // whatever tool is in hand (`sayingLayers`).
      data-says="note"
      // Done and folded, it recedes: still there to be opened again, no longer asking to be read.
      data-settled={note.done && !open ? "" : undefined}
      onKeyDown={open ? escape : undefined}
      onPointerDown={open ? drag : undefined}
      ref={pin}
      // Settled, it leaves the page's own words: it stands on the page's edge, level with where
      // it was pinned, and is back at its place while it is open.
      style={
        note.done && !open && pinned !== null
          ? { ...noteAt(pinned.x + pinned.width, y), marginLeft: -MARK_PX / 2 }
          : noteAt(x, y)
      }
    >
      <Card
        aria-expanded={open}
        aria-label={`${note.done ? "Done: " : ""}Note by ${initials}${note.text ? `: ${note.text}` : ""}`}
        onClick={open ? fold : opening}
        paint={paintOf(note.color)}
        pressable
        variant="sticky"
      >
        <span className="flex h-7 items-center p-1">
          {note.done ? (
            <span className="grid size-5 shrink-0 place-items-center">
              <CheckIcon aria-hidden className="size-3.5" />
            </span>
          ) : (
            <NoteFace by={note.by} size={20} who={note.who} />
          )}
          {/* Its first words, only under the pointer and never while it stands open beside. */}
          <span className="flex max-w-0 items-center gap-1.5 overflow-hidden opacity-0 transition-[max-width,opacity,padding] duration-200 ease-out-strong group-not-data-open/note:group-hover/note:max-w-56 group-not-data-open/note:group-hover/note:ps-1.5 group-not-data-open/note:group-hover/note:pe-1 group-not-data-open/note:group-hover/note:opacity-100 motion-reduce:transition-none">
            <Text truncate variant="remark">
              {firstWords}
            </Text>
            {note.replies.length > 0 ? (
              <Text variant="meta">{String(note.replies.length)}</Text>
            ) : null}
          </span>
        </span>
        {unread ? <Dot aria-label="Unread" corner="box-top-end" size="sm" tone="info" /> : null}
      </Card>
    </div>
  );
  // A drawing done is folded away with its note, and shows again while that is open.
  const drawing =
    note.lines !== undefined && (open || !note.done) ? (
      <DrawnLines at={{ x, y }} lines={note.lines} />
    ) : null;
  if (!open)
    return (
      <>
        {drawing}
        {mark}
      </>
    );

  const done = () => {
    change((n) => ({ ...n, done: !n.done }));
    fold();
  };
  const canAsk = Boolean(onAsk && mate && (text || note.text || note.lines));
  const body = (
    <>
      {/* Who wrote it and when; its presses at the head's end: done, more, close. */}
      <div
        className={
          mayEdit
            ? "flex cursor-grab items-center gap-2 active:cursor-grabbing"
            : "flex items-center gap-2"
        }
        onPointerDown={phone ? undefined : drag}
      >
        <NoteFace by={note.by} size={20} who={note.who} />
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="truncate font-medium text-foreground">
            {whoWrote(note.by, note.who)}
          </span>
          <NoteAge at={note.at} />
        </span>
        <span className="flex shrink-0 items-center">
          {mayEdit && note.text !== "" ? (
            <Tip label={note.done ? "Open again" : "Done"}>
              <Button
                aria-label={note.done ? "Open again" : "Done"}
                aria-pressed={note.done}
                data-pressed={note.done || undefined}
                onClick={done}
                size="icon-xs"
                variant="ghost"
              >
                <CheckIcon aria-hidden />
              </Button>
            </Tip>
          ) : null}
          {mayEdit ? (
            <NoteMenu
              color={paintOf(note.color)}
              onColor={(color) => change((n) => ({ ...n, color }))}
              onDelete={() => change(() => null)}
              onPicture={addPicture}
              onDone={done}
              done={note.done}
              onAskOnCopy={
                onAsk && mate && note.text && copy !== null
                  ? () => void ask(undefined, JSON.parse(copy) as PreparedAsk)
                  : undefined
              }
            />
          ) : null}
          {phone ? null : (
            <Button aria-label="Close the note" onClick={fold} size="icon-xs" variant="ghost">
              <XIcon aria-hidden />
            </Button>
          )}
        </span>
      </div>
      <Textarea
        aria-label="Note"
        ref={field}
        onBlur={(event) => {
          save(event.target.value);
          base.current = null;
          opened.current = null;
          setDraft(null);
        }}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={() => {
          base.current = note.text;
          opened.current = note.text;
          setDraft(note.text);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.currentTarget.blur();
            leave();
          }
          // ⌘Z in a note still empty takes back putting it down, as the canvas's undo would.
          if (
            (event.metaKey || event.ctrlKey) &&
            !event.shiftKey &&
            event.code === "KeyZ" &&
            event.currentTarget.value === "" &&
            note.text === ""
          ) {
            event.preventDefault();
            store.getState().undoChange();
          }
        }}
        placeholder="Write a note"
        readOnly={!mayEdit}
        size="title"
        value={text}
      />
      {pictureUrl === null ? null : (
        <img alt="" className="max-h-48 w-full rounded-control object-cover" src={pictureUrl} />
      )}
      {note.replies.map((one, index) => (
        // Replies are only ever added at the end: their place names them.
        // eslint-disable-next-line react/no-array-index-key
        <div className="flex gap-2" key={index}>
          <NoteFace by={one.by} size={20} who={one.who} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-h-5 items-baseline gap-1.5">
              <span className="truncate font-medium text-foreground">
                {whoWrote(one.by, one.who)}
              </span>
              <NoteAge at={one.at} />
            </span>
            <p className="text-pretty whitespace-pre-wrap text-foreground">{one.text}</p>
          </div>
        </div>
      ))}
      {/* An answer among people is written here and sent with Enter or its arrow; the Mate is
          asked by its own press beside, which takes the note to the conversation. */}
      {(mayEdit && note.text !== "") || canAsk ? (
        <div className="flex items-end gap-1.5">
          {mayEdit && note.text !== "" ? (
            <ComposerFrame className="flex-1" size="card">
              <Textarea
                aria-label="Reply"
                className="flex-1"
                onChange={(event) => setReply(event.target.value)}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    answer();
                  }
                  // With words in it Escape only leaves the field, so none are lost; empty, it closes the note.
                  if (event.key === "Escape") {
                    if (reply.trim() === "") leave();
                    else event.currentTarget.blur();
                  }
                }}
                placeholder="Reply"
                rows={1}
                size="line"
                value={reply}
              />
              <Button
                aria-label="Send the reply"
                disabled={reply.trim() === ""}
                onClick={answer}
                shape="round"
                size="icon-xs"
                variant="send"
              >
                <ArrowUpIcon aria-hidden />
              </Button>
            </ComposerFrame>
          ) : (
            <span className="flex-1" />
          )}
          {canAsk ? (
            <Button
              disabled={asking}
              onClick={() => void ask()}
              size={phone ? "lg" : "sm"}
              variant="ghost"
            >
              {asking ? <Spinner /> : null}
              Ask {mate}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );

  // On a phone an open note is a sheet at the foot: the whole note, room to answer, a finger's
  // presses; the page above stays in view.
  if (phone) {
    return (
      <>
        {drawing}
        {mark}
        <Sheet
          onOpenChange={(next) => {
            if (!next) fold();
          }}
          open
        >
          <SheetPopup aria-label={`Note by ${initials}`} grab showCloseButton={false} side="bottom">
            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2 text-body">
              {body}
            </div>
          </SheetPopup>
        </Sheet>
      </>
    );
  }

  // Open, it stands beside what it speaks about, never on it, a line from its mark to it.
  return (
    <>
      {drawing}
      {mark}
      <OpenNote
        about={
          note.lines !== undefined
            ? boxAt(linesBox(note.lines), { x, y })
            : pinned !== null && anchored !== null
              ? {
                  x: pinned.x + anchored.box.x,
                  y: pinned.y + anchored.box.y,
                  width: anchored.box.width,
                  height: anchored.box.height,
                }
              : null
        }
        level={note.lines === undefined ? "mark" : "about"}
        mark={{ x, y }}
        onFocusCapture={read}
        onKeyDown={escape}
        onPointerDownCapture={read}
      >
        <Card variant="float">
          <div className="flex flex-col gap-3 p-3 text-line">{body}</div>
        </Card>
      </OpenNote>
    </>
  );
}

/**
 * Who wrote a note or an answer: a person by their picture (a letter only where none exists), a
 * Mate by its own face (the one its hand wears while it is at work here, else the one its name
 * asks for).
 */
function NoteFace({
  who,
  by,
  size,
}: {
  readonly who: DesignNote["who"];
  readonly by: string;
  readonly size: 16 | 20;
}) {
  const mate = who?.kind === "mate";
  const worn = useDesignSession((s) =>
    mate ? (s.hands.find((hand) => hand.name === by)?.face ?? null) : null,
  );
  const picture = use(PictureOf)(who?.id ?? "");
  if (!mate) return <PersonAvatar name={by || "Someone"} picture={picture} size={size} />;
  const face = worn === null ? undefined : readMateFace(worn);
  return (
    <MateFace
      shape={face?.shape}
      size={size}
      state="idle"
      tint={face?.tint ?? preferredMateTint(by)}
    />
  );
}

/** How long ago a note or an answer was written, beside its writer's name. */
function NoteAge({ at }: { readonly at: string }) {
  const now = useNowMs();
  const ago = agoWords(at, now, { style: "compact" });
  // Whole on its line beside the writer's name, which gives way first.
  return ago === undefined ? null : (
    <Text className="shrink-0 whitespace-nowrap" variant="meta">
      {ago}
    </Text>
  );
}

/**
 * An open note's card where it covers nothing it speaks about: right of the element, else left of
 * it, else under it, wherever the stage has room, in the stage's pixels (it never scales), and a
 * thin line from its mark to it. Without an element, right of its mark.
 */
function OpenNote({
  mark,
  about,
  level,
  children,
  onFocusCapture,
  onKeyDown,
  onPointerDownCapture,
}: {
  readonly mark: { readonly x: number; readonly y: number };
  readonly about: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  /** Its top stands level with its mark, or with the top of what it speaks about (a drawing). */
  readonly level: "mark" | "about";
  readonly children: ReactNode;
  readonly onFocusCapture: () => void;
  readonly onKeyDown: (event: ReactKeyboardEvent) => void;
  readonly onPointerDownCapture: () => void;
}) {
  const view = useDesignSession((s) => s.view);
  const room = useDesignSession(
    (s) => `${String(s.insetLeft)} ${String(s.viewport.width - s.insetRight)}`,
  );
  const [roomLeft = 0, roomRight = 0] = room.split(" ").map(Number);
  const at = (x: number, y: number) => ({ x: view.x + x * view.zoom, y: view.y + y * view.zoom });
  const from = at(mark.x, mark.y);
  const height = useDesignSession((s) => s.viewport.height);
  // Its own height, so it is lifted only as far as its foot needs to clear the canvas's bar.
  const [tall, setTall] = useState(0);
  const measured = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = measured.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setTall(element.offsetHeight));
    observer.observe(element);
    setTall(element.offsetHeight);
    return () => observer.disconnect();
  }, []);
  let card = { x: from.x + MARK_PX + 8, y: from.y };
  if (about !== null) {
    const topLeft = at(about.x, about.y);
    // Clear of its own mark too, which can stand at the drawing's or the element's right edge.
    const right = Math.max(
      topLeft.x + about.width * view.zoom,
      from.x + MARK_PX + 8 - NOTE_BESIDE_PX,
    );
    const bottom = topLeft.y + about.height * view.zoom;
    if (right + NOTE_BESIDE_PX + NOTE_WIDTH_PX <= roomRight) {
      card = { x: right + NOTE_BESIDE_PX, y: from.y };
    } else if (topLeft.x - NOTE_BESIDE_PX - NOTE_WIDTH_PX >= roomLeft) {
      card = { x: topLeft.x - NOTE_BESIDE_PX - NOTE_WIDTH_PX, y: from.y };
    } else {
      card = { x: Math.max(roomLeft + 8, from.x), y: bottom + NOTE_BESIDE_PX };
    }
  }
  if (level === "about" && about !== null && card.y === from.y) card.y = at(about.x, about.y).y;
  // Never below where its words and its press can be reached, over the bar at the canvas's foot.
  card.y = Math.min(card.y, Math.max(8, height - NOTE_FOOT_PX - (tall || NOTE_REACH_PX)));
  // Never under the inspector or the list beside the stage: it stands in what is free.
  card = {
    x: Math.min(Math.max(card.x, roomLeft + 8), roomRight - NOTE_WIDTH_PX - 8),
    y: card.y,
  };
  // From the mark's middle to the card's nearest corner.
  const start = { x: from.x + MARK_PX / 2, y: from.y + MARK_PX / 2 };
  const end = { x: card.x < start.x ? card.x + NOTE_WIDTH_PX : card.x, y: card.y + 16 };
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  // A line only where the card had to stand away from its pin, and never a long one across the
  // pages: beside its pin it needs none.
  const lined = length > MARK_PX && length <= NOTE_LINE_MOST_PX;
  return (
    <>
      {lined ? (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 h-px origin-left bg-foreground/40"
          style={{
            width: length,
            transform: `translate(${String(start.x)}px, ${String(start.y)}px) rotate(${String(angle)}rad)`,
          }}
        />
      ) : null}
      <div
        className="absolute top-0 left-0 z-20 grid w-72 animate-arrive motion-reduce:animate-none"
        data-canvas-chrome="design"
        onFocusCapture={onFocusCapture}
        onKeyDown={onKeyDown}
        onPointerDownCapture={onPointerDownCapture}
        ref={measured}
        style={{ translate: `${String(card.x)}px ${String(card.y)}px` }}
      >
        {children}
      </div>
    </>
  );
}

function NoteMenu({
  color,
  onColor,
  onDone,
  done,
  onDelete,
  onPicture,
  onAskOnCopy,
}: {
  readonly color: CardPaint;
  /** Asks for what the note says on a copy of its screen; absent where there is none to ask. */
  readonly onAskOnCopy: (() => void) | undefined;
  readonly onColor: (color: CardPaint) => void;
  readonly onDone: () => void;
  /** Done already: its press opens it again. */
  readonly done: boolean;
  readonly onDelete: () => void;
  readonly onPicture: (file: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <Menu>
      <input
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPicture(file);
          event.target.value = "";
        }}
        ref={picker}
        type="file"
      />
      <MenuTrigger render={<Button aria-label="Note: more" size="icon-xs" variant="ghost" />}>
        <EllipsisIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <RadioSwatchGroup<CardPaint>
          aria-label="Colour"
          className="m-1 flex"
          onValueChange={onColor}
          options={CARD_PAINTS}
          value={color}
        >
          {CARD_PAINTS.map((paint) => (
            <RadioSwatch
              aria-label={paint}
              key={paint}
              style={{ color: `var(--zerops-mate-tint-${paint})` }}
              value={paint}
            >
              <svg aria-hidden="true" viewBox="0 0 36 36">
                <circle
                  cx="18"
                  cy="18"
                  data-slot="radio-swatch-ring"
                  fill="none"
                  r="15.5"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <circle cx="18" cy="18" fill="currentColor" r="12" />
              </svg>
            </RadioSwatch>
          ))}
        </RadioSwatchGroup>
        <MenuSeparator />
        {onAskOnCopy ? <MenuItem onClick={onAskOnCopy}>Ask on a copy</MenuItem> : null}
        <MenuItem onClick={() => picker.current?.click()}>Add a picture</MenuItem>
        <MenuItem onClick={onDone}>{done ? "Open again" : "Mark done"}</MenuItem>
        <MenuItem onClick={onDelete}>Delete</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
