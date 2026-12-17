export default {
  title: "Project page, loading",
  area: "Projects",
  states: [
    { id: "cold", label: "Kettle · Cold load, release ready", shows: "overview" },
    { id: "slow", label: "Kettle · Slow load, HQ first", shows: "overview" },
    { id: "held", label: "Kettle · Every read held", shows: "overview" },
    { id: "access-cold", label: "Kettle · Access tab, cold load", shows: "access" },
  ],
} as const;
