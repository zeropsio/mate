/**
 * A design as a commit holds it, for a change's review to draw its screens before and after: the
 * screens asked for, its theme, its components and its pictures and fonts, read through HQ's Git
 * browser (each file at most
 * what the browser reads, 1 MiB) only while the review shows them.
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { useEffect, useMemo, useState } from "react";

import { useGitBrowseReads } from "../useGitBrowse";

export interface DesignAtRevision {
  /** Still reading any of it. */
  readonly reading: boolean;
  /** Its files as the commit holds them, by their name in the design; one it lacks is absent. */
  readonly files: ReadonlyMap<string, DesignText>;
  /**
   * Its pictures and fonts (`assets/…`) as addresses a screen's sandboxed frame loads: their bytes
   * inline (`data:`), since the frame has no origin to load the page's own addresses from.
   */
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
}

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();
/** At most this many of a design's pictures and fonts are read for one side of a review. */
const ASSETS_READ = 24;

/** A file's bytes as a `data:` address. */
const dataUrlOf = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Unreadable file.")));
    reader.readAsDataURL(blob);
  });

export function useDesignAtRevision(
  at: {
    readonly appId: string;
    readonly repo: string;
    /** The commit; null where the change has none on that side (a new design). */
    readonly sha: string | null;
    /** The design's folder in the repository: `design/checkout`. */
    readonly folder: string;
    readonly screens: ReadonlyArray<string>;
  },
  wanted: boolean,
): DesignAtRevision {
  const { appId, repo, sha, folder } = at;
  const parts = useGitBrowseReads(
    sha === null || !wanted
      ? []
      : [{ appId, repo, read: "tree" as const, params: { sha, path: `${folder}/parts` } }],
    true,
  );
  const partsView = parts.views[0];
  const assetsTree = useGitBrowseReads(
    sha === null || !wanted
      ? []
      : [{ appId, repo, read: "tree" as const, params: { sha, path: `${folder}/assets` } }],
    true,
  );
  const assetsView = assetsTree.views[0];
  const assetFiles = useMemo(
    () =>
      assetsView?.state === "known"
        ? assetsView.answer.entries
            .filter((entry) => entry.type === "file")
            .slice(0, ASSETS_READ)
            .map((entry) => `assets/${entry.name}`)
        : [],
    [assetsView],
  );
  const raws = useGitBrowseReads(
    sha === null || !wanted
      ? []
      : assetFiles.map((file) => ({
          appId,
          repo,
          read: "raw" as const,
          params: { sha, path: `${folder}/${file}` },
        })),
    true,
  );
  const [assets, setAssets] = useState(NO_ASSETS);
  useEffect(() => {
    const read = assetFiles.flatMap((file, index) => {
      const view = raws.views[index];
      return view?.state === "known" && view.answer instanceof Blob
        ? [{ file, blob: view.answer }]
        : [];
    });
    if (read.length === 0) return;
    let current = true;
    void Promise.all(
      read.map(async ({ file, blob }) => [file, { url: await dataUrlOf(blob) }] as const),
    ).then(
      (entries) => {
        if (current) setAssets(new Map(entries));
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [assetFiles, raws.views]);
  const partFiles = useMemo(
    () =>
      partsView?.state === "known"
        ? partsView.answer.entries.flatMap((entry) => {
            const file = `parts/${entry.name}`;
            return entry.type === "file" && designFileKind(file) === "part" ? [file] : [];
          })
        : [],
    [partsView],
  );
  const partsRead =
    sha === null || !wanted || (partsView !== undefined && partsView.state !== "unread");
  const names = useMemo(() => [...at.screens, THEME_FILE, ...partFiles], [at.screens, partFiles]);
  const blobs = useGitBrowseReads(
    sha === null || !wanted || !partsRead
      ? []
      : names.map((file) => ({
          appId,
          repo,
          read: "blob" as const,
          params: { sha, path: `${folder}/${file}` },
        })),
    true,
  );
  return useMemo(() => {
    if (sha === null) return { reading: false, files: NO_FILES, assets: NO_ASSETS };
    const files = new Map<string, DesignText>();
    let reading = !partsRead;
    names.forEach((file, index) => {
      const view = blobs.views[index];
      if (view === undefined || view.state === "unread") reading = true;
      else if (view.state === "known" && view.answer.content !== null)
        files.set(file, { file, revision: view.answer.blobSha, text: view.answer.content });
    });
    return { reading, files, assets };
  }, [assets, blobs.views, names, partsRead, sha]);
}
