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
      label: "Mate Web: Dax handed over, it can't read Stage and Production until allowed",
    },
    { id: "mateweb-mate-dax-rolled-back", label: "Mate Web: Dax's update rolled back" },
    {
      id: "mateweb-mate-dax-update-held",
      label:
        "Release loader: the update waits on a turn: Update orders it, Open it opens the conversation",
    },
    {
      id: "mateweb-mate-dax-update-ordered",
      label: "A person's Update waits on a turn: it says so, with Open it",
    },
    {
      id: "mateweb-mate-dax-update-waits",
      label: "A person's Update waits on its loader: it says for what, Update stands grey",
    },
    {
      id: "mateweb-mate-dax-nothing-newer",
      label: "A person's Update found nothing newer",
    },
    {
      id: "mateweb-mate-dax-loader-zcp",
      label: "Release loader: only Zerops Control Plane is newer, Update offers it",
    },
    {
      id: "mateweb-mate-dax-loader-held",
      label: "Release loader: the organisation holds updates, Update anyway",
    },
    {
      id: "mateweb-mate-dax-loader-waiting",
      label: "Release loader: the next version waits on work",
    },
    { id: "mateweb-mate-dax-loader-mark", label: "Release loader: 0.16.112 failed its check" },
    {
      id: "mateweb-mate-dax-loader-part-failed",
      label: "Release loader: the Zerops Control Plane part of an update failed",
    },
    {
      id: "mateweb-mate-dax-sign-out-left",
      label: "Two Claude logins whose sign-outs failed: each says what is left, with a retry",
    },
    {
      id: "mateweb-mate-dax-token-left-out",
      label: "A token that came from another organization: it isn't used, and what works instead",
    },
    { id: "xyz-reader-mate-toby", label: "xyz as a Reader: no fix, no menu, who fixes it" },
    {
      id: "kanboard-mate-tam",
      label: "Kanboard: Tam running, its services with a day of use, its pool asleep",
    },
    { id: "mateweb-mate-fia", label: "Mate Web · Fia: its disk is nearly full, Alex's" },
    { id: "xyz-mate-gael", label: "xyz · Gael: an automated Mate running" },
    { id: "p2many-mate-bea", label: "p2-many · Bea: stopped on an old version, an update ready" },
    { id: "mosaic-mate-lumi", label: "Mosaic: Lumi running" },
  ],
} as const satisfies FlowStates;
