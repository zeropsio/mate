import type { ComposerPathSearchTarget } from "@t3tools/client-runtime/state/threads";
import type { EnvironmentPresentation } from "@t3tools/client-runtime/connection";
import type { EnvironmentId, ProjectContentMatch, ProjectEntryKind } from "@t3tools/contracts";
import { useEffect, useMemo, useState } from "react";
import { projectContentSearch, projectEnvironment } from "./projects";
import { useEnvironmentQuery } from "./query";

const PROJECT_PATH_SEARCH_DEBOUNCE_MS = 120;
const COMPOSER_PATH_SEARCH_LIMIT = 80;
const PROJECT_CONTENT_SEARCH_DEBOUNCE_MS = 120;
const PROJECT_CONTENT_SEARCH_LIMIT = 500;
const EMPTY_CONTENT_MATCHES: ReadonlyArray<ProjectContentMatch> = [];

/** Shared with the pull requests page, which debounces its search the same way. */
export function useDebouncedValue<A>(value: A, delayMs: number): A {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [delayMs, value]);

  return debounced;
}

/**
 * The environments of `environmentIds` this browser holds a socket to: a search never wakes a
 * Mate that is not open.
 */
export function connectedEnvironmentIds(
  environmentIds: ReadonlyArray<EnvironmentId>,
  presentations: ReadonlyMap<
    EnvironmentId,
    { readonly connection: Pick<EnvironmentPresentation["connection"], "phase"> }
  >,
): ReadonlyArray<EnvironmentId> {
  return environmentIds.filter(
    (environmentId) => presentations.get(environmentId)?.connection.phase === "connected",
  );
}

type ProjectPathSearchTarget = ComposerPathSearchTarget & {
  readonly kind?: ProjectEntryKind | undefined;
  readonly imageOnly?: boolean | undefined;
};

export function areProjectPathSearchTargetsEqual(
  left: ProjectPathSearchTarget,
  right: ProjectPathSearchTarget,
): boolean {
  return (
    left.environmentId === right.environmentId &&
    left.cwd === right.cwd &&
    left.query === right.query &&
    left.kind === right.kind &&
    left.imageOnly === right.imageOnly
  );
}

export function useProjectPathSearch(
  target: ProjectPathSearchTarget,
  limit: number,
  options?: { readonly allowEmptyQuery?: boolean },
) {
  const allowEmptyQuery = options?.allowEmptyQuery === true;
  const normalizedTarget = useMemo(
    () => ({
      environmentId: target.environmentId,
      cwd: target.cwd,
      query: target.query == null ? null : target.query.trim(),
      kind: target.kind,
      imageOnly: target.imageOnly,
    }),
    [target.cwd, target.environmentId, target.imageOnly, target.kind, target.query],
  );
  const debouncedTarget = useDebouncedValue(normalizedTarget, PROJECT_PATH_SEARCH_DEBOUNCE_MS);
  const result = useEnvironmentQuery(
    debouncedTarget.environmentId !== null &&
      debouncedTarget.cwd !== null &&
      debouncedTarget.query !== null &&
      (allowEmptyQuery || debouncedTarget.query.length > 0)
      ? projectEnvironment.searchEntries({
          environmentId: debouncedTarget.environmentId,
          input: {
            cwd: debouncedTarget.cwd,
            query: debouncedTarget.query,
            limit,
            ...(debouncedTarget.kind ? { kind: debouncedTarget.kind } : {}),
            ...(debouncedTarget.imageOnly ? { imageOnly: true } : {}),
          },
        })
      : null,
  );
  // A new query keeps showing the last entries from the same folder until its answer arrives.
  const sourceKey = JSON.stringify([
    debouncedTarget.environmentId,
    debouncedTarget.cwd,
    debouncedTarget.kind ?? null,
    debouncedTarget.imageOnly === true,
  ]);
  const [settled, setSettled] = useState<{
    readonly sourceKey: string;
    readonly data: NonNullable<typeof result.data>;
    readonly target: typeof debouncedTarget;
  } | null>(null);
  // A closed menu keeps nothing: the next mention starts without the last one's files.
  if (normalizedTarget.query === null) {
    if (settled !== null) setSettled(null);
  } else if (result.data !== null && settled?.data !== result.data) {
    setSettled({ sourceKey, data: result.data, target: debouncedTarget });
  }
  const kept =
    result.data === null &&
    result.isPending &&
    result.error === null &&
    settled?.sourceKey === sourceKey
      ? settled
      : null;
  const shownData = kept?.data ?? result.data;
  // Kept entries answer the earlier query, so a pick of one stays rejectable by its target.
  const shownTarget = kept?.target ?? debouncedTarget;

  return {
    entries: shownData?.entries ?? [],
    error: result.error,
    isPending:
      !areProjectPathSearchTargetsEqual(normalizedTarget, debouncedTarget) || result.isPending,
    searchedTarget: shownTarget,
    searchedQuery: shownTarget.query ?? "",
    refresh: result.refresh,
  };
}

export function useComposerPathSearch(target: ComposerPathSearchTarget) {
  return useProjectPathSearch(target, COMPOSER_PATH_SEARCH_LIMIT);
}

interface ProjectContentSearchTarget {
  readonly environmentId: EnvironmentId | null;
  readonly cwd: string | null;
  readonly query: string;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly useRegex: boolean;
}

export function useProjectContentSearch(target: ProjectContentSearchTarget) {
  // Whitespace is significant in content queries; trimming is only used to
  // decide whether the input is blank.
  const query = target.query;
  const hasQuery = query.trim().length > 0;
  const debouncedQuery = useDebouncedValue(query, PROJECT_CONTENT_SEARCH_DEBOUNCE_MS);
  const result = useEnvironmentQuery(
    target.environmentId !== null &&
      target.cwd !== null &&
      hasQuery &&
      debouncedQuery.trim().length > 0
      ? projectContentSearch({
          environmentId: target.environmentId,
          input: {
            cwd: target.cwd,
            query: debouncedQuery,
            limit: PROJECT_CONTENT_SEARCH_LIMIT,
            caseSensitive: target.caseSensitive,
            wholeWord: target.wholeWord,
            useRegex: target.useRegex,
          },
        })
      : null,
  );
  // A new query keeps showing the last matches for the same folder and options until it answers.
  const sourceKey = JSON.stringify([
    target.environmentId,
    target.cwd,
    target.caseSensitive,
    target.wholeWord,
    target.useRegex,
  ]);
  const [settled, setSettled] = useState<{
    readonly sourceKey: string;
    readonly data: NonNullable<typeof result.data>;
  } | null>(null);
  if (result.data !== null && settled?.data !== result.data) {
    setSettled({ sourceKey, data: result.data });
  }
  const shownData =
    result.data ??
    (result.isPending && result.error === null && settled?.sourceKey === sourceKey
      ? settled.data
      : null);

  return {
    matches: shownData?.matches ?? EMPTY_CONTENT_MATCHES,
    error: result.error,
    isPending: hasQuery && (query !== debouncedQuery || result.isPending),
    hasQuery,
    truncated: shownData?.truncated ?? false,
    invalidRegex: target.useRegex && shownData?.regexFallbackError !== undefined,
  };
}
