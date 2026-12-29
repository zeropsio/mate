export default {
  title: "Use Mate in another app",
  area: "Settings",
  states: [
    { id: "grid", label: "The apps" },
    { id: "chatgpt", label: "ChatGPT's steps, waiting" },
    { id: "claude", label: "Claude's steps" },
    { id: "grok", label: "Grok's steps" },
    { id: "claude-code", label: "Claude Code's commands" },
    { id: "codex", label: "Codex's commands" },
    { id: "other", label: "Another app" },
    { id: "connected", label: "The app connected while the steps were open" },
  ],
} as const;
