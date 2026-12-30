import type { ComponentProps } from "react";
import { BrowserNotices } from "~/components/zerops/browsers/BrowserNotices";
import { known, fresh, question, pressed } from "./browsers.fixtures";
import states from "./browser-notices.states";
import { defineFlow } from "./mount";

type Props = ComponentProps<typeof BrowserNotices>;
const start: Props = {
  reader: known,
  inSettings: false,
  closed: null,
  close: () => {},
  windowOnly: false,
  signOut: async () => {},
  thisBrowser: () => ({ id: "laptop" }),
  mates: ["Juno"],
};
const own = { ...start, reader: fresh };
const answer = (press: ReturnType<typeof pressed>, done = false) => ({
  ...start,
  reader: {
    ...known,
    questions: done ? [] : known.questions,
    presses: new Map([[question.id, press]]),
  },
});
// The toasts read the open conversation from the route.
const at = (props: Props) => ({ kind: "route", props, route: { path: "/", entry: "/" } }) as const;
export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: BrowserNotices,
  frame: "toast",
  states: {
    question: at(start),
    waiting: at(answer(pressed("confirming"))),
    ending: at(answer(pressed("ending"))),
    unknown: at(answer(pressed("unknown"))),
    missing: at({
      ...start,
      reader: {
        ...known,
        rows: [],
        questions: [],
        presses: new Map([[question.id, pressed("unknown")]]),
      },
    }),
    refused: at(answer(pressed("refused", "The code changed. Compare it again."))),
    success: at(answer(pressed("confirmed"), true)),
    ended: at(answer(pressed("ended"), true)),
    gone: at(answer(pressed("gone", "Another browser signed it out."), true)),
    own: at(own),
    window: at({ ...own, windowOnly: true }),
  },
});
