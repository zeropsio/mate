/**
 * Notes pinned on the canvas, kept in `design.json`: a person's or an agent's words beside the
 * screens. A note written here goes into the file when the field is left.
 */
import { memo, useState } from "react";

import type { DesignNote } from "@t3tools/shared/design/model";

import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";

import { useDesignSession, useScreenBox } from "../designSession";

export const CanvasNotes = memo(function CanvasNotes() {
  const notes = useDesignSession((s) => s.manifest.notes);
  return (
    <>
      {notes.map((note) => (
        <NoteCard key={note.id} note={note} />
      ))}
    </>
  );
});

function NoteCard({ note }: { readonly note: DesignNote }) {
  const pinned = useScreenBox(note.screen);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const changeManifest = useDesignSession((s) => s.changeManifest);
  const [text, setText] = useState(note.text);
  const x = (pinned?.x ?? 0) + note.x;
  const y = (pinned?.y ?? 0) + note.y;
  const save = (words: string) => {
    if (words === note.text) return;
    changeManifest((manifest) => ({
      ...manifest,
      notes: manifest.notes.map((n) => (n.id === note.id ? { ...n, text: words } : n)),
    }));
  };
  return (
    <div
      className="absolute top-0 left-0 grid w-60"
      data-canvas-chrome
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <Card size="sm" tone="attention" variant="wash">
        <Text variant="note">{note.by}</Text>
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
      </Card>
    </div>
  );
}
