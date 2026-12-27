/**
 * The project's designs as HQ holds them, while the Mate's own list is not whole: each design's own
 * branch of the setup repository (`design/<name>`, its folder `design/<name>`), else main's folder
 * of that name once its branch went in with a merge. The list is HQ's one `designs` read; a design
 * is read through HQ's Git browser as the review reads one at a commit. Read only while a view shows
 * them and the person may open this Mate's designs.
 */
import type { DesignSummary } from "@t3tools/contracts";
import {
  DESIGNS_FOLDER,
  MANIFEST_FILE,
  PROJECT_HOME,
  projectDesignPath,
  designFileKind,
  folderInWords,
  readManifest,
} from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import type { SavedDesignList } from "@t3tools/client-runtime/zerops/designList";
import type { GitDesign } from "@t3tools/shared/hqGitBrowse/designs";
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

/** One design the project holds: the commit it is read at, and when that was made. */
interface SavedPlace {
  readonly sha: string;
  /** ISO time of its last save that drew; null where none did or only main holds it. */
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

/** The project's designs as HQ holds them, in one read while `wanted`. */
type SavedRead =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly designs: ReadonlyArray<GitDesign> }
  | { readonly state: "failed"; readonly words: string };

function useSavedRead(appId: string | null, wanted: boolean): SavedRead {
  const view = useGitBrowseReads(
    wanted && appId !== null
      ? [{ appId, repo: RECIPE_REPO, read: "designs" as const, params: {} }]
      : [],
    true,
  ).views[0];
  return useMemo((): SavedRead => {
    if (view === undefined || view.state === "unread") return { state: "reading" };
    if (view.state === "known") return { state: "known", designs: view.answer.designs };
    if (view.state === "withheld") return { state: "reading" };
    return { state: "failed", words: view.words };
  }, [view]);
}

/** Where the project holds its designs: each one's own branch, else main, each design once. */
export function useSavedPlaces(appId: string | null, wanted: boolean): SavedPlaces {
  const read = useSavedRead(appId, wanted);
  return useMemo((): SavedPlaces => {
    if (read.state !== "known") return read;
    return {
      state: "known",
      places: new Map(read.designs.map(({ name, sha, at }) => [name, { sha, at }])),
    };
  }, [read]);
}

/**
 * A design as the way in lists it, from what HQ holds of it: as the Mate reads its folder, a folder
 * with neither a screen nor a design.json is none.
 */
export const savedSummaryOf = (design: GitDesign): DesignSummary | null => {
  const screens = design.files.filter((file) => designFileKind(file) === "screen").length;
  if (screens === 0 && !design.files.includes(MANIFEST_FILE)) return null;
  const read = readManifest(design.manifest);
  return {
    path: projectDesignPath(design.name),
    name: read.name ?? folderInWords(design.name),
    screens,
    changedAt: design.at,
    saved: { _tag: "saved", at: design.at, by: design.by },
    ...(read.isLibrary ? { isLibrary: true as const } : {}),
    ...(read.isStyle ? { isStyle: true as const } : {}),
  };
};

/** The project's designs as the way in lists them, all at once. */
export function useSavedList(appId: string | null, wanted: boolean): SavedDesignList {
  const read = useSavedRead(appId, wanted);
  return useMemo((): SavedDesignList => {
    if (read.state !== "known") return read;
    return { state: "known", designs: read.designs.flatMap((one) => savedSummaryOf(one) ?? []) };
  }, [read]);
}

/** One design as the project holds it; `none` where it holds no such design. */
export type SavedDesign =
  | { readonly state: "reading" }
  | {
      readonly state: "known";
      readonly files: ReadonlyMap<string, DesignText>;
      readonly assets: ReadonlyMap<string, DesignAssetEntry>;
      /** Read for one page (`one`): the page it chose, null for a design with none. */
      readonly page?: string | null;
    }
  | { readonly state: "none" }
  | { readonly state: "failed"; readonly words: string };

const READING: SavedDesign = { state: "reading" };
const NO_VIEWS: ReadonlyArray<never> = [];
const NO_PAGES: ReadonlyArray<string> = [];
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
 * revisions its Mate gives them, its pictures and fonts inline. `one`: one page of it, read at
 * `commit` where HQ already said it (`projectDesigns`), so the project's list is not read: its
 * theme, manifest and parts, the pages `choose` asks for from the names and texts read so far,
 * and the pictures and fonts named by the page it chooses and by what is not a page. Known once it
 * has chosen and read that page (`page`, null for a design with none).
 */
