import { type ComponentProps } from "react";

import { MateMessageRow } from "~/components/zerops/MateMessageRow";
import { noticeChanges, noticeWithChange } from "./mate-notice.fixtures";
import states from "./mate-notice.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], ComponentProps<typeof MateMessageRow>>(
  states,
  {
    view: MateMessageRow,
    frame: "page",
    states: {
      "N-mate": noticeWithChange(noticeChanges.conflict),
      "N-settled": noticeWithChange(noticeChanges.merged),
      "N-dropped": noticeWithChange(noticeChanges.dropped),
    },
  },
);
