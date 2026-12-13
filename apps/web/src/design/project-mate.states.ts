import type { FlowStates } from "./mount";

export default {
  title: "Project Mate",
  area: "Projects",
  states: [
    { id: "mateweb-mate-dax", label: "Mate Web: Dax's work stopped, an admin's page" },
    { id: "mateweb-developer-mate-dax", label: "Mate Web: Dax as a Developer sees it" },
    { id: "p2git-mate-move-stopped", label: "p2-git · Git: its move stopped, End and Continue" },
    {
      id: "p2git-mate-handover-failed",
      label: "p2-git · Git: its hand-over failed, Hand over again",
    },
    {
      id: "mateweb-mate-dax-observe-stopped",
      label: "Mate Web: Dax handed over, Observe stopped until started again",
    },
    { id: "mateweb-mate-dax-rolled-back", label: "Mate Web: Dax's update rolled back" },
    {
      id: "mateweb-mate-dax-update-held",
      label: "Mate Web: Dax's update waits on a crewmate's turn",
    },
    { id: "xyz-reader-mate-toby", label: "xyz as a Reader: no fix, no menu, who fixes it" },
    { id: "kanboard-mate-tam", label: "Kanboard: Tam running with a Draft and a Preview" },
    { id: "mateweb-mate-fia", label: "Mate Web · Fia: its disk is nearly full, Ales's" },
    { id: "xyz-mate-gael", label: "xyz · Gael: an automated Mate running" },
    { id: "p2many-mate-bea", label: "p2-many · Bea: stopped on an old version, an update ready" },
    { id: "noibit-mate-skkl", label: "Noibit: SKKL with four Previews of a many-part app" },
  ],
} as const satisfies FlowStates;
