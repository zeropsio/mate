import {
  useEffect,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";

import type ChatViewComponent from "./ChatView";
import { staleChunkRecovery } from "../lib/staleChunk";
import { Loading } from "./ui/loading";

type ChatViewProps = ComponentProps<typeof ChatViewComponent>;

// Both routes load the one module: a visible draft has already loaded its conversation.
let loaded: ComponentType<ChatViewProps> | null = null;
let loading: Promise<ComponentType<ChatViewProps>> | null = null;
const loadChatView = () =>
  (loading ??= import("./ChatView").then((module) => (loaded = module.default)));

/**
 * Starts fetching the conversation's code at boot, so it arrives before a person opens one. The
 * one shared load: a failure is met by the boundary, which shows the route's error view.
 */
export function preloadChatView(): void {
  loadChatView().catch(() => undefined);
}

/**
 * Resolves once the conversation's code is here, loaded or failed (a failure reaches the route's
 * error view when it mounts): a view that hands over to a conversation keeps standing until then,
 * so the route never lands on the boundary's empty room.
 */
export function chatViewReady(): Promise<void> {
  return loadChatView().then(
    () => undefined,
    () => undefined,
  );
}

/**
 * What holds the conversation's room while its code comes: empty for the beat it usually takes, then
 * a spinner, for the seconds a page waits on a file the origin could not give (`staleChunk.ts`).
 */
export function ConversationOnItsWay() {
  return (
    <Loading
      className="h-full min-h-32 flex-1 self-stretch"
      label="The conversation"
      shape="area"
    />
  );
}

/**
 * The conversation's lazy code inside the inset. Only its chunk is waited on here — `waiting`
 * stands meanwhile, the thread route's own stage, so one stage hands over to the conversation —
 * and no Suspense boundary sits around the conversation: what it waits on itself still reaches
 * the route's own stages, as before the chunk moved inside the inset.
 */
export default function ChatViewBoundary({
  waiting,
  ...props
}: ChatViewProps & { readonly waiting?: ReactNode }) {
  const [view, setView] = useState<{ readonly ChatView: ComponentType<ChatViewProps> } | null>(
    () => (loaded === null ? null : { ChatView: loaded }),
  );
  const [failure, setFailure] = useState<unknown>(null);
  useEffect(() => {
    if (view !== null) return;
    let live = true;
    loadChatView().then(
      (ChatView) => {
        if (live) setView({ ChatView });
      },
      (error: unknown) => {
        loading = null;
        // The page reloads for a file that did not come: what waits stands until then.
        if (staleChunkRecovery.recover(error)) return;
        if (live) setFailure(error ?? new Error("The conversation's code did not load."));
      },
    );
    return () => {
      live = false;
    };
  }, [view]);
  if (failure !== null) throw failure;
  if (view === null) return waiting ?? <ConversationOnItsWay />;
  return <view.ChatView {...props} />;
}
