import type { ComponentProps } from "react";
import { BrowserList } from "~/components/zerops/browsers/BrowserList";
import {
  known,
  fresh,
  signedOut,
  alone,
  unproved,
  only,
  empty,
  pressed,
  question,
} from "./browsers.fixtures";
import states from "./browsers.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], ComponentProps<typeof BrowserList>>(
  states,
  {
    view: BrowserList,
    frame: "page",
    states: {
      known: { page: known, windowOnly: false },
      waiting: {
        page: { ...known, presses: new Map([[question.id, pressed("ending")]]) },
        windowOnly: false,
      },
      unknown: {
        page: { ...known, presses: new Map([[question.id, pressed("unknown")]]) },
        windowOnly: false,
      },
      new: { page: fresh, windowOnly: false },
      window: { page: fresh, windowOnly: true },
      "signed-out": { page: signedOut, windowOnly: false },
      alone: { page: alone, windowOnly: false },
      unproved: { page: unproved, windowOnly: false },
      only: { page: only, windowOnly: false },
      empty: { page: empty, windowOnly: false },
      failed: { page: { ...unproved, rows: [], reading: true }, overdue: true, windowOnly: false },
      reading: { page: { ...unproved, rows: [], reading: true }, windowOnly: false },
      long: {
        page: {
          ...known,
          rows: known.rows.map((row) => ({
            ...row,
            name: row.own
              ? undefined
              : "Firefox on a computer with a very long name at the design studio",
          })),
        },
        windowOnly: false,
      },
    },
  },
);
