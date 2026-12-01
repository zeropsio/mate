/**
 * A Board task as it is written: its title on a line of its own, wrapping where it is long, its
 * brief under it in the composer's own editor — the conversation composer's type and its markdown.
 * A brief is a text of several lines, so Enter in it is a new line whatever the person's send key,
 * and ⌘ or Ctrl with Enter puts the task. New task's dialog draws it as its whole body; a proposal's
 * Edit draws it in a composer's frame inside its card.
 *
 * A brief carries words only: HQ keeps a task's title and brief as text and hands the brief to the
 * Mate that takes it as its first message's words, so the editor offers no picture or file.
 */
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";

import { ComposerPromptEditor, type ComposerPromptEditorHandle } from "../../ComposerPromptEditor";
import { ComposerFrame } from "../../ui/composer-frame";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";

const NO_TERMINAL_CONTEXTS: ReadonlyArray<never> = [];
const NO_SKILLS: ReadonlyArray<never> = [];
const nothing = () => {};

/** A title is one sentence: a pasted line break is a space. */
const oneLine = (title: string): string => title.replace(/\s*[\r\n]+\s*/g, " ");

/** How many characters a brief runs past what HQ keeps: 0 within it. */
export const briefOverBy = (brief: string): number =>
  Math.max(0, brief.trim().length - BOARD_BRIEF_MAX);

/**
 * The title line and the brief's editor. `room`: `dialog`, the dialog's whole body, the title at
 * the title step and the editor 200 px tall at least, growing with its words to about half the
 * window and then scrolling inside itself; `card`, in a composer's frame inside a card, the title at
 * the headline step and the editor the composer's own height.
 */
export function BoardTaskFields({
  room,
  title,
  brief,
  disabled,
  autoFocus = false,
  onTitle,
  onBrief,
  onSubmit,
}: {
  readonly room: "dialog" | "card";
  readonly title: string;
  readonly brief: string;
  /** Neither may be written: its put is under way, or was sent and its answer lost. */
  readonly disabled: boolean;
  readonly autoFocus?: boolean;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  /** ⌘ or Ctrl with Enter in the brief, as the form's own press would. */
  readonly onSubmit: () => void;
}) {
  const editorRef = useRef<ComposerPromptEditorHandle>(null);
  const [cursor, setCursor] = useState(brief.length);
  const fields = (
    <div
      className={cn(
        "grid min-w-0 flex-1 grid-cols-1",
        room === "dialog" ? "gap-3" : "gap-1 py-1 pe-1.75",
      )}
    >
      <Text render={<div />} variant={room === "dialog" ? "title" : "headline"}>
        <Textarea
          aria-label="Title"
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          maxLength={BOARD_TITLE_MAX}
          onChange={(event) => {
            onTitle(oneLine(event.target.value));
          }}
          onKeyDown={(event) => {
            // Enter in the title goes on to the brief: the task is put from where it is written.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            editorRef.current?.focusAtEnd();
          }}
          placeholder="What should be done"
          rows={1}
          size="title"
          value={title}
        />
      </Text>
      <ComposerPromptEditor
        ariaLabel="Brief"
        {...(room === "dialog" ? { className: "max-h-[55vh] min-h-50" } : {})}
        cursor={cursor}
        disabled={disabled}
        editorRef={editorRef}
        onChange={(nextValue, nextCursor) => {
          setCursor(nextCursor);
          onBrief(nextValue);
        }}
        onCommandKeyDown={(key, event) => {
          if (key !== "Enter" || !(event.metaKey || event.ctrlKey)) return false;
          onSubmit();
          return true;
        }}
        onPaste={nothing}
        onRemoveTerminalContext={nothing}
        placeholder="How should it be done, and how will we know it’s done?"
        skills={NO_SKILLS}
        terminalContexts={NO_TERMINAL_CONTEXTS}
        value={brief}
      />
    </div>
  );
  return room === "dialog" ? (
    fields
  ) : (
    <ComposerFrame locked={disabled} size="card">
      {fields}
    </ComposerFrame>
  );
}
