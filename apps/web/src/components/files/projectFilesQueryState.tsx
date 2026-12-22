import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  ProjectListEntriesResult,
  ProjectReadFileResult,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useCallback } from "react";

import { countWords } from "@t3tools/shared/listWords";

import { Badge } from "~/components/ui/badge";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { useProjectPathSearch } from "~/state/queries";

const EMPTY_PROJECT_FILE_PATH = "";
const EMPTY_PROJECT_FILE_QUERY_ATOM = Atom.make(
  AsyncResult.initial<ProjectReadFileResult, never>(false),
).pipe(Atom.withLabel("project-file-query:empty"));
const drafts = Atom.family((key: string) =>
  Atom.make<string | null>(null).pipe(Atom.keepAlive, Atom.withLabel(`file-draft:${key}`)),
);
function fileDraftAtom(environmentId: EnvironmentId, cwd: string, relativePath: string) {
  return drafts(JSON.stringify([environmentId, cwd, relativePath]));
}
/** Each folder's paths that hold a draft: what was typed here and not yet confirmed written. */
const NO_UNSAVED: ReadonlyArray<string> = [];
const unsaved = Atom.family((key: string) =>
  Atom.make<ReadonlyArray<string>>(NO_UNSAVED).pipe(
    Atom.keepAlive,
    Atom.withLabel(`file-unsaved:${key}`),
  ),
);
function unsavedAtom(environmentId: EnvironmentId, cwd: string) {
  return unsaved(JSON.stringify([environmentId, cwd]));
}
function markUnsaved(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  held: boolean,
): void {
  const atom = unsavedAtom(environmentId, cwd);
  const paths = appAtomRegistry.get(atom);
  if (paths.includes(relativePath) === held) return;
  appAtomRegistry.set(
    atom,
    held ? [...paths, relativePath] : paths.filter((path) => path !== relativePath),
  );
}
function draftFile(relativePath: string, contents: string): ProjectReadFileResult {
  return {
    relativePath,
    contents,
    byteLength: new TextEncoder().encode(contents).byteLength,
    truncated: false,
  };
}

interface ProjectQueryState<A> {
  readonly data: A | null;
  readonly error: string | null;
  readonly isPending: boolean;
  readonly refresh: () => void;
}

function getProjectEntriesQueryAtom(environmentId: EnvironmentId, cwd: string) {
  return projectEnvironment.listEntries({ environmentId, input: { cwd } });
}

function getWorkspaceFileAtom(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string | null,
) {
  return projectEnvironment.readFile({
    environmentId,
    input: { cwd, relativePath: relativePath ?? EMPTY_PROJECT_FILE_PATH },
  });
}

/** The files whose typed text the Mate has not confirmed. */
const unwritten = new Set<ReturnType<typeof drafts>>();
const askBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
/** Leaving asks only while there is text to lose, so every other close, reload or quit stays silent. */
function setDraft(draft: ReturnType<typeof drafts>, contents: string | null): void {
  appAtomRegistry.set(draft, contents);
  if (contents === null) unwritten.delete(draft);
  else unwritten.add(draft);
  if (typeof window === "undefined") return;
  if (unwritten.size > 0) window.addEventListener("beforeunload", askBeforeLeaving);
  else window.removeEventListener("beforeunload", askBeforeLeaving);
}

/** Only text typed in this client: the owner fact is never overwritten. */
export function setProjectFileDraft(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  contents: string,
): void {
  setDraft(fileDraftAtom(environmentId, cwd, relativePath), contents);
  markUnsaved(environmentId, cwd, relativePath, true);
}
export function getProjectFileDraft(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): ProjectReadFileResult | null {
  const text = appAtomRegistry.get(fileDraftAtom(environmentId, cwd, relativePath));
  return text === null ? null : draftFile(relativePath, text);
}
/** Called only once mate-write-file has verified its later owner read-back. */
export function confirmProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  contents: string,
): boolean {
  const atom = fileDraftAtom(environmentId, cwd, relativePath);
  if (appAtomRegistry.get(atom) !== contents) return false;
  setDraft(atom, null);
  markUnsaved(environmentId, cwd, relativePath, false);
  return true;
}

