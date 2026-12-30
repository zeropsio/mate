/**
 * A Mate's designs for the side panel: the list, one design's files with the one way to write them,
 * and who is writing which screen now. Each is read while it is shown.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  mateDesignAtom,
  mateDesignWriting,
  type MateDesignWritingRead,
  mateDesignHands,
  designAppWrites,
  turnDesignFolders,
  mateDesignsAtom,
  mateDesignMaking,
  mateFeedAtom,
  shownHqMateIdentitiesAtom,
  type MateDesignWriteAnswer,
  type TurnDesignFolders,
  type MateDesignHand,
  type MateDesignRead,
  type MateFeedReading,
} from "@t3tools/client-runtime/data";
import { designPathOf } from "@t3tools/shared/design/format";
import type { ElementBox } from "@t3tools/shared/design/io/elementBoxes";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import { designListView } from "@t3tools/client-runtime/zerops/designList";
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import {
  ThreadId,
  type DesignAsset,
  type DesignAssetPut,
  type DesignFontsFound,
  type DesignFontTaken,
  type DesignBrought,
  type DesignPictured,
  type DesignBy,
  type DesignFileEdit,
  type DesignList,
  type DesignMaking,
  type DesignSummary,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import type { DesignAppWrites, DesignText } from "@t3tools/shared/design/model";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo } from "react";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useEnvironment } from "../../state/environments";
import { usePreparedConnection } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { workspaceHostAtom } from "../../state/workspace";
import { useAccountDataOptional, useProjection } from "../accountData";
import { useMateCommand, useMateOfEnvironment } from "../accountEnvironments";
import { useAccountOrgId } from "../accountData";
import { useStopConversation } from "../conversationStop";
import { useZeropsSessionOptional } from "../ZeropsSessionProvider";
import { useHqPersonNames, usePersonNames } from "../useZeropsMateOwners";
import { useEnvironmentProjectRef } from "../useZeropsFeeds";
import { drawnNames } from "./designRoom";
import { accountUnsentSteps } from "./unsentSteps";

const designLists = Atom.family((environmentId: string) =>
  mateFeedAtom({ family: "mateDesigns", environmentId, input: {} }),
);
const NO_LIST = Atom.make<MateFeedReading<DesignList>>({
  state: "unread",
  waitingFor: "mate-session",
});

/** The guide's address as the Mate's design list last said it, read once at a send; null while unread. */
export function designGuideNow(environmentId: EnvironmentId): string | null {
  const list = designListView(appAtomRegistry.get(designLists(environmentId)));
  return list.state === "known" ? list.guide : null;
}

/** The designs in the Mate's working copies, as a `Known` value; read while shown. */
export function useDesigns(environmentId: EnvironmentId | null): MateFeedReading<DesignList> {
  return useAtomValue(environmentId === null ? NO_LIST : designLists(environmentId));
}

const designsRead = Atom.family((id: string) => {
  const [environmentId, paths] = JSON.parse(id) as [string, ReadonlyArray<string>];
  return Atom.make((get) =>
    paths.map((path) => {
      const read = get(mateDesignAtom({ environmentId, path }));
      return { path, files: read.files, assets: read.assets, reading: read.state === "reading" };
    }),
  );
});

/**
 * Several of the Mate's designs at once (the composer's `@`, the style wall's own looks), each held
 * while observed, as `useDesign` holds one: their files and their pictures at the addresses a page
 * loads them from, as the canvas has them. Empty while a design is read (`reading`).
 */
export function useDesignsRead(
  environmentId: EnvironmentId | null,
  paths: ReadonlyArray<string>,
): ReadonlyArray<{
  readonly path: string;
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, DesignAssetEntry>;
  readonly reading: boolean;
}> {
  const reads = useAtomValue(designsRead(JSON.stringify([environmentId, paths])));
  const addresses = useDesignAssetUrls(environmentId);
  return useMemo(() => {
    let kept = keptAddresses.get(addresses);
    if (kept === undefined) {
      kept = new WeakMap();
      keptAddresses.set(addresses, kept);
    }
    return reads.map((read) => {
      let assets = kept.get(read.assets);
      if (assets === undefined) {
        assets = addresses([...read.assets.values()]);
        kept.set(read.assets, assets);
      }
      return { ...read, assets };
    });
  }, [addresses, reads]);
}

