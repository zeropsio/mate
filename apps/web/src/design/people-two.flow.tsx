import { defineFlow } from "./mount";
import { TwoPeople, twoPeople } from "./people-two.fixtures";
import states from "./people-two.states";

export default defineFlow(states, {
  view: TwoPeople,
  frame: "page",
  states: {
    both: twoPeople("both"),
    typing: twoPeople("typing"),
    late: twoPeople("late"),
    seats: twoPeople("seats"),
    crowd: twoPeople("crowd"),
    tabs: twoPeople("tabs"),
    away: twoPeople("away"),
    notes: twoPeople("notes"),
    rewrite: twoPeople("rewrite"),
    rough: twoPeople("rough"),
    free: twoPeople("free"),
    "free-late": twoPeople("free-late"),
    "free-later": twoPeople("free-later"),
    "free-back": twoPeople("free-back"),
    bench: twoPeople("bench"),
    "bench-agent": twoPeople("bench-agent"),
  },
});
