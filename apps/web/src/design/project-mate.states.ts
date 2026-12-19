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
    { id: "xyz-reader-mate-toby", label: "xyz as a Reader: no fix, no menu, who fixes it" },
    { id: "kanboard-mate-tam", label: "Kanboard: Tam running with a Draft and a Preview" },
    { id: "mateweb-mate-fia", label: "Mate Web · Fia: its disk is nearly full, Alex's" },
    { id: "xyz-mate-gael", label: "xyz · Gael: an automated Mate running" },
    { id: "p2many-mate-bea", label: "p2-many · Bea: stopped on an old version, an update ready" },
    { id: "mosaic-mate-lumi", label: "Mosaic: Lumi with four Previews of a many-part app" },
    { id: "mateweb-mate-dax-backup-taken", label: "Backup: Dax's daily copy of this morning" },
    {
      id: "mateweb-mate-dax-backup-first",
      label: "Backup: switched on, the first copy on its way",
    },
    {
      id: "mateweb-mate-dax-backup-off",
      label: "Backup: switched off, a lost disk loses every conversation",
    },
    {
      id: "mateweb-mate-dax-backup-failed",
      label: "Backup: today's copy failed, storage could not grow",
    },
    {
      id: "mateweb-mate-dax-backup-waiting",
      label: "Backup: a lost disk, its backup cannot be read yet",
    },
  ],
} as const satisfies FlowStates;
