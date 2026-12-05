import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { comparisonRead } from "@t3tools/client-runtime/data/compareReads";
import {
  compareReadKey,
  type CompareRead,
  type MovedCommits,
} from "@t3tools/client-runtime/zerops";
import type { CompareResponse } from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useContext, useEffect, useMemo } from "react";

import { useAccountDataOptional } from "./ZeropsAccountData";

/** One application's comparisons as HQ answered them, held under `compareReadKey`. */
export interface AppCompares {
  readonly answers: ReadonlyMap<string, CompareResponse>;
  readonly failures: ReadonlyMap<string, string>;
  readonly again: (reads: ReadonlyArray<CompareRead>) => void;
}

export function useReleaseComparisons(
  asks: ReadonlyMap<string, ReadonlyArray<CompareRead>>,
): ReadonlyMap<string, AppCompares> {
  const account = useAccountDataOptional();
  const compare = account?.compare;
  const orgId = account?.orgId ?? null;
  const registry = useContext(RegistryContext);
  const byApp = useMemo(
    () =>
      Array.from(asks, ([appId, reads]) => {
        const comparisons =
          orgId === null ? [] : reads.map((read) => comparisonRead(orgId, appId, read));
        return [appId, new Map(comparisons.map((read) => [read.key, read]))] as const;
      }),
    [asks, orgId],
  );

  useEffect(() => {
    if (compare === undefined) return;
    for (const [, reads] of byApp)
      for (const read of reads.values()) read.request(registry, compare, "demand");
  }, [byApp, compare, registry]);

  const projection = useMemo(
    () =>
      Atom.make(
        (get) =>
          new Map<string, AppCompares>(
            byApp.map(([appId, reads]) => {
              const answers = new Map<string, CompareResponse>();
              const failures = new Map<string, string>();
              for (const [key, read] of reads) {
                const result = get(read.result);
                if (result.waiting) continue;
                if (AsyncResult.isSuccess(result)) answers.set(key, result.value);
                const error = AsyncResult.error(result);
                if (Option.isSome(error)) failures.set(key, error.value);
              }
              return [
                appId,
                {
                  answers,
                  failures,
                  again(selected) {
                    if (compare === undefined) return;
                    for (const read of selected)
                      reads.get(compareReadKey(read))?.request(registry, compare, "again");
                  },
                },
              ];
            }),
          ),
      ),
    [byApp, compare, registry],
  );
  return useAtomValue(projection);
}

/** The selected comparison's failure action, carried only by the web presentation. */
export type ComparedCommits = MovedCommits & { readonly again?: (() => void) | undefined };
