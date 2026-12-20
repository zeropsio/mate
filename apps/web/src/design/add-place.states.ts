import type { FlowStates } from "./mount";

export default {
  title: "Add a place",
  area: "Projects",
  states: [
    { id: "rows", label: "Production and stage: Put it live…, Add a Stage…" },
    { id: "stage-confirm", label: "Add a Stage: what it is, creates, costs, who sees it" },
    { id: "stage-options", label: "Add a Stage, Options open: name, source, who opens it" },
    { id: "stage-sending", label: "Add a Stage pressed: on its way to HQ" },
    { id: "stage-refused", label: "Add a Stage refused: HQ's reason above the press" },
    { id: "stage-limit", label: "Add a Stage at Zerops' project limit: the press waits" },
    { id: "stage-creating", label: "The Stage being created: its row opens its steps" },
    { id: "stage-failed", label: "A Stage that stopped: the dialog again, where it stopped" },
    { id: "live-confirm", label: "Put it live: who is it for, unpicked, the press waits" },
    { id: "live-picked", label: "Put it live, picked: what goes out, creates, costs" },
    { id: "live-options", label: "Put it live, Options open: already live elsewhere" },
    { id: "live-sending", label: "Put it live pressed: on its way to HQ" },
    { id: "live-creating", label: "Production being created: its row opens its steps" },
    { id: "live-failed", label: "Production that stopped: its row, the dialog again" },
  ],
} as const satisfies FlowStates;
