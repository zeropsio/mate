/**
 * Files shared to the app from another one (a photo from Photos): they wait for the person to say
 * which Mate gets them (the jump box asks), then for that Mate's composer to take them. Nothing is
 * sent: they land in the message, as files dropped on the conversation do.
 */
import { useAtomValue } from "@effect/atom-react";
import type { SharedFile } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect } from "react";
import { create } from "zustand";

import { noticeDoor } from "./lib/notices";
import { shell } from "./shell";
import { mateRowsAtom } from "./state/zerops";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";
import { menuTreeStateAtom } from "./zerops/menuRows";
import { useZeropsSessionOptional } from "./zerops/sessionContext";

interface SharedFilesState {
  /** Shared, and no Mate chosen yet. */
  readonly waiting: ReadonlyArray<File> | null;
  /** Chosen for a Mate, by its project, until its conversation's composer takes them. */
  readonly given: ReadonlyArray<{
    readonly projectId: string;
    readonly files: ReadonlyArray<File>;
  }>;
  /** How many times a composer took them: what stands open over it folds (`useFoldsForFiles`). */
  readonly landed: number;
}

const NONE: SharedFilesState = { waiting: null, given: [], landed: 0 };

export const useSharedFiles = create<SharedFilesState>(() => NONE);

onAccountLifetimeClose(() => useSharedFiles.setState(NONE));

const fileOf = ({ name, type, base64 }: SharedFile): File =>
  new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], name, { type });

/** Says which files could not be read; after the question about the others, whose Mates it would cover. */
function sayUnread(unread: ReadonlyArray<SharedFile>): void {
  const say = () =>
    noticeDoor.add({
      type: "error",
      title: `Couldn't read ${unread.length === 1 ? unread[0]?.name : `${unread.length} files`}`,
      description: "Try sharing again.",
      timeout: 0,
      data: { hideCopyButton: true },
    });
  if (!filesWait()) {
    say();
    return;
  }
  const stop = useSharedFiles.subscribe(({ waiting }) => {
    if (waiting !== null) return;
    stop();
    say();
  });
}

/** Takes what was shared, now and whenever more is, until the returned stop. */
function watchSharedFiles(): () => void {
  const { takeShared, onShared } = shell();
  if (takeShared === undefined) return () => {};
  const take = async () => {
    const shared = await takeShared();
    const unread = shared.filter(({ unreadable }) => unreadable);
    const files = shared.filter(({ unreadable }) => !unreadable).map(fileOf);
    if (files.length > 0)
      useSharedFiles.setState(({ waiting }) => ({ waiting: [...(waiting ?? []), ...files] }));
    if (unread.length > 0) sayUnread(unread);
  };
  void take();
  return onShared?.(() => void take()) ?? (() => {});
}

/**
 * Whether the Mates to ask about can be listed: HQ has said which there are, if any, and Zerops
 * what each one is doing. Asked sooner, the list turns over under the finger that picks.
 */
const matesListAtom = Atom.make((get): boolean => {
  const said = get(menuTreeStateAtom);
  return (
    said === "refused" ||
    (said === "known" && !["unread", "reading"].includes(get(mateRowsAtom).state))
  );
}).pipe(Atom.withLabel("web:shared-files:mates-list"));

/**
 * Whether shared files wait for a signed-in person to say which Mate gets them: `soon` until the
 * Mates can be listed.
 */
export function useFilesAskForMate(): "no" | "soon" | "now" {
  useEffect(watchSharedFiles, []);
  const waiting = useSharedFiles((files) => files.waiting !== null);
  const listed = useAtomValue(matesListAtom);
  const signedIn = useZeropsSessionOptional()?.status === "signed-in";
  return !waiting || !signedIn ? "no" : listed ? "now" : "soon";
}

/** Read as it is now, where the drawn answer may be a frame old. */
export const filesWait = (): boolean => useSharedFiles.getState().waiting !== null;

export function dropWaitingFiles(): void {
  useSharedFiles.setState({ waiting: null });
}

/** The waiting files are this Mate's: its conversation's composer takes them (`useGivenFiles`). */
export function giveWaitingFiles(projectId: string): void {
  useSharedFiles.setState(({ waiting, given }) => ({
    waiting: null,
    given: waiting === null ? given : [...given, { projectId, files: waiting }],
  }));
}

/** What waits for this Mate's composer, handed over once. */
export function takeGivenFiles(projectId: string): ReadonlyArray<File> {
  const { given, landed } = useSharedFiles.getState();
  useSharedFiles.setState({
    given: given.filter((one) => one.projectId !== projectId),
    landed: landed + 1,
  });
  return given.flatMap((one) => (one.projectId === projectId ? one.files : []));
}

/** The shared files in words: "the photo", "3 photos", "notes.pdf", "2 files". */
export function sharedFilesWords(files: ReadonlyArray<Pick<File, "name" | "type">>): string {
  const photos = files.every((file) => file.type.startsWith("image/"));
  if (files.length === 1) return photos ? "the photo" : (files[0]?.name ?? "the file");
  return `${files.length} ${photos ? "photos" : "files"}`;
}
