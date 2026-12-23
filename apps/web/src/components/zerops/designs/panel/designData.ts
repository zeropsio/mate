/**
 * Where the panel reads a Mate's designs and writes a new one: the Mate's data layer
 * (`useDesigns`, `useDesign`, `useDesignHands`), in the shapes the panel and the canvas take.
 */
import { useAtomValue } from "@effect/atom-react";
import { mateDesignsAtom } from "@t3tools/client-runtime/data";
import { designListView, type DesignListView } from "@t3tools/client-runtime/zerops/designList";
import type { DesignCarried, DesignList, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { MANIFEST_FILE, neighbourPath, readManifest } from "@t3tools/shared/design/format";
import { useCallback, useMemo } from "react";

import {
  useDesign,
  useDesignHands,
  useDesigns,
  useDesignsFiles,
  useDesignWriter,
} from "~/zerops/designs/useDesign";
import { useMateReach } from "~/zerops/useMateReadOnly";

import type { DesignEdit, DesignLibrary, DesignSource, DesignWriteAnswer } from "../source";
import { designMentions, type DesignMention } from "./designMentions";

export function useDesignList(environmentId: EnvironmentId): DesignListView {
  const read = useDesigns(environmentId);
  return useMemo(() => designListView(read), [read]);
}

/** A design's files as they stand, read where a person sees its names; empty while they are read. */
export function useDesignFiles(
  environmentId: EnvironmentId,
  path: string | null,
): DesignSource["files"] {
  return useDesign(environmentId, path).files;
}

/**
 * What the composer's `@` offers of the Mate's designs for what is typed after it (`designMentions`);
 * `query` null while no `@` is open, which reads nothing.
 */
export function useDesignMentions(
  environmentId: EnvironmentId,
  query: string | null,
): { readonly mentions: ReadonlyArray<DesignMention>; readonly guide: string | null } {
  const list = useDesignList(environmentId);
  const designs = query === null || list.state !== "known" ? NO_DESIGNS : list.designs;
  const paths = useMemo(() => designs.map((design) => design.path), [designs]);
  const read = useDesignsFiles(environmentId, paths);
  const mentions = useMemo(() => {
    if (query === null) return NO_MENTIONS;
    return designMentions(
      designs.map((design, index) => ({
        path: design.path,
        name: design.name,
        files: read[index]?.files ?? NO_FILES,
      })),
      query,
    );
  }, [designs, query, read]);
  return { mentions, guide: list.state === "known" ? list.guide : null };
}

const NO_DESIGNS: ReadonlyArray<DesignList["designs"][number]> = [];
const NO_MENTIONS: ReadonlyArray<DesignMention> = [];
const NO_FILES: DesignSource["files"] = new Map();

export function useDesignSource(
  environmentId: EnvironmentId,
  path: string | null,
  thread?: ThreadId,
  /** The folder the conversation's code is in: the app the design reads beside it. */
  codeFolder: string | null = null,
): DesignSource | null {
  const read = useDesign(environmentId, path, thread, codeFolder);
  const hands = useDesignHands(environmentId, path);
  const mayEdit = useMateReach(environmentId).work;
  // The library its design.json names is read beside it, as it stands.
  const manifestText = read.files.get(MANIFEST_FILE)?.text ?? null;
  const libraryName = useMemo(() => readManifest(manifestText).library, [manifestText]);
  const libraryPath =
    path === null || libraryName === null ? null : neighbourPath(path, libraryName);
  const libraryRead = useDesign(environmentId, libraryPath === path ? null : libraryPath);
  const library = useMemo(
    (): DesignLibrary | null =>
      libraryName === null || libraryPath === null || libraryPath === path
        ? null
        : {
            name: libraryName,
            path: libraryPath,
            state: libraryRead.state,
            files: libraryRead.files,
            assets: libraryRead.assets,
          },
    [libraryName, libraryPath, libraryRead.assets, libraryRead.files, libraryRead.state, path],
  );
  return useMemo(
    () => (path === null ? null : { ...read, path, mayEdit, hands, library }),
    [hands, library, mayEdit, path, read],
  );
}

const NOT_CONNECTED: DesignWriteAnswer = {
  kind: "failed",
  message: "The Mate is not connected, so nothing was written.",
};

/** Writes a new design's first files into its folder, which nothing reads yet. */
export function useWriteDesign(
  environmentId: EnvironmentId,
  thread: ThreadId,
): (path: string, edits: ReadonlyArray<DesignEdit>) => Promise<DesignWriteAnswer> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path, edits) =>
      host === null
        ? Promise.resolve(NOT_CONNECTED)
        : host.write({ environmentId, path }, edits, writer, thread),
    [environmentId, host, thread, writer],
  );
}

/** Moves a design found outside the project into it; answers its path there, or fails with why. */
export function useMoveDesign(environmentId: EnvironmentId): (path: string) => Promise<string> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path) =>
      host === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was moved."))
        : host.move({ environmentId, path }, writer),
    [environmentId, host, writer],
  );
}

/**
 * The presses that take a design of the project further: into the merged code, or its newest save
 * into the Draft it goes with. Each fails with why it could not.
 */
export function useCarryDesign(environmentId: EnvironmentId): {
  readonly merge: (path: string) => Promise<DesignCarried>;
  readonly addToDraft: (path: string) => Promise<DesignCarried>;
} {
  const host = useAtomValue(mateDesignsAtom);
  return useMemo(() => {
    const away = () => Promise.reject(new Error("The Mate is not connected, so nothing was done."));
    return {
      merge: (path) => (host === null ? away() : host.merge({ environmentId, path })),
      addToDraft: (path) => (host === null ? away() : host.addToDraft({ environmentId, path })),
    };
  }, [environmentId, host]);
}
