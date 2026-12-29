import { lazy, Suspense } from "react";

import { useLeftSends } from "../../composerHeldSends";

// From the conversation's own file, already loaded at boot: a file of its own would take what the
// two share out of it, and every opening would fetch the pieces.
const LeftSend = lazy(() =>
  import("../ChatView").then((conversation) => ({ default: conversation.LeftSend })),
);

/**
 * Makes the sends whose person left before their composer could (`composerHeldSends`), each to its
 * own conversation. Mounted with the app's layout, so no way of leaving stops one.
 */
export function LeftSendsSender() {
  return (
    <Suspense fallback={null}>
      {Object.entries(useLeftSends()).map(([key, held]) => (
        <LeftSend draftKey={key} held={held} key={`${key}:${held.at}`} />
      ))}
    </Suspense>
  );
}
