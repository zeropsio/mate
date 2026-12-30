/**
 * A Board task as it is written: its title on a line of its own, wrapping where it is long, its
 * brief under it in the composer's own editor — the conversation composer's type and its markdown.
 * A brief is a text of several lines, so Enter in it is a new line whatever the person's send key,
 * and ⌘ or Ctrl with Enter puts the task. New task's dialog draws it as its whole body; a proposal's
 * Edit draws it in a composer's frame inside its card.
 *
 * New task's brief takes pictures as the composer does (`useBriefPictures`): pasted, dropped or
 * attached, each lands at the caret on a line of its own, fitted, opens to crop or mark, and goes
 * with the put, which names it in the brief (`briefOfDraft`). A proposal's Edit carries words only.
 */
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";
import { useLayoutEffect, useRef, useState, type DragEvent, type RefObject } from "react";

import { useComposerThreadDraft } from "~/composerDraftStore";
import type { DraftId } from "~/composerDraftId";
import { composerAttachmentRoute } from "~/lib/composerFiles";
import { cn } from "~/lib/utils";

import { ComposerPromptEditor, type ComposerPromptEditorHandle } from "../../ComposerPromptEditor";
import { composerPaste } from "../../chat/composerPaste";
import { type ComposerPictures, useComposerPictures } from "../../chat/useComposerPictures";
import { ComposerFrame } from "../../ui/composer-frame";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { pastLimitWords } from "./boardAsk.logic";

const NO_TERMINAL_CONTEXTS: ReadonlyArray<never> = [];
const NO_SKILLS: ReadonlyArray<never> = [];
const NO_UPLOADS = {};
const nothing = () => {};

/** A title is one sentence: a pasted line break is a space. */
const oneLine = (title: string): string => title.replace(/\s*[\r\n]+\s*/g, " ");

/** A New task brief's pictures, held by the dialog so they outlive its closing (`useBriefPictures`). */
export interface BriefPictures {
  readonly editorRef: RefObject<ComposerPromptEditorHandle | null>;
  readonly cursor: number;
  readonly setCursor: (cursor: number) => void;
  /** The brief as the editor wrote it: the hook reads it before the next render does. */
  readonly write: (brief: string) => void;
  readonly composer: ComposerPictures;
  /** Files pasted, dropped or picked: the pictures among them go in, the rest are refused. */
  readonly add: (files: ReadonlyArray<File>) => void;
}

/**
 * The pictures of the brief in draft `draft`: the composer's own (`useComposerPictures`), kept in
 * the composer's draft store under `draft`. HQ takes the fitted copies when the task is put.
 * `onError` hears why a file did not go in.
 */
export function useBriefPictures(input: {
  readonly draft: DraftId;
  readonly brief: string;
  readonly onBrief: (brief: string) => void;
  readonly onError: (words: string) => void;
}): BriefPictures {
  const { images } = useComposerThreadDraft(input.draft);
  const editorRef = useRef<ComposerPromptEditorHandle>(null);
  const promptRef = useRef(input.brief);
  const [cursor, setCursor] = useState(input.brief.length);
  useLayoutEffect(() => {
    promptRef.current = input.brief;
  }, [input.brief]);
  const write = (brief: string) => {
    promptRef.current = brief;
    input.onBrief(brief);
  };
  const composer = useComposerPictures({
    draftTarget: input.draft,
    environmentId: null,
    images,
    uploadsByImageId: NO_UPLOADS,
    editorRef,
    draftWords: () => promptRef.current,
    promptRef,
    onPromptWritten: (prompt, next) => {
      input.onBrief(prompt);
      setCursor(next);
    },
    refusal: () => null,
    onError: input.onError,
  });
  return {
    editorRef,
    cursor,
    setCursor,
    write,
    composer,
    add: (files) => {
      const pictures = files.filter((file) => composerAttachmentRoute(file).kind === "picture");
      if (pictures.length < files.length) input.onError("Only pictures go with a task.");
      if (pictures.length > 0) void composer.add(pictures);
    },
  };
}

const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/**
 * The title line and the brief's editor. `room`: `dialog`, the dialog's whole body, the title at
 * the title step and the editor 200 px tall at least, growing with its words to about half the
 * window and then scrolling inside itself; `card`, in a composer's frame inside a card, the title at
 * the headline step and the editor the composer's own height. `pictures`: the brief takes pictures.
 */
export function BoardTaskFields({
  room,
  title,
  brief,
  disabled,
  autoFocus = false,
  pictures,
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
  readonly pictures?: BriefPictures | undefined;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  /** ⌘ or Ctrl with Enter in the brief, as the form's own press would. */
  readonly onSubmit: () => void;
}) {
  const ownEditorRef = useRef<ComposerPromptEditorHandle>(null);
  const [ownCursor, setOwnCursor] = useState(brief.length);
  const editorRef = pictures?.editorRef ?? ownEditorRef;
  const cursor = pictures?.cursor ?? ownCursor;
  const setCursor = pictures?.setCursor ?? setOwnCursor;
  const composer = pictures?.composer;
  // New task's footer says it of the brief itself, its pictures counted.
  const over =
    pastLimitWords(title.trim().length, BOARD_TITLE_MAX, "a title") ??
    pastLimitWords(room === "card" ? brief.trim().length : 0, BOARD_BRIEF_MAX, "a brief");
  const fields = (
    <div
      className={cn(
        "grid min-w-0 flex-1 grid-cols-1",
        room === "dialog" ? "gap-3" : "gap-1 py-1 pe-1.75",
      )}
      {...(pictures === undefined || disabled
        ? {}
        : {
            onDragOver: (event: DragEvent) => {
              if (carriesFiles(event)) event.preventDefault();
            },
            onDrop: (event: DragEvent) => {
              if (!carriesFiles(event)) return;
              event.preventDefault();
              pictures.add(Array.from(event.dataTransfer.files));
            },
          })}
    >
      <Text render={<div />} variant={room === "dialog" ? "title" : "headline"}>
        <Textarea
          aria-label="Title"
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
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
        onChange={(nextValue, nextCursor, _expanded, _adjacent, _contexts, pictureIds) => {
          setCursor(nextCursor);
          if (pictures === undefined) {
            onBrief(nextValue);
            return;
          }
          pictures.write(pictures.composer.sync(pictureIds, nextValue) ?? nextValue);
        }}
        onCommandKeyDown={(key, event) => {
          if (key !== "Enter" || !(event.metaKey || event.ctrlKey)) return false;
          onSubmit();
          return true;
        }}
        onPaste={
          pictures === undefined
            ? nothing
            : (event) => {
                const files = Array.from(event.clipboardData.files);
                if (files.length === 0) return;
                const paste = composerPaste({
                  files,
                  plainText: event.clipboardData.getData("text/plain"),
                  html: event.clipboardData.getData("text/html"),
                });
                if (!paste.pasteText) {
                  event.preventDefault();
                  event.stopPropagation();
                }
                if (paste.attach.length > 0) pictures.add(paste.attach);
              }
        }
        onRemoveTerminalContext={nothing}
        placeholder="How should it be done, and how will we know it’s done?"
        skills={NO_SKILLS}
        terminalContexts={NO_TERMINAL_CONTEXTS}
        value={brief}
        {...(composer === undefined
          ? {}
          : {
              pictures: composer.chips,
              onOpenPicture: composer.open,
              onRemovePicture: composer.remove,
              onRetryPicture: composer.retry,
              onPastePictures: composer.paste,
            })}
      />
      {over === null ? null : (
        <Text render={<p />} role="alert" variant="error">
          {over}
        </Text>
      )}
      {composer?.view}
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
