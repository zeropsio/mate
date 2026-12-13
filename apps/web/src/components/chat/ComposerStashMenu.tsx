import { oneOrMany } from "@t3tools/shared/listWords";
import { cn } from "~/lib/utils";
import { COMPOSER_ATTACHED_OUTLINE, COMPOSER_ATTACHED_RAISED } from "./composerAttached";
import { XIcon } from "lucide-react";
import { memo, type RefObject, useEffect, useRef, useState } from "react";

import { agoWords } from "@t3tools/shared/timeWords";
import { stripInlinePicturePlaceholders } from "../../lib/composerPictures";
import type { PromptStashEntry } from "../../promptStashStore";
import { Command, CommandGroup, CommandItem, CommandList } from "../ui/command";
import { Button } from "../ui/button";

const SNIPPET_MAX_CHARS = 90;

/**
 * A stash action can close the menu while its key is still held: the key's repeats, which would
 * then send the restored prompt (Enter) or delete in the composer (⌘⌫), are swallowed until it
 * is let go. A fresh press or the window losing focus ends it too, should a keyup never come.
 */
function suppressHeldKey(key: "Backspace" | "Enter") {
  const held = new AbortController();
  const capture = { capture: true, signal: held.signal };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== key) return;
    if (event.type === "keyup" || !event.repeat) {
      held.abort();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("keydown", onKey, capture);
  window.addEventListener("keyup", onKey, capture);
  window.addEventListener("blur", () => held.abort(), { signal: held.signal });
}

/** Images that did not make it into the entry, whatever the reason. */
function missingImageCount(entry: PromptStashEntry): number {
  return entry.droppedImageNames.length + (entry.unreadableImageNames?.length ?? 0);
}

function stashEntrySnippet(entry: PromptStashEntry): string {
  const trimmed = stripInlinePicturePlaceholders(entry.prompt).trim().replace(/\s+/g, " ");
  if (trimmed.length > 0) {
    return trimmed.length > SNIPPET_MAX_CHARS ? `${trimmed.slice(0, SNIPPET_MAX_CHARS)}…` : trimmed;
  }
  const imageCount = entry.attachments.length + entry.droppedImageNames.length;
  return imageCount > 0 ? `(${imageCount} image${oneOrMany(imageCount, "", "s")})` : "(empty)";
}

/**
 * Popover listing the stashed prompts. Keyboard-first: opened by ⌘S on an
 * empty composer, navigated with arrows, restored with Enter, dismissed
 * with Escape. The listener runs capture-phase on window so it wins over
 * the Lexical editor's handlers while the menu is open.
 */
