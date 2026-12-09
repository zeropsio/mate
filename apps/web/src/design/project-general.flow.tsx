import type { ComponentProps } from "react";

import { GeneralSection } from "~/components/settingsNext/GeneralSection";
import { Page } from "~/components/ui/page";

import { defineFlow } from "./mount";
import {
  kanboardGeneral,
  ownerGeneral,
  p2emptyGeneral,
  readerGeneral,
  readingGeneral,
} from "./project-general.fixtures";
import states from "./project-general.states";

type Props = ComponentProps<typeof GeneralSection>;

export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: (props) => (
    <Page>
      <GeneralSection {...props} />
    </Page>
  ),
  frame: "page",
  states: {
    "mateweb-general": ownerGeneral,
    "kanboard-general": kanboardGeneral,
    "p2empty-general": p2emptyGeneral,
    "xyz-reader-general": readerGeneral,
    reading: readingGeneral,
  },
});
