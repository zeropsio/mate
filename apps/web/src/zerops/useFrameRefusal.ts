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
import type { EnvironmentId, ZeropsFrameCheckResult } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { workspaceQuery } from "../state/workspace";
import { mateEnvironmentOf } from "./useZeropsMates";

const frameCheck = workspaceQuery("frameCheck");
const pageFramingQuery = workspaceQuery("pageFraming");

const nothing = Atom.make(undefined as string | undefined);

/** What the pane does with the page, as its Mate's check answers (`pageFraming`). */
export interface FrameAnswer {
  /** The header by which the page refuses, as the page sent it; `undefined` while it may be framed. */
  readonly refusal: string | undefined;
  /**
   * Why a design's canvas shows the page as its own calm state: nothing there, its server failing,
   * or no answer at all; null where its page stands (a sign-in page answering 401 or 403 is a page
   * too), no Mate could be asked, or the call itself failed.
   */
  readonly failing: string | null;
  /** Its Mate is asked and has not answered yet. */
  readonly checking: boolean;
}

const UNASKED: FrameAnswer = { refusal: undefined, failing: null, checking: false };
const NOT_ASKED = Atom.make<FrameAnswer>(UNASKED);

/** What a page's check says, as the pane draws it. Pure. */
export function pageFraming(answer: ZeropsFrameCheckResult | "reading" | "failed"): FrameAnswer {
  if (answer === "reading") return { ...UNASKED, checking: true };
  if (answer === "failed") return UNASKED;
  if (answer.verdict === "refuses") return { ...UNASKED, refusal: answer.header };
  if (answer.verdict === "unchecked")
    return answer.reason === "unanswered" || answer.reason === "failed"
      ? { ...UNASKED, failing: "Not answering" }
      : UNASKED;
  if (answer.status === 404 || answer.status === 410) return { ...UNASKED, failing: "Not found" };
  return answer.status !== undefined && answer.status >= 500
    ? { ...UNASKED, failing: "Its server failed" }
    : UNASKED;
}

/**
 * The address's own Mate's answer for the page (`zerops.frame.check`), or the canvas's Mate's for a
 * page of another site (`asker`); asked again when `revision` rises.
 */
export function useFrameRefusal(
  address: AppAddress | undefined,
  url: string | undefined,
  revision: number,
  asker?: string,
): FrameAnswer {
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
        : pageFramingQuery({ environmentId: asker as EnvironmentId, input });
    return environmentId === undefined
      ? undefined
      : frameCheck({ environmentId: environmentId as EnvironmentId, input });
  }, [asker, environmentId, ofAnotherSite, url]);
  const answer = useMemo(
    () =>
      atom === undefined
        ? NOT_ASKED
        : Atom.make((get): FrameAnswer => {
            const result = get(atom);
            return pageFraming(
              AsyncResult.isSuccess(result)
                ? result.value
                : AsyncResult.isFailure(result)
                  ? "failed"
                  : "reading",
            );
          }),
    [atom],
  );
  useEffect(() => {
    if (atom !== undefined && revision > 0) appAtomRegistry.refresh(atom);
  }, [atom, revision]);
  return useAtomValue(answer);
}
