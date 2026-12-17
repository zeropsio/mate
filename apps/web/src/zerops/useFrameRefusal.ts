/**
 * Whether the page the pane is about to frame refuses to be shown inside Mate, as the address's own
 * Mate answers when the pane opens it (Karel 12-17 #904, `zerops.frame.check`). Asked for a Draft
 * or a Preview, the copies a Mate runs; asked again on Reload. The pane frames the page until the
 * Mate says it refuses, and wherever it cannot say.
 */
import { useAtomValue } from "@effect/atom-react";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { workspaceQuery } from "../state/workspace";

const frameCheck = workspaceQuery("frameCheck");

const nothing = Atom.make(undefined as string | undefined);

/** The header by which the page refuses, as the page sent it; `undefined` while it may be framed. */
export function useFrameRefusal(
  address: AppAddress | undefined,
  url: string | undefined,
  revision: number,
): string | undefined {
  const environmentId =
    address !== undefined && (address.place === "draft" || address.place === "preview")
      ? address.environmentId
      : undefined;
  const atom = useMemo(
    () =>
      environmentId === undefined || url === undefined || typeof window === "undefined"
        ? undefined
        : frameCheck({
            environmentId: environmentId as EnvironmentId,
            input: { url, origin: window.location.origin },
          }),
    [environmentId, url],
  );
  const refusal = useMemo(
    () =>
      atom === undefined
        ? nothing
        : Atom.make((get) => {
            const result = get(atom);
            return AsyncResult.isSuccess(result) && result.value.verdict === "refuses"
              ? result.value.header
              : undefined;
          }),
    [atom],
  );
  useEffect(() => {
    if (atom !== undefined && revision > 0) appAtomRegistry.refresh(atom);
  }, [atom, revision]);
  return useAtomValue(refusal);
}
