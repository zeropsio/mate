import { ZeropsHqSilent } from "~/components/zerops/landing/ZeropsHostedLanding";

import { defineFlow } from "./mount";
import states from "./zerops-hq-silent.states";

const onAsk = () => undefined;

export default defineFlow(states, {
  view: ZeropsHqSilent,
  frame: "page",
  states: { waiting: { asking: false, onAsk }, asking: { asking: true, onAsk } },
});