/**
 * A design's addresses, by where they load from: they stand while its pictures do, so a design read
 * beside it (the next one `@` reads) leaves its pictures as they are.
 */
const keptAddresses = new WeakMap<
  (assets: ReadonlyArray<DesignAsset>) => ReadonlyMap<string, DesignAssetEntry>,
  WeakMap<object, ReadonlyMap<string, DesignAssetEntry>>
>();

/** Where the Mate's design paths start (`app/design/checkout` is under it); null until read. */
export function useDesignRoot(environmentId: EnvironmentId | null): string | null {
  return useAtomValue(serverEnvironment.configValueAtom(environmentId))?.cwd ?? null;
}

/** A picture or font as the canvas loads it: its revision, and its address on the Mate. */
export interface DesignAssetEntry {
  readonly revision: string;
  readonly url: string;
}

/** One design as the panel hands it to the canvas (`DesignSource`, less what the panel adds). */
export interface DesignRead {
  /**
   * The Mate's read (`MateDesignRead`), or `saved`: its Mate away before it read the design once,
   * the files are the project's last save of it, read through HQ, to look at.
   */
  readonly state: MateDesignRead["state"] | "saved";
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, DesignAssetEntry>;
  /** What two people changed at once, as the server last told it; null before any. */
  readonly clashes?: MateDesignRead["clashes"];
  /** Whose hand took each file away, where the Mate said it (`MateDesignRead.removedBy`). */
  readonly removedBy?: MateDesignRead["removedBy"];
  /** While `gone`: who deleted it, and what brings it back. */
  readonly gone?: MateDesignRead["gone"];
  readonly write: (edits: ReadonlyArray<DesignFileEdit>) => Promise<MateDesignWriteAnswer>;
  /**
   * The Mate's seat and the highest counter of a step it has seen of the design: a canvas stamps
   * its steps by it, and takes no edit before it is read (null).
   */
  readonly order: MateDesignRead["order"];
  /**
   * By file, the Mate's state it was last taken in: a canvas's steps say it, so a page named
   * apart since takes them where it went. Absent: an in-memory design, whose steps go by name.
   */
  readonly versions?: MateDesignRead["versions"];
  /**
   * Where the person's steps wait in this browser until the Mate holds them, and the mark a canvas
   * stamps them with. Absent: nothing is kept, and a canvas takes a mark of its own.
   */
  readonly unsent?: typeof accountUnsentSteps;
  readonly putAsset: (file: File) => Promise<string>;
  /**
   * One file of a photo's folder under its exact name (its editor's Done). Absent where nothing
   * takes them: Edit photo is then not offered.
   */
  readonly putPhotoFile?: (file: string, bytes: Uint8Array) => Promise<void>;
  /**
   * A font put in the design: its file's name there, and what the file says of itself where the
   * Mate read it. Absent where nothing reads fonts: a font is then called by its file's name.
   */
  readonly putFont?: (file: File) => Promise<DesignAssetPut>;
  /**
   * The open fonts a person means by what they typed of a name, looked for by the Mate. Absent
   * where nothing looks (a fixture): finding a font by name is then not offered.
   */
  readonly findFonts?: (query: string) => Promise<DesignFontsFound["fonts"]>;
  /** Takes an open font into the design; answers its files there, each with what it says. */
  readonly takeFont?: (id: string) => Promise<DesignFontTaken>;
  /**
   * Copies files of the design at `from` into this one (a library's component and its pictures);
   * answers where each landed: a name taken here gets the next free one, the copied texts follow.
   */
  /** One of its pictures traced to SVG on the Mate (`flat` colours or `bw`); writes nothing. */
  readonly vectorise?: (file: string, look: "flat" | "bw") => Promise<string>;
  /**
   * One of the Mate's makes let go: a failure read, or a made file put in its box by this canvas as
   * the person's own change (`designs.madePlaced`).
   */
  readonly madeDone?: (id: string, how: "read" | "placed") => Promise<void>;
  readonly copyFrom?: (
    from: string,
    files: ReadonlyArray<string>,
  ) => Promise<ReadonlyArray<{ readonly from: string; readonly file: string }>>;
  /**
   * The app's own files beside the design (its folder's, the design's own left out) whose paths
   * match `query`, as the Mate's file search answers them; absent where there is no app to read.
   */
  readonly appFiles?: (query: string) => Promise<ReadonlyArray<string>>;
  /**
   * The lines of the app's own files a regular expression matches, as the Mate's content search
   * answers them (up to 500 lines); absent where there is no app to read.
   */
  readonly appMatches?: (
    pattern: string,
  ) => Promise<ReadonlyArray<{ readonly path: string; readonly line: string }>>;
  /** One of the app's files, whole; null when it cannot be read or is cut short. */
  readonly appFile?: (path: string) => Promise<string | null>;
  /**
   * Brings a page of the web in as a new screen, read by the Mate's own browser; absent where the
   * Mate has none (outside a container), so the press is not offered.
   */
  readonly bringPage?: (page: {
    readonly url: string;
    readonly width: number;
    readonly selector?: string;
    /** Read in the dark colour scheme, as the page stands on the canvas. */
    readonly dark?: true;
  }) => Promise<DesignBrought>;
  /** The boxes an asset picture of a page carries (`elementBoxes.ts`), or that they could not be read. */
  readonly pictureBoxes?: (file: string) => Promise<DesignPictureBoxes>;
  /** Takes a picture of a page of the web into the assets, where `bringPage` is offered. */
  readonly takePicture?: (page: {
    readonly url: string;
    readonly width: number;
    readonly name: string;
  }) => Promise<DesignPictured>;
}

