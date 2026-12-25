/**
 * The project's designs as HQ holds them, for a Mate that is away: each design's own branch of the
 * setup repository (`design/<name>`, its folder `design/<name>`), else main's folder of that name
 * once its branch went in with a merge. Read through HQ's Git browser, as the review reads a
 * design at a commit, only while a view shows them and the person may open this Mate's designs.
 * The Mate's own read takes over the moment it answers.
 */
import type { DesignSummary } from "@t3tools/contracts";
import {
  DESIGNS_FOLDER,
  MANIFEST_FILE,
  PROJECT_HOME,
  folderInWords,
  readManifest,
} from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import type { GitTree } from "@t3tools/shared/hqGitBrowse/tree";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { useEffect, useMemo, useState } from "react";

import { useGitBrowseReads } from "../useGitBrowse";
import type { DesignAssetEntry } from "./useDesign";

/** The folder a project design stands in on its Mate: `app-designs/design/<name>`. */
const PROJECT_DESIGNS = `${PROJECT_HOME}/${DESIGNS_FOLDER}/`;

/** The project's design a Mate's path names, by its name; null for a design outside the project. */
export const savedDesignName = (path: string): string | null => {
  if (!path.startsWith(PROJECT_DESIGNS)) return null;
  const name = path.slice(PROJECT_DESIGNS.length);
  return name === "" || name.includes("/") ? null : name;
};

/** Where a design stands on every Mate of the project. */
export const savedDesignPath = (name: string): string => `${PROJECT_DESIGNS}${name}`;

/** One design the project holds: the commit it is read at, and when that was made. */
interface SavedPlace {
  readonly sha: string;
  /** ISO time of its own branch's last save; null where only main holds it. */
  readonly at: string | null;
}

export type SavedPlaces =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly places: ReadonlyMap<string, SavedPlace> }
  | { readonly state: "failed"; readonly words: string };

/** As the Mate's server reads them (`designFiles.ts`): texts the canvas edits, assets it loads. */
const TEXT_EXTENSIONS = new Set(["html", "css", "json", "js", "md", "txt", "glsl"]);
const ASSET_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  woff: "font/woff",
  otf: "font/otf",
  ttf: "font/ttf",
};
/** How deep a design's own folders go, and how many files it is read with: the Mate's bounds. */
const FOLDER_DEPTH = 3;
const FILE_COUNT = 400;

const extensionOf = (file: string): string => {
  const base = file.slice(file.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot + 1).toLowerCase();
};

const BRANCHES = `${DESIGNS_FOLDER}/`;

/**
 * Where the project holds its designs: each one's own branch, then main's folders for those whose
 * branch is gone, each design once. Read while `wanted`.
 */
export function useSavedPlaces(appId: string | null, wanted: boolean): SavedPlaces {
  const asks = wanted && appId !== null;
  const refs = useGitBrowseReads(
    asks
      ? [
          {
            appId,
            repo: RECIPE_REPO,
            read: "refs" as const,
            params: { kind: "branch" as const, q: BRANCHES, limit: 100 },
          },
          // Main comes first of whatever a filter finds: one row is it, where it stands.
          {
            appId,
            repo: RECIPE_REPO,
            read: "refs" as const,
            params: { kind: "branch" as const, q: "main", limit: 1 },
          },
        ]
      : [],
    true,
  );
  const [branches, mainRefs] = refs.views;
  const main =
    mainRefs?.state === "known"
      ? (mainRefs.answer.items.find((item) => item.name === "main") ?? null)
      : undefined;
  const mainTree = useGitBrowseReads(
    asks && main != null
      ? [
          {
            appId,
            repo: RECIPE_REPO,
            read: "tree" as const,
            params: { sha: main.sha, path: "design" },
          },
        ]
      : [],
    true,
  ).views[0];
  return useMemo((): SavedPlaces => {
    if (!asks) return { state: "reading" };
    if (branches?.state === "failed" || branches?.state === "refused")
      return { state: "failed", words: branches.words };
    if (mainRefs?.state === "failed" || mainRefs?.state === "refused")
      return { state: "failed", words: mainRefs.words };
    if (branches?.state !== "known" || main === undefined) return { state: "reading" };
    // A project without a design folder on main yet, or no main at all, holds none there.
    const onMain =
      main === null || mainTree?.state === "refused"
        ? []
        : mainTree?.state === "known"
          ? mainTree.answer.entries.filter((entry) => entry.type === "folder")
          : null;
    if (onMain === null) {
      if (mainTree?.state === "failed") return { state: "failed", words: mainTree.words };
      return { state: "reading" };
    }
    const places = new Map<string, SavedPlace>();
    for (const item of branches.answer.items) {
      if (!item.name.startsWith(BRANCHES)) continue;
      const name = item.name.slice(BRANCHES.length);
      if (name === "" || name.includes("/")) continue;
      places.set(name, { sha: item.sha, at: item.committedAt ?? null });
    }
    for (const folder of onMain)
      if (main !== null && !places.has(folder.name))
        places.set(folder.name, { sha: main.sha, at: null });
    return { state: "known", places };
  }, [asks, branches, main, mainRefs, mainTree]);
}