export const ComposerStashMenu = memo(function ComposerStashMenu(props: {
  entries: ReadonlyArray<PromptStashEntry>;
  /** The composer whose text field shares the menu's keys. */
  composerFormRef: RefObject<HTMLFormElement | null>;
  onRestore: (entry: PromptStashEntry) => void;
  onDelete: (entry: PromptStashEntry) => void;
  onClose: () => void;
}) {
  const { entries, composerFormRef, onRestore, onDelete, onClose } = props;
  const drawerRef = useRef<HTMLDivElement>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(entries[0]?.id ?? null);

  const highlightedEntry = entries.find((entry) => entry.id === highlightedId) ?? entries[0];

  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const drawer = drawerRef.current;
      if (
        (drawer && event.composedPath().includes(drawer)) ||
        (event.target instanceof Element &&
          event.target.closest('[data-prompt-stash-badge="true"]'))
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
  }, [onClose]);

  useEffect(() => {
    if (entries.length === 0) return;
    if (!entries.some((entry) => entry.id === highlightedId)) {
      setHighlightedId(entries[0]?.id ?? null);
    }
  }, [entries, highlightedId]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      // A key that confirms an input method's candidate is the method's own.
      if (event.isComposing || event.keyCode === 229) return;
      // The menu's keys come from the composer's text field, the drawer, the stash badge or no
      // focus at all: Enter on Send, Stop or the model picker stays theirs.
      const target = event.target;
      if (
        !(target instanceof Node) ||
        (target !== document.body &&
          !(target instanceof Element && target.closest('[data-prompt-stash-badge="true"]')) &&
          !drawerRef.current?.contains(target) &&
          !composerFormRef.current?.querySelector('[role="textbox"]')?.contains(target))
      ) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (entries.length === 0) return;
        // Shift+Arrow selects text in the composer; a modified arrow is never the menu's.
        if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        event.stopPropagation();
        const currentIndex = entries.findIndex((entry) => entry.id === highlightedId);
        const offset = event.key === "ArrowDown" ? 1 : -1;
        const normalizedIndex = currentIndex >= 0 ? currentIndex : offset === 1 ? -1 : 0;
        const nextIndex = (normalizedIndex + offset + entries.length) % entries.length;
        setHighlightedId(entries[nextIndex]?.id ?? null);
        return;
      }
      if (event.key === "Enter") {
        // ⇧↵ and ⌘↵ are the composer's (a new line, a send), never a restore.
        if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
        // A focused control inside a row (the delete button) owns its own activation; the
        // stash badge outside the drawer does not, so Enter there restores the highlighted row.
        const drawer = drawerRef.current;
        if (
          event.target instanceof Element &&
          drawer?.contains(event.target) &&
          event.target.closest("button[aria-label]")
        ) {
          return;
        }
        if (!highlightedEntry) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        suppressHeldKey("Enter");
        onRestore(highlightedEntry);
        return;
      }
      if (
        event.key === "Backspace" &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey
      ) {
        if (!highlightedEntry) return;
        event.preventDefault();
        event.stopPropagation();
        // A held ⌘⌫ deletes one prompt: there is no undo for the rest.
        if (!event.repeat) {
          suppressHeldKey("Backspace");
          onDelete(highlightedEntry);
        }
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [composerFormRef, entries, highlightedEntry, highlightedId, onClose, onDelete, onRestore]);

  return (
    <Command autoHighlight={false} mode="none">
      <div
        ref={drawerRef}
        className={cn(
          "chat-composer-drawer-surface chat-composer-drawer-attached relative w-full overflow-hidden",
          COMPOSER_ATTACHED_RAISED,
          COMPOSER_ATTACHED_OUTLINE,
        )}
        data-composer-stash-drawer="true"
      >
        <div className="flex h-7 items-center justify-end px-2 pt-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close stash"
            onPointerDown={(event) => event.preventDefault()}
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </div>
        <CommandList className="max-h-64 scroll-pb-6">
          <CommandGroup>
            {entries.length === 0 ? (
              <p className="px-3 py-1.5 text-secondary-label text-caption">
                Nothing stashed yet. Press ⌘S with a prompt in the composer to stash it.
              </p>
            ) : (
              entries.map((entry) => (
                <CommandItem
                  key={entry.id}
                  value={entry.id}
                  active={highlightedId === entry.id}
                  className="group/stash relative select-none"
                  onMouseMove={() => {
                    if (highlightedId !== entry.id) setHighlightedId(entry.id);
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                  }}
                  onClick={() => {
                    onRestore(entry);
                  }}
                >
                  <span className="min-w-0 flex-1 truncate text-caption">
                    {stashEntrySnippet(entry)}
                  </span>
                  {entry.pendingImageCount ? (
                    <span className="shrink-0 text-caption text-secondary-label">
                      saving {entry.pendingImageCount} image
                      {oneOrMany(entry.pendingImageCount, "", "s")}…
                    </span>
                  ) : missingImageCount(entry) > 0 ? (
                    <span className="shrink-0 text-caption text-warning-foreground">
                      {missingImageCount(entry)} image
                      {oneOrMany(missingImageCount(entry), "", "s")} dropped
                    </span>
                  ) : null}
                  {entry.attachments.length > 0 ? (
                    <span className="flex shrink-0 items-center -space-x-1.5">
                      {entry.attachments.slice(0, 3).map((attachment) => (
                        <img
                          key={attachment.id}
                          src={attachment.dataUrl}
                          alt=""
                          aria-hidden="true"
                          className="size-5 rounded-mark border border-border/70 object-cover"
                        />
                      ))}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-secondary-label text-caption max-sm:hidden">
                    {agoWords(entry.createdAt, Date.now(), { style: "compact" })}
                  </span>
                  {/* The delete press shows on the row's hover or focus, always under a coarse pointer. */}
                  <span className="pointer-events-none flex shrink-0 opacity-0 transition-opacity pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 group-hover/stash:pointer-events-auto group-hover/stash:opacity-100 group-focus-within/stash:pointer-events-auto group-focus-within/stash:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete stashed prompt"
                      onClick={(event) => {
                        event.stopPropagation();
                        onDelete(entry);
                      }}
                    >
                      <XIcon className="stroke-2 text-foreground" />
                    </Button>
                  </span>
                </CommandItem>
              ))
            )}
          </CommandGroup>
        </CommandList>
      </div>
    </Command>
  );
});