/** A page picture's boxes as read from it, or that they could not be. */
export type DesignPictureBoxes =
  | { readonly kind: "read"; readonly boxes: ReadonlyArray<ElementBox> }
  | { readonly kind: "unread" };

const NOT_READ = Atom.make<MateDesignRead>({
  state: "reading",
  files: new Map(),
  assets: new Map(),
  clashes: null,
  removedBy: new Map(),
  gone: null,
  order: null,
  versions: new Map(),
});
const NO_ASSETS: ReadonlyMap<string, DesignAssetEntry> = new Map();
/** Each asset the Mate sent, as loaded from one base: the same object while revision and url stand. */
const loadable = new WeakMap<
  DesignAsset,
  { readonly base: string; readonly entry: DesignAssetEntry }
>();

function entryOf(asset: DesignAsset, base: string): DesignAssetEntry | null {
  const held = loadable.get(asset);
  if (held?.base === base) return held.entry;
  const url = resolveAssetUrl(base, asset.url);
  if (url === null) return null;
  const entry = { revision: asset.revision, url };
  loadable.set(asset, { base, entry });
  return entry;
}

function assetsFrom(
  assets: Iterable<DesignAsset>,
  base: string,
): ReadonlyMap<string, DesignAssetEntry> {
  const loaded = new Map<string, DesignAssetEntry>();
  for (const asset of assets) {
    const entry = entryOf(asset, base);
    if (entry !== null) loaded.set(asset.file, entry);
  }
  return loaded.size === 0 ? NO_ASSETS : loaded;
}

