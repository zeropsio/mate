import { MoveMateView } from "~/components/zerops/ZeropsMoveToGroupDialog";
import { moveMateFixtures } from "./move-mate.fixtures";
import states from "./move-mate.states";
import { defineFlow } from "./mount";

export default defineFlow(states, { view: MoveMateView, frame: "page", states: moveMateFixtures });