export function useSavedDesign(
  appId: string | null,
  path: string | null,
  wanted: boolean,
  one?: {
    readonly commit: string;
    readonly choose: (
      names: ReadonlyArray<string>,
      read: ReadonlyMap<string, DesignText>,
    ) => { readonly read: ReadonlyArray<string>; readonly page: string | null | undefined };
  },
): SavedDesign {
  const commit = one?.commit;
  const choose = one?.choose;
  const name = path === null ? null : savedDesignName(path);
  const places = useSavedPlaces(appId, wanted && name !== null && commit === undefined);
  const place = places.state === "known" && name !== null ? places.places.get(name) : undefined;
  const root = name === null ? "" : `${DESIGNS_FOLDER}/${name}`;
  const sha = !wanted ? null : (commit ?? place?.sha ?? null);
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
  // One page's: the pages it asked for so far, by what was read before.
  const [asked, setAsked] = useState<{
    readonly at: string;
    readonly pages: ReadonlyArray<string>;
  }>({ at: "", pages: [] });
  const askedPages = asked.at === at ? asked.pages : NO_PAGES;
  const texts = useMemo(
    () =>
      found.files.filter(
        ({ file }) =>
          TEXT_EXTENSIONS.has(extensionOf(file)) &&
          (choose === undefined || designFileKind(file) !== "screen" || askedPages.includes(file)),
      ),
    [askedPages, choose, found.files],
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
  // One page's: what is read so far chooses the page, and asks for what it still needs.
  const chosen = useMemo(() => {
    if (choose === undefined) return null;
    const textsIn =
      !grows &&
      trees.length === folders.length &&
      trees.every((view) => view.state !== "unread") &&
      textViews.length === texts.length &&
      textViews.every((view) => view.state !== "unread");
    if (!textsIn) return { read: [], page: undefined, texts: [] };
    const read = new Map<string, DesignText>();
    texts.forEach(({ file }, index) => {
      const view = textViews[index];
      if (view?.state === "known" && view.answer.content !== null)
        read.set(file, { file, revision: "", text: view.answer.content });
    });
    const choice = choose(
      found.files.map(({ file }) => file),
      read,
    );
    // The pictures and fonts its page and what is not a page name.
    const naming = [...read.values()].flatMap(({ file, text }) =>
      file === choice.page || designFileKind(file) !== "screen" ? [text] : [],
    );
    return { ...choice, texts: naming };
  }, [choose, folders.length, found.files, grows, textViews, texts, trees]);
  const more = chosen?.read.filter((file) => !askedPages.includes(file)) ?? NO_PAGES;
  useEffect(() => {
    if (more.length > 0) setAsked({ at, pages: [...askedPages, ...more] });
  }, [askedPages, at, more]);
  const chosenPage = chosen?.page;
  const named = chosen === null ? null : chosenPage === undefined ? [] : chosen.texts;
  const pictures = useMemo(
    () =>
      found.files.filter(
        ({ file }) =>
          ASSET_TYPES[extensionOf(file)] !== undefined &&
          (named === null || named.some((text) => text.includes(file))),
      ),
    [found.files, named],
  );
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
    longViews.length === long.length &&
    longViews.every((view) => view.state !== "unread");
  // Its pages are shown once their texts are read; its pictures follow, all at once, so a page is
  // drawn at most twice.
  const picturesIn =
    pictureViews.length === pictures.length &&
    pictureViews.every((view) => view.state !== "unread");
  const pictureAnswers = picturesIn ? pictureViews : NO_VIEWS;
  const [made, setMade] = useState<{ readonly at: string; readonly design: SavedDesign } | null>(
    null,
  );
  useEffect(() => {
    // One page is drawn once, chosen and with its pictures: a picture of it is kept by its commit.
    if (!settled || (choose !== undefined && (chosenPage === undefined || !picturesIn))) return;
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
          const view = pictureAnswers[index];
          if (view?.state !== "known" || !(view.answer instanceof Blob)) return;
          assets.set(file, {
            revision,
            url: await dataUrlOf(view.answer, ASSET_TYPES[extensionOf(file)]!),
          });
        }),
      );
      if (current)
        setMade({
          at,
          design: {
            state: "known",
            files,
            assets,
            ...(chosenPage === undefined ? {} : { page: chosenPage }),
          },
        });
    };
    void read();
    return () => {
      current = false;
    };
  }, [
    settled,
    choose,
    chosenPage,
    picturesIn,
    at,
    texts,
    pictures,
    textViews,
    pictureAnswers,
    long,
    longViews,
  ]);
  if (name === null) return NONE;
  if (commit === undefined) {
    if (places.state === "failed") return { state: "failed", words: places.words };
    if (places.state === "reading") return READING;
    if (place === undefined) return NONE;
  }
  if (trees[0]?.state === "refused") return NONE;
  if (trees[0]?.state === "failed") return { state: "failed", words: trees[0].words };
  return made?.at === at ? made.design : READING;
}
