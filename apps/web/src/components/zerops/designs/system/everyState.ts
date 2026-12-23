/**
 * Every state of one component, as a page of the design: made where it does not stand yet, drawn
 * by the canvas (`everyStatePage`) and kept true as the component changes, then shown.
 */
import { everyStatePage, statesPageFile } from "@t3tools/shared/design/system";

import type { DesignSessionStore } from "../designSession";

/** `name`: the component's own, as its tag has it (`button` for `x-button`). */
export function showEveryState(store: DesignSessionStore, name: string): void {
  const state = store.getState();
  const file = statesPageFile(name);
  if (!state.files.has(file)) {
    // A library's component is drawn as this design uses it; its own of the same name comes first.
    const page = everyStatePage(new Map([...(state.library?.files ?? []), ...state.files]), name);
    if (page === null) return;
    state.createFile(page.file, page.text);
  }
  store.getState().select({ kind: "screens", screens: [file] });
  // Shown where it stands, at most at its own size: a new page goes after the others, out of view.
  store.getState().fitSelection({ upTo: 1 });
}
