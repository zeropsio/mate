import { ConfirmAskView } from "~/components/ConfirmDialogHost";
import { mateUpdateQuestion } from "~/zerops/mateUpdate";

import states from "./confirm.states";
import { defineFlow } from "./mount";

const ignore = () => {};

export default defineFlow<(typeof states.states)[number], Parameters<typeof ConfirmAskView>[0]>(
  states,
  {
    view: ConfirmAskView,
    frame: "page",
    states: {
      destructive: {
        open: true,
        onAnswer: ignore,
        ask: {
          title: 'Close terminal "server"?',
          description: "This stops the running process and clears its history.",
          confirm: "Close terminal",
          tone: "destructive",
        },
      },
      primary: {
        open: true,
        onAnswer: ignore,
        ask: {
          title: "Install update 0.16.0 and restart Zerops Mate?",
          description:
            "Any running tasks will be interrupted. Make sure you're ready before continuing.",
          confirm: "Install and restart",
          tone: "primary",
        },
      },
      // The questions the Mate page asks under the release loader (`mateUpdateQuestion`).
      "mate-update-anyway": {
        open: true,
        onAnswer: ignore,
        ask: mateUpdateQuestion("Ellis", "0.99.37", undefined, true, { zcp: "9.428.0" }),
      },
      "mate-update-zcp": {
        open: true,
        onAnswer: ignore,
        ask: mateUpdateQuestion("Ellis", null, undefined, false, { zcp: "9.428.0" }),
      },
    },
  },
);