/** The project's designs as the way in lists them, by what each one's design.json says. */
export type SavedList =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly designs: ReadonlyArray<DesignSummary> }
  | { readonly state: "failed"; readonly words: string };

export function useSavedList(appId: string | null, wanted: boolean): SavedList {
  const places = useSavedPlaces(appId, wanted);
  const listed = useMemo(
    () =>
      places.state === "known"
        ? [...places.places].toSorted(([, one], [, two]) =>
            (two.at ?? "").localeCompare(one.at ?? ""),
          )
        : [],
    [places],
  );
  const tops = useGitBrowseReads(
    appId === null
      ? []
      : listed.map(([name, place]) => ({
          appId,
          repo: RECIPE_REPO,
          read: "tree" as const,
          params: { sha: place.sha, path: `${DESIGNS_FOLDER}/${name}` },
        })),
    true,
  ).views;
  // A design from before its folder named itself has no manifest, and none is asked for.
  const manifested = useMemo(
    () =>
      listed.filter((_, index) => {
        const top = tops[index];
        return (
          top?.state === "known" &&
          top.answer.entries.some((entry) => entry.type === "file" && entry.name === MANIFEST_FILE)
        );
      }),
    [listed, tops],
  );
  const manifests = useGitBrowseReads(
    appId === null
      ? []
      : manifested.map(([name, place]) => ({
          appId,
          repo: RECIPE_REPO,
          read: "blob" as const,
          params: { sha: place.sha, path: `${DESIGNS_FOLDER}/${name}/${MANIFEST_FILE}` },
        })),
    true,
  ).views;
  return useMemo((): SavedList => {
    if (places.state !== "known") return places;
    const designs: DesignSummary[] = [];
    for (const [index, one] of listed.entries()) {
      const [name, place] = one;
      const top = tops[index];
      if (top === undefined || top.state === "unread") return { state: "reading" };
      const at = manifested.indexOf(one);
      const manifest = at < 0 ? null : manifests[at];
      if (manifest === undefined || manifest?.state === "unread") return { state: "reading" };
      const read = readManifest(manifest?.state === "known" ? manifest.answer.content : null);
      const screens =
        top.state === "known"
          ? top.answer.entries.filter(
              (entry) => entry.type === "file" && entry.name.endsWith(".html"),
            ).length
          : 0;
      designs.push({
        path: savedDesignPath(name),
        name: read.name ?? folderInWords(name),
        screens,
        changedAt: place.at,
        saved: { _tag: "saved", at: place.at, by: [] },
        ...(read.isLibrary ? { isLibrary: true as const } : {}),
        ...(read.isStyle ? { isStyle: true as const } : {}),
      });
    }
    return { state: "known", designs };
  }, [listed, manifested, manifests, places, tops]);
}

/** One design as the project holds it; `none` where it holds no such design. */
export type SavedDesign =
  | { readonly state: "reading" }
  | {
      readonly state: "known";
      readonly files: ReadonlyMap<string, DesignText>;
      readonly assets: ReadonlyMap<string, DesignAssetEntry>;
    }
  | { readonly state: "none" }
  | { readonly state: "failed"; readonly words: string };

const READING: SavedDesign = { state: "reading" };
const NONE: SavedDesign = { state: "none" };

/** What one folder read found: its files and the folders under it, by their paths in the design. */
const entriesOf = (tree: GitTree, root: string) =>
  tree.entries.flatMap((entry) => {
    const file = entry.path.slice(root.length + 1);
    return file === "" ? [] : [{ file, type: entry.type, sha: entry.sha }];
  });

/** The words' digest as the Mate names a text (`revisionOf`): the same text, the same revision. */
const revisionOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 24);
};

/** A file's bytes as a `data:` address of its own type: a screen's frame has no origin to load from. */
const dataUrlOf = (blob: Blob, type: string) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Unreadable file.")));
    reader.readAsDataURL(new Blob([blob], { type }));
  });

/**
 * The design at a Mate's `path` as the project holds it, read while `wanted`: its texts with the
 * revisions its Mate gives them, its pictures and fonts inline.
 */
