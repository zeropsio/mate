import type { FlowStates } from "./mount";

export default {
  title: "Project Place",
  area: "Projects",
  states: [
    {
      id: "p2team-place-production",
      label: "p2-team Production: two domains wait for their records",
    },
    {
      id: "xyz-place-production",
      label: "xyz Production: its release failed with no message (G1)",
    },
    {
      id: "nursery-place-production",
      label:
        "Nursery Demo Production: no Stage yet, so its next release offers to add one; releases with Roll back and earlier ones",
    },
    {
      id: "nursery-place-production-stage",
      label:
        "Nursery Demo Production: its next release on Stage's tiles; releases with makers, a rollback and earlier ones",
    },
    {
      id: "nursery-place-stage",
      label: "Nursery Demo Stage: a build running, changes next, a declared service to add",
    },
    {
      id: "p2red-place-production",
      label: "p2-red Production: its deploy failed, the raw error under Details, its fixing verbs",
    },
    {
      id: "teashop-place-no-key",
      label:
        "Tea shop Production: placed by a Put it live that stopped at its deploy key; Renew the key",
    },
    {
      id: "xyz-place-inside",
      label:
        "xyz Production: its app answers only inside, admin has no address; Open to the internet",
    },
  ],
} as const satisfies FlowStates;