/** Pictures and fonts a Mate named, as a page loads them from it. */
export function useDesignAssetUrls(
  environmentId: EnvironmentId | null,
): (assets: ReadonlyArray<DesignAsset>) => ReadonlyMap<string, DesignAssetEntry> {
  const connection = usePreparedConnection(environmentId);
  const base = connection._tag === "Some" ? connection.value.httpBaseUrl : null;
  return useCallback((assets) => (base === null ? NO_ASSETS : assetsFrom(assets, base)), [base]);
}

const NOT_CONNECTED: MateDesignWriteAnswer = {
  kind: "failed",
  message: "The Mate is not connected, so nothing was written.",
};

/** A file's bytes as base64, without the data URL's head. */
const base64Of = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const data = typeof reader.result === "string" ? reader.result : "";
      resolve(data.slice(data.indexOf(",") + 1));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Unreadable file.")));
    reader.readAsDataURL(file);
  });

/** What the project's history calls the person looking; who they are is their session's to say. */
export function useDesignWriter(environmentId: EnvironmentId | null): string | undefined {
  const orgId = useMateOfEnvironment(environmentId)?.orgId ?? undefined;
  const viewer = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId);
  return viewer === undefined ? undefined : nameOf(viewer);
}

/** Someone who drew a design, as a card shows them. */
export type DesignDrawer =
  | { readonly kind: "mate"; readonly id: string; readonly name: string; readonly face: MateTintId }
  | {
      readonly kind: "person";
      readonly id: string;
      readonly name: string;
      readonly picture: string | null;
    };

/**
 * Who drew, by the names the app goes by. A save keeps the name its Mate had as HQ says it whole
 * ("Shop - Opal") and at that time; who it is stays the same, so the name is looked up anew.
 */
export function useDrawnBy(
  environmentId: EnvironmentId | null,
): (by: ReadonlyArray<DesignBy>) => ReadonlyArray<DesignBy> {
  const orgId = useMateOfEnvironment(environmentId)?.orgId ?? undefined;
  const mates = useAtomValue(shownHqMateIdentitiesAtom);
  const nameOf = usePersonNames(orgId);
  const viewer = useZeropsSessionOptional()?.user?.id ?? null;
  const here = useEnvironmentProjectRef(environmentId)?.projectId ?? null;
  return useCallback(
    (by) =>
      drawnNames(
        by,
        { viewer, here },
        (one) => (one.kind === "mate" ? mates[one.id]?.name : nameOf(one.id)) ?? one.name,
        (mate) => mates[mate]?.name ?? null,
      ),
    [here, mates, nameOf, viewer],
  );
}

/**
 * Who drew a design last, by what the project calls them now; by their name then where it holds
 * them no more. Nobody for a design the project does not hold, or not saved yet.
 */
export function useDesignDrawers(
  /** The Mate the designs are listed on; null: the open organization's (a project's page). */
  environmentId: EnvironmentId | null,
): (design: Pick<DesignSummary, "saved">) => ReadonlyArray<DesignDrawer> {
  const accountOrgId = useAccountOrgId();
  const orgId = useMateOfEnvironment(environmentId)?.orgId ?? accountOrgId ?? undefined;
  const mates = useAtomValue(shownHqMateIdentitiesAtom);
  const people = useHqPersonNames(orgId);
  return useCallback(
    ({ saved }) =>
      saved?._tag !== "saved"
        ? []
        : saved.by.map(({ kind, id, name }): DesignDrawer => {
            if (kind === "person") return { kind, id, name, picture: people.picture(id) ?? null };
            return { kind, id, name, face: mates[id]?.tint ?? recordedMateFace(undefined).tint };
          }),
    [mates, people],
  );
}

/**
 * The app's code beside the designs: its files by name, its lines by pattern, one file whole.
 * `path`: the design it is read for; null before one stands (the way in to a new design), where
 * only a conversation's code folder names the app.
 */
