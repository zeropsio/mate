import { type ComponentProps } from "react";

import { MateMessageRow } from "~/components/zerops/MateMessageRow";
import states from "./mate-notice.states";
import { defineFlow } from "./mount";

const repair = {
  item: {
    id: "colours-conflict",
    kind: "notice",
    about: {
      appId: "app",
      repo: "web",
      number: 6,
      branch: "colours",
      head: "a".repeat(40),
      conflict: { version: 2, paths: ["web/index.ts", "web/theme.ts"] },
    },
  },
  text: "Please merge main into the branch for change #6 of web, resolve the conflicts, and push the branch.",
  mateName: "Wren",
  markdownCwd: undefined,
  threadRef: undefined,
  skills: [],
} satisfies ComponentProps<typeof MateMessageRow>;

export default defineFlow<(typeof states.states)[number], ComponentProps<typeof MateMessageRow>>(
  states,
  {
    view: MateMessageRow,
    frame: "page",
    states: {
      "N-mate": repair,
      "N-settled": {
        ...repair,
        item: { ...repair.item, settled: "merged" },
        text: "#6 was merged",
      },
    },
  },
);
