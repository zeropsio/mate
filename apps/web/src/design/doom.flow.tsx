import { DoomView, type DoomStanding } from "~/components/doom/DoomDialog";
import { DoomHost } from "~/components/doom/DoomHost";

import states from "./doom.states";
import { defineFlow } from "./mount";

const onClose = () => {};

function Doom({ standing }: { readonly standing: DoomStanding }) {
  return (
    <>
      <DoomHost />
      <DoomView standing={standing} onClose={onClose} />
    </>
  );
}

export default defineFlow<(typeof states.states)[number], Parameters<typeof Doom>[0]>(states, {
  view: Doom,
  frame: "page",
  states: {
    loading: { standing: "loading" },
    failed: { standing: "failed" },
  },
});
