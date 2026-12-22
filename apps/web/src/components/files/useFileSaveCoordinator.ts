import type { EnvironmentId } from "@t3tools/contracts";
import { createRef, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { projectEnvironment } from "~/state/projects";
import { useMateCommand } from "~/zerops/accountEnvironments";

import { FileSaveCoordinator } from "./fileSaveCoordinator";
import { confirmProjectFileQueryData, getProjectFileDraft } from "./projectFilesQueryState";

const FILE_SAVE_DEBOUNCE_MS = 500;

interface FileSaveOptions {
  environmentId: EnvironmentId;
  cwd: string;
  relativePath: string;
  /** The Mate says the path no longer holds the text file (`useProjectFileQuery`'s `isGone`). */
  gone: boolean;
  onPendingChange: (relativePath: string, pending: boolean) => void;
}

/**
 * Whether a save may write `contents`: they are still the file's draft, the newest any surface on
 * it typed, and the Mate has not said the file is gone or no longer text. A draft over such a file
 * stays on screen and is never written.
 */
export function writableDraft(draft: string | null, gone: boolean, contents: string): boolean {
  return !gone && draft === contents;
}

export function useFileSaveCoordinator({
  environmentId,
  cwd,
  relativePath,
  gone,
  onPendingChange,
}: FileSaveOptions): Pick<FileSaveCoordinator, "change"> & {
  /** The file's draft: the newest contents any surface on it typed and has not yet written. */
  readonly draftContents: () => string | null;
} {
  // A save holds its Mate connected until it lands, the editor closed or not.
  const writeFile = useMateCommand(projectEnvironment.writeFile);
  // Read when a save is due, the editor's close included, so it is always the latest answer.
  const goneRef = useRef(gone);
  useLayoutEffect(() => {
    goneRef.current = gone;
  }, [gone]);
  const session = useMemo(() => {
    const coordinatorRef = createRef<FileSaveCoordinator>();
    const draftContents = () =>
      getProjectFileDraft(environmentId, cwd, relativePath)?.contents ?? null;
    return {
      change: (contents: string) => coordinatorRef.current?.change(contents),
      draftContents,
      setup: () => {
        const flush = () => coordinator.flush();
        const coordinator = new FileSaveCoordinator({
          debounceMs: FILE_SAVE_DEBOUNCE_MS,
          onPendingChange: (pending) => {
            // A quit within the pause still sends the draft; nothing waits for the unload otherwise.
            if (pending) window.addEventListener("beforeunload", flush);
            else window.removeEventListener("beforeunload", flush);
            onPendingChange(relativePath, pending);
          },
          persist: (nextContents) =>
            writeFile({
              environmentId,
              input: { cwd, relativePath, contents: nextContents },
            }),
          onConfirmed: (confirmedContents) => {
            confirmProjectFileQueryData(environmentId, cwd, relativePath, confirmedContents);
          },
          isDraft: (contents) => writableDraft(draftContents(), goneRef.current, contents),
        });
        coordinatorRef.current = coordinator;
        return () => {
          window.removeEventListener("beforeunload", flush);
          coordinatorRef.current = null;
          coordinator.dispose();
        };
      },
    };
  }, [cwd, environmentId, onPendingChange, relativePath, writeFile]);

  // StrictMode replays effect setup. Retired file sessions stay inert, while the
  // replay gets a fresh coordinator instead of reusing a disposed one.
  useEffect(session.setup, [session]);
  return session;
}
