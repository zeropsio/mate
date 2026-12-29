import { expect, it } from "vite-plus/test";

import type { RightPanelSurface } from "~/rightPanelStore";

import { agentContext } from "@t3tools/client-runtime/data";

import { designInSightLines, designSeen } from "./designInSight";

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
    : designInSightLines({
        ...seen,
        page: null,
        pages: [],
        guide: "http://127.0.0.1:3773/api/mate/design/guide",
      }).join("\n");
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

// witness: apps/web/src/components/zerops/designs/panel/designInSight.ts |     ...(design.guide === null ? [] : [`How to write a design, read once: ${design.guide}`]), →     ...[],
it("DP-BLANKPAGE: What a message carries for a design in sight holds each line whole within the bound: the design and its folder, its blank pages to read and write into (as many as fit, then how many more) and the guide on a line of its own, with landings it leaves no room for counted; breaks: a long name or page cuts the line, the guide's address is lost, and the agent makes the blank Home anew and is refused", () => {
  const GUIDE = "http://127.0.0.1:3773/api/mate/design/guide";
  const sent = (
    name: string,
    page: { readonly title: string; readonly file: string },
    pages: ReadonlyArray<{ readonly title: string; readonly file: string }>,
    landed: ReadonlyArray<string> = [],
  ) =>
    agentContext(
      landed,
      [],
      designInSightLines({
        path: `app-designs/design/${name.toLowerCase().replaceAll(" ", "-")}`,
        name,
        page,
        pages: pages.map((one) => ({ ...one, blank: true })),
        guide: GUIDE,
      }),
    ).lines;
  expect(
    sent("Guestbook", { title: "Home", file: "home.html" }, [{ title: "Home", file: "home.html" }]),
  ).toEqual([
    'The person has the design "Guestbook" open in the Design tab: app-designs/design/guestbook, its page "Home" (home.html) in view.',
    'Blank in it, to read and then write into, never to make anew: "Home" (home.html).',
    `How to write a design, read once: ${GUIDE}`,
  ]);
  const long = "Cabin nights in the high mountains for families and old frie";
  const photos = {
    title: "Add photos on a phone, with captions and a cover",
    file: "add-photos-on-a-phone-with-captions-and-a-cover.html",
  };
  const lines = sent(
    long,
    photos,
    [
      photos,
      {
        title: "Choose the dates of the stay and the rooms",
        file: "choose-the-dates-of-the-stay-and-the-rooms.html",
      },
      { title: "Pay for the stay", file: "pay-for-the-stay.html" },
    ],
    ["Merged #41 Cabin card", "Merged #42 Dates", "Merged #43 Pay"],
  );
  expect([
    long.length,
    lines.length,
    lines.every((line) => line.length <= 240 && !line.endsWith("…")),
    lines.includes(`How to write a design, read once: ${GUIDE}`),
    lines.some((line) => line.endsWith("and 2 more.")),
    lines.at(-1),
  ]).toEqual([60, 5, true, true, true, "and 2 earlier changes landed since you last spoke"]);
});