export function useAppCode(
  environmentId: EnvironmentId | null,
  path: string | null,
  codeFolder: string | null,
): Required<Pick<DesignRead, "appFiles" | "appMatches" | "appFile">> {
  const workspace = useAtomValue(workspaceHostAtom);
  const root = useAtomValue(serverEnvironment.configValueAtom(environmentId))?.cwd ?? null;
  // The app is the conversation's code folder; without one, the folder a design stands in
  // (`app/design/checkout` belongs to `app/`). A project's designs stand together in their own
  // folder (`app-designs/`), which holds no app, and so does a conversation's copy of one.
  const designsFolder =
    path === null ? null : (designPathOf(path)?.home ?? path.slice(0, path.lastIndexOf("design/")));
  const appFolder =
    root === null
      ? null
      : codeFolder !== null && (codeFolder === root || codeFolder.startsWith(`${root}/`))
        ? codeFolder === root
          ? ""
          : `${codeFolder.slice(root.length + 1).replace(/\/+$/u, "")}/`
        : designsFolder;
  // The project's designs are not the app: a conversation whose code folder is the whole workspace
  // has them beside it, each with a theme of its own that would pass for the app's. Held as one
  // text, so a save, which moves the list and no folder, reads nothing of the app again.
  const list = useDesigns(environmentId);
  const beside = useMemo(() => {
    const view = designListView(list);
    const designs = view.state === "known" ? [...view.designs, ...view.elsewhere] : [];
    // Their whole folder: the search of files still finds one the list has dropped.
    const home = view.state === "known" && view.home ? [`${view.home}/design`] : [];
    return [
      `${designsFolder ?? ""}design/`,
      ...[...home, ...designs.map(({ path: at }) => at)].map((at) => `${at.replace(/\/+$/u, "")}/`),
    ]
      .toSorted()
      .join("\n");
  }, [designsFolder, list]);
  const isApp = useMemo(() => {
    const folders = beside.split("\n");
    return (file: string) =>
      appFolder !== null &&
      file.startsWith(appFolder) &&
      !folders.some((folder) => file.startsWith(folder));
  }, [appFolder, beside]);
  const appFiles = useCallback(
    async (query: string): Promise<ReadonlyArray<string>> => {
      if (workspace === null || environmentId === null || root === null || appFolder === null)
        return [];
      const answer = await workspace.reads.sample("paths", {
        environmentId,
        input: { cwd: root, query, limit: 200 },
      });
      if (answer._tag !== "Success") return [];
      return answer.value.entries
        .filter((entry) => entry.kind === "file")
        .map((entry) => entry.path)
        .filter(isApp);
    },
    [appFolder, environmentId, isApp, root, workspace],
  );
  const appMatches = useCallback(
    async (
      pattern: string,
    ): Promise<ReadonlyArray<{ readonly path: string; readonly line: string }>> => {
      if (workspace === null || environmentId === null || root === null || appFolder === null)
        return [];
      const answer = await workspace.reads.sample("contents", {
        environmentId,
        input: {
          cwd: root,
          query: pattern,
          limit: 500,
          caseSensitive: true,
          wholeWord: false,
          useRegex: true,
        },
      });
      if (answer._tag !== "Success") return [];
      return answer.value.matches
        .filter((match) => isApp(match.path))
        .map((match) => ({ path: match.path, line: match.lineContent }));
    },
    [appFolder, environmentId, isApp, root, workspace],
  );
  const appFile = useCallback(
    async (file: string): Promise<string | null> => {
      if (workspace === null || environmentId === null || root === null) return null;
      const answer = await workspace.reads.sample("file", {
        environmentId,
        input: { cwd: root, relativePath: file },
      });
      return answer._tag === "Success" && !answer.value.truncated ? answer.value.contents : null;
    },
    [environmentId, root, workspace],
  );
  return useMemo(() => ({ appFiles, appMatches, appFile }), [appFile, appFiles, appMatches]);
}

/**
 * One design as it stands. `thread`: the conversation whose canvas shows it, whose open Draft takes
 * the design along. `codeFolder`: the folder that conversation's code is in (absolute), the app its
 * `appFiles` and `appFile` read; without it, a design inside a service's code reads that service's.
 */
