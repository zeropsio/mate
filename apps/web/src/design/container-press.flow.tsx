import { ContainerPress } from "~/components/zerops/ContainerPress";

import states from "./container-press.states";
import { defineFlow } from "./mount";

const onPress = () => undefined;

export default defineFlow(states, {
  view: ContainerPress,
  frame: "toast",
  states: {
    offered: { label: "Restart", onPress },
    busy: { label: "Restarting…", busy: true, onPress },
    held: { label: "Start", held: "HQ is not answering.", onPress },
  },
});
