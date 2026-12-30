import {
  DesignCanvas,
  type DesignCanvasProps,
} from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";

import { madeScene } from "./made-media.fixtures";
import states from "./made-media.states";
import { defineFlow } from "./mount";

const WORDS = "A fern on a sunlit windowsill, morning light, clay pot";
const VIDEO_WORDS = "Leaves move a little in a breeze; the light warms";

export default defineFlow(states, {
  view: (props: DesignCanvasProps) => <DesignCanvas {...props} hand={canvasHand} />,
  frame: "page",
  states: {
    "menu-box": madeScene({}),
    "menu-photo": madeScene({ on: "photo", offer: "own" }),
    "menu-codex": madeScene({ codex: true }),
    "menu-none": madeScene({ offer: "member" }),
    picture: madeScene({ card: { kind: "picture", act: "new", draft: { words: WORDS } } }),
    "picture-own": madeScene({
      offer: "own",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
    "picture-sending": madeScene({
      card: { kind: "picture", act: "new", draft: { words: WORDS, sending: true } },
    }),
    "picture-busy": madeScene({
      card: {
        kind: "picture",
        act: "new",
        draft: { words: WORDS, refused: "Juno is making 4 pictures. One more once one is in." },
      },
    }),
    another: madeScene({ on: "photo", card: { kind: "picture", act: "another" } }),
    change: madeScene({
      on: "photo",
      card: { kind: "picture", act: "change", draft: { words: "Make it dusk, with a lit window" } },
    }),
    wider: madeScene({ on: "photo", card: { kind: "picture", act: "wider" } }),
    cutout: madeScene({ on: "photo", card: { kind: "picture", act: "cutout" } }),
    video: madeScene({ card: { kind: "video", act: "new", draft: { words: VIDEO_WORDS } } }),
    "video-eight": madeScene({
      card: { kind: "video", act: "new", draft: { words: VIDEO_WORDS, seconds: 8 } },
    }),
    alive: madeScene({
      on: "photo",
      card: { kind: "video", act: "alive", draft: { words: VIDEO_WORDS } },
    }),
    "video-never": madeScene({ offer: "videos-never", card: { kind: "video", act: "new" } }),
    making: madeScene({ making: "several" }),
    failed: madeScene({ making: "failed" }),
    member: madeScene({ offer: "member", card: { kind: "picture", act: "new" } }),
    "member-asked": madeScene({ offer: "member-asked", card: { kind: "picture", act: "new" } }),
    "member-own": madeScene({
      offer: "member",
      card: { kind: "picture", act: "new", draft: { words: WORDS, keyOpen: true } },
    }),
    owner: madeScene({
      offer: "owner",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
    "owner-checking": madeScene({
      offer: "owner",
      card: {
        kind: "picture",
        act: "new",
        draft: { words: WORDS, key: { typed: "sk-or-typed-in-the-drawing", checking: true } },
      },
    }),
    "owner-refused": madeScene({
      offer: "owner",
      card: {
        kind: "picture",
        act: "new",
        draft: {
          words: WORDS,
          key: {
            typed: "sk-or-typed-in-the-drawing",
            refused: { text: "OpenRouter refused this key. Check that you copied all of it." },
          },
        },
      },
    }),
    "not-here": madeScene({ offer: "not-here", card: { kind: "picture", act: "new" } }),
    "not-here-owner": madeScene({
      offer: "not-here-owner",
      card: { kind: "picture", act: "new" },
    }),
    "calls-only": madeScene({ offer: "calls-only", card: { kind: "picture", act: "new" } }),
    "calls-only-giver": madeScene({
      offer: "calls-only-giver",
      card: { kind: "picture", act: "new" },
    }),
    "spent-member": madeScene({
      offer: "spent-member",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
    "spent-owner": madeScene({
      offer: "spent-owner",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
    "limit-member": madeScene({
      offer: "limit-member",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
    "limit-owner": madeScene({
      offer: "limit-owner",
      card: { kind: "video", act: "new", draft: { words: VIDEO_WORDS } },
    }),
    "refused-owner": madeScene({
      offer: "refused-owner",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
    "refused-member": madeScene({
      offer: "refused-member",
      card: { kind: "picture", act: "new", draft: { words: WORDS } },
    }),
  },
});