export function useSavedDesign(
  appId: string | null,
  path: string | null,
  wanted: boolean,
): SavedDesign {
  const name = path === null ? null : savedDesignName(path);
  const places = useSavedPlaces(appId, wanted && name !== null);
  const place = places.state === "known" && name !== null ? places.places.get(name) : undefined;
  const root = name === null ? "" : `${DESIGNS_FOLDER}/${name}`;
  const sha = place?.sha ?? null;
  // Its folders, read one level at a time down to the Mate's depth.
  const [walk, setWalk] = useState<{
    readonly at: string;
    readonly folders: ReadonlyArray<string>;
  }>({ at: "", folders: [] });
  const at = sha === null ? "" : `${sha}:${root}`;
  const folders = walk.at === at ? walk.folders : sha === null ? [] : [root];
  const trees = useGitBrowseReads(
    appId === null || sha === null
      ? []
      : folders.map((folder) => ({
          appId,
          repo: RECIPE_REPO,
          read: "tree" as const,
          params: { sha, path: folder },
        })),
    true,
  ).views;
  const found = useMemo(() => {
    const files: Array<{ readonly file: string; readonly sha: string }> = [];
    const under: string[] = [];
    trees.forEach((view) => {
      if (view.state !== "known") return;
      for (const entry of entriesOf(view.answer, root)) {
        if (entry.type === "folder") {
          if (entry.file.split("/").length <= FOLDER_DEPTH) under.push(`${root}/${entry.file}`);
        } else if (entry.type === "file") files.push({ file: entry.file, sha: entry.sha });
      }
    });
    return { files: files.slice(0, FILE_COUNT), under };
  }, [root, trees]);
  const allFolders = useMemo(
    () =>
      sha === null ? [] : [root, ...found.under.filter((folder) => !folders.includes(folder))],
    [folders, found.under, root, sha],
  );
  const grows = allFolders.some((folder) => !folders.includes(folder));
  useEffect(() => {
    if (grows)
      setWalk({ at, folders: [...folders, ...allFolders.filter((f) => !folders.includes(f))] });
  }, [allFolders, at, folders, grows]);
  const texts = useMemo(
    () => found.files.filter(({ file }) => TEXT_EXTENSIONS.has(extensionOf(file))),
    [found.files],
  );
  const pictures = useMemo(
    () => found.files.filter(({ file }) => ASSET_TYPES[extensionOf(file)] !== undefined),
    [found.files],
  );
  const textViews = useGitBrowseReads(
    appId === null || sha === null
      ? []
      : texts.map(({ file }) => ({
          appId,
          repo: RECIPE_REPO,
          read: "blob" as const,
          params: { sha, path: `${root}/${file}` },
        })),
    true,
  ).views;
  // A text past what the blob read holds (a page brought from the web) is read whole, up to 1 MiB.
  const long = useMemo(
    () =>
      texts.filter((_, index) => {
        const view = textViews[index];
        return view?.state === "known" && view.answer.truncated;
      }),
    [textViews, texts],
  );
  const longViews = useGitBrowseReads(
    appId === null || sha === null
      ? []
      : long.map(({ file }) => ({
          appId,
          repo: RECIPE_REPO,
          read: "raw" as const,
          params: { sha, path: `${root}/${file}` },
        })),
    true,
  ).views;
  const pictureViews = useGitBrowseReads(
    appId === null || sha === null
      ? []
      : pictures.map(({ file }) => ({
          appId,
          repo: RECIPE_REPO,
          read: "raw" as const,
          params: { sha, path: `${root}/${file}` },
        })),
    true,
  ).views;
  const settled =
    sha !== null &&
    !grows &&
    trees.length === folders.length &&
    trees.every((view) => view.state !== "unread") &&
    textViews.length === texts.length &&
    textViews.every((view) => view.state !== "unread") &&
    pictureViews.length === pictures.length &&
    pictureViews.every((view) => view.state !== "unread") &&
    longViews.length === long.length &&
    longViews.every((view) => view.state !== "unread");
  const [made, setMade] = useState<{ readonly at: string; readonly design: SavedDesign } | null>(
    null,
  );
  useEffect(() => {
    if (!settled) return;
    let current = true;
    const read = async () => {
      const files = new Map<string, DesignText>();
      const whole = new Map(
        long.flatMap(({ file }, index) => {
          const view = longViews[index];
          return view?.state === "known" && view.answer instanceof Blob
            ? [[file, view.answer] as const]
            : [];
        }),
      );
      await Promise.all(
        texts.map(async ({ file }, index) => {
          const view = textViews[index];
          if (view?.state !== "known" || view.answer.content === null) return;
          const blob = whole.get(file);
          if (view.answer.truncated && blob === undefined) return;
          const text = blob === undefined ? view.answer.content : await blob.text();
          files.set(file, { file, revision: await revisionOf(text), text });
        }),
      );
      const assets = new Map<string, DesignAssetEntry>();
      await Promise.all(
        pictures.map(async ({ file, sha: revision }, index) => {
          const view = pictureViews[index];
          if (view?.state !== "known" || !(view.answer instanceof Blob)) return;
          assets.set(file, {
            revision,
            url: await dataUrlOf(view.answer, ASSET_TYPES[extensionOf(file)]!),
          });
        }),
      );
      if (current) setMade({ at, design: { state: "known", files, assets } });
    };
    void read();
    return () => {
      current = false;
    };
  }, [settled, at, texts, pictures, textViews, pictureViews, long, longViews]);
  if (name === null) return NONE;
  if (places.state === "failed") return { state: "failed", words: places.words };
  if (places.state === "reading") return READING;
  if (place === undefined) return NONE;
  if (trees[0]?.state === "refused") return NONE;
  if (trees[0]?.state === "failed") return { state: "failed", words: trees[0].words };
  return made?.at === at ? made.design : READING;
}
