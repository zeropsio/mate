import type { FlowStates } from "./mount";

export default {
  title: "Project Settings Code",
  area: "Settings",
  states: [
    { id: "owner-not-on-github", label: "Owner with code kept in Mate" },
    { id: "developer", label: "Developer reading local and connected repositories" },
    {
      id: "harbor-code",
      label: "In sync, connected with a token, token refused, and kept in Mate",
    },
    { id: "syncing-and-diverged", label: "Pushing main and paused on diverged mains" },
    {
      id: "github-lost",
      label:
        "Archived and deleted on GitHub, main refused by GitHub, and a push HQ's production rule holds back",
    },
    { id: "github-return", label: "Returning from GitHub with a repository selected" },
    { id: "reading", label: "Reading the project's repositories" },
    { id: "unavailable", label: "A project that is not here" },
    { id: "git-stage-readers", label: "Git Stage repository readers" },
    { id: "empty", label: "No repositories" },
    { id: "p2empty-code", label: "p2-empty: no code repository yet" },
    { id: "almost-full", label: "Repository sizes, one nearly at its limit" },
  ],
} as const satisfies FlowStates;