export function useDesign(
  environmentId: EnvironmentId | null,
  path: string | null,
  thread?: ThreadId,
  codeFolder: string | null = null,
): DesignRead {
  const key = useMemo(
    () => (environmentId === null || path === null ? null : { environmentId, path }),
    [environmentId, path],
  );
  const read = useAtomValue(key === null ? NOT_READ : mateDesignAtom(key));
  const host = useAtomValue(mateDesignsAtom);
  const connection = usePreparedConnection(environmentId);
  const base = connection._tag === "Some" ? connection.value.httpBaseUrl : null;
  const assets = useMemo(() => {
    return base === null ? NO_ASSETS : assetsFrom(read.assets.values(), base);
  }, [base, read.assets]);
  const writer = useDesignWriter(environmentId);
  const write = useCallback(
    (edits: ReadonlyArray<DesignFileEdit>) =>
      host === null || key === null
        ? Promise.resolve(NOT_CONNECTED)
        : host.write(key, edits, writer, thread),
    [host, key, thread, writer],
  );
  const putAsset = useCallback(
    (file: File) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so the picture was not added."))
        : host.putAsset(
            key,
            { name: file.name, bytes: file.size, base64: () => base64Of(file) },
            writer,
          ),
    [host, key, writer],
  );
  const putPhotoFile = useCallback(
    (file: string, bytes: Uint8Array) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so the photo was not put in."))
        : base64Of(new File([bytes as BlobPart], file)).then((base64) =>
            host.putPhotoFile(key, file, base64, writer),
          ),
    [host, key, writer],
  );
  const putFont = useCallback(
    (file: File) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so the font was not added."))
        : host.putFile(
            key,
            { name: file.name, bytes: file.size, base64: () => base64Of(file) },
            writer,
          ),
    [host, key, writer],
  );
  const findFonts = useCallback(
    (query: string) =>
      host === null || environmentId === null
        ? Promise.reject(new Error("The Mate is not connected, so no font was looked for."))
        : host.findFonts(environmentId, query),
    [host, environmentId],
  );
  const takeFont = useCallback(
    (id: string) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so the font was not added."))
        : host.takeFont(key, id, writer),
    [host, key, writer],
  );
  const vectorise = useCallback(
    (file: string, look: "flat" | "bw") =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was traced."))
        : host.vectorise(key, file, look),
    [host, key],
  );
  const madeDone = useCallback(
    (id: string, how: "read" | "placed") =>
      host === null || key === null ? Promise.resolve() : host.madeDone(key, id, how),
    [host, key],
  );
  const copyFrom = useCallback(
    (from: string, files: ReadonlyArray<string>) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was copied."))
        : host.copy(key, from, files, writer),
    [host, key, writer],
  );
  const { appFiles, appMatches, appFile } = useAppCode(environmentId, path, codeFolder);
  const list = useDesigns(path === null ? null : environmentId);
  const pages = useMemo(() => {
    const view = designListView(list);
    return view.state === "known" && view.pages;
  }, [list]);
  const bringPage = useCallback(
    (page: Parameters<NonNullable<DesignRead["bringPage"]>>[0]) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so no page was read."))
        : host.bringPage(key, page, writer),
    [host, key, writer],
  );
  const takePicture = useCallback(
    (page: { readonly url: string; readonly width: number; readonly name: string }) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so no picture was taken."))
        : host.takePicture(key, page, writer),
    [host, key, writer],
  );
  const pictureBoxes = useCallback(
    (file: string): Promise<DesignPictureBoxes> => {
      const address = assets.get(file)?.url;
      return host === null || address === undefined
        ? Promise.resolve({ kind: "unread" })
        : host.pictureBoxes(address);
    },
    [assets, host],
  );
  const named = useDrawnBy(environmentId);
  // Whose save a file came in with, called as the app calls them; the same object while both stand.
  const calling = useMemo(() => {
    const called = new WeakMap<DesignText, DesignText>();
    return (file: DesignText): DesignText => {
      if (file.who === undefined) return file;
      const known = called.get(file) ?? { ...file, who: named(file.who) };
      called.set(file, known);
      return known;
    };
  }, [named]);
  const files = useMemo(
    () =>
      [...read.files.values()].some(({ who }) => who !== undefined)
        ? new Map([...read.files].map(([name, file]) => [name, calling(file)]))
        : read.files,
    [calling, read.files],
  );
  const clashes = useMemo(
    () =>
      read.clashes === null
        ? null
        : {
            ...read.clashes,
            list: read.clashes.list.map((clash) => ({
              ...clash,
              who: named(clash.who),
              lost: named(clash.lost),
            })),
          },
    [named, read.clashes],
  );
  const gone = useMemo(
    () => (read.gone === null ? null : { ...read.gone, by: named(read.gone.by) }),
    [named, read.gone],
  );
  const removedBy = useMemo(
    () =>
      new Map(
        [...read.removedBy].map(([file, hand]) => [
          file,
          hand.who === undefined ? hand : { ...hand, who: named(hand.who) },
        ]),
      ),
    [named, read.removedBy],
  );
  return useMemo(
    () => ({
      state: read.state,
      gone,
      order: read.order,
      versions: read.versions,
      unsent: accountUnsentSteps,
      files,
      assets,
      clashes,
      removedBy,
      write,
      putAsset,
      putPhotoFile,
      putFont,
      findFonts,
      takeFont,
      copyFrom,
      vectorise,
      madeDone,
      appFiles,
      appMatches,
      appFile,
      pictureBoxes,
      ...(pages ? { bringPage, takePicture } : {}),
    }),
    [
      read.order,
      read.versions,
      appFile,
      appFiles,
      appMatches,
      assets,
      bringPage,
      takePicture,
      pictureBoxes,
      clashes,
      removedBy,
      copyFrom,
      pages,
      putAsset,
      putPhotoFile,
      files,
      gone,
      putFont,
      findFonts,
      takeFont,
      read.state,
      vectorise,
      madeDone,
      write,
    ],
  );
}

