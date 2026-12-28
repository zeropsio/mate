import { useEffect } from "react";

import { noticeDoor } from "~/lib/notices";

import { sightTurned } from "./callSight";

/** Answers the address that turned the try on or off: nothing else on the page shows it. */
export function CallSightNotice() {
  useEffect(() => {
    const to = sightTurned();
    if (to === null) return;
    // The stack around this one listens only once the effects of this commit are through.
    queueMicrotask(() =>
      noticeDoor.add({
        type: "success",
        title: to === "on" ? "Share is on for calls in this browser." : "Share is off for calls.",
      }),
    );
  }, []);
  return null;
}
