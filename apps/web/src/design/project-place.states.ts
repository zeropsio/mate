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
      id: "nursery-place-stage-created",
      label:
        "Nursery Demo Stage being created: its head says its row's line, 2 of 4 on a meter and its clock",
    },
    {
      id: "nursery-place-stage-removed",
      label:
        "Nursery Demo Stage being removed: its head says Being removed with its clock, nothing else runs",
    },
    { id: "place-first-release", label: "Production after its first release, as today" },
    {
      id: "place-parts-offer",
      label: "The same, two parts on one container that a Mate can get onto more: Ask Lark",
    },
    { id: "place-parts-working", label: "The same, asked with the Put live: Lark is on it" },
    { id: "place-parts-signed-out", label: "The same, Lark waits for the person to sign it in" },
    {
      id: "place-parts-unknown",
      label: "A production live since before the comments: Not known yet, Ask Lark",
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
      label: "xyz Production: its app has no public address; Turn on Zerops address",
    },
    {
      id: "nursery-place-many-parts",
      label:
        "Nursery Demo Production: eight parts, its front door on six domains, an address turning on, a part with none; two stopped services, one to delete",
    },
  ],
} as const satisfies FlowStates;
