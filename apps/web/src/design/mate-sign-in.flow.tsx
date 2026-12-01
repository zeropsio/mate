import Sidebar from "~/components/Sidebar";
import { defineFlow } from "./mount";
import { mateSignInFixtures } from "./mate-sign-in.fixtures";
import states from "./mate-sign-in.states";

export default defineFlow(states, {
  view: Sidebar,
  frame: "menu",
  states: mateSignInFixtures,
});
