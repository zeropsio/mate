import type { ComponentProps } from "react";

import { ShortcutsView } from "~/components/settings/KeybindingsSettings";

import { defineFlow } from "./mount";
import {
  ACTIONS,
  COMMANDS,
  DESKTOP_ROWS,
  EDITED,
  FOUND,
  NO_ACTIONS,
  REFUSED,
  ROWS,
  WITH_SCRIPT,
} from "./shortcuts.fixtures";
import states from "./shortcuts.states";

type Props = ComponentProps<typeof ShortcutsView>;

const hosted: Props = {
  rows: ROWS,
  allRows: ROWS,
  browser: { count: 1, mac: true },
  query: "",
  adding: false,
  commandOptions: COMMANDS,
  actions: NO_ACTIONS,
  onCancelAdding: () => {},
};
const editable: Props = { ...hosted, actions: ACTIONS };

export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: ShortcutsView,
  frame: "page",
  states: {
    hosted,
    editable,
    clash: { ...editable, rows: EDITED, allRows: EDITED },
    refused: { ...editable, rows: EDITED, allRows: EDITED, actions: REFUSED },
    adding: { ...editable, adding: true },
    script: { ...editable, rows: WITH_SCRIPT, allRows: WITH_SCRIPT },
    found: { ...editable, query: "model", rows: FOUND },
    "nothing-found": { ...editable, query: "teleport", rows: [] },
    desktop: { ...editable, rows: DESKTOP_ROWS, allRows: DESKTOP_ROWS, browser: null },
  },
});
