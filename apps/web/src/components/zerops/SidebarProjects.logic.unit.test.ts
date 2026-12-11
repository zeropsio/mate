import { expect, it } from "vite-plus/test";

import { openMateReveal, type MateReveal } from "./SidebarProjects.logic.ts";

// witness: apps/web/src/components/zerops/SidebarProjects.logic.ts | reload: input.seen.reload && input.seen.owed, → reload: false,
it("MN-REVEALHANDOVER: A reload's menu brings its open Mate's row into view at once, also when the Mate's page hands over to its conversation before the listing draws the row, while a conversation opened after the row was brought into view slides there; breaks: a reload of a Mate's page smooth-scrolls the menu a screen and more to the Mate's row once HQ's listing arrives", () => {
  // The reload opens the Mate's page; its row is not drawn yet.
  const page = openMateReveal({
    seen: undefined,
    conversation: "project-lark",
    open: "project-lark",
    resolving: false,
  });
  expect(page).toMatchObject({ reveal: "project-lark", instant: true });
  // The page hands over to the conversation; the listing draws the row only now.
  const handedOver = openMateReveal({
    seen: page.seen,
    conversation: "env-lark",
    open: "project-lark",
    resolving: false,
  });
  expect(handedOver).toMatchObject({ reveal: "project-lark", instant: true });
  // Once the row was brought into view, the next conversation's row slides there.
  const shown: MateReveal = {
    conversation: "env-lark",
    shown: "project-lark",
    owed: false,
    reload: false,
  };
  expect(
    openMateReveal({
      seen: shown,
      conversation: "env-wren",
      open: "project-wren",
      resolving: false,
    }),
  ).toMatchObject({ reveal: "project-wren", instant: false });
});
