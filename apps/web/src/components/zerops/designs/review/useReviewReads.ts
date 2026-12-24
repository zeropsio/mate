/**
 * What the canvas reads beside a change's pages: the change's Mate's own browser's read of each
 * page (`designs.readPage`, by the Mate whose change it is) and the lines the change adds and
 * removes in each repository it touches, as HQ's Git compares its head with main.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useEnvironment } from "~/state/environments";
import { workspaceQuery } from "~/state/workspace";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { mateEnvironmentOf } from "~/zerops/useZeropsMates";

import { pageAskKey, type PageAsk, type PageReader, type PageReadState } from "./reviewRead.logic";

const pageRead = workspaceQuery("pageRead");
const NO_ENVIRONMENT = Atom.make(undefined as EnvironmentId | undefined);

export function usePageReader(mateProjectId: string | undefined): PageReader {
  const environmentId = useAtomValue(
    mateProjectId === undefined ? NO_ENVIRONMENT : mateEnvironmentOf(mateProjectId),
  );
  const environment = useEnvironment(environmentId ?? null);
  const capabilities = environment?.serverConfig?.environment?.capabilities;
  if (environmentId === undefined || capabilities === undefined) return { kind: "none" };
  return capabilities.pageRead === true ? { kind: "reads", environmentId } : { kind: "older" };
}

const NO_READS = Atom.make<ReadonlyMap<string, PageReadState>>(new Map());

/** Each asked page's read, by `pageAskKey`; held while the canvas asks for it. */
export function usePageReads(
  reader: PageReader,
  asks: ReadonlyArray<PageAsk>,
): ReadonlyMap<string, PageReadState> {
  const identity = JSON.stringify(asks.map(pageAskKey).toSorted());
  const atom = useMemo(() => {
    if (reader.kind !== "reads") return NO_READS;
    const wanted = (JSON.parse(identity) as ReadonlyArray<string>).map(
      (key): readonly [string, PageAsk] => {
        const [kind, width, ...url] = key.split(" ");
        return [
          key,
          {
            url: url.join(" "),
            width: Number(width),
            ...(kind === "whole" ? { whole: true as const } : {}),
          },
        ];
      },
    );
    return Atom.make((get) => {
      const out = new Map<string, PageReadState>();
      for (const [key, input] of wanted) {
        const result = get(pageRead({ environmentId: reader.environmentId, input }));
        out.set(
          key,
          AsyncResult.isSuccess(result)
            ? {
                kind: "read",
                read: result.value,
                picture:
                  result.value._tag === "read" && result.value.picture !== undefined
                    ? `data:image/jpeg;base64,${result.value.picture}`
                    : null,
              }
            : AsyncResult.isFailure(result)
              ? { kind: "failed", words: "The Mate's browser could not be reached." }
              : { kind: "reading" },
        );
      }
      return out;
    });
  }, [identity, reader]);
  return useAtomValue(atom);
}

/**
 * The files a change touches, each with its patch as git wrote it (null where the compare left it
 * unread); `whole` once every repository's compare listed every file.
 */
export interface ChangeLines {
  readonly files: ReadonlyArray<{ readonly path: string; readonly patch: string | null }>;
  readonly whole: boolean;
}

export function useChangeLines(appId: string, number: number): ChangeLines | undefined {
  const app = useHqAppDetail(appId);
  const change = app.changes?.find((each) => each.number === number);
  const repos = useMemo(
    () =>
      (change?.repos ?? []).flatMap(({ repo, head }) => (head === null ? [] : [{ repo, head }])),
    [change],
  );
  const { views } = useGitBrowseReads(
    repos.map(({ repo, head }) => ({
      appId,
      repo,
      read: "compare" as const,
      params: { base: "main", head },
    })),
    true,
  );
  return useMemo(() => {
    const known = views.flatMap((view) => (view?.state === "known" ? [view.answer] : []));
    if (repos.length === 0 || known.length === 0) return undefined;
    return {
      files: known.flatMap((compare) =>
        compare.files.map((file) => ({
          path: file.path,
          // A picture's or a font's change holds no words.
          patch: file.binary ? "" : file.hunks,
        })),
      ),
      whole: known.length === repos.length && known.every((compare) => !compare.filesTruncated),
    };
  }, [repos, views]);
}
