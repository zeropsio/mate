import type { EnvironmentId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import { createRef, useEffect, useLayoutEffect, useMemo } from "react";

import { noticeDoor } from "~/lib/notices";
import { projectEnvironment } from "~/state/projects";
import { useMateCommand } from "~/zerops/accountEnvironments";

import { FileSaveCoordinator } from "./fileSaveCoordinator";
import {
  afterFailedSave,
  type FileDraft,
  keptDraft,
  savedDraft,
  sentDraft,
  typedDraft,
} from "./fileDraft";
import { getProjectFileDraft, setProjectFileDraft } from "./projectFilesQueryState";

const FILE_SAVE_DEBOUNCE_MS = 500;

interface FileSaveOptions {
  environmentId: EnvironmentId;
  cwd: string;
  relativePath: string;
  /** The Mate says the path no longer holds the text file (`useProjectFileQuery`'s `isGone`). */
  gone: boolean;
  /** The text on screen: a draft's first edit was typed over it. */
  shown: string;
  onPendingChange: (relativePath: string, pending: boolean) => void;
  /** Opens a file in its panel, where the person chooses between their text and the file's. */
  onOpenFile: (relativePath: string) => void;
}

/** What a session reads when a save is due, from the last render that showed its file. */
interface SessionView {
  readonly gone: boolean;
  readonly shown: string;
  readonly onOpenFile: (relativePath: string) => void;
}

/** How many panels show each file now: a refusal they show needs no notice. */
const heldFiles = new Map<string, number>();

/**
 * Whether a save may write `contents`: they are still the file's draft, the newest any surface on
 * it typed, and either the person chose to keep it or it saves on its own over a file the Mate has
 * not said is gone or no longer text. Any other draft stays on screen and is never written.
 */
export function writableDraft(draft: FileDraft | null, gone: boolean, contents: string): boolean {
  return (
    draft?.contents === contents &&
    (draft.state === "keeping" || (!gone && draft.state === "typing"))
  );
}

export interface FileSave {
  /** The person typed: `contents` is the file's draft, saved after a pause. */
  readonly change: (contents: string) => void;
  /** The file's draft: the newest contents any surface on it typed and has not yet written. */
  readonly draftContents: () => string | null;
  /** The file changed or went on the Mate: the person's text is written. Ends with that save's answer. */
  readonly keepMine: () => Promise<void>;
  /** The file changed or went on the Mate: the person's text is dropped for what it holds. */
  readonly takeMates: () => void;
}

export function useFileSaveCoordinator({
  environmentId,
  cwd,
  relativePath,
  gone,
  shown,
  onPendingChange,
  onOpenFile,
}: FileSaveOptions): FileSave {
  // A save holds its Mate connected until it lands, the editor closed or not.
  const writeFile = useMateCommand(projectEnvironment.writeFile);
  const session = useMemo(() => {
    const coordinatorRef = createRef<FileSaveCoordinator>();
    // Its own file's, so the save of a file left for another reads that file's answers.
    let view: SessionView | null = null;
    const fileKey = JSON.stringify([environmentId, cwd, relativePath]);
    const draft = () => getProjectFileDraft(environmentId, cwd, relativePath);
    const setDraft = (next: FileDraft | null) =>
      setProjectFileDraft(environmentId, cwd, relativePath, next);
    return {
      change: (contents: string) => {
        setDraft(typedDraft(draft(), contents, view?.shown ?? contents));
        coordinatorRef.current?.change(contents);
      },
      draftContents: () => draft()?.contents ?? null,
      keepMine: async () => {
        const kept = keptDraft(draft());
        if (kept === null) return;
        setDraft(kept);
        await coordinatorRef.current?.saveNow(kept.contents);
      },
      takeMates: () => {
        coordinatorRef.current?.discard();
        setDraft(null);
      },
      show: (next: SessionView) => {
        view = next;
      },
      setup: () => {
        heldFiles.set(fileKey, (heldFiles.get(fileKey) ?? 0) + 1);
        const flush = () => coordinator.flush();
        const coordinator = new FileSaveCoordinator({
          debounceMs: FILE_SAVE_DEBOUNCE_MS,
          onPendingChange: (pending) => {
            // A quit within the pause still sends the draft; nothing waits for the unload otherwise.
            if (pending) window.addEventListener("beforeunload", flush);
            else window.removeEventListener("beforeunload", flush);
            onPendingChange(relativePath, pending);
          },
          persist: async (nextContents) => {
            const sending = draft();
            if (sending !== null) setDraft(sentDraft(sending, nextContents));
            const result = await writeFile({
              environmentId,
              input: {
                cwd,
                relativePath,
                contents: nextContents,
                // The texts it was typed over, so the Mate refuses a file that holds another.
                ...(sending?.state === "keeping" ? {} : { ifRevisions: sending?.typedOver ?? [] }),
              },
            });
            const current = draft();
            if (result._tag === "Failure" && current !== null) {
              const next = afterFailedSave(
                current,
                Option.getOrNull(Cause.findErrorOption(result.cause)),
              );
              setDraft(next);
              // The last save of a closed tab: nothing on screen asks which text to keep.
              if (
                next.state === "changed" &&
                current.state !== "changed" &&
                !heldFiles.has(fileKey)
              ) {
                const open = view?.onOpenFile;
                noticeDoor.add({
                  type: "warning",
                  title: `${relativePath} changed on the Mate`,
                  description: "What you typed is kept and not saved. Open it to choose.",
                  actionProps: { children: "Open it", onClick: () => open?.(relativePath) },
                });
              }
            }
            return result;
          },
          // Called only once mate-write-file has verified its later owner read-back.
          onConfirmed: (confirmedContents) => setDraft(savedDraft(draft(), confirmedContents)),
          isDraft: (contents) => writableDraft(draft(), view?.gone ?? false, contents),
        });
        coordinatorRef.current = coordinator;
        return () => {
          window.removeEventListener("beforeunload", flush);
          coordinatorRef.current = null;
          const held = (heldFiles.get(fileKey) ?? 1) - 1;
          if (held > 0) heldFiles.set(fileKey, held);
          else heldFiles.delete(fileKey);
          coordinator.dispose();
        };
      },
    };
  }, [cwd, environmentId, onPendingChange, relativePath, writeFile]);

  // Read when a save is due, the editor's close included, so it is always the latest answer.
  useLayoutEffect(() => {
    session.show({ gone, shown, onOpenFile });
  }, [session, gone, shown, onOpenFile]);
  // StrictMode replays effect setup. Retired file sessions stay inert, while the
  // replay gets a fresh coordinator instead of reusing a disposed one.
  useEffect(session.setup, [session]);
  return session;
}
