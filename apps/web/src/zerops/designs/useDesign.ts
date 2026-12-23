/**
 * A Mate's designs for the side panel: the list, one design's files with the one way to write them,
 * and who is writing which screen now. Each is read while it is shown.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  mateDesignAtom,
  mateDesignHands,
  mateDesignsAtom,
  mateFeedAtom,
  type MateDesignWriteAnswer,
  type MateDesignHand,
  type MateDesignRead,
  type MateFeedReading,
} from "@t3tools/client-runtime/data";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import type { DesignAsset, DesignFileEdit, DesignList, EnvironmentId } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";
import { usePreparedConnection } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { workspaceHostAtom } from "../../state/workspace";
import { useProjection } from "../accountData";
import { useMateOfEnvironment } from "../accountEnvironments";

const designLists = Atom.family((environmentId: string) =>
  mateFeedAtom({ family: "mateDesigns", environmentId, input: {} }),
);
const NO_LIST = Atom.make<MateFeedReading<DesignList>>({
  state: "unread",
  waitingFor: "mate-session",
});

/** The designs in the Mate's working copies, as a `Known` value; read while shown. */
export function useDesigns(environmentId: EnvironmentId | null): MateFeedReading<DesignList> {
  return useAtomValue(environmentId === null ? NO_LIST : designLists(environmentId));
}

/** A picture or font as the canvas loads it: its revision, and its address on the Mate. */
export interface DesignAssetEntry {
  readonly revision: string;
  readonly url: string;
}

/** One design as the panel hands it to the canvas (`DesignSource`, less what the panel adds). */
export interface DesignRead {
  readonly state: MateDesignRead["state"];
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, DesignAssetEntry>;
  readonly write: (edits: ReadonlyArray<DesignFileEdit>) => Promise<MateDesignWriteAnswer>;
  readonly putAsset: (file: File) => Promise<string>;
  /**
   * The app's own files beside the design (its folder's, the design's own left out) whose paths
   * match `query`, as the Mate's file search answers them; absent where there is no app to read.
   */
  readonly appFiles?: (query: string) => Promise<ReadonlyArray<string>>;
  /** One of the app's files, whole; null when it cannot be read or is cut short. */
  readonly appFile?: (path: string) => Promise<string | null>;
}

const NOT_READ = Atom.make<MateDesignRead>({
  state: "reading",
  files: new Map(),
  assets: new Map(),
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

export function useDesign(environmentId: EnvironmentId | null, path: string | null): DesignRead {
  const key = useMemo(
    () => (environmentId === null || path === null ? null : { environmentId, path }),
    [environmentId, path],
  );
  const read = useAtomValue(key === null ? NOT_READ : mateDesignAtom(key));
  const workspace = useAtomValue(workspaceHostAtom);
  const root = useAtomValue(serverEnvironment.configValueAtom(environmentId))?.cwd ?? null;
  const host = useAtomValue(mateDesignsAtom);
  const connection = usePreparedConnection(environmentId);
  const base = connection._tag === "Some" ? connection.value.httpBaseUrl : null;
  const assets = useMemo(() => {
    if (base === null || read.assets.size === 0) return NO_ASSETS;
    const loaded = new Map<string, DesignAssetEntry>();
    for (const [file, asset] of read.assets) {
      const entry = entryOf(asset, base);
      if (entry !== null) loaded.set(file, entry);
    }
    return loaded;
  }, [base, read.assets]);
  const write = useCallback(
    (edits: ReadonlyArray<DesignFileEdit>) =>
      host === null || key === null ? Promise.resolve(NOT_CONNECTED) : host.write(key, edits),
    [host, key],
  );
  const putAsset = useCallback(
    (file: File) =>
      host === null || key === null
        ? Promise.reject(new Error("The Mate is not connected, so the picture was not added."))
        : host.putAsset(key, { name: file.name, bytes: file.size, base64: () => base64Of(file) }),
    [host, key],
  );
  // The app is the folder the design stands in: `app/design/checkout` belongs to `app/`.
  const appFolder =
    path === null
      ? null
      : path.includes("/design/")
        ? path.slice(0, path.indexOf("/design/") + 1)
        : "";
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
        .filter((file) => file.startsWith(appFolder) && !file.startsWith(`${path}/`));
    },
    [appFolder, environmentId, path, root, workspace],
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
  return useMemo(
    () => ({ state: read.state, files: read.files, assets, write, putAsset, appFiles, appFile }),
    [appFile, appFiles, assets, putAsset, read.files, read.state, write],
  );
}

const NO_HANDS = Atom.make<ReadonlyArray<MateDesignHand>>([]);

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
