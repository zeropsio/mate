import type { CompareResponse } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";
import { Atom, type AsyncResult, type AtomRegistry } from "effect/reactivity";

import { zeropsErrorMessage } from "../zerops/errors.ts";
import { compareReadKey, type CompareRead } from "../zerops/releaseCompare.ts";
import type { AccountObservation, CompareAsk } from "./account.ts";

type Compare = AccountObservation["compare"];

const comparisonFamily = Atom.family((_key: string) =>
  Atom.fn(({ compare, ask }: { readonly compare: Compare; readonly ask: CompareAsk }) =>
    Effect.tryPromise({ try: () => compare(ask), catch: zeropsErrorMessage }),
  ).pipe(Atom.keepAlive, Atom.setLazy(false)),
);

interface ComparisonRead {
  readonly key: string;
  readonly result: Atom.Atom<AsyncResult.AsyncResult<CompareResponse, string>>;
  readonly request: (
    registry: AtomRegistry.AtomRegistry,
    compare: Compare,
    reason: "demand" | "again",
  ) => void;
}

/** A commit range is read on demand and held in the account's registry until that account ends. */
export function comparisonRead(orgId: string, appId: string, read: CompareRead): ComparisonRead {
  const key = compareReadKey(read);
  const result = comparisonFamily(JSON.stringify([orgId, appId, key]));
  const ask = { appId, repo: read.repository, ...read.query };
  return {
    key,
    result,
    request(registry, compare, reason) {
      const current = registry.get(result);
      const expected = reason === "again" ? "Failure" : "Initial";
      if (current.waiting || current._tag !== expected) return;
      registry.set(result, { compare, ask });
    },
  };
}
