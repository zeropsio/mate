export default {
  title: "Project page, loading",
  area: "Projects",
  states: [
    { id: "cold", label: "Wizzard · Cold load, release ready", shows: "overview" },
    { id: "slow", label: "Wizzard · Slow load, HQ first", shows: "overview" },
    { id: "held", label: "Wizzard · Every read held", shows: "overview" },
    { id: "access-cold", label: "Wizzard · Access tab, cold load", shows: "access" },
  ],
} as const;
