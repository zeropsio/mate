/** A change's pages on the canvas: as they are now beside as the change makes them. */
export default {
  title: "A change on the canvas",
  area: "Review",
  states: [
    { id: "pages", label: "Two pages, each now and with the change, desktop and phone" },
    {
      id: "colours",
      label: "A change of colours only: its theme said once, its own colours marked",
    },
    { id: "no-before", label: "A part nothing runs merged: no before to stand beside" },
    { id: "asleep", label: "The change's copy is asleep: it wakes from its place" },
    { id: "no-mate", label: "Nobody to ask: notes, and no press that sends them" },
    {
      id: "sign-in",
      label: "Juno's browser meets a sign-in: the head says so, notes are the page's",
    },
    { id: "older", label: "A Juno from before she read pages: a note asks for her update" },
    { id: "whole", label: "The home page whole at a desktop's width, now and with the change" },
    { id: "reading", label: "Juno's browser still reading: a note waits for its element" },
  ],
} as const;
