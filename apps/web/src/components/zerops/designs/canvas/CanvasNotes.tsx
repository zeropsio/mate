/**
 * Notes on the canvas, kept in `design.json`: a person's or a Mate's words beside the screens or
 * pinned to one, in the colour their writer picked. A note can be asked of the Mate (it and what it
 * is pinned to become the composer's chip), answered in its replies (by people here, by a Mate in
 * the file) and marked done, which folds it to one line. A note written here goes into the file
 * when its field is left.
 */
import { CheckIcon, EllipsisIcon } from "lucide-react";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { designFileKind, versionOfFile } from "@t3tools/shared/design/format";
import type { DesignNote } from "@t3tools/shared/design/model";
import { failureWords } from "@t3tools/shared/failureWords";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Card, CARD_PAINTS, type CardPaint } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { RadioSwatch, RadioSwatchGroup } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";

import { screenBox, useDesignSession, useDesignSessionStore, useScreenBox } from "../designSession";
import {
  markDesignVisited,
  markNoteRead,
  noteNewest,
  useDesignVisitedAt,
  useNoteReadAt,
} from "./designVisits";
import { heldToAxis } from "./geometry";
import { anchoredNode, noteAnchorAt } from "./noteAnchor";
import { pointedBy } from "../panel/designPointing";
import type { PointedDesign } from "../pointed";
import { noteOnCopyAsk, type PreparedAsk } from "../asks";
import { nextVersionFiles } from "../versions/versions.logic";

export interface CanvasNotesProps {
  /** The Mate the canvas asks, by name; absent where no Mate stands beside the canvas. */
  readonly mate?: string | undefined;
  /** Puts a note and what it is pinned to in the composer as its chip. */
  readonly onAsk?: ((ask?: PreparedAsk, about?: PointedDesign) => void) | undefined;
  /** The design's pictures as the canvas loads them, for a note's picture. */
  readonly assets?: ReadonlyMap<string, { readonly url: string }> | undefined;
}

/**
 * A note stands at its world point but keeps a readable size: it shrinks with the view only down
 * to a little over half, and never grows past its own.
 */
const noteAt = (x: number, y: number): CSSProperties => ({
  // `translate` and `scale` apply in that order, so the place is never scaled.
  translate: `calc(var(--vx) * 1px + ${x}px * var(--vz)) calc(var(--vy) * 1px + ${y}px * var(--vz))`,
  scale: "clamp(0.6, calc(var(--vz) * 2), 1)",
  transformOrigin: "0 0",
});

/** Whether words call a Mate by name: "@Juno". */
const named = (words: string, mate: string) =>
  new RegExp(
    `(?:^|\\s)@${mate.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?:$|[\\s,.:;!?])`,
    "iu",
  ).test(words);

const paintOf = (color: string | null): CardPaint =>
  CARD_PAINTS.find((paint) => paint === color) ?? "amber";

export const CanvasNotes = memo(function CanvasNotes(props: CanvasNotesProps) {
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
  return (
    <>
      {notes.map((note) => (
        <NoteCard key={note.id} note={note} {...props} />
      ))}
    </>
  );
});

/**
 * Where a note pinned to an element stands now: at the element as this text of its screen draws it
 * (`anchoredNode`), asked again at each change the frame draws; null where it has no element or the
 * element is gone, so it stands at its own place.
 */