const NO_HANDS = Atom.make<ReadonlyArray<MateDesignHand>>([]);
const NO_APP_WRITES = Atom.make<DesignAppWrites | null>(null);
const NO_TURN_FOLDERS = Atom.make<TurnDesignFolders>({ wrote: [], named: [], sentHere: false });

/** What a stop press of the canvas stops: a conversation's turn, or the one subagent it names. */
export type DesignHandStop = Pick<MateDesignHand, "conversation" | "alone">;

/**
 * Stops one subagent where it says it can be stopped alone, its turn and the others going on;
 * else its conversation's turn with the subagents it started (the one Stop every control sends,
 * `useStopConversation`). What was written stays.
 */
export function useStopDesignHand(environmentId: EnvironmentId): (stop: DesignHandStop) => void {
  const stopTurn = useStopConversation();
  const stopWork = useMateCommand(threadEnvironment.stopWork);
  return useCallback(
    ({ conversation, alone }) => {
      if (alone === null)
        void stopTurn({ environmentId, threadId: ThreadId.make(conversation), turnId: null });
      else void stopWork({ environmentId, input: { threadId: conversation, work: alone } });
    },
    [environmentId, stopTurn, stopWork],
  );
}

/**
 * The files the conversation's last turn wrote, once it ended: what the design beside it reads of
 * the app again (`designAppWrites`). Null while a turn runs or when it wrote none.
 */
export function useDesignAppWrites(
  environmentId: EnvironmentId | null,
  thread: ThreadId | undefined,
): DesignAppWrites | null {
  const root = useAtomValue(serverEnvironment.configValueAtom(environmentId))?.cwd ?? null;
  const key = useMemo(
    () =>
      environmentId === null || thread === undefined
        ? null
        : { environmentId, conversationId: thread, root },
    [environmentId, root, thread],
  );
  return useProjection(designAppWrites, key, NO_APP_WRITES);
}

