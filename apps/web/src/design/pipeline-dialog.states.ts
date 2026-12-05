export default {
  title: "Pipeline dialog",
  area: "Deploys",
  states: [
    { id: "reading", label: "Reading the pipeline" },
    { id: "finished", label: "Finished pipeline" },
    { id: "failed", label: "Failed pipeline" },
  ],
} as const;
