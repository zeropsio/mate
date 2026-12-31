import type { ComponentProps } from "react";
import { BrowserNotices } from "~/components/zerops/browsers/BrowserNotices";
import { known, question, pressed } from "./browsers.fixtures";
import states from "./browser-notices.states";
import { defineFlow } from "./mount";

type Props = ComponentProps<typeof BrowserNotices>;
const answer = (press: ReturnType<typeof pressed>): Props => ({
  reader: { ...known, presses: new Map([[question.id, press]]) },
  inSettings: false,
  signOut: async () => {},
});
// The toasts read the open conversation from the route.
const at = (props: Props) => ({ kind: "route", props, route: { path: "/", entry: "/" } }) as const;
export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: BrowserNotices,
  frame: "toast",
  states: {
    missing: at(answer(pressed("unknown"))),
    trying: at(answer({ ...pressed("ending"), unsure: true })),
    success: at(answer(pressed("confirmed"))),
    ended: at(answer(pressed("ended"))),
    gone: at(answer(pressed("gone", "Another browser signed it out."))),
  },
});