/**
 * The designs the conversation's own turn works in now, by their `design/<name>` folders, and those
 * it writes in (`turnDesignFolders`): what opens on its canvas (`designMadeHere`).
 */
export function useTurnDesignFolders(
  environmentId: EnvironmentId | null,
  thread: ThreadId | null,
): TurnDesignFolders {
  const key = useMemo(
    () =>
      environmentId === null || thread === null ? null : { environmentId, conversationId: thread },
    [environmentId, thread],
  );
  return useProjection(turnDesignFolders, key, NO_TURN_FOLDERS);
}

/**
 * Who is writing which screen of a design now (`DesignHand`): from the conversations the account
 * already follows, never a read of its own.
 */
export function useDesignHands(
  environmentId: EnvironmentId | null,
  path: string | null,
): ReadonlyArray<MateDesignHand> {
  const mate = useMateOfEnvironment(environmentId);
  const root = useAtomValue(serverEnvironment.configValueAtom(environmentId))?.cwd ?? null;
  const orgId = mate?.orgId ?? null;
  const projectId = mate?.projectId ?? null;
  const key = useMemo(
    () =>
      environmentId === null || path === null
        ? null
        : { environmentId, path, root, orgId, projectId },
    [environmentId, orgId, path, projectId, root],
  );
  return useProjection(mateDesignHands, key, NO_HANDS);
}

/** What the Mate told of the pages agents' calls are writing in a design (`useDesignWriting`). */
export type DesignWritingRead = MateDesignWritingRead;

/**
 * The pages of a design agents' calls are writing now, read and heard without a render of their
 * own, held while the canvas that calls this shows: it draws each as a picture of the work under
 * way (`DesignSession`). Undefined outside an account, and for a Mate that does not tell them
 * (`designWriting`), which is never asked: its next version is, as its descriptor says so.
 */
export function useDesignWriting(
  environmentId: EnvironmentId | null,
  path: string | null,
):
  | {
      readonly now: () => DesignWritingRead;
      readonly hear: (listener: () => void) => () => void;
    }
  | undefined {
  const data = useAccountDataOptional()?.data;
  const host = useAtomValue(mateDesignsAtom);
  const tells =
    useEnvironment(environmentId)?.serverConfig?.environment.capabilities.designWriting === true;
  const asked = tells && environmentId !== null && path !== null;
  useEffect(() => {
    if (!asked || host === null) return;
    return host.holdWriting({ environmentId, path });
  }, [asked, environmentId, host, path]);
  return useMemo(() => {
    if (data === undefined || !asked) return undefined;
    const atom = data.project(mateDesignWriting, { environmentId, path });
    return {
      now: () => appAtomRegistry.get(atom),
      hear: (listener) => appAtomRegistry.subscribe(atom, listener),
    };
  }, [asked, data, environmentId, path]);
}

const NOT_MAKING = Atom.make<ReadonlyArray<DesignMaking> | null>(null);

/**
 * What the Mate makes into a design's boxes now, held while the canvas that calls this shows: the
 * Mate's own list (`subscribeDesignMaking`). Null until it told it, and for a Mate that makes none
 * (`designMaking`), which is never asked.
 */
export function useDesignMaking(
  environmentId: EnvironmentId | null,
  path: string | null,
): ReadonlyArray<DesignMaking> | null {
  const host = useAtomValue(mateDesignsAtom);
  const makes =
    useEnvironment(environmentId)?.serverConfig?.environment.capabilities.designMaking === true;
  const asked = makes && environmentId !== null && path !== null;
  useEffect(() => {
    if (!asked || host === null) return;
    return host.holdMaking({ environmentId, path });
  }, [asked, environmentId, host, path]);
  return useProjection(mateDesignMaking, asked ? { environmentId, path } : null, NOT_MAKING);
}
