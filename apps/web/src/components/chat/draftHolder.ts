/**
 * Which conversation holds a Draft's card, as HQ's Work row of it says (`AppWorkRow`'s
 * `conversationId`, the one conversation at work on it; none where several are), and the way to
 * open that conversation: where a press on a Draft no run of the pressed conversation left goes
 * (`revealStep`). Only a conversation of the pressed one's own Mate: what this page holds of
 * another Mate's conversations depends on what it has loaded, so a press there would land in one
 * place or another by what happened to load. Any other holder is no hop: the Draft's sheet.
 */
import {
  scopedThreadKey,
  parseScopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { appWorkIsReading, changeWorkKey } from "@t3tools/client-runtime/data";
import { type ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";

import { readThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useAppWork } from "../../zerops/useAppWork";
import { HandedResultFactsContext } from "./runResultFacts";

/**
 * Opens a conversation of the pressed one's Mate and answers the key it opened
 * (`scopedThreadKey`), or `null` where the Mate holds no such conversation (one deleted since): it
 * opened nothing, and the press goes to the Draft's sheet.
 */
type OpenHolder = (thread: ScopedThreadRef) => string | null;

const OpenHolderContext = createContext<OpenHolder | null>(null);

/**
 * Where a routed conversation is drawn (ChatView): a press on a Draft whose card another
 * conversation holds may open that one. One callback for the page's life, so no list redraws for
 * it. A page without it (a harness) opens the Draft's sheet instead.
 */
export function OpenDraftHolderProvider({ children }: { readonly children: ReactNode }) {
  const navigate = useNavigate();
  const latest = useRef(navigate);
  useEffect(() => {
    latest.current = navigate;
  }, [navigate]);
  const open = useCallback<OpenHolder>((thread) => {
    if (readThreadShell(thread) === null) return null;
    void latest.current({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(thread),
    });
    return scopedThreadKey(thread);
  }, []);
  return createElement(OpenHolderContext, { value: open }, children);
}

/** Which conversation HQ says holds a Draft's card, beside the one pressed in. */
interface DraftHolding {
  /** `reading`: HQ's Work of the application is not read yet. */
  readonly holder: "reading" | "none" | "here" | "elsewhere";
  /** Opens the other conversation, answering its key, or `null` where nothing opened. */
  readonly open: () => string | null;
}

const OPENS_NOTHING = () => null;

/**
 * Which conversation holds a Draft's card (HQ's Work row of it), held while a press on it is being
 * revealed, beside the conversation pressed in: none (in a harness too, or of another Mate), this
 * one, or another of its Mate's.
 */
export function useDraftHolder(
  draft: { readonly appId: string; readonly number: number } | null,
  conversation: string,
): DraftHolding {
  const handed = useContext(HandedResultFactsContext);
  const openHolder = useContext(OpenHolderContext);
  const work = useAppWork(handed !== null || draft === null ? null : draft.appId);
  const number = draft?.number;
  const row = number === undefined ? undefined : work.rows.get(changeWorkKey(number));
  const reading = draft !== null && handed === null && appWorkIsReading(work);
  const environmentId = row?.conversationEnvironmentId;
  const conversationId = row?.conversationId;
  return useMemo((): DraftHolding => {
    if (reading) return { holder: "reading", open: OPENS_NOTHING };
    if (environmentId === undefined || conversationId === undefined)
      return { holder: "none", open: OPENS_NOTHING };
    const here = parseScopedThreadKey(conversation);
    if (here?.environmentId !== environmentId) return { holder: "none", open: OPENS_NOTHING };
    if (here.threadId === conversationId) return { holder: "here", open: OPENS_NOTHING };
    const thread = scopeThreadRef(environmentId, ThreadId.make(conversationId));
    return { holder: "elsewhere", open: () => openHolder?.(thread) ?? null };
  }, [conversation, conversationId, environmentId, openHolder, reading]);
}
