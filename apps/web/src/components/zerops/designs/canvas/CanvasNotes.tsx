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
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

import type { DesignNote } from "@t3tools/shared/design/model";
import { failureWords } from "@t3tools/shared/failureWords";

import { Button } from "~/components/ui/button";
import { Card, CARD_PAINTS, type CardPaint } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { RadioSwatch, RadioSwatchGroup } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";

import { screenBox, useDesignSession, useDesignSessionStore, useScreenBox } from "../designSession";
import { pointedBy } from "../panel/designPointing";
import type { PointedDesign } from "../pointed";

export interface CanvasNotesProps {
  /** The Mate the canvas asks, by name; absent where no Mate stands beside the canvas. */
  readonly mate?: string | undefined;
  /** Puts a note and what it is pinned to in the composer as its chip. */
  readonly onAsk?: ((words?: string, about?: PointedDesign) => void) | undefined;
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

const paintOf = (color: string | null): CardPaint =>
  CARD_PAINTS.find((paint) => paint === color) ?? "amber";

export const CanvasNotes = memo(function CanvasNotes(props: CanvasNotesProps) {
  const notes = useDesignSession((s) => s.manifest.notes);
  return (
    <>
      {notes.map((note) => (
        <NoteCard key={note.id} note={note} {...props} />
      ))}
    </>
  );
});

function NoteCard({ note, mate, onAsk, assets }: { readonly note: DesignNote } & CanvasNotesProps) {
  const pinned = useScreenBox(note.screen);
  const person = useDesignSession((s) => s.person);
  /** A writer as this person reads it: their own notes say You. */
  const whoWrote = (by: string) => (by === "" ? "Someone" : by === person ? "You" : by);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const changeManifest = useDesignSession((s) => s.changeManifest);
  const store = useDesignSessionStore();
  const [text, setText] = useState(note.text);
  const [reply, setReply] = useState("");
  // Dragged by its head: shown where the hand is, written where it lets go.
  const [moved, setMoved] = useState<{ x: number; y: number } | null>(null);
  const x = (pinned?.x ?? 0) + note.x + (moved?.x ?? 0);
  const y = (pinned?.y ?? 0) + note.y + (moved?.y ?? 0);
  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!mayEdit || event.button !== 0) return;
    event.stopPropagation();
    const head = event.currentTarget;
    head.setPointerCapture(event.pointerId);
    const from = { x: event.clientX, y: event.clientY };
    const zoom = store.getState().view.zoom;
    let by = { x: 0, y: 0 };
    const move = (next: PointerEvent) => {
      by = { x: (next.clientX - from.x) / zoom, y: (next.clientY - from.y) / zoom };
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
      change((n) => ({
        ...n,
        screen: on ?? null,
        x: Math.round(world.x - (box?.x ?? 0)),
        y: Math.round(world.y - (box?.y ?? 0)),
      }));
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
  const save = (words: string) => {
    if (words !== note.text) change((n) => ({ ...n, text: words }));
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
        { by: store.getState().person ?? "Someone", at: new Date().toISOString(), text: words },
      ],
    }));
  };

  /** The note, and the element under it on its screen (else the screen), as the composer's chip. */
  const ask = async () => {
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
        return fileText === undefined || tree === null ? null : { text: fileText, tree };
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
    onAsk(undefined, {
      design: state.path,
      note: { id: note.id, by: note.by || "Someone", text: text || note.text },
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
    <div className="absolute top-0 left-0 grid w-64" data-canvas-chrome style={noteAt(x, y)}>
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
          <Text truncate variant="label">
            {whoWrote(note.by)}
          </Text>
          {mayEdit ? (
            <NoteMenu
              color={paintOf(note.color)}
              onColor={(color) => change((n) => ({ ...n, color }))}
              onDelete={() => change(() => null)}
              onPicture={addPicture}
              onDone={() => change((n) => ({ ...n, done: true }))}
            />
          ) : null}
        </div>
        <Textarea
          aria-label="Note"
          autoFocus={note.text === "" && mayEdit}
          onBlur={(event) => save(event.target.value)}
          onChange={(event) => setText(event.target.value)}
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
            <Text variant="meta">{whoWrote(one.by)}</Text>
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
}: {
  readonly color: CardPaint;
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
        <MenuItem onClick={() => picker.current?.click()}>Add a picture</MenuItem>
        <MenuItem onClick={onDone}>Mark done</MenuItem>
        <MenuItem onClick={onDelete}>Delete</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
