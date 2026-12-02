import { LadderFilmFixture } from "./ladder-film.fixtures";
import states from "./ladder-film.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: LadderFilmFixture,
  frame: "page",
  states: {
    play: { frame: "play" },
    "scene-1": { frame: "scene-1" },
    "scene-2": { frame: "scene-2" },
    "scene-3": { frame: "scene-3" },
    "scene-4": { frame: "scene-4" },
    "scene-5": { frame: "scene-5" },
    "scene-6": { frame: "scene-6" },
    "scene-7": { frame: "scene-7" },
    "scene-8": { frame: "scene-8" },
    "mid-highlight": { frame: "mid-highlight" },
    "reduced-motion": { frame: "reduced-motion" },
    "gave-way": { frame: "gave-way" },
  },
});