/**
 * What was typed in a folder here and not written yet, as a page's bar says it: how many files,
 * none while every draft is written.
 */
export function UnsavedFiles({
  environmentId,
  cwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}) {
  const unsaved = useAtomValue(unsavedAtom(environmentId, cwd));
  return unsaved.length === 0 ? null : (
    <Badge data-files-unsaved="" dot tone="warning">
      {`${countWords(unsaved.length, "file")} not saved`}
    </Badge>
  );
}

function failureCause<A>(result: AsyncResult.AsyncResult<A, unknown>): unknown {
  return result._tag === "Failure" ? Cause.squash(result.cause) : null;
}

function errorMessage(cause: unknown): string | null {
  if (typeof cause !== "object" || cause === null || !("message" in cause)) return null;
  return typeof cause.message === "string" && cause.message.trim() !== "" ? cause.message : null;
}

interface ProjectFileQueryState extends ProjectQueryState<ProjectReadFileResult> {
  /** The path exists but is not a regular file, typically a directory. */
  readonly isNotFile: boolean;
  /** The Mate says the path no longer holds the text file: a draft over it is not saved. */
  readonly isGone: boolean;
}

export function useProjectEntriesQuery(
  environmentId: EnvironmentId,
  cwd: string,
): ProjectQueryState<ProjectListEntriesResult> {
  const atom = getProjectEntriesQueryAtom(environmentId, cwd);
  const result = useAtomValue(atom);
  const refreshAtom = useAtomRefresh(atom);
  const refresh = useCallback(() => refreshAtom(), [refreshAtom]);
  return {
    data: Option.getOrNull(AsyncResult.value(result)),
    error: errorMessage(failureCause(result)),
    isPending: result.waiting,
    refresh,
  };
}

/**
 * Backing query for the project file picker: a debounced, bounded, file-only
 * server search. An empty query is a valid request — the index answers it
 * with frecency-ordered files, so the picker's initial view is recent files
 * without transferring the full workspace listing. `matchedQuery` is the
 * query the returned entries were computed for, so the caller can highlight
 * against results instead of half-typed input.
 */
export function useProjectFilePickerQuery(
  environmentId: EnvironmentId,
  cwd: string,
  query: string,
  limit: number,
  options?: { readonly imageOnly?: boolean },
) {
  const search = useProjectPathSearch(
    {
      environmentId,
      cwd,
      query,
      kind: "file",
      ...(options?.imageOnly ? { imageOnly: true } : {}),
    },
    limit,
    { allowEmptyQuery: true },
  );

  return {
    // Kept entries answer the earlier query, so a picker opens none of them while this is pending.
    entries: search.entries,
    error: search.error,
    isPending: search.isPending,
    matchedQuery: search.searchedQuery,
  };
}

export function useProjectFileQuery(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string | null,
  enabled = true,
): ProjectFileQueryState {
  const atom = enabled
    ? getWorkspaceFileAtom(environmentId, cwd, relativePath)
    : EMPTY_PROJECT_FILE_QUERY_ATOM;
  const result = useAtomValue(atom);
  const refreshAtom = useAtomRefresh(atom);
  const refresh = useCallback(() => refreshAtom(), [refreshAtom]);
  const data = Option.getOrNull(AsyncResult.value(result));
  const draft = useAtomValue(
    fileDraftAtom(environmentId, cwd, relativePath ?? EMPTY_PROJECT_FILE_PATH),
  );
  const drafted = relativePath === null || draft === null ? null : draftFile(relativePath, draft);
  const cause = failureCause(result);

  return {
    data: drafted ?? data,
    error: errorMessage(cause),
    isNotFile:
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      cause.code === "ProjectReadFileError:path_not_file",
    isGone: "read" in result && result.read.gone,
    isPending: result.waiting,
    refresh,
  };
}
