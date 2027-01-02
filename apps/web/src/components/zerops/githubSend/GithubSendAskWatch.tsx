/**
 * The conversation's watch over its open send asks, drawn or not: their cards may stand far above
 * the end, unmounted by the list, and HQ's send done answers each once (`useGithubSendsDone`); the
 * Mate also hears it from HQ's own state at its next link. Draws nothing itself.
 */
import { type GithubSendAskWhere, useGithubSendOpen, useGithubSendsDone } from "./useGithubSendAsk";

type Conversation = NonNullable<GithubSendAskWhere["threadRef"]>;

export function GithubSendAskWatch({ threadRef }: { readonly threadRef: Conversation | null }) {
  const openKey = useGithubSendOpen(threadRef);
  return openKey === "" || threadRef === null ? null : (
    <SendsDone openKey={openKey} threadRef={threadRef} />
  );
}

function SendsDone(props: { readonly openKey: string; readonly threadRef: Conversation }) {
  useGithubSendsDone(props.openKey, props.threadRef);
  return null;
}
