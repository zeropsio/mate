import { ConfirmAskView } from "~/components/ConfirmDialogHost";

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
        ask: {
          title: "Update Ellis to 0.99.37 and Zerops Control Plane 9.428.0?",
          description:
            "Your organisation holds automatic updates; this updates Ellis anyway, this once. Ellis finishes the work it's doing first, its subagents' too, then restarts on the new version, which takes about a minute. Its conversations stay. The update waits for that work however long it takes, and never stops it.",
          confirm: "Update anyway",
          tone: "primary",
        },
      },
      "mate-update-zcp": {
        open: true,
        onAnswer: ignore,
        ask: {
          title: "Update Ellis to Zerops Control Plane 9.428.0?",
          description:
            "This installs it now, without stopping any work; each of Ellis's conversations picks it up once it comes to rest.",
          confirm: "Update",
          tone: "primary",
        },
      },
    },
  },
);
