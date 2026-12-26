import { expect, it } from "vite-plus/test";

import type { RightPanelSurface } from "~/rightPanelStore";

import { designInSightNote, designSeen } from "./designInSight";

const GUESTBOOK: RightPanelSurface = {
  id: "design:app-designs/design/guestbook",
  kind: "design",
  path: "app-designs/design/guestbook",
  name: "Guestbook",
};

const said = (active: RightPanelSurface | null, aside: boolean): string | null => {
  const seen = designSeen(active, aside);
  return seen === null
    ? null
    : designInSightNote({
        ...seen,
        page: null,
        guide: "http://127.0.0.1:3773/api/mate/design/guide",
      });
};

// witness: apps/web/src/components/zerops/designs/panel/designInSight.ts | if (aside || active?.kind !== "design" → if (active?.kind !== "design"
it('DP-INSIGHT: A message sent while a design stands in sight beside the conversation tells the Mate that design by name and folder and where its guide is, with nothing selected; a design stepped aside for the conversation, the list of designs or another tab says none; breaks: told "make the guestbook\'s theme red" with the Guestbook design open, the Mate changes the app', () => {
  const told = said(GUESTBOOK, false);
  expect([
    told?.includes('"Guestbook"'),
    told?.includes("app-designs/design/guestbook"),
    told?.includes("http://127.0.0.1:3773/api/mate/design/guide"),
  ]).toEqual([true, true, true]);
  expect([
    said(GUESTBOOK, true),
    said({ id: "design", kind: "design" }, false),
    said({ id: "files", kind: "files" }, false),
    said(null, false),
  ]).toEqual([null, null, null, null]);
});
