/**
 * A conversation whose words are still read, under its header and its own composer: its quiet
 * outline, a question at the right and an answer under it, resting where the newest words will
 * stand and fading out upward. It moves nothing, comes with the page that waits (a read from the
 * Mate never ends within a blink: drawn 300 ms late, a switch showed an empty pane for that long
 * first), and the words take its place in one frame. One line under it says what is waited for: HQ's words
 * where it refused the Mate, else, once the wait is long, whose answer it is. Where the notice over
 * the composer says how the Mate stands (stopped, starting), nothing is read: its face asleep stands
 * with what was last known of it, as on its stage, and no outline promises words.
 */
import { useContext, type CSSProperties, type ReactNode } from "react";

import { MateFace } from "~/components/zerops/primitives/MateFace";
import { LONG_WAIT_MS } from "~/zerops/conversationWaits";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";

import { MateLastKnownContext, useMateVoice } from "../../zerops/mateVoiceContext";
import { Loading } from "../ui/loading";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";

/** Comes at `at` of the wait, whichever surface drew its beginning (`waited`). */
const comesAt = (at: number, waited: number): CSSProperties => ({
  animationDelay: `${Math.round(at - waited)}ms`,
});

function Answer({ children }: { readonly children: ReactNode }) {
  return <span className="flex flex-col gap-3.5">{children}</span>;
}

export function ConversationWait({
  name,
  nothingAsked = false,
  refusal,
  waited = 0,
  mate = null,
}: {
  readonly name: string | undefined;
  /** Its question and box stand already (`MateQuestion`): only the line may come. */
  readonly nothingAsked?: boolean | undefined;
  /** HQ's words on the last attempt to enter the Mate, where it refused it (`mateNoticeVoice`). */
  readonly refusal?: string | undefined;
  /** Ms this conversation was already waited for on another surface. */
  readonly waited?: number;
  /** Whose face stands asleep where its notice speaks. */
  readonly mate?: Pick<ZeropsMateIdentity, "shape" | "tint"> | null;
}) {
  const told = useMateVoice().surface === "banner";
  const lastKnown = useContext(MateLastKnownContext);
  if (told && refusal === undefined && !nothingAsked)
    return (
      <div
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-hidden px-5 pb-58 sm:pb-66"
        data-conversation-asleep=""
      >
        {mate === null ? null : (
          <MateFace shape={mate.shape} size={64} state="sleep" tint={mate.tint} />
        )}
        {lastKnown === undefined ? null : (
          <Text className="max-w-xl text-center text-balance" render={<p />} variant="voice">
            {lastKnown}
          </Text>
        )}
      </div>
    );
  return (
    <Loading
      className="pointer-events-none absolute inset-0 overflow-hidden"
      data-conversation-wait=""
      label="The conversation"
    >
      <div className="flex h-full flex-col justify-end ps-(--workspace-gutter-start) pe-(--workspace-gutter-end) pb-34 sm:pb-48">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-3 sm:px-5">
          {nothingAsked ? null : (
            // Standing in the page's first frame, never faded in: eased from nothing, it was seen
            // 100 ms after the page it came with.
            <div className="flex flex-col gap-8 mask-t-from-45%" data-part="outline">
              <Skeleton className="ml-auto h-11 w-2/5 shrink-0" shape="card" still surface="card" />
              <Answer>
                <Skeleton className="h-3 w-11/12" still surface="card" />
                <Skeleton className="h-3 w-full" still surface="card" />
                <Skeleton className="h-3 w-3/5" still surface="card" />
              </Answer>
              <Skeleton className="ml-auto h-11 w-1/3 shrink-0" shape="card" still surface="card" />
              <Answer>
                <Skeleton className="h-3 w-full" still surface="card" />
                <Skeleton className="h-3 w-10/12" still surface="card" />
                <Skeleton className="h-3 w-2/5" still surface="card" />
              </Answer>
            </div>
          )}
          {told && refusal === undefined ? null : (
            <div
              className="h-6 animate-still-reading motion-reduce:animate-none"
              data-part="line"
              key={refusal === undefined ? "waiting" : "refused"}
              style={comesAt(refusal === undefined ? LONG_WAIT_MS : 0, waited)}
            >
              <Text className="block" truncate variant="voice">
                {refusal ?? `Waiting for ${name || "the Mate"}…`}
              </Text>
            </div>
          )}
        </div>
      </div>
    </Loading>
  );
}