function useAnchoredAt(note: DesignNote): { x: number; y: number } | null {
  const store = useDesignSessionStore();
  const screen = note.screen;
  const anchor = note.anchor;
  const drawn = useDesignSession((s) => (screen === null ? 0 : (s.drawn.get(screen) ?? 0)));
  const node = useDesignSession((s) => {
    if (screen === null || anchor === undefined) return null;
    const tree = s.tree(screen);
    return tree === null ? null : anchoredNode(tree, anchor);
  });
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (screen === null || node === null || anchor === undefined) {
      setAt(null);
      return;
    }
    let live = true;
    void store
      .getState()
      .frame(screen)
      ?.looks([node])
      .then((looks) => {
        const box = looks[0]?.box;
        if (live) setAt(box ? { x: box.x + anchor.dx, y: box.y + anchor.dy } : null);
      });
    return () => {
      live = false;
    };
  }, [anchor, drawn, node, screen, store]);
  return at;
}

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
    change((n) => ({
      ...n,
      replies: [
        ...n.replies,
        {
          by: store.getState().person ?? "Someone",
          ...(writer === undefined ? {} : { who: writer }),
          at: new Date().toISOString(),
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
    if (!onAsk) return;
    const state = store.getState();
    const screen = note.screen;
    let at: PointedDesign["at"] = [];
    if (screen !== null) {
      const hits = (await state.frame(screen)?.hit({ x: note.x, y: note.y })) ?? [];
      const read = (file: string) => {
        const now = store.getState();
        const fileText = now.files.get(file)?.text;
        const tree = now.tree(file);
        return fileText === undefined || tree === null
          ? null
          : { text: fileText, tree, name: now.screenName(file) };
      };
      const node = hits[0]?.node;
      at =
        pointedBy(
          state.path,
          node === undefined
            ? { kind: "screens", screens: [screen] }
            : { kind: "nodes", screen, nodes: [node] },
          read,
        )?.at ?? [];
    }
    onAsk(prepared, {
      design: state.path,
      note: { id: note.id, by: note.by || "Someone", text: words ?? (text || note.text) },
      at,
    });
  };

  if (note.done) {
    return (
      <div className="absolute top-0 left-0 grid w-60" data-canvas-chrome style={noteAt(x, y)}>
        <Card
          aria-label="Open the note again"
          onClick={() => mayEdit && change((n) => ({ ...n, done: false }))}
          paint={paintOf(note.color)}
          pressable={mayEdit}
          size="sm"
          variant="sticky"
        >
          <span className="flex min-w-0 items-center gap-2">
            <CheckIcon aria-hidden className="size-4 shrink-0" />
            <Text truncate variant="remark">
              {note.text || "A note"}
            </Text>
          </span>
        </Card>
      </div>
    );
  }

  return (
    <div
      className="absolute top-0 left-0 grid w-64"
      data-canvas-chrome
      onFocusCapture={read}
      onPointerDownCapture={read}
      style={noteAt(x, y)}
    >
      <Card paint={paintOf(note.color)} size="sm" variant="sticky">
        <div
          className={
            mayEdit
              ? "flex cursor-grab items-center justify-between gap-2 active:cursor-grabbing"
              : "flex items-center justify-between gap-2"
          }
          onPointerDown={drag}
        >
          {/* Where it is pinned shows by where it stands; the head says only who wrote it. */}
          <span className="flex min-w-0 items-center gap-1.5">
            {unread ? <Dot aria-label="Unread" size="sm" tone="info" /> : null}
            <Text truncate variant="label">
              {whoWrote(note.by, note.who)}
            </Text>
          </span>
          {mayEdit ? (
            <NoteMenu
              color={paintOf(note.color)}
              onColor={(color) => change((n) => ({ ...n, color }))}
              onDelete={() => change(() => null)}
              onPicture={addPicture}
              onDone={() => change((n) => ({ ...n, done: true }))}
              onAskOnCopy={
                onAsk && mate && note.text && copy !== null
                  ? () => void ask(undefined, JSON.parse(copy) as PreparedAsk)
                  : undefined
              }
            />
          ) : null}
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
            if (event.key === "Escape") event.currentTarget.blur();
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
          <div className="flex flex-col" key={index}>
            <Text variant="meta">{whoWrote(one.by, one.who)}</Text>
            <Text variant="remark">{one.text}</Text>
          </div>
        ))}
        {/* One line at its foot: an answer among people, and the press that hands it to the Mate. */}
        <div className="flex items-center gap-2 empty:hidden">
          {mayEdit && note.text !== "" ? (
            <Input
              aria-label="Reply"
              onBlur={answer}
              onChange={(event) => setReply(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") answer();
                if (event.key === "Escape") event.currentTarget.blur();
              }}
              placeholder="Reply"
              size="sm"
              value={reply}
            />
          ) : null}
          {onAsk && mate && (text || note.text) ? (
            <span className="shrink-0">
              <Button onClick={() => void ask()} size="sm" variant="secondary">
                Ask {mate}
              </Button>
            </span>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

function NoteMenu({
  color,
  onColor,
  onDone,
  onDelete,
  onPicture,
  onAskOnCopy,
}: {
  readonly color: CardPaint;
  /** Asks for what the note says on a copy of its screen; absent where there is none to ask. */
  readonly onAskOnCopy: (() => void) | undefined;
  readonly onColor: (color: CardPaint) => void;
  readonly onDone: () => void;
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
      <MenuTrigger render={<Button aria-label="Note" size="icon-xs" variant="ghost" />}>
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
        <MenuItem onClick={onDone}>Mark done</MenuItem>
        <MenuItem onClick={onDelete}>Delete</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
