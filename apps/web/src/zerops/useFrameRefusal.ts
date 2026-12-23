/**
 * Whether the page the pane is about to frame refuses to be shown inside Mate, as the address's own
 * Mate answers when the pane opens it (Karel 12-17 #904, `zerops.frame.check`). One rule for every
 * page the pane frames: the Mate whose project runs it is asked (a Draft, a Preview, the Stage), and
 * again on Reload. The pane frames the page until the Mate says it refuses, and wherever no Mate
 * runs it or none can say. A page of another site on a design's canvas is asked of the canvas's own
 * Mate (`designs.pageFraming`).
 */
import { useAtomValue } from "@effect/atom-react";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { workspaceQuery } from "../state/workspace";
import { mateEnvironmentOf } from "./useZeropsMates";

const frameCheck = workspaceQuery("frameCheck");
const pageFraming = workspaceQuery("pageFraming");

const nothing = Atom.make(undefined as string | undefined);

/**
 * The header by which the page refuses, as the page sent it; `undefined` while it may be framed.
 * `asker`: the Mate a page of another site (no `address`) is asked of.
 */
export function useFrameRefusal(
  address: AppAddress | undefined,
  url: string | undefined,
  revision: number,
  asker?: string,
): string | undefined {
  // The Mate of the project the page runs in: a copy names it, a Stage names its project only.
  const projectId = address?.mate?.projectId ?? address?.projectId;
  const environmentId = useAtomValue(
    projectId === undefined ? nothing : mateEnvironmentOf(projectId),
  );
  const ofAnotherSite = address === undefined;
  const atom = useMemo(() => {
    if (url === undefined || typeof window === "undefined") return undefined;
    const input = { url, origin: window.location.origin };
    if (ofAnotherSite)
      return asker === undefined
        ? undefined
        : pageFraming({ environmentId: asker as EnvironmentId, input });
    return environmentId === undefined
      ? undefined
      : frameCheck({ environmentId: environmentId as EnvironmentId, input });
  }, [asker, environmentId, ofAnotherSite, url]);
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
